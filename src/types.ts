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
}

export interface StoredUser extends User {
  passwordHash: string;
}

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
  | 'MATIERE';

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

export type SharedKey = 'pdp' | 'bom' | 'stock' | 'stockTeinture' | 'correspondancePrepare';
export type SharedRows = PDPRow[] | BOMRow[] | StockRow[] | CorrespondanceRow[];

export interface SharedData {
  pdp: PDPRow[];
  bom: BOMRow[];
  stock: StockRow[];
  stockTeinture: StockRow[];
  correspondancePrepare: CorrespondanceRow[];
}

export type Tab =
  | 'dashboard'
  | 'pdp'
  | 'bom'
  | 'stock'
  | 'stockTeinture'
  | 'teinture'
  | 'besoinSF'
  | 'surplus'
  | 'kits'
  | 'correspondance';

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
