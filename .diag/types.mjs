// src/types.ts
var ADMIN_EMAILS = ["admin@mrp.com"];
var ENTITES = ["PLASTIQUE", "METAL", "EMBALLAGE"];
var allowedEntitesOf = (u) => {
  if (!u || !Array.isArray(u.entites)) return ENTITES;
  return ENTITES.filter((e) => u.entites.includes(e));
};
var ENTITE_META = {
  PLASTIQUE: {
    id: "PLASTIQUE",
    label: "PLASTIQUE",
    code: "PL",
    bomTypes: ["PLASTIQUE", "PLASTIQUE_FABRIQUE", "PLASTIQUE_IMPORTE", "SEMI"],
    description: "Semi-fini plastique : MRP, kits, teinture, correspondance pr\xE9par\xE9."
  },
  METAL: {
    id: "METAL",
    label: "METALE",
    code: "MT",
    bomTypes: ["METALE", "METAL_PREPARE", "METALISE"],
    description: "MRP simple : besoin = PDP \xD7 BOM m\xE9tal, stock m\xE9tal d\xE9di\xE9."
  },
  EMBALLAGE: {
    id: "EMBALLAGE",
    label: "EMBALLAGE",
    code: "EM",
    bomTypes: [],
    description: "R\xE9approvisionnement par soci\xE9t\xE9 : niveau cible, MOQ, articles \xE0 recevoir."
  }
};
var entiteOfBomType = (t) => {
  const v = String(t || "").trim().toUpperCase();
  for (const e of ENTITES) {
    if (ENTITE_META[e].bomTypes.includes(v)) return e;
  }
  return null;
};
var isMetalBomType = (t) => entiteOfBomType(t) === "METAL";
var isPlastiqueBomType = (t) => entiteOfBomType(t) === "PLASTIQUE";
export {
  ADMIN_EMAILS,
  ENTITES,
  ENTITE_META,
  allowedEntitesOf,
  entiteOfBomType,
  isMetalBomType,
  isPlastiqueBomType
};
