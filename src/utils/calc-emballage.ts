// ─────────────────────────────────────────────────────────────────────
// EMBALLAGE — réapprovisionnement par société
//   Reprise structurée de la méthode Excel « niveau cible » :
//     Consommation 2 mois = Conso mensuelle × Cible (2 mois par défaut)
//     Couverture          = Stock actuel / Conso mensuelle
//     Couverture + cmde   = (Stock actuel + À recevoir) / Conso mensuelle
//     Qté à commander     = (Conso mensuelle × Cible mois) − (Stock + À recevoir)
//     Qté finale          = arrondi au conditionnement de max(écart, MOQ)
//     État                = Qté > 0 ? LANCER COMMANDE : STOCK NORMAL
//   Les « articles à recevoir » ne doivent contenir que des commandes
//   confirmées : c'est ce qui évite le double réapprovisionnement.
// ─────────────────────────────────────────────────────────────────────

import type { EmballageRow, EmballageComputed, EmballageEtat } from '../types';
import { normCode } from './prepare';
import { normSociete } from './calc-metal';

export const CIBLE_MOIS_DEFAUT = 2;

const num = (v: unknown, def = 0): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : def;
};

/** Arrondit une quantité au multiple de conditionnement (multiple ≥ 1) */
export const arrondiMultiple = (qte: number, multiple: number): number => {
  const m = Math.max(1, Math.floor(num(multiple, 1)));
  if (m === 1) return Math.ceil(qte);
  return Math.ceil(qte / m) * m;
};

export const computeEmballage = (rows: EmballageRow[]): EmballageComputed[] =>
  rows.map(r => {
    const conso = num(r.consoMensuelle);
    const stock = num(r.stockActuel);
    const aRecevoir = Math.max(0, num(r.aRecevoir));
    const cibleMois = num(r.cibleMois, CIBLE_MOIS_DEFAUT) || CIBLE_MOIS_DEFAUT;
    const moq = Math.max(0, num(r.moq));
    const multiple = Math.max(1, Math.floor(num(r.multiple, 1)));

    const conso2Mois = conso * cibleMois;
    const couverture = conso > 0 ? stock / conso : null;
    const couvPlusCmd = conso > 0 ? (stock + aRecevoir) / conso : null;

    // Position de stock = disponible + commandes confirmées
    const qteCommander = Math.max(0, (conso * cibleMois) - (stock + aRecevoir));
    // Le plafond MOQ est appliqué AVANT l'arrondi, sinon la quantité finale
    // peut être exactement le MOQ et ne plus être un multiple du conditionnement
    // (ex. MOQ 25, conditionnement 6 → 25 au lieu de 30).
    const qteFinale = qteCommander > 0 ? arrondiMultiple(Math.max(qteCommander, moq), multiple) : 0;

    let etat: EmballageEtat;
    if (conso <= 0) etat = 'SANS_CONSO';
    else if (qteCommander > 0) etat = 'LANCER_COMMANDE';
    else etat = 'STOCK_NORMAL';

    return {
      ...r,
      conso2Mois,
      couverture,
      couvPlusCmd,
      qteCommander,
      qteFinale,
      etat,
    };
  });

/** Liste des sociétés présentes, triées */
export const societesOf = (rows: EmballageComputed[]): string[] =>
  [...new Set(rows.map(r => r.societe).filter(Boolean))].sort((a, b) =>
    normSociete(a).localeCompare(normSociete(b)));

export interface EmballageKPIs {
  nbRefs: number;
  totalConsoMensuelle: number;
  totalStock: number;
  totalARecevoir: number;
  totalQteCommander: number;
  nbCommande: number;
  nbNormal: number;
  nbSansConso: number;
  couvertureGlobale: number | null;
}

export const kpisEmballage = (rows: EmballageComputed[]): EmballageKPIs => {
  const totalConso = rows.reduce((a, r) => a + r.consoMensuelle, 0);
  const totalStock = rows.reduce((a, r) => a + r.stockActuel, 0);
  const totalRec = rows.reduce((a, r) => a + r.aRecevoir, 0);
  return {
    nbRefs: rows.length,
    totalConsoMensuelle: totalConso,
    totalStock,
    totalARecevoir: totalRec,
    totalQteCommander: rows.reduce((a, r) => a + r.qteFinale, 0),
    nbCommande: rows.filter(r => r.etat === 'LANCER_COMMANDE').length,
    nbNormal: rows.filter(r => r.etat === 'STOCK_NORMAL').length,
    nbSansConso: rows.filter(r => r.etat === 'SANS_CONSO').length,
    couvertureGlobale: totalConso > 0 ? (totalStock + totalRec) / totalConso : null,
  };
};

/** Clé d'identité d'une ligne d'emballage (société + référence) */
export const emballageKey = (r: EmballageRow): string =>
  [normSociete(r.societe), normCode(r.reference)].join('|');
