import { useMemo, useState } from 'react';
import type { SurplusRow } from '../../types';
import { downloadExcel, fmt, sortWeeks } from '../../utils/fmt';

interface Props {
  surplus: SurplusRow[];
}

// Besoin SF : besoin = quantité PDP × quantité BOM, agrégé par Code ERP (sans correspondance).
// Le champ "Code Produit-fini" liste les PF dont la BOM consomme ce composant.
// Si "non préparé", on affiche uniquement le code du composant.
export default function BesoinSFTab({ surplus }: Props) {
  const [search, setSearch] = useState('');
  const data = surplus.filter(r => r.besoinTotal > 0);
  const weekKeys = useMemo(() => {
    const set = new Set<string>();
    data.forEach(r => Object.keys(r.besoinsNet || {}).forEach(w => set.add(w)));
    return sortWeeks([...set]);
  }, [data]);
  const filtered = data.filter(r =>
    !search ||
    r.codeERP.toLowerCase().includes(search.toLowerCase()) ||
    r.codePF.toLowerCase().includes(search.toLowerCase()) ||
    r.designation.toLowerCase().includes(search.toLowerCase())
  );
  const totalBesoin = data.reduce((a, r) => a + r.besoinTotal, 0);

  const exportExcel = () => {
    const headers = ['Code ERP', 'Code Produit-fini', 'Désignation', 'Stock', ...weekKeys.map(w => `Besoin ${w}`), 'Besoin total'];
    const rows = filtered.map(r => [
      r.codeERP, r.codePF, r.designation, r.stock,
      ...weekKeys.map(w => r.besoinsNet[w] ?? 0),
      r.besoinTotal,
    ]);
    downloadExcel(`besoin_sf_${new Date().toISOString().slice(0, 10)}.xlsx`, headers, rows);
  };

  

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3 justify-between items-center">
        <div>
          <h2 className="text-lg font-bold text-gray-800">📋 Besoin Semi-Fini Plastique</h2>
          <p className="text-sm text-gray-500">Besoin = quantité PDP × quantité BOM, agrégé par Code ERP</p>
        </div>
        <div className="flex gap-2">
          <button onClick={exportExcel} className="px-4 py-2 bg-emerald-600 text-white rounded-xl text-sm font-semibold hover:bg-emerald-700 flex items-center gap-1">📊 Excel</button>
          <button onClick={() => window.print()} className="px-4 py-2 bg-rose-600 text-white rounded-xl text-sm font-semibold hover:bg-rose-700 flex items-center gap-1">🖨️ PDF</button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
        <div className="bg-gradient-to-br from-blue-500 to-indigo-600 text-white rounded-xl p-4 shadow">
          <p className="text-blue-100 text-xs font-medium uppercase">Besoin total</p>
          <p className="text-2xl font-bold mt-1">{fmt(totalBesoin)}</p>
          <p className="text-blue-200 text-xs mt-1">pcs à produire</p>
        </div>
        <div className="bg-white rounded-xl p-4 border border-gray-100 shadow-sm">
          <p className="text-xs text-gray-500 uppercase font-medium">Composants concernés</p>
          <p className="text-2xl font-bold text-gray-800 mt-1">{data.length}</p>
        </div>
        <div className="bg-white rounded-xl p-4 border border-gray-100 shadow-sm">
          <p className="text-xs text-gray-500 uppercase font-medium">Produits-finis liés</p>
          <p className="text-2xl font-bold text-gray-800 mt-1">
            {new Set(data.flatMap(r => r.codePF.split(',').map(s => s.trim())).filter(Boolean)).size}
          </p>
        </div>
      </div>

      <input
        value={search}
        onChange={e => setSearch(e.target.value)}
        className="w-full max-w-md px-4 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
        placeholder="🔍 Rechercher Code ERP, Produit-fini, Désignation…"
      />

      <div className="bg-white rounded-xl shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-800 text-white">
              <tr>
                <th className="px-3 py-3 text-left text-xs font-semibold sticky left-0 bg-slate-800">Code ERP</th>
                <th className="px-3 py-3 text-left text-xs font-semibold">Code Produit-fini</th>
                <th className="px-3 py-3 text-left text-xs font-semibold min-w-[160px]">Désignation</th>
                <th className="px-3 py-3 text-right text-xs font-semibold">Stock</th>
                {weekKeys.map(w => (
                  <th key={w} className="px-3 py-3 text-right text-xs font-semibold bg-blue-800">{w}</th>
                ))}
                <th className="px-3 py-3 text-right text-xs font-semibold bg-indigo-800">BESOIN TOTAL</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filtered.length === 0 && (
                <tr><td colSpan={4 + weekKeys.length + 1} className="text-center py-12 text-gray-400">Aucun besoin</td></tr>
              )}
              {filtered.map(row => (
                <tr key={row.id} className="hover:bg-blue-50 transition-colors">
                  <td className="px-3 py-3 font-mono text-xs font-semibold sticky left-0 bg-inherit">{row.codeERP}</td>
                  <td className="px-3 py-3 font-mono text-xs text-gray-700">{row.codePF}</td>
                  <td className="px-3 py-3 text-xs text-gray-700 max-w-[200px] truncate">{row.designation}</td>
                  <td className="px-3 py-3 text-right font-mono">{fmt(row.stock)}</td>
                  {weekKeys.map(w => (
                    <td key={w} className="px-3 py-3 text-right font-mono text-xs text-blue-700">
                      {row.besoinsNet[w] ? fmt(row.besoinsNet[w]) : <span className="text-gray-300">—</span>}
                    </td>
                  ))}
                  <td className="px-3 py-3 text-right">
                    <span className="px-2 py-1 bg-indigo-100 text-indigo-800 rounded-full text-xs font-bold font-mono">{fmt(row.besoinTotal)}</span>
                  </td>
                </tr>
              ))}
            </tbody>
            {filtered.length > 0 && (
              <tfoot className="bg-gray-50 font-semibold text-sm">
                <tr>
                  <td colSpan={3} className="px-3 py-3">TOTAL</td>
                  <td className="px-3 py-3 text-right font-mono text-gray-700">{fmt(filtered.reduce((a, r) => a + r.stock, 0))}</td>
                  {weekKeys.map(w => (
                    <td key={w} className="px-3 py-3 text-right font-mono text-blue-700">
                      {fmt(filtered.reduce((a, r) => a + (r.besoinsNet[w] || 0), 0))}
                    </td>
                  ))}
                  <td className="px-3 py-3 text-right font-mono text-indigo-800 font-bold">
                    {fmt(filtered.reduce((a, r) => a + r.besoinTotal, 0))}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      
    </div>
  );
}

