// src/utils/prepare.ts
var normCode = (code) => (code || "").trim().toUpperCase();

// src/utils/calc-metal.ts
var normSociete = (s) => (s || "").trim().toUpperCase().replace(/\s+/g, " ");

// src/utils/calc-emballage.ts
var CIBLE_MOIS_DEFAUT = 2;
var num = (v, def = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : def;
};
var arrondiMultiple = (qte, multiple) => {
  const m = Math.max(1, Math.floor(num(multiple, 1)));
  if (m === 1) return Math.ceil(qte);
  return Math.ceil(qte / m) * m;
};
var computeEmballage = (rows) => rows.map((r) => {
  const conso = num(r.consoMensuelle);
  const stock = num(r.stockActuel);
  const aRecevoir = Math.max(0, num(r.aRecevoir));
  const cibleMois = num(r.cibleMois, CIBLE_MOIS_DEFAUT) || CIBLE_MOIS_DEFAUT;
  const moq = Math.max(0, num(r.moq));
  const multiple = Math.max(1, Math.floor(num(r.multiple, 1)));
  const conso2Mois = conso * cibleMois;
  const couverture = conso > 0 ? stock / conso : null;
  const couvPlusCmd = conso > 0 ? (stock + aRecevoir) / conso : null;
  const qteCommander = Math.max(0, conso * cibleMois - (stock + aRecevoir));
  const qteFinale = qteCommander > 0 ? arrondiMultiple(Math.max(qteCommander, moq), multiple) : 0;
  let etat;
  if (conso <= 0) etat = "SANS_CONSO";
  else if (qteCommander > 0) etat = "LANCER_COMMANDE";
  else etat = "STOCK_NORMAL";
  return {
    ...r,
    conso2Mois,
    couverture,
    couvPlusCmd,
    qteCommander,
    qteFinale,
    etat
  };
});
var societesOf = (rows) => [...new Set(rows.map((r) => r.societe).filter(Boolean))].sort((a, b) => normSociete(a).localeCompare(normSociete(b)));
var kpisEmballage = (rows) => {
  const totalConso = rows.reduce((a, r) => a + r.consoMensuelle, 0);
  const totalStock = rows.reduce((a, r) => a + r.stockActuel, 0);
  const totalRec = rows.reduce((a, r) => a + r.aRecevoir, 0);
  return {
    nbRefs: rows.length,
    totalConsoMensuelle: totalConso,
    totalStock,
    totalARecevoir: totalRec,
    totalQteCommander: rows.reduce((a, r) => a + r.qteFinale, 0),
    nbCommande: rows.filter((r) => r.etat === "LANCER_COMMANDE").length,
    nbNormal: rows.filter((r) => r.etat === "STOCK_NORMAL").length,
    nbSansConso: rows.filter((r) => r.etat === "SANS_CONSO").length,
    couvertureGlobale: totalConso > 0 ? (totalStock + totalRec) / totalConso : null
  };
};
var emballageKey = (r) => [normSociete(r.societe), normCode(r.reference)].join("|");
export {
  CIBLE_MOIS_DEFAUT,
  arrondiMultiple,
  computeEmballage,
  emballageKey,
  kpisEmballage,
  societesOf
};
