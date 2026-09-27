// Parsing CSV avec auto-détection du séparateur
import { detectSep, parseNum, uid, weekLabel } from './fmt';
import type {
  PDPRow, BOMRow, BOMType, StockRow, SharedKey, CorrespondanceRow, EmballageRow,
} from '../types';
import type { PrepareExists, PrepareSource, PrepareConfiance } from '../types';
import { CIBLE_MOIS_DEFAUT } from './calc-emballage';

export const IMPORT_LABELS: Record<SharedKey, string> = {
  pdp: 'PDP',
  bom: 'BOM',
  stock: 'Stock Plastique',
  stockTeinture: 'Stock Teinture',
  stockMetal: 'Stock Métal',
  emballage: 'Emballage',
  correspondancePrepare: 'Correspondance Préparé',
};

export const IMPORT_HEADERS: Record<SharedKey, string[]> = {
  pdp: ['Atelier','Chaine','Marque','Produit-fini','Classe','S23','S24','S25','S26','S27'],
  bom: ['Code P-F','Code ERP','Désignation','Quantité','N-moule','Type'],
  stock: ['Code ERP','Désignation','Stock d\'aujourd\'hui'],
  stockTeinture: ['Code ERP','Désignation','Stock'],
  stockMetal: ['Code ERP','Désignation','Stock'],
  emballage: [
    'Société','Référence interne','Désignation','Consommation mensuelle',
    'Consommation 2 mois','Stock actuel','Articles à recevoir','Cible (mois)','MOQ','Conditionnement',
  ],
  correspondancePrepare: ['Code PF','Code SFPP','Désignation SFPP','Code SP','Désignation SP','Quantité'],
};

export const parsePDPCsv = (text: string): PDPRow[] => {
  const lines = text.trim().split(/\r?\n/).filter(Boolean);
  if (lines.length < 2) return [];
  const sep = detectSep(lines[0]);
  const header = lines[0].split(sep).map(x => x.trim().replace(/^"|"$/g, ''));

  // Colonnes de semaines détectées dans l'en-tête ("S23", "Semaine 23", "23", ...)
  const isWeekHeader = (h: string) => /^s?\d{1,3}$/i.test(h) || /^semaine\s*s?\d{1,3}$/i.test(h);
  const weekCols: { label: string; idx: number }[] = header
    .map((h, i) => ({ label: weekLabel(h), idx: i }))
    .filter(w => isWeekHeader(header[w.idx]));

  const classeIdx = header.findIndex(h => h.toLowerCase() === 'classe');
  const rows: PDPRow[] = [];
  for (let i = 1; i < lines.length; i++) {
    const c = lines[i].split(sep).map(x => x.trim().replace(/^"|"$/g, ''));
    if (c.length < 5) continue;
    if (!c[3] && !c[0] && !c[1]) continue;

    let classe: string | undefined;
    if (classeIdx >= 0) {
      const v = (c[classeIdx] || '').toUpperCase();
      if (/^[ABC]$/.test(v)) classe = v;
    } else if (/^[ABC]$/.test((c[4] || '').toUpperCase())) {
      classe = (c[4] || '').toUpperCase();
    }

    const weeks: Record<string, number> = {};
    if (weekCols.length > 0) {
      weekCols.forEach(w => { weeks[w.label] = parseNum(c[w.idx]); });
    } else {
      // Repli : fichier sans en-tête de semaines → positions S23..S27
      ['S23', 'S24', 'S25', 'S26', 'S27'].forEach((label, j) => {
        weeks[label] = parseNum(c[4 + j]);
      });
    }

    rows.push({
      id: uid(),
      atelier: c[0] || '',
      chaine: c[1] || '',
      marque: c[2] || '',
      produitFini: c[3] || '',
      ...(classe && { classe }),
      weeks,
    });
  }
  return rows;
};

