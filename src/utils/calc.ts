// ─────────────────────────────────────────────────────────────────────
// Logique métier MRP
//   - computeSimpleNeeds : calcule les besoins par composant (Besoin SF)
//   - computeSurplus     : calcule stock - besoin total = surplus
//   - computeKits        : kits par produit basé sur stock réel
//                          Besoin PDP = recherche dans PDP (0 si absent)
// ─────────────────────────────────────────────────────────────────────

import type {
  PDPRow, BOMRow, StockRow,
  SurplusRow, KitRow, KitComponent, BesoinsNet,
} from '../types';

// ─────────────────────────────────────────────────────────────────────
// 1) BESOINS SIMPLES — uniquement selon la BOM
//    Besoin = PDP × quantité BOM, agrégé par code ERP
// ─────────────────────────────────────────────────────────────────────

export function computeSimpleNeeds(pdp: PDPRow[], bom: BOMRow[]) {
  // Semaines présentes dans le PDP (dynamique) — S23, S40, ...
  const allWeeks = new Set<string>();
  pdp.forEach(p => Object.keys(p.weeks || {}).forEach(w => allWeeks.add(w)));
  const weeks = [...allWeeks];
  const zero = (): BesoinsNet => Object.fromEntries(weeks.map(w => [w, 0]));
  const sum = (a: BesoinsNet, b: BesoinsNet): BesoinsNet => {
    weeks.forEach(w => { a[w] = (a[w] || 0) + (b[w] || 0); });
    return a;
  };

  const pdpMap = new Map<string, BesoinsNet>();
  pdp.forEach(p => {
    const ex = pdpMap.get(p.produitFini) || zero();
    pdpMap.set(p.produitFini, sum(ex, p.weeks || {}));
  });

  type NeedEntry = { codeERP: string; codePFSet: Set<string>; designation: string; besoinsNet: BesoinsNet; besoinTotal: number; };
  const needMap = new Map<string, NeedEntry>();

  const addNeed = (erp: string, pf: string, desig: string, perWeek: BesoinsNet, total: number) => {
    const ex = needMap.get(erp);
    if (ex) {
      ex.codePFSet.add(pf);
      ex.besoinsNet = sum(ex.besoinsNet, perWeek);
      ex.besoinTotal += total;
    } else {
      needMap.set(erp, {
        codeERP: erp, codePFSet: new Set([pf]), designation: desig,
        besoinsNet: perWeek, besoinTotal: total,
      });
    }
  };

  // Besoin = PDP × BOM, agrégé par code ERP (uniquement la BOM, sans correspondance)
  bom.forEach(b => {
    const pfNeed = pdpMap.get(b.parentPF);
    if (!pfNeed) return;
    const perWeek = zero();
    let total = 0;
    weeks.forEach(w => {
      perWeek[w] = (pfNeed[w] || 0) * b.quantite;
      total += perWeek[w];
    });
    addNeed(b.codeERP, b.parentPF, b.designation || '', perWeek, total);
  });

  return Array.from(needMap.values()).map(n => ({
    codeERP: n.codeERP, codePF: Array.from(n.codePFSet).join(', '), designation: n.designation,
    besoinsNet: n.besoinsNet, besoinTotal: n.besoinTotal,
  }));
}

// ─────────────────────────────────────────────────────────────────────
// 2) SURPLUS
// ─────────────────────────────────────────────────────────────────────

export const computeSurplus = (
  pdp: PDPRow[], bom: BOMRow[], stock: StockRow[]
): SurplusRow[] => {
  const needs = computeSimpleNeeds(pdp, bom);
  const needMap = new Map(needs.map(n => [n.codeERP, n]));
  const stockMap = new Map<string, { designation: string; stock: number }>();
  
  stock.forEach(s => {
    const ex = stockMap.get(s.codeERP) || { designation: s.designation || '', stock: 0 };
    ex.stock += s.stock;
    if (!ex.designation && s.designation) ex.designation = s.designation;
    stockMap.set(s.codeERP, ex);
  });

  const allErps = new Set<string>([...Array.from(stockMap.keys()), ...needs.map(n => n.codeERP)]);

  return Array.from(allErps).map(erp => {
    const st = stockMap.get(erp);
    const nd = needMap.get(erp);
    const currentStock = st?.stock ?? 0;
    const besoinTotal = nd?.besoinTotal ?? 0;
    const codePF = nd?.codePF || '-';

    return {
      id: erp, codeERP: erp, codePF, designation: nd?.designation || st?.designation || '',
      stock: currentStock, besoinsNet: nd?.besoinsNet ?? {},
      besoinTotal, surplusStock: currentStock - besoinTotal,
    };
  });
};


