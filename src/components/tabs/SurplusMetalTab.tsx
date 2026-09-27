import { Fragment, useMemo, useState } from 'react';
import type { MetalResult, MrpStatus, StockRow } from '../../types';
import { downloadExcel, fmt, sortWeeks } from '../../utils/fmt';

interface Props {
  mrp: MetalResult;
  stock: StockRow[];
}

const STATUS_META: Record<MrpStatus, { label: string; bg: string; text: string; icon: string }> = {
  SURPLUS: { label: 'SURPLUS', bg: 'bg-green-100', text: 'text-green-700', icon: '🟢' },
  SURPLUS_FAIBLE: { label: 'SURPLUS FAIBLE', bg: 'bg-orange-100', text: 'text-orange-700', icon: '🟠' },
  MANQUANT: { label: 'MANQUANT', bg: 'bg-red-100', text: 'text-red-700', icon: '🔴' },
  RUPTURE_PDP: { label: 'RUPTURE PDP', bg: 'bg-red-100', text: 'text-red-700', icon: '🔴' },
  BOM_MANQUANTE: { label: 'BOM MANQUANTE', bg: 'bg-amber-100', text: 'text-amber-700', icon: '⚠️' },
  CODE_ERP_MANQUANT: { label: 'CODE ERP MANQUANT', bg: 'bg-amber-100', text: 'text-amber-700', icon: '⚠️' },
  DOUBLON_BOM: { label: 'DOUBLON BOM', bg: 'bg-purple-100', text: 'text-purple-700', icon: '⚠️' },
  DONNEE_INCOHERENTE: { label: 'DONNÉE INCOHÉRENTE', bg: 'bg-red-100', text: 'text-red-700', icon: '🚨' },
};

