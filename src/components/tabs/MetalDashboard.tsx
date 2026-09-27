import { useMemo } from 'react';
import type { MetalResult, StockRow } from '../../types';
import { fmt } from '../../utils/fmt';

interface Props {
  mrp: MetalResult;
  stock: StockRow[];
}

export default function MetalDashboard({ mrp, stock }: Props) {
  const stats = useMemo(() => {
    const besoin = mrp.components.reduce((a, c) => a + c.besoinTotal, 0);
    const manque = mrp.components.filter(c => (c.surplus ?? 0) < 0);
    const surplus = mrp.components.filter(c => (c.surplus ?? 0) > 0);
    return {
      besoin,
      valeurManque: manque.reduce((a, c) => a + Math.abs(c.surplus || 0), 0),
      nbManque: manque.length,
      valeurSurplus: surplus.reduce((a, c) => a + (c.surplus || 0), 0),
      nbSurplus: surplus.length,
    };
  }, [mrp]);

  const topManque = useMemo(
    () => mrp.components.filter(c => (c.surplus ?? 0) < 0)
      .sort((a, b) => (a.surplus || 0) - (b.surplus || 0))
      .slice(0, 10),
    [mrp]
  );

  const topSurplus = useMemo(
    () => mrp.components.filter(c => (c.surplus ?? 0) > 0)
      .sort((a, b) => (b.surplus || 0) - (a.surplus || 0))
      .slice(0, 10),
    [mrp]
  );

  const couverture = stats.besoin > 0 ? stock.reduce((a, s) => a + (s.stock || 0), 0) / stats.besoin : null;

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-bold text-gray-800">⚙️ Dashboard Métal</h2>
        <p className="text-sm text-gray-500">MRP simple : besoin = PDP × BOM métal, comparé au stock métal dédié.</p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-gradient-to-br from-blue-500 to-indigo-600 text-white rounded-xl p-4 shadow">
          <p className="text-blue-100 text-xs font-medium uppercase">Besoin total</p>
          <p className="text-2xl font-bold mt-1">{fmt(stats.besoin)}</p>
          <p className="text-blue-200 text-xs mt-1">{mrp.components.length} composants</p>
        </div>
        <div className="bg-gradient-to-br from-red-500 to-rose-600 text-white rounded-xl p-4 shadow">
          <p className="text-red-100 text-xs font-medium uppercase">Manque</p>
          <p className="text-2xl font-bold mt-1">{fmt(stats.valeurManque)}</p>
          <p className="text-red-200 text-xs mt-1">{stats.nbManque} référence(s)</p>
        </div>
        <div className="bg-gradient-to-br from-green-500 to-emerald-600 text-white rounded-xl p-4 shadow">
          <p className="text-green-100 text-xs font-medium uppercase">Surplus</p>
          <p className="text-2xl font-bold mt-1">+{fmt(stats.valeurSurplus)}</p>
          <p className="text-green-200 text-xs mt-1">{stats.nbSurplus} référence(s)</p>
        </div>
        <div className="bg-white rounded-xl p-4 border border-gray-100 shadow-sm">
          <p className="text-xs text-gray-500 uppercase font-medium">Couverture stock</p>
          <p className="text-2xl font-bold text-gray-800 mt-1">
            {couverture === null ? '—' : couverture.toFixed(2)}
          </p>
          <p className="text-xs text-gray-400 mt-1">fois le besoin PDP</p>
        </div>
      </div>

      {mrp.quality.nbWithoutStock.length > 0 && (
        <div className="rounded-xl px-4 py-3 text-sm bg-amber-50 border border-amber-200 text-amber-700">
          <p className="font-semibold">⚠️ {mrp.quality.nbWithoutStock.length} composants sans ligne dans le Stock Métal</p>
          <p className="text-xs mt-1">Importez le stock métal pour obtenir un surplus fiable sur ces références.</p>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-xl shadow-sm overflow-hidden">
          <div className="px-4 py-3 bg-red-600 text-white font-semibold text-sm">🔴 Top 10 manques</div>
          {topManque.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-gray-400">Aucun manque détecté</p>
          ) : (
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-xs text-gray-500">
                <tr>
                  <th className="px-3 py-2 text-left">Code ERP</th>
                  <th className="px-3 py-2 text-right">Stock</th>
                  <th className="px-3 py-2 text-right">Besoin</th>
                  <th className="px-3 py-2 text-right">Manque</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {topManque.map(c => (
                  <tr key={c.codeERP} className="hover:bg-red-50">
                    <td className="px-3 py-2 font-mono text-xs font-semibold">{c.codeERP}</td>
                    <td className="px-3 py-2 text-right font-mono text-xs">{c.stock === null ? 'ABSENT' : fmt(c.stock)}</td>
                    <td className="px-3 py-2 text-right font-mono text-xs text-blue-700">{fmt(c.besoinTotal)}</td>
                    <td className="px-3 py-2 text-right font-mono text-xs font-bold text-red-600">{fmt(c.surplus || 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="bg-white rounded-xl shadow-sm overflow-hidden">
          <div className="px-4 py-3 bg-green-600 text-white font-semibold text-sm">🟢 Top 10 surplus</div>
          {topSurplus.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-gray-400">Aucun surplus détecté</p>
          ) : (
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-xs text-gray-500">
                <tr>
                  <th className="px-3 py-2 text-left">Code ERP</th>
                  <th className="px-3 py-2 text-right">Stock</th>
                  <th className="px-3 py-2 text-right">Besoin</th>
                  <th className="px-3 py-2 text-right">Surplus</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {topSurplus.map(c => (
                  <tr key={c.codeERP} className="hover:bg-green-50">
                    <td className="px-3 py-2 font-mono text-xs font-semibold">{c.codeERP}</td>
                    <td className="px-3 py-2 text-right font-mono text-xs">{fmt(c.stock)}</td>
                    <td className="px-3 py-2 text-right font-mono text-xs text-blue-700">{fmt(c.besoinTotal)}</td>
                    <td className="px-3 py-2 text-right font-mono text-xs font-bold text-green-600">+{fmt(c.surplus || 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