export const parseBOMCsv = (text: string): BOMRow[] => {
  const lines = text.trim().split(/\r?\n/).filter(Boolean);
  if (lines.length < 2) return [];
  const sep = detectSep(lines[0]);
  const mapType = (raw: string | undefined): BOMType => {
    const s = (raw || '').trim().toLowerCase();
    if (!s) return 'MATIERE';
    if (s === 'fini' || s === 'finis') return 'FINI';
    if (s.includes('semi')) return 'SEMI';
    if (s.includes('metal') || s.includes('métal')) {
      if (s.includes('prepar')) return 'METAL_PREPARE';
      if (s.includes('metalise') || s.includes('métalise')) return 'METALISE';
      return 'METALE';
    }
    if (s.includes('importe') || s.includes('import')) return 'PLASTIQUE_IMPORTE';
    if (s.includes('fabri') || s.includes('fabrique')) return 'PLASTIQUE_FABRIQUE';
    if (s.includes('plasti')) return 'PLASTIQUE';
    return 'MATIERE';
  };

  return lines.slice(1).map(line => {
    const c = line.split(sep).map(x => x.trim().replace(/^"|"$/g, ''));
    // Support both formats: with or without N-moule column
    let nmoule: string | undefined;
    let rawType: string | undefined;
    if (c.length >= 6) {
      nmoule = c[4] || '';
      rawType = c[5];
    } else {
      // If only 5 columns, assume last column is Type
      rawType = c[4];
    }
    return {
      id: uid(),
      parentPF: c[0] || '',
      codeERP: c[1] || '',
      designation: c[2] || '',
      quantite: parseNum(c[3]) || 1,
      ...(nmoule && { nmoule }),
      type: mapType(rawType),
    };
  }).filter(r => r.parentPF && r.codeERP);
};

export const parseStockCsv = (text: string): StockRow[] => {
  const lines = text.trim().split(/\r?\n/).filter(Boolean);
  if (lines.length < 2) return [];
  const sep = detectSep(lines[0]);
  return lines.slice(1).map(line => {
    const c = line.split(sep).map(x => x.trim().replace(/^"|"$/g, ''));
    return { id: uid(), codeERP: c[0] || '', designation: c[1] || '', stock: parseNum(c[2]) };
  }).filter(r => r.codeERP);
};

