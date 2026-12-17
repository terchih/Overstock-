// ─────────────────────────────────────────────────────────────────
// Types du projet MRP
// ─────────────────────────────────────────────────────────────────
export type Role = 'admin' | 'user';

export interface User {
  id: string;
  email: string;
  name: string;
  createdAt: string;
  role: Role;
  /**
   * Entités ERP visibles par cet utilisateur.
   * - `undefined` (absent)  → toutes les entités (comportement par défaut).
   * - `[]`                   → aucune entité.
   * - sinon                  → la liste exacte.
   */
  entites?: Entite[];
}

export interface StoredUser extends User {
}

/**
 * Comptes autorisés à voir et utiliser l'onglet « Accès ».
 * Liste blanche sur l'email, indépendante du rôle `admin` : promouvoir un
 * utilisateur en admin (droits de modification de la BOM) ne lui donne pas
 * pour autant le droit de gérer les autres comptes.
 */
export const ADMIN_EMAILS = ['admin@mrp.com'];

export interface PDPRow {
  id: string;
  atelier: string;
  chaine: string;
  marque: string;
  produitFini: string;
  classe?: string;
  weeks: Record<string, number>;
}

export type BOMType =
  | 'FINI'
  | 'SEMI'
  | 'PLASTIQUE'
  | 'PLASTIQUE_FABRIQUE'
  | 'PLASTIQUE_IMPORTE'
  | 'METALISE'
  | 'METALE'
  | 'METAL_PREPARE'
  | 'MATIERE';

// ── Entités ERP : chaque entité a ses propres onglets, ses données et son calcul ──
export type Entite = 'PLASTIQUE' | 'METAL' | 'EMBALLAGE';

export const ENTITES: Entite[] = ['PLASTIQUE', 'METAL', 'EMBALLAGE'];

/**
 * Entités visibles par un utilisateur.
 * Règle absente → toutes les entités. Tableau vide → aucune.
 * Les valeurs inconnues sont ignorées, l'ordre d'affichage est normalisé.
 */
export const allowedEntitesOf = (u: { entites?: Entite[] } | null | undefined): Entite[] => {
  if (!u || !Array.isArray(u.entites)) return ENTITES;
  return ENTITES.filter(e => u.entites!.includes(e));
};

export interface EntiteMeta {
  id: Entite;
  label: string;
  /** Code court affiché dans la pastille de l'en-tête */
  code: string;
  /** Types BOM qui appartiennent à l'entité */
  bomTypes: BOMType[];
  description: string;
}

export const ENTITE_META: Record<Entite, EntiteMeta> = {
  PLASTIQUE: {
    id: 'PLASTIQUE',
    label: 'PLASTIQUE',
    code: 'PL',
    bomTypes: ['PLASTIQUE', 'PLASTIQUE_FABRIQUE', 'PLASTIQUE_IMPORTE', 'SEMI'],
    description: 'Semi-fini plastique : MRP, kits, teinture, correspondance préparé.',
  },
  METAL: {
    id: 'METAL',
    label: 'METALE',
    code: 'MT',
    bomTypes: ['METALE', 'METAL_PREPARE', 'METALISE'],
    description: 'MRP simple : besoin = PDP × BOM métal, stock métal dédié.',
  },
  EMBALLAGE: {
    id: 'EMBALLAGE',
    label: 'EMBALLAGE',
    code: 'EM',
    bomTypes: [],
    description: 'Réapprovisionnement par société : niveau cible, MOQ, articles à recevoir.',
  },
};

/** Entité d'un type BOM (null = hors périmètre des 3 entités) */
export const entiteOfBomType = (t: string | undefined): Entite | null => {
  const v = String(t || '').trim().toUpperCase();
  for (const e of ENTITES) {
    if (ENTITE_META[e].bomTypes.includes(v as BOMType)) return e;
  }
  return null;
};

export const isMetalBomType = (t: string | undefined): boolean => entiteOfBomType(t) === 'METAL';
export const isPlastiqueBomType = (t: string | undefined): boolean => entiteOfBomType(t) === 'PLASTIQUE';

export interface BOMRow {
  id: string;
  parentPF: string;
  codeERP: string;
  designation: string;
  quantite: number;
  type: BOMType;
  nmoule?: string;
}

