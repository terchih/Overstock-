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
  // Colonnes RÉELLEMENT exportées par EmballageTab.exportXlsx.
  // « Consommation 2 mois » n'existe pas : colonne calculée, non stockée.
  emballage: [
    "Soci\xE9t\xE9",
    "R\xE9f\xE9rence interne",
    "D\xE9signation",
    "Consommation mensuelle",
    "Stock actuel",
    "Articles \xE0 recevoir",
    "Cible (mois)",
    "MOQ",
    "Conditionnement"
  ],
  correspondancePrepare: ["Code PF", "Code SFPP", "D\xE9signation SFPP", "Code SP", "D\xE9signation SP", "Quantit\xE9"]
};
var splitCsvLine = (line, sep) => {
  const out = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i++;
        } else inQuotes = false;
      } else cur += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === sep) {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out.map((s) => s.trim());
};
var parseCsvMatrix = (text) => {
  const lines = text.replace(/\r\n/g, "\n").replace(/\r/g, "").split("\n").filter((l) => l.trim().length > 0);
  if (lines.length === 0) return [];
  let sep = detectSep(lines[0]);
  if (splitCsvLine(lines[0], sep).length <= 1 && lines.length > 1) {
    const alt = [";", "	", ","].find((s) => splitCsvLine(lines[1], s).length > 1);
    if (alt) sep = alt;
  }
  return lines.map((l) => splitCsvLine(l, sep));
};
var matrixToCsvText = (m) => {
  const flat = m.map((r) => r.map((c) => String(c ?? "").replace(/[\r\n]+/g, " ").trim()));
  const sep = [";", "	", ","].find((s) => !flat.some((r) => r.some((c) => c.includes(s)))) ?? ";";
  const esc = (c) => c.includes('"') ? `"${c.replace(/"/g, '""')}"` : c;
  return flat.map((r) => r.map(esc).join(sep)).join("\n");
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
  societe: ["SOCIETE", "SITE", "ENTITE", "FILIALE", "ENTREPRISE", "RAISON SOCIALE", "NOM SOCIETE"],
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
var EMBALLAGE_FIELD_LABELS = {
  societe: "Soci\xE9t\xE9",
  reference: "R\xE9f\xE9rence interne",
  designation: "D\xE9signation",
  consoMensuelle: "Consommation mensuelle",
  stockActuel: "Stock actuel",
  aRecevoir: "Articles \xE0 recevoir",
  cibleMois: "Cible (mois)",
  moq: "MOQ",
  multiple: "Conditionnement"
};
var EMBALLAGE_REQUIRED = [
  "reference",
  "designation",
  "consoMensuelle",
  "stockActuel",
  "aRecevoir"
];
var EMBALLAGE_CALC_COLS = [
  "CONSOMMATION 2 MOIS",
  "CONSO 2 MOIS",
  "COUVERTURE DE STOCK",
  "COUVERTURE",
  "COUVERTURE DE STOCK COMMANDE",
  "QUANTITE A COMMANDER",
  "ETAT DE STOCK"
];
var isCalcCol = (normalized) => EMBALLAGE_CALC_COLS.some((a) => normalized === a || normalized.startsWith(a + " "));
var emptyReport = () => ({
  rows: 0,
  skipped: 0,
  noConso: 0,
  unknownHeaders: [],
  ignoredHeaders: [],
  missingFields: [],
  fatal: null
});
var rowsFromEmballageMatrix = (matrix, opts = {}) => {
  const report = emptyReport();
  if (matrix.length < 2) {
    report.fatal = "Fichier vide ou sans aucune ligne de donn\xE9es.";
    return { rows: [], report };
  }
  const header = matrix[0];
  const normHead = header.map(normHeader);
  const isCalc = normHead.map(isCalcCol);
  const colIndex = {};
  const matched = /* @__PURE__ */ new Set();
  Object.keys(EMBALLAGE_ALIASES).forEach((field) => {
    const aliases = EMBALLAGE_ALIASES[field];
    const exact = normHead.findIndex((h) => aliases.includes(h));
    const idx = exact >= 0 ? exact : normHead.findIndex((h, i) => !isCalc[i] && aliases.some((a) => h.startsWith(a + " ")));
    if (idx >= 0) {
      colIndex[field] = idx;
      matched.add(idx);
    }
  });
  normHead.forEach((h, i) => {
    if (!h || matched.has(i)) return;
    if (isCalc[i]) report.ignoredHeaders.push(header[i]);
    else report.unknownHeaders.push(header[i]);
  });
  if (Object.keys(colIndex).length === 0) {
    report.fatal = `Aucune colonne reconnue. En-t\xEAtes attendus : ${Object.values(EMBALLAGE_ALIASES).flat().slice(0, 6).join(", ")}\u2026`;
    return { rows: [], report };
  }
  EMBALLAGE_REQUIRED.filter((f) => colIndex[f] === void 0).forEach((f) => report.missingFields.push(EMBALLAGE_FIELD_LABELS[f]));
  if (colIndex.societe === void 0 && !opts.defaultSociete?.trim()) {
    report.missingFields.push(EMBALLAGE_FIELD_LABELS.societe);
  }
  if (colIndex.reference === void 0) {
    report.fatal = "Colonne \xAB R\xE9f\xE9rence interne \xBB introuvable.";
    return { rows: [], report };
  }
  if (colIndex.consoMensuelle === void 0) {
    report.fatal = "Colonne \xAB Consommation mensuelle \xBB introuvable.";
    return { rows: [], report };
  }
  const refIdx = colIndex.reference;
  const at = (c, field) => {
    const i = colIndex[field];
    return i === void 0 ? "" : c[i] ?? "";
  };
  const allAliases = Object.values(EMBALLAGE_ALIASES).flat();
  const isHeaderRow = (c) => {
    const refHead = normHeader(c[refIdx] || "");
    if (refHead && EMBALLAGE_ALIASES.reference.some((a) => refHead === a)) return true;
    const first = normHeader(c[0] || "");
    if (!first) return false;
    return allAliases.includes(first) || isCalcCol(first);
  };
  const defaultSociete = (opts.defaultSociete || "").trim();
  const rows = [];
  for (let i = 1; i < matrix.length; i++) {
    const c = matrix[i];
    if (!c.length) continue;
    if (isHeaderRow(c)) {
      report.skipped++;
      continue;
    }
    const reference = at(c, "reference");
    if (!reference) {
      report.skipped++;
      continue;
    }
    const consoMensuelle = parseNum(at(c, "consoMensuelle"));
    if (consoMensuelle <= 0) report.noConso++;
    const cible = parseNum(at(c, "cibleMois"));
    rows.push({
      id: uid(),
      societe: at(c, "societe") || defaultSociete,
      reference,
      designation: at(c, "designation"),
      consoMensuelle,
      stockActuel: parseNum(at(c, "stockActuel")),
      aRecevoir: Math.max(0, parseNum(at(c, "aRecevoir"))),
      cibleMois: cible > 0 ? cible : CIBLE_MOIS_DEFAUT,
      moq: Math.max(0, parseNum(at(c, "moq"))),
      multiple: Math.max(1, parseNum(at(c, "multiple")) || 1)
    });
  }
  report.rows = rows.length;
  if (rows.length === 0) report.fatal = "Aucune ligne exploitable (r\xE9f\xE9rence vide partout).";
  return { rows, report };
};
var parseEmballageCsv = (text) => rowsFromEmballageMatrix(parseCsvMatrix(text)).rows;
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
  matrixToCsvText,
  parseBOMCsv,
  parseCorrespondanceCsv,
  parseCsvMatrix,
  parseEmballageCsv,
  parsePDPCsv,
  parseStockCsv,
  rowsFromEmballageMatrix,
  splitCsvLine
};