// ─────────────────────────────────────────────────────────────────────
// EMBALLAGE — lecture tolérante des en-têtes (fichiers Excel réels)
// Les colonnes calculées (conso 2 mois, couverture, quantité à commander)
// sont ignorées à l'import : elles sont RECALCULÉES par l'application.
// ─────────────────────────────────────────────────────────────────────
const normHeader = (h: string): string =>
  (h || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();

const EMBALLAGE_ALIASES: Record<string, string[]> = {
  societe: ['SOCIETE', 'SITE', 'ENTITE', 'FILIALE'],
  reference: ['REFERENCE INTERNE', 'REFERENCE', 'REF', 'CODE', 'CODE ARTICLE', 'ARTICLE'],
  designation: ['DESIGNATION', 'LIBELLE', 'INTITULE'],
  consoMensuelle: ['CONSOMMATION MENSUELLE', 'CONSO MENSUELLE', 'CONSOMMATION MENSUEL', 'CONSO', 'CONSOMMATION'],
  stockActuel: ['STOCK ACTUEL', 'STOCK DISPONIBLE', 'STOCK'],
  aRecevoir: [
    'ARTICLES A RECEVOIR', 'ARTICLES A RECOIR', 'A RECEVOIR', 'A RECEVIR',
    'QUANTITE A RECEVOIR', 'EN COMMANDE', 'BON DE COMMANDE', 'COMMANDES EN COURS',
  ],
  cibleMois: ['CIBLE MOIS', 'CIBLE', 'COUVERTURE CIBLE', 'STOCK CIBLE MOIS', 'HORIZON MOIS'],
  moq: ['MOQ', 'QUANTITE MINIMALE', 'QTE MIN', 'MINIMUM', 'MIN COMMANDE'],
  multiple: ['CONDITIONNEMENT', 'MULTIPLE', 'COLISAGE', 'QTE PAR COLIS', 'EMBALLAGE UNITAIRE'],
};

const EMBALLAGE_CALC_COLS = [
  'CONSOMMATION 2 MOIS', 'CONSO 2 MOIS', 'COUVERTURE DE STOCK', 'COUVERTURE',
  'COUVERTURE DE STOCK COMMANDE', 'QUANTITE A COMMANDER', 'ETAT DE STOCK',
];

export const parseEmballageCsv = (text: string): EmballageRow[] => {
  const lines = text
    .replace(/\r/g, '')
    .split('\n')
    .filter(l => l.trim().length > 0);
  if (lines.length < 2) return [];

  const sep = detectSep(lines[0]);
  const header = lines[0].split(sep).map(x => x.trim().replace(/^"|"$/g, ''));
  const normHead = header.map(normHeader);

  // Index de colonne par champ métier
  const colIndex: Partial<Record<keyof typeof EMBALLAGE_ALIASES, number>> = {};
  (Object.keys(EMBALLAGE_ALIASES) as (keyof typeof EMBALLAGE_ALIASES)[]).forEach(field => {
    const idx = normHead.findIndex(h =>
      EMBALLAGE_ALIASES[field].some(a => h === a || h.startsWith(a + ' ')));
    if (idx >= 0) colIndex[field] = idx;
  });

  // Aucune colonne reconnue → lecture positionnelle selon IMPORT_HEADERS.emballage :
  // 0 Société · 1 Réf. interne · 2 Désignation · 3 Conso mensuelle
  // 4 Conso 2 mois (calculée) · 5 Stock actuel · 6 À recevoir
  // 7 Cible (mois) · 8 MOQ · 9 Conditionnement
  const useHeader = Object.keys(colIndex).length > 0;
  const at = (c: string[], field: keyof typeof EMBALLAGE_ALIASES, fallback: number): string => {
    const i = colIndex[field];
    return useHeader ? (i !== undefined ? c[i] ?? '' : '') : (c[fallback] ?? '');
  };

  const allAliases: string[] = Object.values(EMBALLAGE_ALIASES).flat();

  // Détecte les lignes d'en-tête répétées (export Excel collé deux fois) :
  // première colonne = un intitulé de colonne métier ou une colonne calculée.
  const isHeaderRow = (c: string[]): boolean => {
    const first = normHeader(c[0] || '');
    if (!first) return false;
    return allAliases.includes(first) || EMBALLAGE_CALC_COLS.includes(first);
  };

  const rows: EmballageRow[] = [];
  for (let i = 1; i < lines.length; i++) {
    const c = lines[i].split(sep).map(x => x.trim().replace(/^"|"$/g, ''));
    if (!c.length) continue;
    if (isHeaderRow(c)) continue;

    const reference = at(c, 'reference', 1);
    if (!reference) continue;

    const cible = parseNum(at(c, 'cibleMois', 7));
    rows.push({
      id: uid(),
      societe: at(c, 'societe', 0) || '',
      reference,
      designation: at(c, 'designation', 2) || '',
      consoMensuelle: parseNum(at(c, 'consoMensuelle', 3)),
      stockActuel: parseNum(at(c, 'stockActuel', 5)),
      aRecevoir: Math.max(0, parseNum(at(c, 'aRecevoir', 6))),
      cibleMois: cible > 0 ? cible : CIBLE_MOIS_DEFAUT,
      moq: Math.max(0, parseNum(at(c, 'moq', 8))),
      multiple: Math.max(1, parseNum(at(c, 'multiple', 9)) || 1),
    });
  }
  return rows;
};

export const parseCorrespondanceCsv = (text: string): CorrespondanceRow[] => {
  const lines = text.trim().split(/\r?\n/).filter(Boolean);
  if (lines.length < 2) return [];
  const sep = detectSep(lines[0]);
  const normEnum = <T extends string>(v: string, def: T, allowed: string[]): T => {
    const s = String(v || '').trim().toUpperCase();
    return allowed.includes(s) ? (s as T) : def;
  };
  return lines.slice(1).map(line => {
    const c = line.split(sep).map(x => x.trim().replace(/^"|"$/g, ''));
    if (!c[1] && !c[3]) return null;
    return {
      id: uid(),
      codePF: c[0] || '',
      codeSFPP: c[1] || '',
      designationSFPP: c[2] || '',
      codeSP: c[3] || '',
      designationSP: c[4] || '',
      quantite: parseNum(c[5]) || 1,
      prepareExiste: normEnum<PrepareExists>(c[6], 'OUI', ['OUI', 'NON', 'A_VERIFIER']),
      consommeDansPF: normEnum<PrepareExists>(c[7], 'A_VERIFIER', ['OUI', 'NON', 'A_VERIFIER']),
      source: normEnum<PrepareSource>(c[8], 'MANUEL', ['MANUEL', 'BOM', 'AUTOMATIQUE', 'A_VERIFIER']),
      confiance: normEnum<PrepareConfiance>(c[9], 'A_VERIFIER', ['CERTAIN', 'PROBABLE', 'A_VERIFIER']),
      commentaire: c[10] || '',
      actif: !(String(c[11] || '').toUpperCase() === 'NON'),
    };
  }).filter((r): r is CorrespondanceRow => r !== null && Boolean(r.codeSFPP || r.codeSP));
};