export interface StockRow {
  id: string;
  codeERP: string;
  designation: string;
  stock: number;
  emplacement?: string;
}

// ── Emballage : réapprovisionnement par société (table dédiée, hors BOM) ──
export interface EmballageRow {
  id: string;
  /** Société (MONO ELECTRIC, BMS ELECTRIC, …) */
  societe: string;
  /** Référence interne article d'emballage (LEM001, LEM020a, …) */
  reference: string;
  designation: string;
  /** Consommation mensuelle moyenne */
  consoMensuelle: number;
  /** Stock actuel (position physique) */
  stockActuel: number;
  /** Articles à recevoir (commandes en cours, confirmées) */
  aRecevoir: number;
  /** Couverture cible en mois (défaut 2) */
  cibleMois: number;
  /** Quantité minimale de commande */
  moq: number;
  /** Conditionnement : arrondi de la commande à ce multiple */
  multiple: number;
}

/** Ligne d'emballage calculée (colonnes du tableau de gestion) */
export interface EmballageComputed extends EmballageRow {
  conso2Mois: number;
  couverture: number | null;
  couvPlusCmd: number | null;
  qteCommander: number;
  qteFinale: number;
  etat: EmballageEtat;
}

export type EmballageEtat = 'LANCER_COMMANDE' | 'STOCK_NORMAL' | 'SANS_CONSO';

export type BesoinsNet = Record<string, number>;

export interface SurplusRow {
  id: string;
  codeERP: string;
  codePF: string;
  designation: string;
  stock: number;
  besoinsNet: BesoinsNet;
  besoinTotal: number;
  surplusStock: number;
  nmoule?: string;
}

export interface KitComponent {
  codeERP: string;
  designation: string;
  quantite: number;
  stock: number;
  stockTotal: number;
  besoinPDP: number;
  surplus: number;
  kitsPossibles: number;
  manquant: number;
  estLimitant: boolean;
  stockDisponible: number; 
  stockAlloue: number;     
  stockRestant: number;    
}

export interface KitRow {
  id: string;
  atelier: string;
  chaine: string;
  marque: string;
  produitFini: string;
  classe?: string;
  maxKits: number;
  status: 'MANQUE' | 'BOM MANQUANTE' | 'COMPLET';
  composantLimitant: string;
  components: KitComponent[];
}

export type SharedKey =
  | 'pdp'
  | 'bomPlastique'
  | 'bomEmballage'
  | 'bomMetal'
  | 'stock'
  | 'stockTeinture'
  | 'stockMetal'
  | 'emballage'
  | 'correspondancePrepare';
export type SharedRows = PDPRow[] | BOMRow[] | StockRow[] | EmballageRow[] | CorrespondanceRow[];

export interface SharedData {
  pdp: PDPRow[];
  bomPlastique: BOMRow[];
  bomEmballage: BOMRow[];
  bomMetal: BOMRow[];
  stock: StockRow[];
  stockTeinture: StockRow[];
  stockMetal: StockRow[];
  emballage: EmballageRow[];
  correspondancePrepare: CorrespondanceRow[];
}

export type Tab =
  | 'dashboard'
  | 'pdp'
  | 'bom'
  | 'stock'
  | 'stockTeinture'
  | 'stockMetal'
  | 'emballage'
  | 'teinture'
  | 'besoinSF'
  | 'surplus'
  | 'surplusMetal'
  | 'surplusEmballage'
  | 'kits'
  | 'correspondance'
  | 'acces';

// ── Table CORRESPONDANCE_PREPARE (SP ↔ SFPP, maintenue par l'utilisateur) ──

export type PrepareExists = 'OUI' | 'NON' | 'A_VERIFIER';
export type PrepareSource = 'MANUEL' | 'BOM' | 'AUTOMATIQUE' | 'A_VERIFIER';
export type PrepareConfiance = 'CERTAIN' | 'PROBABLE' | 'A_VERIFIER';
export type TypeBesoin = 'BESOIN_SP' | 'BESOIN_SFPP' | 'AUCUN_BESOIN' | 'A_VERIFIER';

