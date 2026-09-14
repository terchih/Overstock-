// ─────────────────────────────────────────────────────────────────────
// Correspondance SP (non préparé) ↔ SFPP (préparé)
//   - La correspondance repose sur la DÉSIGNATION (famille + variantes),
//     jamais uniquement sur les préfixes SP/SFPP ni sur un mot identique.
//   - Le système PROPOSE des candidats et laisse l'utilisateur confirmer.
// ─────────────────────────────────────────────────────────────────────

import type { BOMRow, StockRow, CorrespondanceRow, PrepareExists, PrepareSource, PrepareConfiance } from '../types';

export const normCode = (code: string): string => (code || '').trim().toUpperCase();

// Préfixe préparé = SFPP (SFPP016, SFPPM001, SFPPLEON001, SFPP074-168 …)
export const isPrepareCode = (code: string): boolean => /^SFPP/i.test(String(code || '').trim());

// Marqueur « Préparé » dans la désignation (indépendant du préfixe du code)
export const isPrepareDesignation = (desig: string): boolean =>
  /PREPAR|PRÉPAR/i.test(String(desig || ''));

export const stripAccents = (s: string): string =>
  (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();

// Mots sans valeur discriminante : marqueurs « préparé », articles français,
// sigles génériques. Les variantes K/C, D/L, BMS, EVO, OPT … restent SIGNIFICATIVES.
const STOP = new Set([
  'PREPARE', 'PREPAREE', 'PREPARES', 'PREPARER', 'PREPARED',
  'PRÉPARÉ', 'PRÉPARÉE', 'PRÉPARÉS', 'PRÉPARER',
  'DE', 'DU', 'DES', 'LA', 'LE', 'LES', 'UN', 'UNE', 'ET', 'A', 'L', 'LO', 'EL',
]);

// Synonymes métier : SA = Simple Allumage, DA = Double Allumage
const SYN: Record<string, string[]> = {
  SA: ['SIMPLE', 'ALLUMAGE'],
  DA: ['DOUBLE', 'ALLUMAGE'],
};

export function tokensOf(desig: string): string[] {
  const n = stripAccents(desig).replace(/[^A-Z0-9]+/g, ' ').trim();
  const raw = n.split(/\s+/).filter(Boolean);
  const out: string[] = [];
  for (const t of raw) {
    if (STOP.has(t)) continue;
    if (SYN[t]) { out.push(...SYN[t]); continue; }
    out.push(t);
  }
  return out;
}

// Distance de Levenshtein (tolérance aux fautes de frappe : CULBUTEUR / CULBITEUR)
function lev(a: string, b: string): number {
  const m = a.length, n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = new Array<number>(n + 1);
  let curr = new Array<number>(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    [prev, curr] = [curr, prev];
  }
  return prev[n];
}

const tokenEquals = (a: string, b: string): boolean => {
  if (a === b) return true;
  if (a.length >= 5 && b.length >= 5) return lev(a, b) <= 1;
  return false;
};

/** Score de similarité Jaccard entre deux désignations (tokens avec tolérance typo) */
export function scorePair(spDesig: string, sfDesig: string): number {
  const a = tokensOf(spDesig);
  const b = tokensOf(sfDesig);
  if (!a.length || !b.length) return 0;
  let shared = 0;
  for (const t of b) if (a.some(x => tokenEquals(x, t))) shared++;
  const union = new Set<string>();
  a.forEach(t => union.add(t));
  b.forEach(t => union.add(t));
  return shared / union.size;
}

export interface PrepareCandidate {
  code: string;
  designation: string;
  score: number;
}

/** Pool de composants PRÉPARÉS connus : stock + BOM + table de correspondance (code SFPP) */
export function buildPreparedPool(
  stock: StockRow[],
  bom: BOMRow[],
  correspondance: CorrespondanceRow[],
): { code: string; designation: string }[] {
  const map = new Map<string, string>();
  const add = (code: string, desig: string) => {
    const k = normCode(code);
    if (!k || !isPrepareCode(k)) return; // uniquement les PRÉPARÉs (SFPP)
    const ex = map.get(k);
    if (!ex || !ex.trim() && desig.trim()) map.set(k, desig.trim() || k);
  };
  stock.forEach(s => add(s.codeERP, s.designation));
  bom.forEach(b => add(b.codeERP, b.designation));
  correspondance.forEach(c => add(c.codeSFPP, c.designationSFPP));
  return [...map.entries()].map(([code, designation]) => ({ code, designation }));
}

/**
 * Candidats SFPP pour un composant SP, triés par score.
 * On ne garde que les candidats avec un vrai recouvrement de famille/variantes (≥ 0.45).
 */
export function findCandidates(
  spDesig: string,
  preparedPool: { code: string; designation: string }[],
): PrepareCandidate[] {
  return preparedPool
    .map(p => ({ code: p.code, designation: p.designation, score: scorePair(spDesig, p.designation) }))
    .filter(c => c.score >= 0.45)
    .sort((a, b) => b.score - a.score);
}

/**
 * Décide si un PRÉPARÉ existe pour le composant et sa confiance.
 * OUI   → candidat très fort (score ≥ 0.8, écart net avec le 2e)
 * À VÉRIFIER → candidat plausible mais ambigu
 * NON   → aucun candidat fiable
 */
export function classifyExists(cands: PrepareCandidate[]): {
  prepareExiste: PrepareExists;
  prepareCode: string | null;
  prepareDesignation: string | null;
  confiance: 'CERTAIN' | 'PROBABLE' | 'A_VERIFIER';
} {
  const best = cands[0];
  if (!best) return { prepareExiste: 'NON', prepareCode: null, prepareDesignation: null, confiance: 'A_VERIFIER' };
  if (best.score >= 0.8 && (!cands[1] || best.score - cands[1].score >= 0.15)) {
    return { prepareExiste: 'OUI', prepareCode: best.code, prepareDesignation: best.designation, confiance: 'PROBABLE' };
  }
  return {
    prepareExiste: best.score >= 0.6 ? 'OUI' : 'A_VERIFIER',
    prepareCode: best.code,
    prepareDesignation: best.designation,
    confiance: 'A_VERIFIER',
  };
}

// ─────────────────────────────────────────────────────────────────────
// Migration de l'ancienne table « correspondance » (PF → composants)
// vers CORRESPONDANCE_PREPARE (SP ↔ SFPP).
// Seules les lignes au code SFPP sont reprises : chaque ligne devient une
// correspondance PRÉPARÉ par PF, le code SP restant à compléter/confirmer.
// ─────────────────────────────────────────────────────────────────────

interface LegacyCorrespondanceRow {
  codePF?: string;
  codeERP?: string;
  designation?: string;
  quantite?: number;
}

export function buildCorrespondanceSeed(legacy: unknown[]): CorrespondanceRow[] {
  return (legacy as LegacyCorrespondanceRow[])
    .filter(r => r && isPrepareCode(String(r.codeERP || '')))
    .map(r => ({
      id: Math.random().toString(36).slice(2, 9),
      codePF: String(r.codePF || ''),
      codeSP: '',
      designationSP: '',
      codeSFPP: String(r.codeERP || ''),
      designationSFPP: String(r.designation || ''),
      quantite: Number(r.quantite) || 1,
      prepareExiste: 'OUI' as PrepareExists,
      consommeDansPF: 'A_VERIFIER' as PrepareExists,
      source: 'MANUEL' as PrepareSource,
      confiance: 'CERTAIN' as PrepareConfiance,
      commentaire: 'Migré depuis la table correspondance d\'origine',
      actif: true,
    }));
}
