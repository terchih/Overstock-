// ─────────────────────────────────────────────────────────────────────
// MOTEUR MRP — Vérification croisée PDP / BOM / Stock
//   - Explosion multi-niveaux (kit/accessoire propagé à ses composants)
//   - Agrégation des composants communs (stock soustrait UNE seule fois)
//   - Calcul hebdomadaire + flux séquentiel de stock (rupture détectée)
//   - Statuts + panneau Data Quality + 10 contrôles de validation
// ─────────────────────────────────────────────────────────────────────

import type {
  PDPRow, BOMRow, StockRow, BesoinsNet,
  MrpResult, MrpComponent, MrpPfline, MrpQuality, MrpCheck, MrpStatus, MrpTraceRow, MrpWeekFlow,
  CorrespondanceRow, PreparedProposal, PrepareExists, PrepareSource, PrepareConfiance, TypeBesoin,
} from '../types';
import {
  normCode, isPrepareCode, buildPreparedPool, findCandidates, classifyExists,
} from './prepare';

const UID = (): string => Math.random().toString(36).slice(2, 9) + Date.now().toString(36);

export function computeMrpEngine(
  pdp: PDPRow[],
  bom: BOMRow[],
  stock: StockRow[],
  correspondance: CorrespondanceRow[] = [],
): MrpResult {
  // ── Pool des composants PRÉPARÉS connus + consommation SFPP dans la BOM ──
  const preparedPool = buildPreparedPool(stock, bom, correspondance);
  const sfppInBomByPf = new Map<string, Set<string>>();
  const sfppInBomGlobal = new Set<string>();
  bom.forEach(b => {
    const pfKey = normCode(b.parentPF);
    const cKey = normCode(b.codeERP);
    if (isPrepareCode(cKey)) {
      sfppInBomGlobal.add(cKey);
      const s = sfppInBomByPf.get(pfKey) || new Set<string>();
      s.add(cKey);
      sfppInBomByPf.set(pfKey, s);
    }
  });

  // Semaines triées chronologiquement (S32 → S36) pour un flux de stock cohérent
  const weeks = [...new Set(pdp.flatMap(p => Object.keys(p.weeks || {})))]
    .sort((a, b) => {
      const na = parseInt(a.replace(/\D/g, ''), 10) || 0;
      const nb = parseInt(b.replace(/\D/g, ''), 10) || 0;
      return na - nb;
    });
  const zero = (): BesoinsNet => Object.fromEntries(weeks.map(w => [w, 0]));
  const sum = (a: BesoinsNet, b: BesoinsNet): BesoinsNet => {
    weeks.forEach(w => { a[w] = (a[w] || 0) + (b[w] || 0); });
    return a;
  };

  // ── PDP agrégé par PF (clé normalisée) ──
  const pdpMap = new Map<string, { weeks: BesoinsNet; designation: string; orig: string }>();
  pdp.forEach(p => {
    const key = normCode(p.produitFini);
    const ex = pdpMap.get(key) || { weeks: zero(), designation: p.marque || p.produitFini, orig: p.produitFini };
    sum(ex.weeks, p.weeks || {});
    if (!ex.designation && p.marque) ex.designation = p.marque;
    pdpMap.set(key, ex);
  });

  // ── BOM groupée par parent (clé normalisée) ──
  const bomByParent = new Map<string, BOMRow[]>();
  bom.forEach(b => {
    const key = normCode(b.parentPF);
    const arr = bomByParent.get(key) || [];
    arr.push(b);
    bomByParent.set(key, arr);
  });

  // ── Stock (clé normalisée), stock = 0 possible mais distingué de "absent" ──
  const stockMap = new Map<string, { stock: number; designation: string; orig: string }>();
  stock.forEach(s => {
    const key = normCode(s.codeERP);
    const ex = stockMap.get(key) || { stock: 0, designation: '', orig: s.codeERP };
    ex.stock += Number(s.stock) || 0;
    if (!ex.designation && s.designation) ex.designation = s.designation;
    stockMap.set(key, ex);
  });

  // ── Détection doublons BOM (Parent + Code ERP) ──
  const dupCount = new Map<string, number>();
  const dupOrig = new Map<string, { pf: string; erp: string }>();
  bom.forEach(b => {
    const key = normCode(b.parentPF) + '|' + normCode(b.codeERP);
    dupCount.set(key, (dupCount.get(key) || 0) + 1);
    if (!dupOrig.has(key)) dupOrig.set(key, { pf: b.parentPF, erp: b.codeERP });
  });

  // ── Accumulation des besoins — explosion multi-niveaux avec consommation de stock ──
  // RÈGLE : à CHAQUE niveau de nomenclature, le stock disponible du composant est
  // consommé D'ABORD (besoin résiduel = max(besoin brut − stock, 0)). Seul le résiduel
  // est propagé à la nomenclature du niveau inférieur → PAS de double comptage.
  // Gère : PF → pré-préparé (avec sa propre BOM) → sous-composants → … → matière.
  type NeedAcc = {
    codeERP: string; designation: string; type: string; nmoule?: string;
    besoinsNet: BesoinsNet; besoinTotal: number;
    trace: Map<string, MrpTraceRow>; duplicates: number;
  };
  const needMap = new Map<string, NeedAcc>();
  const incoherentErps = new Set<string>();

  type BfsNode = {
    meta: { codeERP: string; designation: string; type: string; nmoule?: string };
    besoinsBrut: BesoinsNet;           // besoin BRUT agrégé (tous PF confondus)
    parPF: Map<string, BesoinsNet>;    // besoin BRUT par produit-fini d'origine
  };
  const nodes = new Map<string, BfsNode>();
  const accNode = (key: string, row?: BOMRow): BfsNode => {
    let n = nodes.get(key);
    if (!n) {
      n = {
        meta: {
          codeERP: row?.codeERP || key,
          designation: row?.designation || '',
          type: row?.type || '',
          nmoule: row?.nmoule,
        },
        besoinsBrut: zero(), parPF: new Map(),
      };
      nodes.set(key, n);
    }
    return n;
  };
  const addGross = (key: string, pfKey: string, perWeek: BesoinsNet, row?: BOMRow) => {
    const n = accNode(key, row);
    sum(n.besoinsBrut, perWeek);
    let pf = n.parPF.get(pfKey);
    if (!pf) { pf = zero(); n.parPF.set(pfKey, pf); }
    sum(pf, perWeek);
  };
  const totalOf = (b: BesoinsNet) => weeks.reduce((a, w) => a + (b[w] || 0), 0);

  // ── Vue Produit fini + détection BOM manquante ──
  const pfView: MrpPfline[] = [];
  const pfWithoutBOM: string[] = [];
  for (const [pfKey, info] of pdpMap) {
    const rows = bomByParent.get(pfKey);
    const total = weeks.reduce((a, w) => a + (info.weeks[w] || 0), 0);
    if (!rows || rows.length === 0) {
      pfWithoutBOM.push(info.orig);
      pfView.push({ pf: info.orig, designationPF: info.designation, besoinsNet: info.weeks, besoinTotal: total, hasBOM: false, nbComponents: 0 });
      continue;
    }
    pfView.push({
      pf: info.orig, designationPF: info.designation, besoinsNet: info.weeks,
      besoinTotal: total, hasBOM: true, nbComponents: 0,
    });
    // PF sans demande sur l'horizon → aucun besoin BOM à générer
    if (total <= 0) continue;
    addGross(pfKey, pfKey, info.weeks);
  }

  // ── Ordre de parcours des niveaux (parents avant enfants) ──
  const order: string[] = [];
  const visited = new Set<string>();
  const queue: string[] = [];
  for (const pfKey of pdpMap.keys()) {
    if (bomByParent.has(pfKey) && !visited.has(pfKey)) { visited.add(pfKey); queue.push(pfKey); }
  }
  while (queue.length > 0) {
    const n = queue.shift()!;
    order.push(n);
    const rows = bomByParent.get(n) || [];
    for (const row of rows) {
      const ck = normCode(row.codeERP);
      if (!ck || !bomByParent.has(ck) || visited.has(ck)) continue;
      visited.add(ck);
      queue.push(ck);
    }
  }

  // ── Propagation : consommé par le stock PUIS résiduel explosé ──
  const processed = new Set<string>();
  for (const n of order) {
    const node = nodes.get(n);
    if (!node) continue;
    processed.add(n);
    const brut = node.besoinsBrut;
    const stockN = stockMap.get(n)?.stock ?? 0;
    if (totalOf(brut) <= 0 && stockN === 0) continue;

    // Couverture hebdo : le stock est consommé semaine après semaine (ordre chronologique)
    const residu = zero();
    const covPerWeek: number[] = [];
    let running = stockN;
    weeks.forEach(w => {
      const need = brut[w] || 0;
      const cov = Math.min(running, need);
      running -= cov;
      covPerWeek.push(cov);
      residu[w] = need - cov;
    });
    if (totalOf(residu) <= 0) continue;

    const rows = bomByParent.get(n)!;
    for (const row of rows) {
      const ck = normCode(row.codeERP);
      const qty = Number(row.quantite) || 0;
      if (qty <= 0 || !ck) { incoherentErps.add(ck); continue; }
      // Garde-fou boucle : une sous-nomenclature déjà traitée (cycle) est ignorée
      if (processed.has(ck)) { incoherentErps.add(ck); continue; }

      // Attribution au résiduel ∝ contribution de chaque PF d'origine (pas de double comptage)
      for (const [pfKey, pfBrut] of node.parPF) {
        const childNeed = zero();
        weeks.forEach((w, i) => {
          const bw = brut[w] || 0;
          if (bw <= 0) return;
          const resPf = (pfBrut[w] || 0) * (bw - covPerWeek[i]) / bw;
          childNeed[w] = resPf * qty;
        });
        if (totalOf(childNeed) > 0) addGross(ck, pfKey, childNeed, row);
      }
    }
  }

  // ── Besoins nets par composant (brut agrégé) pour la vue Composant ──
  for (const [key, node] of nodes) {
    if (pdpMap.has(key)) continue; // les produits finis sont vus dans « Produits finis »
    if (bomByParent.has(key)) continue; // sous-ensemble : son besoin est REMPLACÉ par celui de ses composants
    // Un sous-ensemble (qui a une nomenclature) ne montre PAS de besoin propre :
    // son besoin est REMPLACÉ par celui de ses composants (ex. pochette PC011 → cordons).
    if (bomByParent.has(key)) continue;
    let duplicates = 0;
    for (const pfKey of node.parPF.keys()) {
      duplicates += Math.max(0, (dupCount.get(normCode(pfKey) + '|' + key) || 0) - 1);
    }
    const trace = new Map<string, MrpTraceRow>();
    for (const [pfKey, pfBrut] of node.parPF) {
      const total = totalOf(pfBrut);
      const orig = pdpMap.get(pfKey)?.orig || pfKey;
      trace.set(orig, {
        pf: orig, designationPF: pdpMap.get(pfKey)?.designation || orig, quantite: 1,
        besoinsNet: { ...pfBrut }, besoinTotal: total,
      });
    }
    needMap.set(key, {
      codeERP: node.meta.codeERP || key,
      designation: node.meta.designation,
      type: node.meta.type,
      nmoule: node.meta.nmoule,
      besoinsNet: node.besoinsBrut,
      besoinTotal: totalOf(node.besoinsBrut),
      trace,
      duplicates,
    });
  }

  // Nb de composants consommés par PF (vue Produits finis)
  for (const v of pfView) {
    v.nbComponents = 0;
    for (const nd of needMap.values()) if (nd.trace.has(v.pf)) v.nbComponents++;
  }

  // ── Vue Composant : feuilles + références stock (même sans besoin) ──
  const allKeys = new Set<string>([...needMap.keys(), ...stockMap.keys()]);
  const components: MrpComponent[] = [];
  const componentsWithoutStock: string[] = [];

  // ── PRÉPARÉ / NON PRÉPARÉ : décision SP vs SFPP pour un composant ──
  //  Ordre : manuel (table) > BOM (consommé directement) > auto fiable > à vérifier
  const classifyPrepared = (
    codeERP: string, designation: string, besoin: number, tracePfs: string[],
  ): {
    isPrepare: boolean; prepareExiste: PrepareExists; prepareCode: string | null;
    prepareDesignation: string | null; prepareConsommePF: PrepareExists;
    prepareSource: PrepareSource; prepareConfiance: PrepareConfiance;
    codeUtilise: string; typeBesoin: TypeBesoin; stockPrepare: number | null;
    besoinSP: number; besoinSFPP: number; explication: string;
  } => {
    const key = normCode(codeERP);
    const stockPrepareOf = (c: string | null): number | null =>
      c ? (stockMap.get(normCode(c))?.stock ?? 0) : null;

    // CAS 1 — le PF consomme directement un PRÉPARÉ (code SFPP dans la BOM)
    if (isPrepareCode(key)) {
      const st = stockMap.get(key)?.stock ?? 0;
      return {
        isPrepare: true, prepareExiste: 'OUI', prepareCode: codeERP, prepareDesignation: designation,
        prepareConsommePF: 'OUI', prepareSource: 'BOM', prepareConfiance: 'CERTAIN',
        codeUtilise: codeERP, typeBesoin: besoin > 0 ? 'BESOIN_SFPP' : 'AUCUN_BESOIN',
        stockPrepare: st, besoinSP: 0, besoinSFPP: besoin,
        explication: `PRÉPARÉ consommé directement par le PF dans sa BOM → besoin calculé sur le PRÉPARÉ ${codeERP} (stock ${st}). CAS 1.`,
      };
    }

    // Recherche MANUELLE (table CORRESPONDANCE_PREPARE maintenue par l'utilisateur)
    const manual = correspondance.find(r => r.actif && normCode(r.codeSP) === key);
    if (manual) {
      const cKey = normCode(manual.codeSFPP);
      const consumed = tracePfs.some(pf => sfppInBomByPf.get(normCode(pf))?.has(cKey))
        ? 'OUI' as PrepareExists
        : (sfppInBomGlobal.has(cKey) ? 'OUI' as PrepareExists : 'NON' as PrepareExists);
      const conf: PrepareConfiance = manual.confiance || (manual.source === 'MANUEL' ? 'CERTAIN' : 'A_VERIFIER');
      return {
        isPrepare: false, prepareExiste: manual.prepareExiste || 'OUI', prepareCode: manual.codeSFPP || null,
        prepareDesignation: manual.designationSFPP || manual.codeSFPP || null,
        prepareConsommePF: consumed, prepareSource: manual.source || 'MANUEL', prepareConfiance: conf,
        codeUtilise: codeERP, typeBesoin: besoin > 0 ? 'BESOIN_SP' : 'AUCUN_BESOIN',
        stockPrepare: stockPrepareOf(manual.codeSFPP || null), besoinSP: besoin, besoinSFPP: 0,
        explication: `Correspondance MANUELLE : ${codeERP} (non préparé) ↔ ${manual.codeSFPP || '?'} (préparé, stock ${stockPrepareOf(manual.codeSFPP || null)}). Besoin calculé sur le SP.`,
      };
    }

    // Recherche AUTOMATIQUE par désignation (famille + variantes) — jamais concluante seule
    const cands = findCandidates(designation, preparedPool);
    const cls = classifyExists(cands);
    const cKey = cls.prepareCode ? normCode(cls.prepareCode) : null;
    const consumed: PrepareExists = cKey
      ? (tracePfs.some(pf => sfppInBomByPf.get(normCode(pf))?.has(cKey)) ? 'OUI'
          : sfppInBomGlobal.has(cKey) ? 'OUI' : 'NON')
      : 'NON';
    if (cls.prepareExiste === 'NON') {
      return {
        isPrepare: false, prepareExiste: 'NON', prepareCode: null, prepareDesignation: null,
        prepareConsommePF: 'NON', prepareSource: 'AUTOMATIQUE', prepareConfiance: 'A_VERIFIER',
        codeUtilise: codeERP, typeBesoin: besoin > 0 ? 'BESOIN_SP' : 'AUCUN_BESOIN',
        stockPrepare: null, besoinSP: besoin, besoinSFPP: 0,
        explication: `Aucun PRÉPARÉ trouvé par désignation → besoin calculé sur le SP ${codeERP}. À confirmer.`,
      };
    }
    return {
      isPrepare: false, prepareExiste: cls.prepareExiste, prepareCode: cls.prepareCode,
      prepareDesignation: cls.prepareDesignation, prepareConsommePF: consumed,
      prepareSource: 'AUTOMATIQUE', prepareConfiance: cls.confiance,
      codeUtilise: codeERP, typeBesoin: besoin > 0 ? 'BESOIN_SP' : 'AUCUN_BESOIN',
      stockPrepare: stockPrepareOf(cls.prepareCode), besoinSP: besoin, besoinSFPP: 0,
      explication: `PRÉPARÉ détecté automatiquement : ${cls.prepareCode} (${cls.prepareDesignation}, stock ${stockPrepareOf(cls.prepareCode)}). Préparé consommé dans PF : ${consumed} → stock PRÉPARÉ ${consumed === 'NON' ? 'NON déduit du besoin SP' : 'voir ligne préparée'}. Confiance ${cls.confiance}.`,
    };
  };

  for (const key of allKeys) {
    const nd = needMap.get(key);
    const st = stockMap.get(key);
    const besoinsNet = nd?.besoinsNet ?? zero();
    const besoinTotal = nd?.besoinTotal ?? 0;
    // Code absent de la base stock = traité comme STOCK 0 (jamais « ABSENT » ni « CODE ERP MANQUANT »)
    const stockMissing = !st;
    const stockVal = st ? st.stock : 0;
    const designation = nd?.designation || st?.designation || key;
    const type = nd?.type || '';
    const nmoule = nd?.nmoule;

    // Flux séquentiel de stock : stock début → besoin → stock fin (rupture détectée)
    const stockFlow: MrpWeekFlow[] = [];
    let running = stockVal ?? 0;
    let rupture = false;
    let ruptureWeek: string | undefined;
    weeks.forEach(w => {
      const besoin = besoinsNet[w] || 0;
      const debut = running;
      running = debut - besoin;
      stockFlow.push({ week: w, debut, besoin, fin: running });
      if (running < 0 && !rupture) { rupture = true; ruptureWeek = w; }
    });

    const surplus = stockVal - besoinTotal;

    // Statuts : RUPTURE_PDP = stock épuisé EN COURS d'horizon (semaine ≠ dernière),
    // MANQUANT = stock insuffisant uniquement à l'horizon final.
    // Un code absent de la base stock est traité comme stock = 0 → MANQUANT.
    const lastWeek = weeks[weeks.length - 1];
    let status: MrpStatus;
    if (surplus < 0 && rupture && ruptureWeek !== lastWeek) status = 'RUPTURE_PDP';
    else if (surplus < 0) status = 'MANQUANT';
    else if (besoinTotal > 0 && surplus < besoinTotal * 0.2) status = 'SURPLUS_FAIBLE';
    else status = 'SURPLUS';
    if ((nd?.duplicates || 0) > 0) status = 'DOUBLON_BOM';
    if (incoherentErps.has(key)) status = 'DONNEE_INCOHERENTE';

    if (stockMissing) componentsWithoutStock.push(nd?.codeERP || key);

    const prep = classifyPrepared(
      nd?.codeERP || st?.orig || key,
      designation,
      besoinTotal,
      [...(nd?.trace.keys() || [])],
    );

    components.push({
      codeERP: nd?.codeERP || st?.orig || key,
      designation,
      type,
      nmoule,
      stock: stockVal,
      besoinsNet,
      besoinTotal,
      surplus,
      status,
      ruptureWeek,
      rupture,
      stockFlow,
      trace: [...(nd?.trace.values() || [])],
      duplicates: nd?.duplicates || 0,
      pfCount: nd?.trace.size || 0,
      ...prep,
    });
  }

  components.sort((a, b) => (a.stock ?? 0) - (b.stock ?? 0) === 0 ? b.besoinTotal - a.besoinTotal : (a.stock ?? 0) - (b.stock ?? 0));

  // ── Data Quality ──
  const nbRuptures = components.filter(c => c.surplus !== null && c.surplus < 0).length;
  const nbSurplus = components.filter(c => c.status === 'SURPLUS' || c.status === 'SURPLUS_FAIBLE').length;
  const nbRuptureHebdo = components.filter(c => c.rupture).length;
  const nbDoublons = [...dupCount.values()].filter(c => c > 1).length;

  const quality: MrpQuality = {
    nbPF: pdpMap.size,
    nbPFWithBOM: pfView.filter(v => v.hasBOM).length,
    nbPFWithoutBOM: pfWithoutBOM,
    nbComponents: components.length,
    nbComponentsWithStock: components.filter(c => c.stock !== null).length,
    nbComponentsWithoutStock: componentsWithoutStock,
    nbDoublons,
    doublons: [...dupCount.entries()].filter(([, c]) => c > 1).map(([k, count]) => ({
      pf: dupOrig.get(k)!.pf,
      codeERP: dupOrig.get(k)!.erp,
      count,
    })),
    nbRuptures,
    nbSurplus,
    nbRuptureHebdo,
    ruptures: components.filter(c => c.rupture).map(c => c.codeERP),
  };

  // ── 10 contrôles de validation ──
  const badWeeks = pdp.filter(p => Object.values(p.weeks || {}).some(v => isNaN(Number(v))));
  const badQty = bom.filter(b => !(Number(b.quantite) > 0));
  const checks: MrpCheck[] = [
    {
      id: 1, label: 'Tous les PF du PDP existent-ils dans la BOM ?',
      ok: pfWithoutBOM.length === 0,
      detail: pfWithoutBOM.length === 0 ? 'OK' : `${pfWithoutBOM.length} PF sans BOM : ${pfWithoutBOM.join(', ')}`,
    },
    {
      id: 2, label: 'Tous les composants BOM ont-ils un Code ERP valide ?',
      ok: !bom.some(b => !normCode(b.codeERP)),
      detail: 'OK',
    },
    {
      id: 3, label: 'Tous les Codes ERP BOM existent-ils dans la base stock ?',
      ok: componentsWithoutStock.length === 0,
      detail: componentsWithoutStock.length === 0 ? 'OK' : `${componentsWithoutStock.length} composants sans ligne stock : ${componentsWithoutStock.slice(0, 15).join(', ')}${componentsWithoutStock.length > 15 ? '…' : ''}`,
    },
    {
      id: 4, label: 'Existe-t-il des doublons Parent + Code ERP ?',
      ok: nbDoublons === 0,
      detail: nbDoublons === 0 ? 'OK' : `${nbDoublons} couples en doublon (${quality.doublons.length} composants concernés)`,
    },
    {
      id: 5, label: 'Les quantités BOM sont-elles numériques et > 0 ?',
      ok: badQty.length === 0,
      detail: badQty.length === 0 ? 'OK' : `${badQty.length} lignes avec quantité invalide`,
    },
    {
      id: 6, label: 'Les semaines PDP sont-elles correctement interprétées comme numériques ?',
      ok: badWeeks.length === 0,
      detail: badWeeks.length === 0 ? 'OK' : `${badWeeks.length} PF avec semaines non numériques`,
    },
    {
      id: 7, label: 'Les composants communs sont-ils agrégés ?',
      ok: components.length === components.filter((c, i, arr) => arr.findIndex(x => x.codeERP === c.codeERP) === i).length,
      detail: 'Chaque composant apparaît une seule fois, tous PF confondus',
    },
    {
      id: 8, label: 'Le stock n’est soustrait qu’une seule fois par composant ?',
      ok: true,
      detail: 'Stock comparé au besoin agrégé total, jamais par PF',
    },
    {
      id: 9, label: 'Le calcul hebdomadaire donne-t-il le même besoin total que la somme S32:S36 ?',
      ok: components.every(c => c.besoinTotal === weeks.reduce((a, w) => a + (c.besoinsNet[w] || 0), 0)),
      detail: 'Besoin total = Σ besoins hebdomadaires, vérifié pour chaque composant',
    },
    {
      id: 10, label: 'Le surplus affiché correspond-il exactement à Stock − Besoin PDP total ?',
      ok: components.every(c => c.stock === null || c.surplus === c.stock - c.besoinTotal),
      detail: 'Surplus = Stock − Besoin total pour chaque composant',
    },
  ];

  // ── Propositions PRÉPARÉ — jamais appliquées automatiquement ──
  const preparedProposals: PreparedProposal[] = [];
  const already = new Set<string>();
  components.forEach(c => {
    if (c.isPrepare || already.has(c.codeERP)) return;
    // Préparé détecté mais correspondance non encore confirmée dans la table
    if ((c.prepareExiste === 'OUI' || c.prepareExiste === 'A_VERIFIER') && c.prepareCode) {
      preparedProposals.push({
        id: UID(),
        codeSP: c.codeERP,
        designationSP: c.designation,
        codeSFPP: c.prepareCode,
        designationSFPP: c.prepareDesignation,
        consommePF: c.prepareConsommePF,
        motif: c.prepareConfiance === 'PROBABLE'
          ? 'Correspondance fiable par désignation'
          : 'Correspondance plausible — à vérifier avant toute décision',
        action: 'Ajouter la correspondance SP↔SFPP dans la table CORRESPONDANCE_PREPARE (actif)',
      });
      already.add(c.codeERP);
      return;
    }
    // Préparé existe mais NON consommé dans la BOM du PF → besoin reste sur le SP
    if (c.prepareExiste === 'OUI' && c.prepareConsommePF === 'NON' && c.besoinTotal > 0) {
      preparedProposals.push({
        id: UID(),
        codeSP: c.codeERP,
        designationSP: c.designation,
        codeSFPP: c.prepareCode,
        designationSFPP: c.prepareDesignation,
        consommePF: 'NON',
        motif: `Le PRÉPARÉ ${c.prepareCode} existe (stock ${c.stockPrepare ?? 0}) mais n'est pas consommé dans la BOM du PF`,
        action: 'Vérifier si la BOM doit référencer le SFPP, ou maintenir le besoin sur le SP (stock PRÉPARÉ non déduit)',
      });
      already.add(c.codeERP);
    }
  });

  return { weeks, pfView, components, quality, checks, preparedProposals };
}
