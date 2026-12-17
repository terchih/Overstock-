// Parsing CSV avec auto-détection du séparateur
import { detectSep, parseNum, uid, weekLabel } from './fmt';
import type {
  PDPRow, BOMRow, BOMType, StockRow, SharedKey, CorrespondanceRow, EmballageRow,
} from '../types';
import type { PrepareExists, PrepareSource, PrepareConfiance } from '../types';
import { CIBLE_MOIS_DEFAUT } from './calc-emballage';

export const IMPORT_LABELS: Record<SharedKey, string> = {
  pdp: 'PDP',
  bomPlastique: 'BOM Plastique',
  bomEmballage: 'BOM Emballage',
  bomMetal: 'BOM Métal',
  stock: 'Stock Plastique',
  stockTeinture: 'Stock Teinture',
  stockMetal: 'Stock Métal',
  emballage: 'Emballage',
  correspondancePrepare: 'Correspondance Préparé',
};

export const IMPORT_HEADERS: Record<SharedKey, string[]> = {
  pdp: ['Atelier','Chaine','Marque','Produit-fini','Classe','S23','S24','S25','S26','S27'],
  bomPlastique: ['Code P-F','Code ERP','Désignation','Quantité','N-moule','Type'],
  bomEmballage: ['Code P-F','Code ERP','Désignation','Quantité','N-moule','Type'],
  bomMetal: ['CODE PRODUIT FINI','Designation','CODE SF','Désignation','Quantité'],
  stock: ['Code ERP','Désignation','Stock d\'aujourd\'hui'],
  stockTeinture: ['Code ERP','Désignation','Stock'],
  stockMetal: ['Code ERP','Désignation','Stock'],
  // Colonnes RÉELLEMENT exportées par EmballageTab.exportXlsx.
  // « Consommation 2 mois » n'existe pas : colonne calculée, non stockée.
  emballage: [
    'Société','Référence interne','Désignation','Consommation mensuelle',
    'Stock actuel','Articles à recevoir','Cible (mois)','MOQ','Conditionnement',
  ],
  correspondancePrepare: ['Code PF','Code SFPP','Désignation SFPP','Code SP','Désignation SP','Quantité'],
};

// ─────────────────────────────────────────────────────────────────────
// Couche commune : texte ⇄ matrice, et matrice ⇄ texte.
// Utilisée par l'import .xlsx (matrice native) et par l'import .csv/colle.
// ─────────────────────────────────────────────────────────────────────

/** Découpe une ligne CSV en respectant les guillemets (« ; » dans une cellule, "" échappé). */
export const splitCsvLine = (line: string, sep: string): string[] => {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') { cur += '"'; i++; }
        else inQuotes = false;
      } else cur += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === sep) { out.push(cur); cur = ''; }
    else cur += ch;
  }
  out.push(cur);
  return out.map(s => s.trim());
};

/** Texte CSV/TSV → matrice, séparateur auto-détecté sur la 1ʳᵉ ligne. */
export const parseCsvMatrix = (text: string): string[][] => {
  const lines = text
    .replace(/\r\n/g, '\n').replace(/\r/g, '')
    .split('\n').filter(l => l.trim().length > 0);
  if (lines.length === 0) return [];

  let sep = detectSep(lines[0]);
  // L'en-tête seul ne contient aucun séparateur (ex. virgule dans un intitulé
  // mais « ; » réellement utilisé) → on s'appuie sur la 1ʳᵉ ligne de données.
  if (splitCsvLine(lines[0], sep).length <= 1 && lines.length > 1) {
    const alt = [';', '\t', ','].find(s => splitCsvLine(lines[1], s).length > 1);
    if (alt) sep = alt;
  }
  return lines.map(l => splitCsvLine(l, sep));
};

/** Matrice (issue d'un .xlsx) → texte pour les parseurs texte existants.
 *  Choisit un séparateur absent de toutes les cellules → pas de guillemets à gérer. */
