// Données de démonstration (chargées si la base est vide)

import { uid } from './fmt';
import type { PDPRow, BOMRow, StockRow } from '../types';

export const demoPDP = (): PDPRow[] => [
  { id: uid(), atelier:'A1', chaine:'C1', marque:'M1', produitFini:'D071', weeks:{ S23:141200, S24:152000, S25:190000, S26:152000, S27:190000 } },
  { id: uid(), atelier:'A1', chaine:'C1', marque:'M1', produitFini:'D080', weeks:{ S24:600 } },
  { id: uid(), atelier:'A1', chaine:'C1', marque:'M1', produitFini:'D081', weeks:{ S24:260 } },
  { id: uid(), atelier:'A1', chaine:'C1', marque:'M1', produitFini:'D082', weeks:{ S26:3980 } },
  { id: uid(), atelier:'A1', chaine:'C1', marque:'M1', produitFini:'FA02', weeks:{ S25:15000, S26:15000, S27:27245 } },
  { id: uid(), atelier:'A1', chaine:'C1', marque:'M1', produitFini:'FA04', weeks:{ S27:16525 } },
  { id: uid(), atelier:'A2', chaine:'C2', marque:'M2', produitFini:'FE26', weeks:{ S24:1197 } },
  { id: uid(), atelier:'A2', chaine:'C2', marque:'M2', produitFini:'FEV26', weeks:{ S26:471 } },
  { id: uid(), atelier:'A2', chaine:'C2', marque:'M2', produitFini:'DS:BP', weeks:{ S26:3100 } },
  { id: uid(), atelier:'A2', chaine:'C2', marque:'M2', produitFini:'DS:DA', weeks:{ S23:5000, S24:5000, S26:3000 } },
  { id: uid(), atelier:'A2', chaine:'C2', marque:'M2', produitFini:'DS:PT', weeks:{ S23:500, S24:20000 } },
];

export const demoBOM = (): BOMRow[] => [
  { id: uid(), parentPF:'D071', codeERP:'SP050-12117', designation:'Corps Fiche Mâle (BOUCHON)', quantite:1, type:'SEMI' },
  { id: uid(), parentPF:'D071', codeERP:'SUP-001', designation:'Support Plastique', quantite:1, type:'MATIERE' },
  { id: uid(), parentPF:'SP050-12117', codeERP:'PLA-050', designation:'Plastique brut SP050', quantite:1, type:'PLASTIQUE' },
  { id: uid(), parentPF:'SP050-12117', codeERP:'ADD-01', designation:'Additif durcisseur', quantite:0.05, type:'MATIERE' },
  { id: uid(), parentPF:'FA02', codeERP:'SP214-79', designation:'Fond + Couvercle 02', quantite:1, type:'SEMI' },
  { id: uid(), parentPF:'FA04', codeERP:'SP194-57', designation:'Fond + Couvercle 04', quantite:1, type:'SEMI' },
  { id: uid(), parentPF:'FE26', codeERP:'SP239-94', designation:'Fond TDB ENCASTRÉ', quantite:1, type:'SEMI' },
  { id: uid(), parentPF:'FE26', codeERP:'SP237-93.1', designation:'Couvercle TDB', quantite:1, type:'SEMI' },
  { id: uid(), parentPF:'DS:BP', codeERP:'SPP011-326', designation:'Cage Interrupteur D/L', quantite:1, type:'PLASTIQUE' },
  { id: uid(), parentPF:'DS:PT', codeERP:'SPP005-328', designation:'Porte Mécanisme Prise D/L', quantite:1, type:'PLASTIQUE' },
];

export const demoStock = (): StockRow[] => [
  { id: uid(), codeERP:'SP050-12117', designation:'Corps Fiche Mâle 16A D071', stock:10800 },
  { id: uid(), codeERP:'SP214-79', designation:'Fond + Couvercle 02 Départs APPARENT', stock:1320 },
  { id: uid(), codeERP:'SP194-57', designation:'Fond + Couvercle 04 Départs APPARENT', stock:1120 },
  { id: uid(), codeERP:'SP239-94', designation:'Fond TDB ENCASTRÉ 26 dép.', stock:203 },
  { id: uid(), codeERP:'SP237-93.1', designation:'Couvercle TDB 26 départs', stock:335 },
  { id: uid(), codeERP:'SPP011-326', designation:'Cage Interrupteur D/L', stock:45000 },
  { id: uid(), codeERP:'SPP005-328', designation:'Porte Mécanisme Prise D/L', stock:19500 },
  { id: uid(), codeERP:'SFPP001', designation:'Stock préparé déjà intégré', stock:5000 },
];

export const demoStockTeinture = (): StockRow[] => [
  { id: uid(), codeERP:'SP050-12117-M', designation:'Corps Fiche Mâle 16A D071 (Métalisé)', stock:2000 },
];
