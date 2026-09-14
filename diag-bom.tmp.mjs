import { initializeApp } from 'firebase/app';
import { getFirestore, doc, getDoc } from 'firebase/firestore';

const cfg = {
  apiKey: "AIzaSyCqkKW3i6NiycVU81n_hwe1elVcIMvnJ40",
  projectId: "overstock-a8b24",
};
const app = initializeApp(cfg);
const db = getFirestore(app);
const norm = (s) => String(s || '').trim().toUpperCase();

async function readChunks(prefix, metaId) {
  const meta = await getDoc(doc(db, 'shared', metaId));
  if (!meta.exists()) return [];
  const count = meta.data().count ?? 0;
  let rows = [];
  for (let i = 0; i < count; i++) {
    const c = await getDoc(doc(db, 'shared', prefix + i));
    if (c.exists()) rows = rows.concat((c.data().rows || []));
  }
  return rows;
}

const bom = await readChunks('bom_', 'bom_meta');
// stock stocké dans shared/stock (ou legacy shared/data)
let stockRows = [];
try {
  const s = await getDoc(doc(db, 'shared', 'stock'));
  if (s.exists()) stockRows = s.data().rows || [];
} catch {}
if (!stockRows.length) {
  const d = await getDoc(doc(db, 'shared', 'data'));
  if (d.exists()) stockRows = d.data().stock || [];
}

console.log('BOM total:', bom.length, '| Stock total:', stockRows.length);

const stockNorm = new Set(stockRows.map(r => norm(r.codeERP)));
const examples = ['SP142--23--', 'SP110--185.1--', 'SP113--186.1--', '5/429', 'SP257--228--', 'SP044--103.2--', 'SP286-271-', 'SP100--175--', 'SP050--12/117--'];

for (const ex of examples) {
  const exBom = bom.filter(b => norm(b.codeERP) === norm(ex));
  const hasExact = stockNorm.has(norm(ex));
  // recherche floue dans le stock : le code "racine" ou contenance
  const base = ex.replace(/[-]+/g, '-').replace(/^-+|-+$/g, '');
  const fuzzy = stockRows
    .map(r => ({ code: r.codeERP, d: r.designation || '' }))
    .filter(r => norm(r.code) === norm(base) || norm(r.code).includes(base) || base.includes(norm(r.code).replace(/^0+/, '')) && norm(r.code).length >= 4);
  console.log(`\n${ex} -> BOM lignes: ${exBom.length} | dans stock EXACT: ${hasExact ? 'OUI' : 'NON'}`);
  if (fuzzy.length > 5) {
    console.log(`  candidats stock (${fuzzy.length}) ex:`, fuzzy.slice(0, 5).map(r => r.code + ' | ' + r.d).join('\n               '));
  } else if (fuzzy.length) {
    console.log('  candidats stock:', fuzzy.map(r => r.code + ' | ' + r.d).join(' || '));
  } else {
    console.log('  AUCUN candidat proche dans le stock');
  }
}

// combien de codes BOM (feuilles) absents du stock au total
const bomCodes = new Set(bom.map(b => norm(b.codeERP)));
let absent = 0, withFuzzy = 0;
for (const c of bomCodes) {
  if (!stockNorm.has(c)) {
    absent++;
    const base = c.replace(/^-+|-+$/g, '').replace(/-+/g, '-');
    const fz = stockRows.filter(r => norm(r.codeERP).replace(/-+/g,'-').replace(/^-+|-+$/g,'') === base);
    if (fz.length) withFuzzy++;
  }
}
console.log(`\nCodes BOM absents du stock: ${absent} (dont ${withFuzzy} avec un candidat quasi-identique apres nettoyage des tirets)`);

process.exit(0);