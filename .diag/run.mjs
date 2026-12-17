import { readFileSync } from 'node:fs';
import { parseBOMCsv } from './csv.mjs';
import { entiteOfBomType, ENTITE_META } from './types.mjs';

const file = process.argv[2] || '.diag/bom-sample.tsv';
const raw = readFileSync(file, 'utf8');

// ── Ce que voit réellement le parseur ──
const lines = raw.trim().split(/\r?\n/).filter(Boolean);
const header = lines[0];
const sep = header.includes('\t') ? '\t' : header.includes(';') ? ';' : ',';
const cols = header.split(sep);

console.log('── Fichier ──');
console.log('lignes (dont en-tête) :', lines.length);
console.log('séparateur détecté    :', sep === '\t' ? 'TABULATION (\\t)' : sep === ';' ? 'point-virgule' : 'virgule');
console.log('colonnes en-tête      :', cols.length, '→', cols.map((c, i) => `${i}="${c}"`).join('  '));

const rows = parseBOMCsv(raw);
console.log('\n── parseBOMCsv() ──');
console.log('lignes importées      :', rows.length, '/', lines.length - 1);

// ── Répartition des types ──
const byType = {};
for (const r of rows) byType[r.type] = (byType[r.type] || 0) + 1;
console.log('\n── Type résultant ──');
for (const [t, n] of Object.entries(byType).sort((a, b) => b[1] - a[1])) {
  const ent = entiteOfBomType(t);
  console.log(`  ${String(n).padStart(4)} × ${t.padEnd(20)} → entité ${ent === null ? '❌ AUCUNE (invisible partout)' : ent}`);
}

// ── Entité ──
const byEnt = {};
for (const r of rows) {
  const e = entiteOfBomType(r.type);
  const k = e === null ? '(aucune)' : e;
  byEnt[k] = (byEnt[k] || 0) + 1;
}
console.log('\n── Entité affichée ──');
for (const [k, n] of Object.entries(byEnt).sort((a, b) => b[1] - a[1])) {
  const visible = k === 'PLASTIQUE' ? 'bomPlastique = bom (non filtré)' : k === 'METAL' ? 'bomMetal = filterBomByEntite(METAL)' : '❌ jamais affichée';
  console.log(`  ${String(n).padStart(4)} × ${k.padEnd(10)} → ${visible}`);
}

// ── Échantillon de ce qui est stocké ──
console.log('\n── 3 lignes stockées ──');
for (const r of rows.slice(0, 3)) {
  console.log(`  parentPF="${r.parentPF}"  codeERP="${r.codeERP}"  qte=${r.quantite}  nmoule="${r.nmoule ?? ''}"  type="${r.type}"`);
  console.log(`     désignation="${r.designation}"`);
}

// ── Sensibilité : que devient le Type ? (testé sur le VRAI parseBOMCsv) ──
console.log('\n── Sensibilité : que devient la colonne Type ? ──');
const probes = ['Plastique Fabrique', 'Plastique Importe', 'Plastique', 'Métal', 'MÉTALISE', 'Metal prepare', 'Tôle', 'Inox', 'Alu', '', null];
for (const p of probes) {
  let text;
  if (p === null) {
    // colonne Type absente (5 colonnes)
    text = 'Code P-F\tCode ERP\tDésignation\tQuantité\tN-moule\nP1\tC1\tTest\t1\tM1';
  } else {
    text = `Code P-F\tCode ERP\tDésignation\tQuantité\tN-moule\tType\nP1\tC1\tTest\t1\tM1\t${p}`;
  }
  const parsed = parseBOMCsv(text);
  const t = parsed[0]?.type ?? '(ligne rejetée)';
  const e = parsed[0] ? entiteOfBomType(parsed[0].type) : null;
  const label = p === null ? '(colonne Type absente)' : p === '' ? '(cellule vide)' : `"${p}"`;
  const verdict = parsed.length === 0 ? '→ ❌ LIGNE REJETÉE' : e === null ? '→ ❌ AUCUNE ENTITÉ' : `→ ${e}`;
  console.log(`  ${label.padEnd(26)} → ${String(t).padEnd(20)} ${verdict}`);
}