// ─────────────────────────────────────────────────────────────────────
// 4) KITS — Allocation ABC
//    Kits du produit = MIN(stockDisponible / qté) = composant limitant
//    Composants partagés (même code ERP) → priorité au PF de classe supérieure
//    (A avant B avant C). Le stock restant d'un produit passe aux classes
//    inférieures.
//    Statut COMPLET = TOUS les composants ont un surplus ≥ 0
//    À ajouter = manque pour atteindre la demande PDP
// ─────────────────────────────────────────────────────────────────────

const calculatePDPTotal = (produitFini: string, pdp: PDPRow[]): number => {
  return pdp.filter(p => p.produitFini === produitFini)
    .reduce((sum, p) => sum + Object.values(p.weeks || {}).reduce((a, v) => a + (Number(v) || 0), 0), 0);
};

const CLASS_RANK: Record<string, number> = { A: 0, B: 1, C: 2 };

export const computeKits = (
  pdp: PDPRow[], bom: BOMRow[], stock: StockRow[],
  classeOverrides?: Record<string, string>,
): KitRow[] => {

  // Stock total par composant (servi aux PF dans l'ordre A → B → C)
  const availableStock = new Map<string, number>();
  stock.forEach(s => availableStock.set(s.codeERP, (availableStock.get(s.codeERP) ?? 0) + s.stock));

  const parentSet = new Set<string>();
  bom.forEach(b => { if (b.parentPF) parentSet.add(b.parentPF); });

  const products = Array.from(parentSet).map(produitFini => {
    const firstPdp = pdp.find(p => p.produitFini === produitFini);
    const classe = classeOverrides?.[produitFini] || firstPdp?.classe || 'C';
    return {
      produitFini,
      classe,
      pdpTotal: calculatePDPTotal(produitFini, pdp),
    };
  });

  // Allocation : classes supérieures d'abord (A → B → C)
  products.sort((a, b) => (CLASS_RANK[a.classe] ?? 3) - (CLASS_RANK[b.classe] ?? 3));

  const results: KitRow[] = [];

  products.forEach(p => {
    const firstPdp = pdp.find(pf => pf.produitFini === p.produitFini);
    const kitBom = bom.filter(b => b.parentPF === p.produitFini);

    if (kitBom.length === 0) {
      results.push({
        id: p.produitFini,
        atelier: firstPdp?.atelier ?? '', chaine: firstPdp?.chaine ?? '', marque: firstPdp?.marque ?? '',
        produitFini: p.produitFini, classe: p.classe, maxKits: 0, status: 'BOM MANQUANTE',
        composantLimitant: '-', components: [],
      });
      return;
    }

    const components: KitComponent[] = kitBom.map(b => {
      const stockDisponible = availableStock.get(b.codeERP) ?? 0;
      const kitsPossibles = b.quantite > 0 ? Math.floor(stockDisponible / b.quantite) : 0;
      const besoinPDP = p.pdpTotal * b.quantite;
      const surplus = stockDisponible - besoinPDP;

      return {
        codeERP: b.codeERP,
        designation: b.designation || '',
        quantite: b.quantite,
        stock: stockDisponible,
        stockTotal: stockDisponible,
        stockDisponible,
        stockAlloue: 0,
        stockRestant: 0,
        besoinPDP,
        surplus,
        kitsPossibles,
        manquant: 0,
        estLimitant: false,
      };
    });

    let maxKits = Infinity;
    let limitantCode = '-';
    components.forEach(c => {
      if (c.kitsPossibles < maxKits) {
        maxKits = c.kitsPossibles;
        limitantCode = c.codeERP;
      }
    });
    maxKits = maxKits === Infinity ? 0 : Math.max(0, maxKits);

    components.forEach(c => {
      c.estLimitant = c.codeERP === limitantCode;
      c.manquant = Math.max(0, (p.pdpTotal - c.kitsPossibles) * c.quantite);
    });

    // COMPLET uniquement si TOUS les composants ont du stock disponible (> 0)
    const allComplete = components.every(c => (c.stockDisponible ?? 0) > 0);
    const status: KitRow['status'] = allComplete ? 'COMPLET' : 'MANQUE';

    // Consommation : le produit prend ce qu'il faut pour son plan (ou ce qu'il peut)
    const consumed = Math.min(maxKits, p.pdpTotal);
    components.forEach(c => {
      availableStock.set(c.codeERP, (availableStock.get(c.codeERP) ?? 0) - consumed * c.quantite);
    });

    results.push({
      id: p.produitFini,
      atelier: firstPdp?.atelier ?? '', chaine: firstPdp?.chaine ?? '', marque: firstPdp?.marque ?? '',
      produitFini: p.produitFini, classe: p.classe, maxKits, status,
      composantLimitant: limitantCode, components,
    });
  });

  return results.sort((a, b) =>
    (CLASS_RANK[a.classe ?? 'C'] ?? 3) - (CLASS_RANK[b.classe ?? 'C'] ?? 3) || b.maxKits - a.maxKits
  );
};
