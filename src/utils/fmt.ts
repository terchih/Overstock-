// Utilitaires de formatage
export const fmt = (n: number | string | null | undefined): string => {
  if (n === null || n === undefined) return '0';
  const v = typeof n === 'string' ? parseFloat(n) : n;
  if (isNaN(v)) return '0';
  return Math.round(v).toLocaleString('fr-FR');
};

export const uid = (): string => Math.random().toString(36).slice(2, 9);

// Mot de passe simple (à remplacer par Firebase Auth en prod)
export const hashPwd = (p: string): string => btoa(p + ':MRP2024');
export const verifyPwd = (p: string, h: string): boolean => hashPwd(p) === h;

export const parseNum = (raw: string | number | undefined | null): number => {
  if (raw === undefined || raw === null) return 0;
  let s = String(raw).trim();
  if (!s) return 0;
  s = s.replace(/[\s\u00A0\u202F\u2009']/g, '').replace(/[€$%]/g, '');
  if (s.includes('.') && s.includes(',')) {
    s = s.replace(/\./g, '').replace(',', '.');
  } else if (s.includes(',')) {
    s = s.replace(',', '.');
  }
  const n = parseFloat(s);
  return isNaN(n) ? 0 : n;
};

export const downloadExcel = (
  filename: string,
  headers: string[],
  rows: (string | number)[][]
): void => {
  // Chargement dynamique pour ne pas pénaliser le bundle initial
  import('xlsx').then(XLSX => {
    const data = [headers, ...rows];
    const ws = XLSX.utils.aoa_to_sheet(data);
    ws['!cols'] = headers.map((h, i) => {
      const maxLen = Math.max(h.length, ...rows.map(r => String(r[i] ?? '').length));
      return { wch: Math.min(maxLen + 2, 40) };
    });
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Données');
    XLSX.writeFile(wb, filename);
  });
};

export const detectSep = (line: string): string =>
  line.includes('\t') ? '\t' : line.includes(';') ? ';' : ',';

// Tri des libellés de semaines (S2 avant S10 avant S23) par partie numérique
export const weekNum = (label: string): number => {
  const n = parseInt(label.replace(/\D/g, ''), 10);
  return isNaN(n) ? Infinity : n;
};

export const sortWeeks = (labels: string[]): string[] =>
  [...labels].sort((a, b) => weekNum(a) - weekNum(b) || a.localeCompare(b));

// Normalise un libellé d'en-tête en "S<numéro>" : "Semaine 23", "23", "s23" → "S23"
export const weekLabel = (h: string): string => {
  const m = h.match(/\d+/);
  return m ? 'S' + m[0] : h.toUpperCase();
};

export const formatBOMType = (t: string | undefined): string => {
  if (!t) return '-';
  switch (t) {
    case 'FINI': return 'fini';
    case 'SEMI': return 'semi-fini';
    case 'PLASTIQUE_FABRIQUE': return 'plastique';
    case 'PLASTIQUE_IMPORTE': return 'plastique';
    case 'PLASTIQUE': return 'plastique';
    case 'METALE': return 'métal';
    case 'METAL_PREPARE': return 'métal';
    case 'METALISE': return 'metalise';
    case 'MATIERE': return 'matière';
    default: return String(t).toLowerCase();
  }
};
