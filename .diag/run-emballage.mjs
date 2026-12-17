import { readFileSync } from 'node:fs';
import { parseCsvMatrix, matrixToCsvText, rowsFromEmballageMatrix, splitCsvLine, parseEmballageCsv } from './csv2.mjs';
import { computeEmballage, kpisEmballage } from './calc2.mjs';

let pass = 0, fail = 0;
const ok = (label, cond, extra = '') => {
  if (cond) { pass++; console.log(`  ✅ ${label}${extra ? '  → ' + extra : ''}`); }
  else { fail++; console.log(`  ❌ ${label}${extra ? '  → ' + extra : ''}`); }
};
const section = (t) => console.log(`\n══ ${t} ══`);

// ── 1. Fichier réel de l'utilisateur ────────────────────────────────
section('1. Fichier type de l\'écran Excel (Société en DERNIÈRE colonne)');
const raw = readFileSync('.diag/emballage-sample.csv', 'utf8');
const matrix = parseCsvMatrix(raw);
console.log('  en-tête :', matrix[0].length, 'colonnes →', matrix[0].map((h, i) => `${i}:${h}`).join(' | '));

const { rows, report } = rowsFromEmballageMatrix(matrix, {});
ok('lignes importées = 4 (6 lignes de données − 1 en-tête répété − 1 sans référence)', rows.length === 4, `got ${rows.length}`);
ok('skipped = 2 (en-tête répété + référence vide)', report.skipped === 2, `got ${report.skipped}`);
ok('noConso = 1 (cellule #N/A)', report.noConso === 1, `got ${report.noConso}`);
ok('unknownHeaders = []', report.unknownHeaders.length === 0, JSON.stringify(report.unknownHeaders));
ok('ignoredHeaders = 5 colonnes calculées', report.ignoredHeaders.length === 5, JSON.stringify(report.ignoredHeaders));
ok('fatal = null', report.fatal === null, String(report.fatal));
ok('Société lue depuis la DERNIÈRE colonne', rows[0].societe === 'OVERSTOCK' && rows[3].societe === 'SARL TEST',
  `r0="${rows[0].societe}" r3="${rows[3].societe}"`);
ok('Consommation mensuelle = col2 (PAS la col3 calculée)', rows[0].consoMensuelle === 240, `got ${rows[0].consoMensuelle}`);
ok('Décimal française "12,5" → 12.5', rows[1].consoMensuelle === 12.5, `got ${rows[1].consoMensuelle}`);
ok('Stock actuel = col4', rows[0].stockActuel === 100, `got ${rows[0].stockActuel}`);
ok('"À recevoir (JUIN BON DE COMMANDE)" reconnu = col6', rows[3].aRecevoir === 20, `got ${rows[3].aRecevoir}`);
ok('#N/A → conso 0 (ligne conservée)', rows[2].consoMensuelle === 0);
ok('cellule ETAT DE STOCK avec ";" intacts (pas de décalage)', rows[0].reference === 'REF-001' && rows[0].designation.length > 10);
ok('cibleMois par défaut = 2', rows.every(r => r.cibleMois === 2));

// ── 2. Fin de bout en bout : calculs identiques à l'Excel ───────────
section('2. Calculs (calc-emballage) vs formules Excel');
const c = computeEmballage(rows);
ok('REF-001 conso2Mois = C×2 = 480', c[0].conso2Mois === 480, `got ${c[0].conso2Mois}`);
ok('REF-001 couverture = E/C = 100/240 = 0,42', Number(c[0].couverture.toFixed(2)) === 0.42, `got ${c[0].couverture.toFixed(2)}`);
ok('REF-001 qté à commander = D−(E+G) = 480−100 = 380', c[0].qteCommander === 380, `got ${c[0].qteCommander}`);
ok('REF-002 qté = max(0, 25−40) = 0 → STOCK_NORMAL (Excel: SI(>=0) → FAUX ici, app plus juste)', c[1].qteCommander === 0 && c[1].etat === 'STOCK_NORMAL');
ok('REF-003 conso 0 → SANS_CONSO (Excel: #DIV/0!)', c[2].etat === 'SANS_CONSO');
ok('REF-005 qté = max(0, 160−170) = 0 → STOCK_NORMAL', c[3].qteCommander === 0 && c[3].etat === 'STOCK_NORMAL');
const kpi = kpisEmballage(c);
console.log(`  → KPI : ${kpi.nbRefs} réf · à commander ${kpi.totalQteCommander} · ${kpi.nbCommande} commande(s) · ${kpi.nbNormal} normal · ${kpi.nbSansConso} sans conso`);

// ── 3. Société par défaut ───────────────────────────────────────────
section('3. Société absente du fichier → valeur par défaut');
const noSociete = parseCsvMatrix(
  'Référence interne;Désignation;Consommation mensuelle;Stock actuel;Articles à recevoir\n' +
  'R1;Test A;100;10;0\nR2;Test B;50;0;5\n'
);
const withDef = rowsFromEmballageMatrix(noSociete, { defaultSociete: 'MON GROUPE' });
ok('valeur par défaut appliquée', withDef.rows.every(r => r.societe === 'MON GROUPE'), JSON.stringify(withDef.rows.map(r => r.societe)));
ok('missingFields ne contient PAS "Société" (fournie par défaut)', !withDef.report.missingFields.includes('Société'), JSON.stringify(withDef.report.missingFields));
const noDef = rowsFromEmballageMatrix(noSociete, {});
ok('sans défaut → missingFields contient "Société"', noDef.report.missingFields.includes('Société'), JSON.stringify(noDef.report.missingFields));

