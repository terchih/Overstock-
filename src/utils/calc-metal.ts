// ─────────────────────────────────────────────────────────────────────
// MRP MÉTAL — version simple (entité Métal)
//   Besoin = PDP × BOM (types métal uniquement)
//   Surplus = stock métal dédié − besoin
//   Pas de logique préparé/non préparé, pas de kits.
// ─────────────────────────────────────────────────────────────────────

import type {
  PDPRow, BOMRow, StockRow, BesoinsNet, Entite,
  MetalComponent, MetalResult, MrpStatus, MrpTraceRow,
} from '../types';
import { entiteOfBomType } from '../types';
import { normCode } from './prepare';

export const normSociete = (s: string): string =>
  (s || '').trim().toUpperCase().replace(/\s+/g, ' ');

/** Ne garde que les lignes BOM de l'entité demandée */
export const filterBomByEntite = (bom: BOMRow[], entite: Entite): BOMRow[] =>
  bom.filter(b => entiteOfBomType(b.type) === entite);

export function computeMetal(
  pdp: PDPRow[],
  bomMetal: BOMRow[],
  stockMetal: StockRow[],
): MetalResult {
  // ── Semaines du PDP, triées chronologiquement ──
  const weeks = [...new Set(pdp.flatMap(p => Object.keys(p.weeks || {})))]
    .sort((a, b) => (parseInt(a.replace(/\D/g, ''), 10) || 0) - (parseInt(b.replace(/\D/g, ''), 10) || 0));
  const zero = (): BesoinsNet => Object.fromEntries(weeks.map(w => [w, 0]));

  // ── PDP agrégé par produit fini ──
  const pdpMap = new Map<string, BesoinsNet>();
  pdp.forEach(p => {
    const key = normCode(p.produitFini);
    if (!key) return;
    const ex = pdpMap.get(key) || zero();
    weeks.forEach(w => { ex[w] = (ex[w] || 0) + (Number(p.weeks?.[w]) || 0); });
    pdpMap.set(key, ex);
  });

  // ── BOM métal groupée par parent ──
  const bomByParent = new Map<string, BOMRow[]>();
  bomMetal.forEach(b => {
    const key = normCode(b.parentPF);
    if (!key) return;
    const arr = bomByParent.get(key) || [];
    arr.push(b);
    bomByParent.set(key, arr);
  });

  // ── Stock métal (0 possible mais distinct d'« absent ») ──
  const stockMap = new Map<string, { stock: number; designation: string; orig: string }>();
  stockMetal.forEach(s => {
    const key = normCode(s.codeERP);
    if (!key) return;
    const ex = stockMap.get(key) || { stock: 0, designation: '', orig: s.codeERP };
    ex.stock += Number(s.stock) || 0;
    if (!ex.designation && s.designation) ex.designation = s.designation;
    stockMap.set(key, ex);
  });

  // ── Accumulation des besoins ──
  type NeedAcc = {
    codeERP: string; designation: string; type: string; nmoule?: string;
    besoinsNet: BesoinsNet; besoinTotal: number; trace: Map<string, MrpTraceRow>;
  };
  const needMap = new Map<string, NeedAcc>();

  const addLeaf = (
    codeERP: string, pfOrig: string, desig: string, type: string,
    nmoule: string | undefined, perWeek: BesoinsNet, qty: number,
  ) => {
    const key = normCode(codeERP);
    if (!key) return;
    let acc = needMap.get(key);
    if (!acc) {
      acc = { codeERP, designation: desig, type, nmoule, besoinsNet: zero(), besoinTotal: 0, trace: new Map() };
      needMap.set(key, acc);
    }
    const total = weeks.reduce((a, w) => a + (perWeek[w] || 0), 0);
    weeks.forEach(w => { acc!.besoinsNet[w] = (acc!.besoinsNet[w] || 0) + (perWeek[w] || 0); });
    acc.besoinTotal += total;

    const exT = acc.trace.get(pfOrig);
    if (exT) {
      weeks.forEach(w => { exT.besoinsNet[w] = (exT.besoinsNet[w] || 0) + (perWeek[w] || 0); });
      exT.besoinTotal += total;
      exT.quantite += qty;
    } else {
      acc.trace.set(pfOrig, {
        pf: pfOrig, designationPF: pfOrig, quantite: qty,
        besoinsNet: { ...perWeek }, besoinTotal: total,
      });
    }
  };

  // ── Explosion : un composant métal qui est lui-même parent = sous-ensemble ──
  const explode = (pfOrig: string, rows: BOMRow[], parentNeed: BesoinsNet, qtyMult: number, path: Set<string>) => {
    for (const row of rows) {
      const childKey = normCode(row.codeERP);
      const qty = Number(row.quantite) || 0;
      if (!childKey || qty <= 0 || path.has(childKey)) continue;

      const childNeed = zero();
      weeks.forEach(w => { childNeed[w] = (parentNeed[w] || 0) * qty * qtyMult; });

      if (bomByParent.has(childKey)) {
        const nextPath = new Set(path);
        nextPath.add(childKey);
        explode(pfOrig, bomByParent.get(childKey)!, parentNeed, qtyMult * qty, nextPath);
      } else {
        addLeaf(row.codeERP, pfOrig, row.designation || '', row.type || '', row.nmoule, childNeed, qty);
      }
    }
  };

  for (const [pfKey, need] of pdpMap) {
    const rows = bomByParent.get(pfKey);
    if (!rows || rows.length === 0) continue;
    const total = weeks.reduce((a, w) => a + (need[w] || 0), 0);
    if (total <= 0) continue;
    explode(pfKey, rows, need, 1, new Set([pfKey]));
  }

  // ── Composants : besoins + références stock (même sans besoin) ──
  const allKeys = new Set<string>([...needMap.keys(), ...stockMap.keys()]);
  const components: MetalComponent[] = [];
  const lastWeek = weeks[weeks.length - 1];

  for (const key of allKeys) {
    const nd = needMap.get(key);
    const st = stockMap.get(key);
    const besoinsNet = nd?.besoinsNet ?? zero();
    const besoinTotal = nd?.besoinTotal ?? 0;
    const stockVal = st ? st.stock : null;
    const designation = nd?.designation || st?.designation || key;

    // Flux séquentiel : rupture si le stock passe négatif avant la dernière semaine
    let running = stockVal ?? 0;
    let rupture = false;
    let ruptureWeek: string | undefined;
    weeks.forEach(w => {
      running -= besoinsNet[w] || 0;
      if (running < 0 && !rupture) { rupture = true; ruptureWeek = w; }
    });

    const surplus = stockVal === null ? null : stockVal - besoinTotal;

    let status: MrpStatus;
    if (stockVal === null) status = 'CODE_ERP_MANQUANT';
    else if (surplus !== null && surplus < 0 && rupture && ruptureWeek !== lastWeek) status = 'RUPTURE_PDP';
    else if (surplus !== null && surplus < 0) status = 'MANQUANT';
    else if (surplus !== null && besoinTotal > 0 && surplus < besoinTotal * 0.2) status = 'SURPLUS_FAIBLE';
    else status = 'SURPLUS';

    components.push({
      codeERP: nd?.codeERP || st?.orig || key,
      designation,
      type: nd?.type || '',
      nmoule: nd?.nmoule,
      stock: stockVal,
      besoinsNet,
      besoinTotal,
      surplus,
      status,
      rupture,
      ruptureWeek,
      trace: [...(nd?.trace.values() || [])],
      pfCount: nd?.trace.size || 0,
    });
  }

  components.sort((a, b) =>
    (a.stock ?? 0) === (b.stock ?? 0) ? b.besoinTotal - a.besoinTotal : (a.stock ?? 0) - (b.stock ?? 0));

  return {
    weeks,
    components,
    quality: {
      nbComponents: components.length,
      nbWithStock: components.filter(c => c.stock !== null).length,
      nbWithoutStock: components.filter(c => c.stock === null).map(c => c.codeERP),
      nbRuptures: components.filter(c => c.surplus !== null && c.surplus < 0).length,
      nbSurplus: components.filter(c => c.surplus !== null && c.surplus > 0).length,
      nbRuptureHebdo: components.filter(c => c.rupture).length,
    },
  };
}
