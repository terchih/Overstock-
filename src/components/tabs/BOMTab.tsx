import { useEffect, useState } from 'react';
import type { BOMRow, BOMType } from '../../types';
import { formatBOMType } from '../../utils/fmt';
import { backupBom, hasBomBackup, loadBomBackup } from '../../utils/store-supabase';
import type { BomStoreKey } from '../../utils/store-supabase';

interface Props {
  data: BOMRow[];
  onChange: (d: BOMRow[]) => void;
  onImport: () => void;
  isAdmin: boolean;
  /** Emplacement BOM (séparé par entité) pour sauvegarde/restauration */
  bomKey: BomStoreKey;
  /** Affichage des en-têtes : format ERP métal ou format standard */
  headerVariant?: 'default' | 'metal';
}

const TC: Record<BOMType, string> = {
  FINI: 'bg-green-100 text-green-700',
  SEMI: 'bg-blue-100 text-blue-700',
  PLASTIQUE: 'bg-yellow-100 text-yellow-700',
  PLASTIQUE_FABRIQUE: 'bg-yellow-100 text-yellow-700',
  PLASTIQUE_IMPORTE: 'bg-yellow-100 text-yellow-700',
  METALE: 'bg-slate-200 text-slate-800',
  METAL_PREPARE: 'bg-slate-300 text-slate-900',
  METALISE: 'bg-purple-100 text-purple-700',
  MATIERE: 'bg-gray-100 text-gray-600',
};

export default function BOMTab({ data, onChange, onImport, isAdmin, bomKey, headerVariant = 'default' }: Props) {
  const [search, setSearch] = useState('');
  const [hasBackup, setHasBackup] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isAdmin) return;
    void hasBomBackup(bomKey).then(setHasBackup);
  }, [isAdmin, bomKey, data.length]);

  const q = search.toLowerCase();
  const filtered = data.filter(r =>
    !q ||
    r.parentPF.toLowerCase().includes(q) ||
    r.codeERP.toLowerCase().includes(q) ||
    r.designation.toLowerCase().includes(q)
  );

  // Effacer : sauvegarde automatique AVANT suppression → restaurable
  const effacer = async () => {
    if (!window.confirm(`Supprimer toute la BOM (${data.length} lignes) ?\nUne sauvegarde sera créée et pourra être restaurée.`)) return;
    setBusy(true);
    try {
      await backupBom(bomKey, data);
      setHasBackup(true);
      onChange([]);
    } finally {
      setBusy(false);
    }
  };

  const restaurer = async () => {
    if (!window.confirm('Restaurer la dernière sauvegarde de la BOM ?\nLa BOM actuelle sera sauvegardée avant remplacement.')) return;
    setBusy(true);
    try {
      const bak = await loadBomBackup(bomKey);
      if (bak.length === 0) {
        window.alert('Aucune sauvegarde disponible.');
        return;
      }
      if (data.length > 0) await backupBom(bomKey, data);
      onChange(bak);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3 justify-between items-center">
        <div>
          <h2 className="text-lg font-bold text-gray-800">🗂️ Nomenclature (BOM)</h2>
          <p className="text-sm text-gray-500">
            {data.length} lignes{' '}
            {!isAdmin && <span className="ml-2 px-2 py-0.5 bg-slate-100 text-slate-600 rounded-full text-xs font-medium">🔒 Lecture seule</span>}
          </p>
        </div>
        {isAdmin && (
          <div className="flex gap-2 flex-wrap">
            <button onClick={onImport} disabled={busy} className="px-4 py-2 bg-violet-600 text-white rounded-xl text-sm font-semibold hover:bg-violet-700 disabled:opacity-40">📥 Importer</button>
            <button onClick={restaurer} disabled={busy || !hasBackup} title={hasBackup ? 'Restaurer la dernière sauvegarde' : 'Aucune sauvegarde disponible'} className="px-4 py-2 bg-blue-600 text-white rounded-xl text-sm font-semibold hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed">♻️ Restaurer</button>
            <button onClick={effacer} disabled={busy || data.length === 0} className="px-4 py-2 bg-red-600 text-white rounded-xl text-sm font-semibold hover:bg-red-700 disabled:opacity-40 disabled:cursor-not-allowed">🗑️ Supprimer</button>
          </div>
        )}
      </div>

      {!isAdmin && (
        <div className="bg-blue-50 border border-blue-200 rounded-xl px-4 py-3 text-sm text-blue-700 flex items-center gap-2">
          <span>🔒</span> La nomenclature est figée : seul un administrateur peut importer, supprimer ou restaurer.
        </div>
      )}
      {isAdmin && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3 text-sm text-emerald-700 flex items-center gap-2">
          <span>🛡️</span> Le bouton ♻️ Restaurer permet d'annuler.
        </div>
      )}

      <input
        value={search}
        onChange={e => setSearch(e.target.value)}
        className="w-full max-w-lg px-4 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
        placeholder="🔍 Rechercher par Code P-F, Code ERP ou Désignation…"
      />

      <div className="bg-white rounded-xl shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-800 text-white sticky top-0 z-10">
              <tr>
                {headerVariant === 'metal' ? (
                  <>
                    <th className="px-4 py-3 text-left text-xs font-semibold">CODE PRODUIT FINI</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold">Designation</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold">CODE SF</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold">Désignation</th>
                    <th className="px-4 py-3 text-center text-xs font-semibold">Quantité</th>
                  </>
                ) : (
                  <>
                    <th className="px-4 py-3 text-left text-xs font-semibold">Parent</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold">Code Composant</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold">Désignation</th>
                    <th className="px-4 py-3 text-center text-xs font-semibold">Qté</th>
                    <th className="px-4 py-3 text-center text-xs font-semibold">N-moule</th>
                    <th className="px-4 py-3 text-center text-xs font-semibold">Type</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filtered.map(row => (
                <tr key={row.id} className="hover:bg-gray-50">
                  <td className="px-4 py-2 font-mono text-xs font-semibold text-green-700">{row.parentPF}</td>
                  {headerVariant === 'metal' ? (
                    <>
                      <td className="px-4 py-2 text-xs text-gray-500">-</td>
                      <td className="px-4 py-2 font-mono text-xs">{row.codeERP}</td>
                      <td className="px-4 py-2 text-xs text-gray-600">{row.designation}</td>
                      <td className="px-4 py-2 text-center font-mono text-xs">{row.quantite}</td>
                    </>
                  ) : (
                    <>
                      <td className="px-4 py-2 font-mono text-xs">{row.codeERP}</td>
                      <td className="px-4 py-2 text-xs text-gray-600">{row.designation}</td>
                      <td className="px-4 py-2 text-center font-mono text-xs">{row.quantite}</td>
                      <td className="px-4 py-2 text-center font-mono text-xs">{row.nmoule || '-'}</td>
                      <td className="px-4 py-2 text-center">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${TC[row.type] || 'bg-gray-100 text-gray-600'}`}>{formatBOMType(row.type)}</span>
                      </td>
                    </>
                  )}
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={headerVariant === 'metal' ? 5 : 6} className="text-center py-12 text-gray-400">
                    {search ? 'Aucun résultat' : 'Aucune nomenclature'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {search && filtered.length > 0 && (
          <div className="px-4 py-2 bg-gray-50 text-xs text-gray-500 border-t">{filtered.length} résultat(s) sur {data.length}</div>
        )}
      </div>
    </div>
  );
}