export default function SurplusMetalTab({ mrp, stock }: Props) {
  const [filter, setFilter] = useState<'all' | MrpStatus>('all');
  const [search, setSearch] = useState('');
  const [expanded, setExpanded] = useState<string | null>(null);

  const weekKeys = useMemo(() => sortWeeks(mrp.weeks), [mrp.weeks]);

  const emplacementMap = useMemo(() => {
    const map = new Map<string, string>();
    stock.forEach(s => { if (s.emplacement) map.set(s.codeERP, s.emplacement); });
    return map;
  }, [stock]);

  const filtered = mrp.components
    .filter(c => filter === 'all' ? true : c.status === filter)
    .filter(c =>
      !search ||
      c.codeERP.toLowerCase().includes(search.toLowerCase()) ||
      c.designation.toLowerCase().includes(search.toLowerCase())
    );

  const statusCounts = useMemo(() => {
    const m = new Map<MrpStatus, number>();
    mrp.components.forEach(c => m.set(c.status, (m.get(c.status) || 0) + 1));
    return m;
  }, [mrp]);

  const exportExcel = () => {
    const headers = [
      'Code ERP', 'Désignation', 'Stock métal', ...weekKeys.map(w => `Besoin ${w}`),
      'Besoin total', 'Surplus/Manquant', 'Statut', 'Rupture semaine', 'Nb PF',
    ];
    const rows = filtered.map(c => [
      c.codeERP, c.designation, c.stock ?? '-',
      ...weekKeys.map(w => c.besoinsNet[w] ?? 0),
      c.besoinTotal, c.surplus ?? '-', STATUS_META[c.status].label, c.ruptureWeek || '-', c.pfCount,
    ]);
    downloadExcel(`surplus_metal_${new Date().toISOString().slice(0, 10)}.xlsx`, headers, rows);
  };

  const totalSurplus = mrp.components.filter(c => (c.surplus ?? 0) > 0).reduce((a, c) => a + (c.surplus || 0), 0);
  const totalManque = mrp.components.filter(c => c.surplus !== null && c.surplus < 0).reduce((a, c) => a + (c.surplus || 0), 0);
  const totalBesoin = mrp.components.reduce((a, c) => a + c.besoinTotal, 0);
  const nbManque = mrp.components.filter(c => c.surplus !== null && c.surplus < 0).length;
  const nbSurplus = mrp.components.filter(c => c.surplus !== null && c.surplus > 0).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3 justify-between items-center">
        <div>
          <h2 className="text-lg font-bold text-gray-800">⚡ Surplus / Manque Métal</h2>
          <p className="text-sm text-gray-500">
            Besoin = PDP × BOM métal · Surplus = Stock Métal − Besoin (aucune logique préparé, aucun kit)
          </p>
        </div>
        <div className="flex gap-2">
          <button onClick={exportExcel} className="px-4 py-2 bg-emerald-600 text-white rounded-xl text-sm font-semibold hover:bg-emerald-700">📊 Excel</button>
          <button onClick={() => window.print()} className="px-4 py-2 bg-rose-600 text-white rounded-xl text-sm font-semibold hover:bg-rose-700">🖨️ PDF</button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-gradient-to-br from-green-500 to-emerald-600 text-white rounded-xl p-4 shadow">
          <p className="text-green-100 text-xs font-medium uppercase">Surplus total</p>
          <p className="text-2xl font-bold mt-1">+{fmt(totalSurplus)}</p>
          <p className="text-green-200 text-xs mt-1">{nbSurplus} réf. en surplus</p>
        </div>
        <div className="bg-gradient-to-br from-red-500 to-rose-600 text-white rounded-xl p-4 shadow">
          <p className="text-red-100 text-xs font-medium uppercase">Manque total</p>
          <p className="text-2xl font-bold mt-1">{fmt(totalManque)}</p>
          <p className="text-red-200 text-xs mt-1">{nbManque} réf. en manque</p>
        </div>
        <div className="bg-white rounded-xl p-4 border border-gray-100 shadow-sm">
          <p className="text-xs text-gray-500 uppercase font-medium">Besoin total PDP</p>
          <p className="text-2xl font-bold text-gray-800 mt-1">{fmt(totalBesoin)}</p>
          <p className="text-xs text-gray-400 mt-1">{mrp.components.length} composants</p>
        </div>
        <div className={`rounded-xl p-4 shadow-sm border ${mrp.quality.nbRuptureHebdo > 0 ? 'bg-red-50 border-red-200' : 'bg-green-50 border-green-200'}`}>
          <p className="text-xs uppercase font-medium opacity-70">Ruptures</p>
          <p className="text-2xl font-bold mt-1">
            {mrp.quality.nbRuptureHebdo > 0
              ? <span className="text-red-600">{mrp.quality.nbRuptureHebdo}</span>
              : <span className="text-green-600">OK</span>}
          </p>
          <p className="text-xs mt-1 opacity-70">{mrp.quality.nbRuptures} manquant · {mrp.quality.nbWithStock}/{mrp.quality.nbComponents} avec stock</p>
        </div>
      </div>

      <div className="flex flex-wrap gap-3">
        <div className="flex flex-wrap rounded-xl overflow-hidden border border-gray-200 bg-white">
          <button onClick={() => setFilter('all')} className={`px-3 py-2 text-sm font-medium transition-colors ${filter === 'all' ? 'bg-slate-800 text-white' : 'text-gray-600 hover:bg-gray-50'}`}>Tout ({mrp.components.length})</button>
          {(['SURPLUS', 'SURPLUS_FAIBLE', 'MANQUANT', 'RUPTURE_PDP', 'CODE_ERP_MANQUANT'] as MrpStatus[]).map(s => (
            statusCounts.get(s) ? (
              <button key={s} onClick={() => setFilter(filter === s ? 'all' : s)} className={`px-3 py-2 text-sm font-medium transition-colors ${filter === s ? 'bg-slate-800 text-white' : 'text-gray-600 hover:bg-gray-50'}`}>
                {STATUS_META[s].icon} {STATUS_META[s].label} ({statusCounts.get(s)})
              </button>
            ) : null
          ))}
        </div>
        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          className="flex-1 min-w-[200px] px-4 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          placeholder="Rechercher Code ERP, Désignation…"
        />
      </div>

      {mrp.quality.nbWithoutStock.length > 0 && (
        <div className="rounded-xl px-4 py-3 text-sm bg-amber-50 border border-amber-200 text-amber-700">
          <p className="font-semibold">⚠️ {mrp.quality.nbWithoutStock.length} composants sans ligne dans le Stock Métal</p>
          <p className="text-xs mt-1 break-all">
            {mrp.quality.nbWithoutStock.slice(0, 40).join(' • ')}
            {mrp.quality.nbWithoutStock.length > 40 ? '…' : ''}
          </p>
        </div>
      )}

      <div className="bg-white rounded-xl shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-800 text-white">
              <tr>
                <th className="px-3 py-3 w-8"></th>
                <th className="px-3 py-3 text-left text-xs font-semibold sticky left-0 bg-slate-800">Code ERP</th>
                <th className="px-3 py-3 text-left text-xs font-semibold min-w-[180px]">Désignation</th>
                <th className="px-3 py-3 text-right text-xs font-semibold">Stock métal</th>
                {weekKeys.map(w => (
                  <th key={w} className="px-3 py-3 text-right text-xs font-semibold bg-blue-800">{w}</th>
                ))}
                <th className="px-3 py-3 text-right text-xs font-semibold bg-indigo-800">Besoin total</th>
                <th className="px-3 py-3 text-right text-xs font-semibold bg-green-800">SURPLUS / MANQUE</th>
                <th className="px-3 py-3 text-center text-xs font-semibold">Statut</th>
                <th className="px-3 py-3 text-center text-xs font-semibold">Rupture</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filtered.length === 0 && (
                <tr><td colSpan={8 + weekKeys.length} className="text-center py-12 text-gray-400">Aucun composant</td></tr>
              )}
              {filtered.map(c => {
                const isManque = (c.surplus ?? 0) < 0;
                const isSurplus = (c.surplus ?? 0) > 0;
                const m = STATUS_META[c.status];
                const isOpen = expanded === c.codeERP;
                return (
                  <Fragment key={c.codeERP}>
                    <tr
                      onClick={() => setExpanded(isOpen ? null : c.codeERP)}
                      className={`cursor-pointer transition-colors ${isManque ? 'bg-red-50 hover:bg-red-100' : isSurplus ? 'bg-green-50 hover:bg-green-100' : 'bg-amber-50/40 hover:bg-amber-50'}`}
                    >
                      <td className="px-3 py-3">
                        <button
                          onClick={e => { e.stopPropagation(); setExpanded(isOpen ? null : c.codeERP); }}
                          className="text-blue-600 hover:text-blue-800 font-bold"
                        >
                          {isOpen ? '▾' : '▸'}
                        </button>
                      </td>
                      <td className="px-3 py-3 font-mono text-xs font-semibold sticky left-0 bg-inherit">
                        <div className="flex items-center gap-2">
                          <span>{c.codeERP}</span>
                          {emplacementMap.get(c.codeERP) && (
                            <span className="text-[10px] text-gray-400 opacity-0 hover:opacity-100">📍 {emplacementMap.get(c.codeERP)}</span>
                          )}
                          {c.nmoule && <span className="text-[10px] text-gray-400">N:{c.nmoule}</span>}
                        </div>
                      </td>
                      <td className={`px-3 py-3 text-xs text-gray-700 ${isOpen ? '' : 'max-w-[220px] truncate'}`} title={c.designation}>{c.designation}</td>
                      <td className="px-3 py-3 text-right font-mono text-xs font-semibold">
                        {c.stock === null ? <span className="text-amber-600 font-bold">ABSENT</span> : fmt(c.stock)}
                      </td>
                      {weekKeys.map(w => (
                        <td key={w} className="px-3 py-3 text-right font-mono text-xs text-blue-700">
                          {c.besoinsNet[w] ? fmt(c.besoinsNet[w]) : <span className="text-gray-300">—</span>}
                        </td>
                      ))}
                      <td className="px-3 py-3 text-right font-mono text-xs font-semibold text-indigo-800">{fmt(c.besoinTotal)}</td>
                      <td className="px-3 py-3 text-right">
                        <span className={`px-2 py-1 rounded-full text-xs font-bold font-mono ${isManque ? 'bg-red-500 text-white' : isSurplus ? 'bg-green-500 text-white' : 'bg-gray-200 text-gray-600'}`}>
                          {c.surplus === null ? '—' : `${isSurplus ? '+' : ''}${fmt(c.surplus)}`}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-center">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap ${m.bg} ${m.text}`}>{m.icon} {m.label}</span>
                      </td>
                      <td className="px-3 py-3 text-center">
                        {c.rupture ? <span className="text-red-600 font-bold text-xs">{c.ruptureWeek} 🔴</span> : <span className="text-gray-300">—</span>}
                      </td>
                    </tr>

                    {isOpen && (
                      <tr className="bg-blue-50/40">
                        <td colSpan={8 + weekKeys.length} className="px-4 py-3">
                          <div className="space-y-3">
                            <div className="flex flex-wrap gap-4 text-sm">
                              <div className="bg-white rounded-lg px-3 py-2 shadow-sm">
                                <span className="text-xs text-gray-500">Stock métal</span>
                                <p className="font-mono font-bold text-gray-800">{c.stock === null ? '—' : fmt(c.stock)}</p>
                              </div>
                              <div className="bg-white rounded-lg px-3 py-2 shadow-sm">
                                <span className="text-xs text-gray-500">Besoin PDP total</span>
                                <p className="font-mono font-bold text-indigo-700">{fmt(c.besoinTotal)}</p>
                              </div>
                              <div className="bg-white rounded-lg px-3 py-2 shadow-sm">
                                <span className="text-xs text-gray-500">Surplus / Manquant</span>
                                <p className={`font-mono font-bold ${isManque ? 'text-red-600' : isSurplus ? 'text-green-600' : 'text-gray-600'}`}>
                                  {c.surplus === null ? '—' : `${isSurplus ? '+' : ''}${fmt(c.surplus)}`}
                                </p>
                              </div>
                              <div className="bg-white rounded-lg px-3 py-2 shadow-sm">
                                <span className="text-xs text-gray-500">Produits-finis liés</span>
                                <p className="font-mono font-bold text-gray-800">{c.pfCount}</p>
                              </div>
                            </div>

                            {c.trace.length > 0 && (
                              <div className="overflow-x-auto">
                                <p className="text-xs font-semibold text-gray-700 mb-1">🔍 Détail du besoin — {c.codeERP}</p>
                                <table className="text-xs w-full">
                                  <thead>
                                    <tr className="bg-slate-700 text-white">
                                      <th className="px-3 py-2 text-left">Produit fini</th>
                                      <th className="px-3 py-2 text-right">Qté BOM</th>
                                      {weekKeys.map(w => <th key={w} className="px-3 py-2 text-right">{w}</th>)}
                                      <th className="px-3 py-2 text-right">Besoin total</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-gray-100">
                                    {c.trace.map(t => (
                                      <tr key={t.pf} className="bg-white hover:bg-blue-50">
                                        <td className="px-3 py-2 font-mono font-semibold text-green-700">{t.pf}</td>
                                        <td className="px-3 py-2 text-right font-mono">×{t.quantite}</td>
                                        {weekKeys.map(w => (
                                          <td key={w} className="px-3 py-2 text-right font-mono text-blue-700">{t.besoinsNet[w] ? fmt(t.besoinsNet[w]) : '—'}</td>
                                        ))}
                                        <td className="px-3 py-2 text-right font-mono font-bold text-indigo-800">{fmt(t.besoinTotal)}</td>
                                      </tr>
                                    ))}
                                    <tr className="bg-gray-100 font-bold">
                                      <td className="px-3 py-2" colSpan={2}>TOTAL</td>
                                      {weekKeys.map(w => <td key={w} className="px-3 py-2 text-right font-mono">{fmt(c.besoinsNet[w] || 0)}</td>)}
                                      <td className="px-3 py-2 text-right font-mono text-indigo-800">{fmt(c.besoinTotal)}</td>
                                    </tr>
                                  </tbody>
                                </table>
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div className="bg-slate-100 border border-slate-200 rounded-xl px-4 py-3 text-xs text-slate-700 space-y-1">
        <p className="font-semibold">🔧 Formule appliquée (entité Métal)</p>
        <p><b>Besoin</b> = PDP du produit fini × quantité BOM (uniquement les lignes de type métal)</p>
        <p><b>Surplus</b> = Stock Métal − Besoin total</p>
        <p>Pas de logique préparé/non préparé, pas de kits, pas de teinture : le calcul reste volontairement simple.</p>
      </div>
    </div>
  );
}
