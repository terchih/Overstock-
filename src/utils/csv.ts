// Parsing CSV avec auto-détection du séparateur
import { detectSep, parseNum, uid, weekLabel } from './fmt';
import type {
  PDPRow, BOMRow, BOMType, StockRow, SharedKey, CorrespondanceRow,
} from '../types';
import type { PrepareExists, PrepareSource, PrepareConfiance } from '../types';

export const IMPORT_LABELS: Record<SharedKey, string> = {
  pdp: 'PDP',
  bom: 'BOM',
  stock: 'Stock Plastique',
  stockTeinture: 'Stock Teinture',
  correspondancePrepare: 'Correspondance Préparé',
};

export const IMPORT_HEADERS: Record<SharedKey, string[]> = {
  pdp: ['Atelier','Chaine','Marque','Produit-fini','Classe','S23','S24','S25','S26','S27'],
  bom: ['Code P-F','Code ERP','Désignation','Quantité','N-moule','Type'],
  stock: ['Code ERP','Désignation','Stock d\'aujourd\'hui'],
  stockTeinture: ['Code ERP','Désignation','Stock'],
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
    if (s.includes('metal') || s.includes('métal') || s.includes('metalise')) return 'METALISE';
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