// ── 4. Erreurs explicites ───────────────────────────────────────────
section('4. Erreurs explicites (aucun import silencieux)');
const garbage = rowsFromEmballageMatrix(parseCsvMatrix('truc\nbidule\n'), {});
ok('aucune colonne reconnue → fatal', Boolean(garbage.fatal || garbage.report.fatal), String(garbage.report.fatal));
ok('aucune colonne reconnue → 0 ligne', garbage.rows.length === 0);
const noConso = rowsFromEmballageMatrix(
  parseCsvMatrix('Référence interne;Désignation;Stock actuel;Articles à recevoir\nR1;X;1;0\n'), {});
ok('conso absente → fatal "Consommation mensuelle"', /Consommation mensuelle/.test(noConso.report.fatal || ''), String(noConso.report.fatal));
const noRef = rowsFromEmballageMatrix(
  parseCsvMatrix('Désignation;Consommation mensuelle;Stock actuel;Articles à recevoir\nX;10;1;0\n'), {});
ok('référence absente → fatal "Référence interne"', /Référence interne/.test(noRef.report.fatal || ''), String(noRef.report.fatal));

// ── 5. Tokenizer CSV ────────────────────────────────────────────────
section('5. splitCsvLine (guillemets)');
ok('cellule avec ";" entre guillemets non dédoublée',
  JSON.stringify(splitCsvLine('a;"x;y";z', ';')) === JSON.stringify(['a', 'x;y', 'z']),
  JSON.stringify(splitCsvLine('a;"x;y";z', ';')));
ok('"" échappé → un seul guillemet',
  JSON.stringify(splitCsvLine('a;"x"";y";z', ';')) === JSON.stringify(['a', 'x";y', 'z']),
  JSON.stringify(splitCsvLine('a;"x"";y";z', ';')));
ok('cellule finale vide conservée',
  JSON.stringify(splitCsvLine('a;b;', ';')) === JSON.stringify(['a', 'b', '']));

// ── 6. Round-trip matrice ⇄ texte (chemin .xlsx) ────────────────────
section('6. Round-trip matrice → texte → matrice (chemin .xlsx)');
const src = matrix.map(r => r.map(String));
const rebuilt = parseCsvMatrix(matrixToCsvText(src));
ok('même nombre de colonnes partout', rebuilt.every(r => r.length === src[0].length),
  `${rebuilt[0].length} vs ${src[0].length}`);
const flat = (m) => m.map(r => r.join('§')).join('\n');
ok('contenu identique après round-trip', flat(rebuilt) === flat(src));
const rt = rowsFromEmballageMatrix(rebuilt, {});
ok('round-trip → même nombre de lignes', rt.rows.length === rows.length, `${rt.rows.length} vs ${rows.length}`);
ok('round-trip → mêmes références', rt.rows.map(r => r.reference).join(',') === rows.map(r => r.reference).join(','));

// ── 7. Compatibilité parseEmballageCsv ──────────────────────────────
section('7. Compatibilité (parseEmballageCsv)');
ok('wrapper texte = même résultat', parseEmballageCsv(raw).length === rows.length,
  `${parseEmballageCsv(raw).length} vs ${rows.length}`);

// ── 8. Vrai .xlsx généré par la librairie ───────────────────────────
section('8. Fichier .xlsx réel (généré, relu comme dans l\'UI)');
try {
  const XLSX = (await import('xlsx')).default ?? (await import('xlsx'));
  const aoa = [
    ['Référence interne', 'DESIGNATION', 'CONSOMMATION MENSUELLE', 'CONSOMMATION 2 MOIS', 'STOCK ACTUEL',
      'COUVERTURE DE STOCK (EN MOIS)', 'ARTICLES À RECEVOIR (JUIN BON DE COMMANDE)',
      'COUVERTURE DE STOCK+BON DE COMMANDE (EN MOIS)', 'QUANTITE A COMMANDER', 'ETAT DE STOCK', 'SOCIETE'],
    ['XL-001', 'Carton test', 30, 60, 12, 0.4, 0, 0.4, 48, 'lancer la commande', 'OVERSTOCK'],
    ['XL-002', 'Film test', 7.5, 15, 40, 5.3, 10, 6.7, 0, 'stock normal', 'OVERSTOCK'],
  ];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Feuil1');
  const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
  const wb2 = XLSX.read(buf, { type: 'array' });
  const m = XLSX.utils.sheet_to_json(wb2.Sheets[wb2.SheetNames[0]], { header: 1, raw: true, defval: '' })
    .map(r => (Array.isArray(r) ? r : []).map(c => (c === null || c === undefined ? '' : String(c).trim())));
  console.log('  matrice .xlsx :', m.length, 'lignes ×', m[0].length, 'colonnes');
  const fromXlsx = rowsFromEmballageMatrix(parseCsvMatrix(matrixToCsvText(m)), {});
  ok('2 lignes importées', fromXlsx.rows.length === 2, `got ${fromXlsx.rows.length}`);
  ok('Société (dernière colonne) lue', fromXlsx.rows[0].societe === 'OVERSTOCK', String(fromXlsx.rows[0].societe));
  ok('décimale 7.5 lue', fromXlsx.rows[1].consoMensuelle === 7.5, `got ${fromXlsx.rows[1].consoMensuelle}`);
  ok('aucune colonne inconnue', fromXlsx.report.unknownHeaders.length === 0, JSON.stringify(fromXlsx.report.unknownHeaders));
  ok('5 colonnes calculées ignorées', fromXlsx.report.ignoredHeaders.length === 5, JSON.stringify(fromXlsx.report.ignoredHeaders));
} catch (e) {
  fail++; console.log('  ❌ .xlsx non testable :', e.message);
}

console.log(`\n${'─'.repeat(60)}\n  ${pass} réussis · ${fail} échoués\n${'─'.repeat(60)}`);
process.exit(fail === 0 ? 0 : 1);