export const matrixToCsvText = (m: string[][]): string => {
  const flat = m.map(r => r.map(c => String(c ?? '').replace(/[\r\n]+/g, ' ').trim()));
  const sep = [';', '\t', ','].find(s => !flat.some(r => r.some(c => c.includes(s)))) ?? ';';
  const esc = (c: string): string => (c.includes('"') ? `"${c.replace(/"/g, '""')}"` : c);
  return flat.map(r => r.map(esc).join(sep)).join('\n');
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

// ─────────────────────────────────────────────────────────────────────
// BOM — lecture tolérante des en-têtes (formats ERP/METALE)
// Accepte : Code P-F/Parent, Code ERP/Code SF/Composant, Désignation composant,
//           Quantité, N-moule (opt.), Type (opt.). Si 2 colonnes "Désignation",
//           on utilise celle située après la colonne Code composant.
// ─────────────────────────────────────────────────────────────────────

type BomField = 'parentPF' | 'codeERP' | 'designation' | 'quantite' | 'nmoule' | 'type';

const BOM_ALIASES: Record<BomField, string[]> = {
  parentPF: ['CODE PRODUIT FINI', 'CODE P F', 'CODE PF', 'CODE P-F', 'PARENT', 'PRODUIT FINI', 'CODE PRODUIT', 'PF', 'ARTICLE PARENT'],
  codeERP: ['CODE SF', 'CODE COMPOSANT', 'CODE ERP', 'COMPOSANT', 'CODE ARTICLE', 'REFERENCE COMPOSANT'],
  designation: ['DESIGNATION COMPOSANT', 'DESIGNATION', 'LIBELLE', 'INTITULE'],
  quantite: ['QUANTITE', 'QTE', 'QTY', 'QUANTITY'],
  nmoule: ['N MOULE', 'N-MOULE', 'MOULE', 'NO MOULE', 'NUM MOULE'],
  type: ['TYPE', 'TYPE COMPOSANT', 'NATURE'],
};

const mapBomType = (raw: string | undefined, def: BOMType = 'MATIERE'): BOMType => {
  const s = (raw || '').trim().toLowerCase();
  if (!s) return def;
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
  return def;
};

export interface BomMatrixParseOptions {
  defaultType?: BOMType;
}

export const rowsFromBomMatrix = (
  matrix: string[][],
  opts: BomMatrixParseOptions = {},
): RowsFromMatrixResult<BOMRow> => {
  const report = emptyReport();
  if (matrix.length < 2) {
    report.fatal = 'Fichier vide ou sans aucune ligne de données.';
    return { rows: [], report };
  }

  const header = matrix[0];
  const normHead = header.map(normHeader);
  const colIndex: Partial<Record<BomField, number[]>> = {};
  const used = new Set<number>();

  const findAll = (field: BomField): number[] => {
    const aliases = BOM_ALIASES[field];
    const exact = normHead.map((h, i) => (aliases.includes(h) ? i : -1)).filter(i => i >= 0);
    if (exact.length) return exact;
    return normHead
      .map((h, i) => (aliases.some(a => h === a || h.startsWith(a + ' ')) ? i : -1))
      .filter(i => i >= 0);
  };

  (Object.keys(BOM_ALIASES) as BomField[]).forEach(f => {
    const idxs = findAll(f);
    if (idxs.length) colIndex[f] = idxs;
  });

  // Désambiguïsation désignation : s'il y a plusieurs colonnes "Désignation"
  // (ex. désignation PF + désignation composant), prendre celle après codeERP.
  const pickSingle = (field: BomField): number | undefined => {
    const idxs = colIndex[field];
    if (!idxs || idxs.length === 0) return undefined;
    if (field === 'designation' && idxs.length > 1) {
      const codeIdx = colIndex.codeERP?.[0] ?? -1;
      const after = idxs.find(i => i > codeIdx);
      return after ?? idxs[idxs.length - 1];
    }
    return idxs[0];
  };

  const idx: Partial<Record<BomField, number>> = {};
  (['parentPF', 'codeERP', 'designation', 'quantite', 'nmoule', 'type'] as BomField[]).forEach(f => {
    const i = pickSingle(f);
    if (i !== undefined) { idx[f] = i; used.add(i); }
  });
  // Marquer aussi les autres colonnes "désignation" comme utilisées (désignation PF ignorée)
  (colIndex.designation || []).forEach(i => used.add(i));

  normHead.forEach((h, i) => {
    if (!h || used.has(i)) return;
    report.unknownHeaders.push(header[i]);
  });

  // Repli positionnel si aucun en-tête reconnu (anciens CSV sans en-têtes explicites)
  const hasHeaderMapping = idx.parentPF !== undefined || idx.codeERP !== undefined;
  if (!hasHeaderMapping) {
    // fallback: ancien comportement positionnel
    const fallback = matrixToCsvText(matrix);
    return rowsFromBomMatrixFallbackText(fallback, opts);
  }

  if (idx.parentPF === undefined) {
    report.fatal = 'Colonne « Code Produit Fini / Parent » introuvable.';
    return { rows: [], report };
  }
  if (idx.codeERP === undefined) {
    report.fatal = 'Colonne « Code Composant / Code SF » introuvable.';
    return { rows: [], report };
  }
  if (idx.quantite === undefined) report.missingFields.push('Quantité');
  if (idx.type === undefined && !opts.defaultType) report.missingFields.push('Type (défaut appliqué)');

  const isHeaderRow = (c: string[]): boolean => {
    const a = normHeader(c[idx.parentPF!] || '');
    const b = normHeader(c[idx.codeERP!] || '');
    return BOM_ALIASES.parentPF.includes(a) || BOM_ALIASES.codeERP.includes(b);
  };

  const defType = opts.defaultType ?? 'MATIERE';
  const rows: BOMRow[] = [];
  for (let i = 1; i < matrix.length; i++) {
    const c = matrix[i];
    if (!c.length) continue;
    if (isHeaderRow(c)) { report.skipped++; continue; }
    const parentPF = String(c[idx.parentPF!] ?? '').trim();
    const codeERP = String(c[idx.codeERP!] ?? '').trim();
    if (!parentPF || !codeERP) { report.skipped++; continue; }
    const designation = idx.designation !== undefined ? String(c[idx.designation] ?? '').trim() : '';
    const quantite = idx.quantite !== undefined ? (parseNum(c[idx.quantite]) || 1) : 1;
    const nmoule = idx.nmoule !== undefined ? String(c[idx.nmoule] ?? '').trim() : '';
    const rawType = idx.type !== undefined ? String(c[idx.type] ?? '').trim() : '';
    rows.push({
      id: uid(),
      parentPF,
      codeERP,
      designation,
      quantite,
      ...(nmoule ? { nmoule } : {}),
      type: mapBomType(rawType, defType),
    });
  }

  report.rows = rows.length;
  if (rows.length === 0) report.fatal = 'Aucune ligne exploitable (Parent/Composant vide).';
  return { rows, report };
};

const rowsFromBomMatrixFallbackText = (
  text: string,
  opts: BomMatrixParseOptions = {},
): RowsFromMatrixResult<BOMRow> => {
  const report = emptyReport();
  const lines = text.trim().split(/\r?\n/).filter(Boolean);
  if (lines.length < 2) {
    report.fatal = 'Fichier vide ou sans aucune ligne de données.';
    return { rows: [], report };
  }
  const sep = detectSep(lines[0]);
  const defType = opts.defaultType ?? 'MATIERE';
  const rows = lines.slice(1).map(line => {
    const c = line.split(sep).map(x => x.trim().replace(/^"|"$/g, ''));
    let nmoule: string | undefined;
    let rawType: string | undefined;
    if (c.length >= 6) {
      nmoule = c[4] || '';
      rawType = c[5];
    } else {
      rawType = c[4];
    }
    return {
      id: uid(),
      parentPF: c[0] || '',
      codeERP: c[1] || '',
      designation: c[2] || '',
      quantite: parseNum(c[3]) || 1,
      ...(nmoule ? { nmoule } : {}),
      type: mapBomType(rawType, defType),
    };
  }).filter(r => r.parentPF && r.codeERP);
  report.rows = rows.length;
  if (rows.length === 0) report.fatal = 'Aucune ligne exploitable.';
  return { rows, report };
};

export const parseBOMCsv = (text: string, opts: BomMatrixParseOptions = {}): BOMRow[] =>
  rowsFromBomMatrix(parseCsvMatrix(text), opts).rows;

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
// Les colonnes calculées (conso 2 mois, couverture, quantité à commander,
// état de stock) sont ignorées à l'import : elles sont RECALCULÉES par
// l'application — voir calc-emballage.ts.
// LECTURE UNIQUEMENT PAR EN-TÊTE : aucun repli positionnel.
// ─────────────────────────────────────────────────────────────────────
const normHeader = (h: string): string =>
  (h || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();

type EmballageField =
  | 'societe' | 'reference' | 'designation' | 'consoMensuelle' | 'stockActuel'
  | 'aRecevoir' | 'cibleMois' | 'moq' | 'multiple';

const EMBALLAGE_ALIASES: Record<EmballageField, string[]> = {
  societe: ['SOCIETE', 'SITE', 'ENTITE', 'FILIALE', 'ENTREPRISE', 'RAISON SOCIALE', 'NOM SOCIETE'],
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

const EMBALLAGE_FIELD_LABELS: Record<EmballageField, string> = {
  societe: 'Société',
  reference: 'Référence interne',
  designation: 'Désignation',
  consoMensuelle: 'Consommation mensuelle',
  stockActuel: 'Stock actuel',
  aRecevoir: 'Articles à recevoir',
  cibleMois: 'Cible (mois)',
  moq: 'MOQ',
  multiple: 'Conditionnement',
};

const EMBALLAGE_REQUIRED: EmballageField[] = [
  'reference', 'designation', 'consoMensuelle', 'stockActuel', 'aRecevoir',
];

/** Colonnes calculées : présentes dans les fichiers Excel, jamais importées. */
const EMBALLAGE_CALC_COLS = [
  'CONSOMMATION 2 MOIS', 'CONSO 2 MOIS', 'COUVERTURE DE STOCK', 'COUVERTURE',
  'COUVERTURE DE STOCK COMMANDE', 'QUANTITE A COMMANDER', 'ETAT DE STOCK',
];

const isCalcCol = (normalized: string): boolean =>
  EMBALLAGE_CALC_COLS.some(a => normalized === a || normalized.startsWith(a + ' '));

export interface ImportReport {
  /** Lignes retenues */
  rows: number;
  /** Lignes écartées (en-tête répété, référence vide) */
  skipped: number;
  /** Lignes dont la consommation = 0 (RECHERCHEV externe → #N/A) */
  noConso: number;
  /** En-têtes présents dans le fichier mais inconnus de l'application */
  unknownHeaders: string[];
  /** En-têtes de colonnes calculées, volontairement ignorés */
  ignoredHeaders: string[];
  /** Colonnes métier absentes du fichier */
  missingFields: string[];
  /** Message bloquant : import impossible */
  fatal: string | null;
}

export interface RowsFromMatrixResult<T> { rows: T[]; report: ImportReport }

const emptyReport = (): ImportReport => ({
  rows: 0, skipped: 0, noConso: 0,
  unknownHeaders: [], ignoredHeaders: [], missingFields: [], fatal: null,
});

export interface MatrixParseOptions { defaultSociete?: string }

export const rowsFromEmballageMatrix = (
  matrix: string[][],
  opts: MatrixParseOptions = {},
): RowsFromMatrixResult<EmballageRow> => {
  const report = emptyReport();
  if (matrix.length < 2) {
    report.fatal = 'Fichier vide ou sans aucune ligne de données.';
    return { rows: [], report };
  }

  const header = matrix[0];
  const normHead = header.map(normHeader);

  const isCalc = normHead.map(isCalcCol);

  // Index de colonne par champ métier — correspondance exacte d'abord,
  // puis préfixe, en excluant les colonnes calculées.
  const colIndex: Partial<Record<EmballageField, number>> = {};
  const matched = new Set<number>();
  (Object.keys(EMBALLAGE_ALIASES) as EmballageField[]).forEach(field => {
    const aliases = EMBALLAGE_ALIASES[field];
    const exact = normHead.findIndex(h => aliases.includes(h));
    const idx = exact >= 0
      ? exact
      : normHead.findIndex((h, i) => !isCalc[i] && aliases.some(a => h.startsWith(a + ' ')));
    if (idx >= 0) { colIndex[field] = idx; matched.add(idx); }
  });

  // Colonne jamais associée (hors colonnes calculées) → potentiel intitulé inconnu
  normHead.forEach((h, i) => {
    if (!h || matched.has(i)) return;
    if (isCalc[i]) report.ignoredHeaders.push(header[i]);
    else report.unknownHeaders.push(header[i]);
  });

  if (Object.keys(colIndex).length === 0) {
    report.fatal = `Aucune colonne reconnue. En-têtes attendus : ${
      Object.values(EMBALLAGE_ALIASES).flat().slice(0, 6).join(', ')}…`;
    return { rows: [], report };
  }

  EMBALLAGE_REQUIRED
    .filter(f => colIndex[f] === undefined)
    .forEach(f => report.missingFields.push(EMBALLAGE_FIELD_LABELS[f]));
  if (colIndex.societe === undefined && !opts.defaultSociete?.trim()) {
    report.missingFields.push(EMBALLAGE_FIELD_LABELS.societe);
  }

  if (colIndex.reference === undefined) {
    report.fatal = 'Colonne « Référence interne » introuvable.';
    return { rows: [], report };
  }
  if (colIndex.consoMensuelle === undefined) {
    report.fatal = 'Colonne « Consommation mensuelle » introuvable.';
    return { rows: [], report };
  }

  const refIdx = colIndex.reference;
  const at = (c: string[], field: keyof typeof EMBALLAGE_ALIASES): string => {
    const i = colIndex[field];
    return i === undefined ? '' : (c[i] ?? '');
  };

  const allAliases: string[] = Object.values(EMBALLAGE_ALIASES).flat();

  // Ligne d'en-tête répétée (export Excel collé deux fois) : repérée par la
  // cellule de la colonne Référence, ou par la 1ʳᵉ colonne connue.
  const isHeaderRow = (c: string[]): boolean => {
    const refHead = normHeader(c[refIdx] || '');
    if (refHead && EMBALLAGE_ALIASES.reference.some(a => refHead === a)) return true;
    const first = normHeader(c[0] || '');
    if (!first) return false;
    return allAliases.includes(first) || isCalcCol(first);
  };

  const defaultSociete = (opts.defaultSociete || '').trim();
  const rows: EmballageRow[] = [];

  for (let i = 1; i < matrix.length; i++) {
    const c = matrix[i];
    if (!c.length) continue;
    if (isHeaderRow(c)) { report.skipped++; continue; }

    const reference = at(c, 'reference');
    if (!reference) { report.skipped++; continue; }

    const consoMensuelle = parseNum(at(c, 'consoMensuelle'));
    if (consoMensuelle <= 0) report.noConso++;

    const cible = parseNum(at(c, 'cibleMois'));
    rows.push({
      id: uid(),
      societe: at(c, 'societe') || defaultSociete,
      reference,
      designation: at(c, 'designation'),
      consoMensuelle,
      stockActuel: parseNum(at(c, 'stockActuel')),
      aRecevoir: Math.max(0, parseNum(at(c, 'aRecevoir'))),
      cibleMois: cible > 0 ? cible : CIBLE_MOIS_DEFAUT,
      moq: Math.max(0, parseNum(at(c, 'moq'))),
      multiple: Math.max(1, parseNum(at(c, 'multiple')) || 1),
    });
  }

  report.rows = rows.length;
  if (rows.length === 0) report.fatal = 'Aucune ligne exploitable (référence vide partout).';
  return { rows, report };
};

export const parseEmballageCsv = (text: string): EmballageRow[] =>
  rowsFromEmballageMatrix(parseCsvMatrix(text)).rows;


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
