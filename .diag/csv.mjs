// src/utils/fmt.ts
var uid = () => Math.random().toString(36).slice(2, 9);
var parseNum = (raw) => {
  if (raw === void 0 || raw === null) return 0;
  let s = String(raw).trim();
  if (!s) return 0;
  s = s.replace(/[\s\u00A0\u202F\u2009']/g, "").replace(/[€$%]/g, "");
  if (s.includes(".") && s.includes(",")) {
    s = s.replace(/\./g, "").replace(",", ".");
  } else if (s.includes(",")) {
    s = s.replace(",", ".");
  }
  const n = parseFloat(s);
  return isNaN(n) ? 0 : n;
};
var detectSep = (line) => line.includes("	") ? "	" : line.includes(";") ? ";" : ",";
var weekLabel = (h) => {
  const m = h.match(/\d+/);
  return m ? "S" + m[0] : h.toUpperCase();
};

// src/utils/calc-emballage.ts
var CIBLE_MOIS_DEFAUT = 2;

// src/utils/csv.ts
var IMPORT_LABELS = {
  pdp: "PDP",
  bom: "BOM",
  stock: "Stock Plastique",
  stockTeinture: "Stock Teinture",
  stockMetal: "Stock M\xE9tal",
  emballage: "Emballage",
  correspondancePrepare: "Correspondance Pr\xE9par\xE9"
};
var IMPORT_HEADERS = {
  pdp: ["Atelier", "Chaine", "Marque", "Produit-fini", "Classe", "S23", "S24", "S25", "S26", "S27"],
  bom: ["Code P-F", "Code ERP", "D\xE9signation", "Quantit\xE9", "N-moule", "Type"],
  stock: ["Code ERP", "D\xE9signation", "Stock d'aujourd'hui"],
  stockTeinture: ["Code ERP", "D\xE9signation", "Stock"],
  stockMetal: ["Code ERP", "D\xE9signation", "Stock"],
  emballage: [
    "Soci\xE9t\xE9",
    "R\xE9f\xE9rence interne",
    "D\xE9signation",
    "Consommation mensuelle",
    "Consommation 2 mois",
    "Stock actuel",
    "Articles \xE0 recevoir",
    "Cible (mois)",
    "MOQ",
    "Conditionnement"
  ],
  correspondancePrepare: ["Code PF", "Code SFPP", "D\xE9signation SFPP", "Code SP", "D\xE9signation SP", "Quantit\xE9"]
};
var parsePDPCsv = (text) => {
  const lines = text.trim().split(/\r?\n/).filter(Boolean);
  if (lines.length < 2) return [];
  const sep = detectSep(lines[0]);
  const header = lines[0].split(sep).map((x) => x.trim().replace(/^"|"$/g, ""));
  const isWeekHeader = (h) => /^s?\d{1,3}$/i.test(h) || /^semaine\s*s?\d{1,3}$/i.test(h);
  const weekCols = header.map((h, i) => ({ label: weekLabel(h), idx: i })).filter((w) => isWeekHeader(header[w.idx]));
  const classeIdx = header.findIndex((h) => h.toLowerCase() === "classe");
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const c = lines[i].split(sep).map((x) => x.trim().replace(/^"|"$/g, ""));
    if (c.length < 5) continue;
    if (!c[3] && !c[0] && !c[1]) continue;
    let classe;
    if (classeIdx >= 0) {
      const v = (c[classeIdx] || "").toUpperCase();
      if (/^[ABC]$/.test(v)) classe = v;
    } else if (/^[ABC]$/.test((c[4] || "").toUpperCase())) {
      classe = (c[4] || "").toUpperCase();
    }
    const weeks = {};
    if (weekCols.length > 0) {
      weekCols.forEach((w) => {
        weeks[w.label] = parseNum(c[w.idx]);
      });
    } else {
      ["S23", "S24", "S25", "S26", "S27"].forEach((label, j) => {
        weeks[label] = parseNum(c[4 + j]);
      });
    }
    rows.push({
      id: uid(),
      atelier: c[0] || "",
      chaine: c[1] || "",
      marque: c[2] || "",
      produitFini: c[3] || "",
      ...classe && { classe },
      weeks
    });
  }
  return rows;
};
var parseBOMCsv = (text) => {
  const lines = text.trim().split(/\r?\n/).filter(Boolean);
  if (lines.length < 2) return [];
  const sep = detectSep(lines[0]);
  const mapType = (raw) => {
    const s = (raw || "").trim().toLowerCase();
    if (!s) return "MATIERE";
    if (s === "fini" || s === "finis") return "FINI";
    if (s.includes("semi")) return "SEMI";
    if (s.includes("metal") || s.includes("m\xE9tal")) {
      if (s.includes("prepar")) return "METAL_PREPARE";
      if (s.includes("metalise") || s.includes("m\xE9talise")) return "METALISE";
      return "METALE";
    }
    if (s.includes("importe") || s.includes("import")) return "PLASTIQUE_IMPORTE";
    if (s.includes("fabri") || s.includes("fabrique")) return "PLASTIQUE_FABRIQUE";
    if (s.includes("plasti")) return "PLASTIQUE";
    return "MATIERE";
  };
  return lines.slice(1).map((line) => {
    const c = line.split(sep).map((x) => x.trim().replace(/^"|"$/g, ""));
    let nmoule;
    let rawType;
    if (c.length >= 6) {
      nmoule = c[4] || "";
      rawType = c[5];
    } else {
      rawType = c[4];
    }
    return {
      id: uid(),
      parentPF: c[0] || "",
      codeERP: c[1] || "",
      designation: c[2] || "",
      quantite: parseNum(c[3]) || 1,
      ...nmoule && { nmoule },
      type: mapType(rawType)
    };
  }).filter((r) => r.parentPF && r.codeERP);
};
var parseStockCsv = (text) => {
  const lines = text.trim().split(/\r?\n/).filter(Boolean);
  if (lines.length < 2) return [];
  const sep = detectSep(lines[0]);
  return lines.slice(1).map((line) => {
    const c = line.split(sep).map((x) => x.trim().replace(/^"|"$/g, ""));
    return { id: uid(), codeERP: c[0] || "", designation: c[1] || "", stock: parseNum(c[2]) };
  }).filter((r) => r.codeERP);
};
var normHeader = (h) => (h || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
var EMBALLAGE_ALIASES = {
  societe: ["SOCIETE", "SITE", "ENTITE", "FILIALE"],
  reference: ["REFERENCE INTERNE", "REFERENCE", "REF", "CODE", "CODE ARTICLE", "ARTICLE"],
  designation: ["DESIGNATION", "LIBELLE", "INTITULE"],
  consoMensuelle: ["CONSOMMATION MENSUELLE", "CONSO MENSUELLE", "CONSOMMATION MENSUEL", "CONSO", "CONSOMMATION"],
  stockActuel: ["STOCK ACTUEL", "STOCK DISPONIBLE", "STOCK"],
  aRecevoir: [
    "ARTICLES A RECEVOIR",
    "ARTICLES A RECOIR",
    "A RECEVOIR",
    "A RECEVIR",
    "QUANTITE A RECEVOIR",
    "EN COMMANDE",
    "BON DE COMMANDE",
    "COMMANDES EN COURS"
  ],
  cibleMois: ["CIBLE MOIS", "CIBLE", "COUVERTURE CIBLE", "STOCK CIBLE MOIS", "HORIZON MOIS"],
  moq: ["MOQ", "QUANTITE MINIMALE", "QTE MIN", "MINIMUM", "MIN COMMANDE"],
  multiple: ["CONDITIONNEMENT", "MULTIPLE", "COLISAGE", "QTE PAR COLIS", "EMBALLAGE UNITAIRE"]
};
var EMBALLAGE_CALC_COLS = [
  "CONSOMMATION 2 MOIS",
  "CONSO 2 MOIS",
  "COUVERTURE DE STOCK",
  "COUVERTURE",
  "COUVERTURE DE STOCK COMMANDE",
  "QUANTITE A COMMANDER",
  "ETAT DE STOCK"
];
var parseEmballageCsv = (text) => {
  const lines = text.replace(/\r/g, "").split("\n").filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];
  const sep = detectSep(lines[0]);
  const header = lines[0].split(sep).map((x) => x.trim().replace(/^"|"$/g, ""));
  const normHead = header.map(normHeader);
  const colIndex = {};
  Object.keys(EMBALLAGE_ALIASES).forEach((field) => {
    const idx = normHead.findIndex((h) => EMBALLAGE_ALIASES[field].some((a) => h === a || h.startsWith(a + " ")));
    if (idx >= 0) colIndex[field] = idx;
  });
  const useHeader = Object.keys(colIndex).length > 0;
  const at = (c, field, fallback) => {
    const i = colIndex[field];
    return useHeader ? i !== void 0 ? c[i] ?? "" : "" : c[fallback] ?? "";
  };
  const allAliases = Object.values(EMBALLAGE_ALIASES).flat();
  const isHeaderRow = (c) => {
    const first = normHeader(c[0] || "");
    if (!first) return false;
    return allAliases.includes(first) || EMBALLAGE_CALC_COLS.includes(first);
  };
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const c = lines[i].split(sep).map((x) => x.trim().replace(/^"|"$/g, ""));
    if (!c.length) continue;
    if (isHeaderRow(c)) continue;
    const reference = at(c, "reference", 1);
    if (!reference) continue;
    const cible = parseNum(at(c, "cibleMois", 7));
    rows.push({
      id: uid(),
      societe: at(c, "societe", 0) || "",
      reference,
      designation: at(c, "designation", 2) || "",
      consoMensuelle: parseNum(at(c, "consoMensuelle", 3)),
      stockActuel: parseNum(at(c, "stockActuel", 5)),
      aRecevoir: Math.max(0, parseNum(at(c, "aRecevoir", 6))),
      cibleMois: cible > 0 ? cible : CIBLE_MOIS_DEFAUT,
      moq: Math.max(0, parseNum(at(c, "moq", 8))),
      multiple: Math.max(1, parseNum(at(c, "multiple", 9)) || 1)
    });
  }
  return rows;
};
var parseCorrespondanceCsv = (text) => {
  const lines = text.trim().split(/\r?\n/).filter(Boolean);
  if (lines.length < 2) return [];
  const sep = detectSep(lines[0]);
  const normEnum = (v, def, allowed) => {
    const s = String(v || "").trim().toUpperCase();
    return allowed.includes(s) ? s : def;
  };
  return lines.slice(1).map((line) => {
    const c = line.split(sep).map((x) => x.trim().replace(/^"|"$/g, ""));
    if (!c[1] && !c[3]) return null;
    return {
      id: uid(),
      codePF: c[0] || "",
      codeSFPP: c[1] || "",
      designationSFPP: c[2] || "",
      codeSP: c[3] || "",
      designationSP: c[4] || "",
      quantite: parseNum(c[5]) || 1,
      prepareExiste: normEnum(c[6], "OUI", ["OUI", "NON", "A_VERIFIER"]),
      consommeDansPF: normEnum(c[7], "A_VERIFIER", ["OUI", "NON", "A_VERIFIER"]),
      source: normEnum(c[8], "MANUEL", ["MANUEL", "BOM", "AUTOMATIQUE", "A_VERIFIER"]),
      confiance: normEnum(c[9], "A_VERIFIER", ["CERTAIN", "PROBABLE", "A_VERIFIER"]),
      commentaire: c[10] || "",
      actif: !(String(c[11] || "").toUpperCase() === "NON")
    };
  }).filter((r) => r !== null && Boolean(r.codeSFPP || r.codeSP));
};
export {
  IMPORT_HEADERS,
  IMPORT_LABELS,
  parseBOMCsv,
  parseCorrespondanceCsv,
  parseEmballageCsv,
  parsePDPCsv,
  parseStockCsv
};