export interface CorrespondanceRow {
  id: string;
  /** PF qui consomme le composant (contexte, vue métier) */
  codePF: string;
  /** Code NON préparé (SP) */
  codeSP: string;
  designationSP: string;
  /** Code PRÉPARÉ (SFPP) */
  codeSFPP: string;
  designationSFPP: string;
  /** Quantité consommée dans le PF (depuis la table d'origine) */
  quantite: number;
  prepareExiste: PrepareExists;
  consommeDansPF: PrepareExists;
  source: PrepareSource;
  confiance: PrepareConfiance;
  commentaire: string;
  actif: boolean;
}

// ── Moteur MRP — vérification PDP / BOM / Stock ─────────────────

export type MrpStatus =
  | 'SURPLUS'
  | 'SURPLUS_FAIBLE'
  | 'MANQUANT'
  | 'RUPTURE_PDP'
  | 'BOM_MANQUANTE'
  | 'CODE_ERP_MANQUANT'
  | 'DOUBLON_BOM'
  | 'DONNEE_INCOHERENTE';

export interface MrpTraceRow {
  pf: string;
  designationPF: string;
  quantite: number;
  besoinsNet: BesoinsNet;
  besoinTotal: number;
}

export interface MrpWeekFlow {
  week: string;
  debut: number;
  besoin: number;
  fin: number;
}

export interface MrpComponent {
  codeERP: string;
  designation: string;
  type: string;
  nmoule?: string;
  stock: number | null;
  besoinsNet: BesoinsNet;
  besoinTotal: number;
  surplus: number | null;
  status: MrpStatus;
  ruptureWeek?: string;
  rupture: boolean;
  stockFlow: MrpWeekFlow[];
  trace: MrpTraceRow[];
  duplicates: number;
  pfCount: number;
  // ── PRÉPARÉ / NON PRÉPARÉ (SFPP / SP) ──
  isPrepare: boolean;
  prepareExiste: PrepareExists;
  prepareCode: string | null;
  prepareDesignation: string | null;
  prepareConsommePF: PrepareExists;
  prepareSource: PrepareSource;
  prepareConfiance: PrepareConfiance;
  codeUtilise: string;
  typeBesoin: TypeBesoin;
  stockPrepare: number | null;
  besoinSP: number;
  besoinSFPP: number;
  explication: string;
}

export interface PreparedProposal {
  id: string;
  codeSP: string;
  designationSP: string;
  codeSFPP: string | null;
  designationSFPP: string | null;
  consommePF: PrepareExists;
  motif: string;
  action: string;
}

export interface MrpPfline {
  pf: string;
  designationPF: string;
  besoinsNet: BesoinsNet;
  besoinTotal: number;
  hasBOM: boolean;
  nbComponents: number;
}

export interface MrpQuality {
  nbPF: number;
  nbPFWithBOM: number;
  nbPFWithoutBOM: string[];
  nbComponents: number;
  nbComponentsWithStock: number;
  nbComponentsWithoutStock: string[];
  nbDoublons: number;
  doublons: { pf: string; codeERP: string; count: number }[];
  nbRuptures: number;
  nbSurplus: number;
  nbRuptureHebdo: number;
  ruptures: string[];
}

export interface MrpCheck {
  id: number;
  label: string;
  ok: boolean;
  detail: string;
}

export interface MrpResult {
  weeks: string[];
  pfView: MrpPfline[];
  components: MrpComponent[];
  quality: MrpQuality;
  checks: MrpCheck[];
  /** Propositions de correspondances/modifications — jamais appliquées automatiquement */
  preparedProposals: PreparedProposal[];
}

// ── MRP Métal (simple : PDP × BOM métal, stock métal dédié) ──
export interface MetalComponent {
  codeERP: string;
  designation: string;
  type: string;
  nmoule?: string;
  stock: number | null;
  besoinsNet: BesoinsNet;
  besoinTotal: number;
  surplus: number | null;
  status: MrpStatus;
  rupture: boolean;
  ruptureWeek?: string;
  trace: MrpTraceRow[];
  pfCount: number;
}

export interface MetalQuality {
  nbComponents: number;
  nbWithStock: number;
  nbWithoutStock: string[];
  nbRuptures: number;
  nbSurplus: number;
  nbRuptureHebdo: number;
}

export interface MetalResult {
  weeks: string[];
  components: MetalComponent[];
  quality: MetalQuality;
}
