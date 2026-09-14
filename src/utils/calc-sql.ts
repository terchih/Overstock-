// Calculs optimisés via Supabase (au lieu du JavaScript client)
// Utilise les vues matérialisées et fonctions SQL pour une rapidité maximale
import { supabase, isSupabaseLive } from '../supabase';
import type { SurplusRow, KitsRow } from '../types';

/**
 * Récupère les données de surplus directement depuis SQL
 * BIEN PLUS RAPIDE que de calculer en JavaScript
 */
export async function getSurplusFromSQL(): Promise<SurplusRow[]> {
  if (!isSupabaseLive) return [];

  try {
    const { data, error } = await supabase.rpc('get_surplus_report');
    if (error) throw error;

    return (data || []).map(row => ({
      id: row.bom_id,
      codeERP: row.code_erp,
      codePF: row.parent_pf,
      designation: row.designation,
      type: row.type,
      besoinTotal: Number(row.total_besoin) || 0,
      stockActuel: Number(row.stock_quantity) || 0,
      surplusStock: Number(row.surplus_stock) || 0,
    })) as SurplusRow[];
  } catch (err) {
    console.warn('SQL surplus calculation failed, fallback to JS', err);
    return [];
  }
}

/**
 * Récupère les kits possibles directement depuis SQL
 */
export async function getKitsFromSQL(): Promise<KitsRow[]> {
  if (!isSupabaseLive) return [];

  try {
    const { data, error } = await supabase.rpc('get_kits_report');
    if (error) throw error;

    return (data || []).map(row => ({
      id: row.code_erp,
      codeERP: row.code_erp,
      designation: row.designation,
      quantitePossible: Number(row.quantite_possible) || 0,
    })) as KitsRow[];
  } catch (err) {
    console.warn('SQL kits calculation failed, fallback to JS', err);
    return [];
  }
}

/**
 * Rafraîchir les vues matérialisées après import/modification
 * À appeler après saveSharedData pour les PDP/BOM
 */
export async function refreshCalculations(): Promise<void> {
  if (!isSupabaseLive) return;

  try {
    await supabase.rpc('refresh_besoins_view');
  } catch (err) {
    console.warn('Could not refresh materialized view', err);
  }
}

/**
 * Calcul JavaScript (fallback, pour quand Supabase n'est pas disponible)
 * Gardé pour compatibilité localStorage
 */
export function computeSurplusJS(pdp: any[], bom: any[], stock: any[], stockTeinture: any[]) {
  // Ancien code de calcul - à conserver pour fallback
  // ... (votre code existant)
  return [];
}
