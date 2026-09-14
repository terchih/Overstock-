import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Cell, PieChart, Pie, Legend,
} from 'recharts';
import type { KitRow, StockRow, SurplusRow } from '../../types';
import { fmt, sortWeeks } from '../../utils/fmt';

interface Props {
  surplus: SurplusRow[];
  stock: StockRow[];
  kits: KitRow[];
}

export default function DashboardTab({ surplus, stock, kits }: Props) {
  const surplusItems = surplus
    .filter(r => r.surplusStock > 0)
    .sort((a, b) => b.surplusStock - a.surplusStock)
    .slice(0, 8);
  const manqueItems = surplus
    .filter(r => r.surplusStock < 0)
    .sort((a, b) => a.surplusStock - b.surplusStock)
    .slice(0, 8);

  const totalStock = stock.reduce((a, r) => a + r.stock, 0);
  const totalSurplus = surplus.filter(r => r.surplusStock > 0).reduce((a, r) => a + r.surplusStock, 0);
  const totalManque = surplus.filter(r => r.surplusStock < 0).reduce((a, r) => a + Math.abs(r.surplusStock), 0);

  const pieData = [
    { name: 'Surplus', value: surplus.filter(r => r.surplusStock > 0).length, color: '#059669' },
    { name: 'Équilibré', value: surplus.filter(r => r.surplusStock === 0).length, color: '#94A3B8' },
    { name: 'Manque', value: surplus.filter(r => r.surplusStock < 0).length, color: '#DC2626' },
  ].filter(d => d.value > 0);

  const weekKeys = sortWeeks([...new Set(surplus.flatMap(r => Object.keys(r.besoinsNet || {})))]);
  const periodTotals = weekKeys.map(k => ({
    name: k,
    besoin: surplus.reduce((a, r) => a + (r.besoinsNet[k] || 0), 0),
  }));

  return (
    <div className="space-y-6">
      <div><h2 className="text-lg font-bold text-gray-800">📈 Tableau de Bord</h2></div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl p-5 shadow-sm border border-gray-100">
          <p className="text-xs text-gray-500 uppercase tracking-wide font-medium">Stock total</p>
          <p className="text-2xl font-bold text-blue-700 mt-1">{fmt(totalStock)}</p>
          <p className="text-xs text-gray-400 mt-1">pcs en stock</p>
        </div>
        <div className="bg-gradient-to-br from-green-50 to-emerald-50 rounded-xl p-5 shadow-sm border border-green-100">
          <p className="text-xs text-green-700 uppercase tracking-wide font-medium">Surplus total</p>
          <p className="text-2xl font-bold text-green-600 mt-1">+{fmt(totalSurplus)}</p>
          <p className="text-xs text-green-500 mt-1">{surplus.filter(r => r.surplusStock > 0).length} réf. excédentaires</p>
        </div>
        <div className="bg-gradient-to-br from-red-50 to-rose-50 rounded-xl p-5 shadow-sm border border-red-100">
          <p className="text-xs text-red-700 uppercase tracking-wide font-medium">Manque total</p>
          <p className="text-2xl font-bold text-red-600 mt-1">{fmt(totalManque)}</p>
          <p className="text-xs text-red-500 mt-1">{surplus.filter(r => r.surplusStock < 0).length} réf. en manque</p>
        </div>
        <div className="bg-white rounded-xl p-5 shadow-sm border border-gray-100">
          <p className="text-xs text-gray-500 uppercase tracking-wide font-medium">Kits à compléter</p>
          <p className="text-2xl font-bold text-violet-700 mt-1">{kits.length}</p>
          <p className="text-xs text-gray-400 mt-1">
            {kits.filter(k => k.status === 'MANQUE').length} manque · {kits.filter(k => k.status === 'BOM MANQUANTE').length} BOM
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl shadow-sm p-5">
          <h3 className="text-sm font-bold text-gray-700 mb-4">📅 Besoins nets par semaine</h3>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={periodTotals} barSize={40}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
              <XAxis dataKey="name" tick={{ fontSize: 13, fontWeight: 600 }} />
              <YAxis tickFormatter={v => `${(v / 1000).toFixed(0)}k`} tick={{ fontSize: 11 }} />
              <Tooltip formatter={(v: unknown) => [fmt(Number(v)), 'Besoin']} />
              <Bar dataKey="besoin" fill="#1E40AF" radius={[8, 8, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="bg-white rounded-xl shadow-sm p-5">
          <h3 className="text-sm font-bold text-gray-700 mb-4">🎯 Répartition références</h3>
          <ResponsiveContainer width="100%" height={220}>
            <PieChart>
              <Pie
                data={pieData}
                cx="50%" cy="50%"
                outerRadius={80}
                dataKey="value"
                label={({ name, value }) => `${name}: ${value}`}
                labelLine={false}
              >
                {pieData.map((d, i) => <Cell key={i} fill={d.color} />)}
              </Pie>
              <Tooltip />
              <Legend />
            </PieChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl shadow-sm overflow-hidden">
          <div className="px-5 py-4 bg-green-50 border-b border-green-100">
            <h3 className="text-sm font-bold text-green-800">✅ Top Surplus</h3>
          </div>
          <div className="divide-y divide-gray-100">
            {surplusItems.length === 0 && <p className="text-center py-8 text-gray-400 text-sm">Aucun surplus</p>}
            {surplusItems.map(r => (
              <div key={r.id} className="px-5 py-3 flex justify-between items-center hover:bg-green-50">
                <div>
                  <p className="text-xs font-semibold text-gray-800 font-mono">{r.codeERP}</p>
                  <p className="text-xs text-gray-500 truncate max-w-[180px]">{r.designation}</p>
                </div>
                <span className="text-sm font-bold text-green-600 font-mono">+{fmt(r.surplusStock)}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-xl shadow-sm overflow-hidden">
          <div className="px-5 py-4 bg-red-50 border-b border-red-100">
            <h3 className="text-sm font-bold text-red-800">❌ Top Manques</h3>
          </div>
          <div className="divide-y divide-gray-100">
            {manqueItems.length === 0 && <p className="text-center py-8 text-gray-400 text-sm">Aucun manque 🎉</p>}
            {manqueItems.map(r => (
              <div key={r.id} className="px-5 py-3 flex justify-between items-center hover:bg-red-50">
                <div>
                  <p className="text-xs font-semibold text-gray-800 font-mono">{r.codeERP}</p>
                  <p className="text-xs text-gray-500 truncate max-w-[180px]">{r.designation}</p>
                </div>
                <span className="text-sm font-bold text-red-600 font-mono">{fmt(r.surplusStock)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
