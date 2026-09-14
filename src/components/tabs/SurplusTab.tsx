import { Fragment, useMemo, useState } from 'react';
import type { MrpResult, MrpStatus, StockRow } from '../../types';
import { downloadExcel, fmt, sortWeeks } from '../../utils/fmt';

interface Props {
  mrp: MrpResult;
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

export default function SurplusTab({ mrp, stock }: Props) {
  const [view, setView] = useState<'composants' | 'pf' | 'quality'>('composants');
  const [filter, setFilter] = useState<'all' | MrpStatus>('all');
  const [search, setSearch] = useState('');
  const [expanded, setExpanded] = useState<string | null>(null);
  const [flowExpanded, setFlowExpanded] = useState<string | null>(null);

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

  const exportComposants = () => {
    const headers = [
      'Code ERP', 'Désignation', 'Code préparé', 'Préparé consommé PF',
      'Stock', ...weekKeys.map(w => `Besoin ${w}`), 'Besoin total', 'Surplus/Manquant', 'Statut', 'Rupture semaine', 'Explication',
    ];
    const rows = filtered.map(c => [
      c.codeERP, c.designation,
      c.prepareCode || '-', c.prepareConsommePF,
      c.stock ?? '-',
      ...weekKeys.map(w => c.besoinsNet[w] ?? 0),
      c.besoinTotal, c.surplus ?? '-', STATUS_META[c.status].label, c.ruptureWeek || '-', c.explication,
    ]);
    downloadExcel(`surplus_mrp_${new Date().toISOString().slice(0, 10)}.xlsx`, headers, rows);
  };

  const exportPF = () => {
    const headers = ['Produit fini', ...weekKeys.map(w => `PDP ${w}`), 'Besoin total', 'BOM'];
    const rows = mrp.pfView.map(v => [
      v.pf, ...weekKeys.map(w => v.besoinsNet[w] ?? 0), v.besoinTotal, v.hasBOM ? 'OK' : 'MANQUANTE',
    ]);
    downloadExcel(`vue_produit_fini_${new Date().toISOString().slice(0, 10)}.xlsx`, headers, rows);
  };

  const totalSurplus = mrp.components.filter(c => c.surplus !== null && c.surplus > 0).reduce((a, c) => a + (c.surplus || 0), 0);
  const totalManque = mrp.components.filter(c => c.surplus !== null && c.surplus < 0).reduce((a, c) => a + (c.surplus || 0), 0);
  const totalBesoin = mrp.components.reduce((a, c) => a + c.besoinTotal, 0);
  const nbManque = mrp.components.filter(c => c.surplus !== null && c.surplus < 0).length;
  const nbSurplus = mrp.components.filter(c => c.surplus !== null && c.surplus > 0).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3 justify-between items-center">
        <div>
          <h2 className="text-lg font-bold text-gray-800">⚡ Moteur Surplus / Manque</h2>
          <p className="text-sm text-gray-500">PDP × BOM → besoin par composant → stock − besoin = surplus (niveau composant, jamais PF)</p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => setView('composants')} className={`px-4 py-2 rounded-xl text-sm font-semibold ${view === 'composants' ? 'bg-slate-800 text-white' : 'bg-white border border-gray-200 text-gray-600'}`}>🧩 Composants</button>
          <button onClick={() => setView('pf')} className={`px-4 py-2 rounded-xl text-sm font-semibold ${view === 'pf' ? 'bg-slate-800 text-white' : 'bg-white border border-gray-200 text-gray-600'}`}>📦 Produits finis</button>
          <button onClick={() => setView('quality')} className={`px-4 py-2 rounded-xl text-sm font-semibold ${view === 'quality' ? 'bg-slate-800 text-white' : 'bg-white border border-gray-200 text-gray-600'}`}>🔍 Data Quality</button>
        </div>
      </div>

      {/* KPI */}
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
          <p className="text-xs uppercase font-medium opacity-70">Contrôles de cohérence</p>
          <p className="text-2xl font-bold mt-1">
            {mrp.quality.nbRuptureHebdo > 0
              ? <span className="text-red-600">{mrp.quality.nbRuptureHebdo} ruptures</span>
              : <span className="text-green-600">OK</span>}
          </p>
          <p className="text-xs mt-1 opacity-70">{mrp.quality.nbRuptures} manquant · {mrp.quality.nbDoublons} doublons</p>
        </div>
      </div>

      {/* ══ VUE COMPOSANT (principale) ══ */}
      {view === 'composants' && (
        <>
          <div className="flex flex-wrap gap-3">
            <div className="flex flex-wrap rounded-xl overflow-hidden border border-gray-200 bg-white">
              <button onClick={() => setFilter('all')} className={`px-3 py-2 text-sm font-medium transition-colors ${filter === 'all' ? 'bg-slate-800 text-white' : 'text-gray-600 hover:bg-gray-50'}`}>Tout ({mrp.components.length})</button>
              {(['SURPLUS', 'SURPLUS_FAIBLE', 'MANQUANT', 'RUPTURE_PDP', 'DOUBLON_BOM'] as MrpStatus[]).map(s => (
                statusCounts.get(s) ? (
                  <button key={s} onClick={() => setFilter(s)} className={`px-3 py-2 text-sm font-medium transition-colors ${filter === s ? 'bg-slate-800 text-white' : 'text-gray-600 hover:bg-gray-50'}`}>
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
            <button onClick={exportComposants} className="px-4 py-2 bg-emerald-600 text-white rounded-xl text-sm font-semibold hover:bg-emerald-700">📊 Excel</button>
          </div>

          <div className="bg-white rounded-xl shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-800 text-white">
                  <tr>
                    <th className="px-3 py-3 w-8"></th>
                    <th className="px-3 py-3 text-left text-xs font-semibold sticky left-0 bg-slate-800">Code ERP</th>
                    <th className="px-3 py-3 text-left text-xs font-semibold min-w-[180px]">Désignation</th>
                    <th className="px-3 py-3 text-right text-xs font-semibold">Stock</th>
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
                  {filtered.length === 0 && <tr><td colSpan={8 + weekKeys.length} className="text-center py-12 text-gray-400">Aucun composant</td></tr>}
                  {filtered.map(c => {
                    const isManque = (c.surplus ?? 0) < 0;
                    const isSurplus = (c.surplus ?? 0) > 0;
                    const m = STATUS_META[c.status];
                    const isOpen = expanded === c.codeERP;
                    const isFlowOpen = flowExpanded === c.codeERP;
                    return (
                      <Fragment key={c.codeERP}>
                        <tr
                          onClick={() => setExpanded(isOpen ? null : c.codeERP)}
                          className={`group transition-colors cursor-pointer ${isManque ? 'bg-red-50 hover:bg-red-100' : isSurplus ? 'bg-green-50 hover:bg-green-100' : 'bg-amber-50/40 hover:bg-amber-50'}`}
                        >
                          <td className="px-3 py-3">
                            <button onClick={(e) => { e.stopPropagation(); setExpanded(isOpen ? null : c.codeERP); }} className="text-blue-600 hover:text-blue-800 font-bold">
                              {isOpen ? '▾' : '▸'}
                            </button>
                          </td>
                          <td className="px-3 py-3 font-mono text-xs font-semibold sticky left-0 bg-inherit">
                            <div className="flex items-center gap-2">
                              <span>{c.codeERP}</span>
                              {emplacementMap.get(c.codeERP) && (
                                <span className="text-[10px] text-gray-400 opacity-0 group-hover:opacity-100">📍 {emplacementMap.get(c.codeERP)}</span>
                              )}
                              {c.nmoule && <span className="text-[10px] text-gray-400">N:{c.nmoule}</span>}
                            </div>
                          </td>
                          <td className={`px-3 py-3 text-xs text-gray-700 ${isOpen ? '' : 'max-w-[220px] truncate'}`} title={c.designation}>{c.designation}</td>
                          <td className="px-3 py-3 text-right font-mono text-xs font-semibold">{fmt(c.stock)}</td>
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

                        {/* Traçabilité du calcul */}
                        {isOpen && (
                          <tr className="bg-blue-50/40">
                            <td colSpan={8 + weekKeys.length} className="px-4 py-3">
                              <div className="space-y-3">
                                <div className="bg-white rounded-lg px-3 py-2 shadow-sm">
                                  <p className="text-xs text-gray-500">Désignation</p>
                                  <p className="text-sm font-semibold text-gray-800 break-words">{c.designation}</p>
                                </div>
                                <div className="flex flex-wrap gap-4 text-sm">
                                  <div className="bg-white rounded-lg px-3 py-2 shadow-sm">
                                    <span className="text-xs text-gray-500">Stock actuel</span>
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

                                {c.explication && (
                                  <div className="bg-indigo-50 border border-indigo-100 rounded-lg px-3 py-2">
                                    <p className="text-xs font-semibold text-indigo-800 mb-1">🧠 Explication PRÉPARÉ / NON PRÉPARÉ</p>
                                    <p className="text-xs text-gray-700">{c.explication}</p>
                                    <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-[11px] text-gray-600">
                                      <span><b>Stock préparé :</b> {c.stockPrepare === null ? '—' : fmt(c.stockPrepare)}</span>
                                      <span><b>Besoin SP :</b> {fmt(c.besoinSP)}</span>
                                      <span><b>Besoin SFPP :</b> {fmt(c.besoinSFPP)}</span>
                                      <span><b>Préparé consommé PF :</b> {c.prepareConsommePF}</span>
                                      <span><b>Source :</b> {c.prepareSource}</span>
                                      <span><b>Confiance :</b> {c.prepareConfiance}</span>
                                    </div>
                                  </div>
                                )}

                                <div>
                                  <button onClick={() => setFlowExpanded(isFlowOpen ? null : c.codeERP)} className="text-xs font-semibold text-blue-700 hover:underline">
                                    {isFlowOpen ? '▾' : '▸'} Flux de stock hebdomadaire (rupture détectée)
                                  </button>
                                  {isFlowOpen && (
                                    <div className="mt-2 overflow-x-auto">
                                      <table className="text-xs w-full">
                                        <thead>
                                          <tr className="bg-slate-700 text-white">
                                            <th className="px-3 py-2 text-left">Semaine</th>
                                            <th className="px-3 py-2 text-right">Stock début</th>
                                            <th className="px-3 py-2 text-right">Besoin</th>
                                            <th className="px-3 py-2 text-right">Stock fin</th>
                                            <th className="px-3 py-2 text-center">Statut</th>
                                          </tr>
                                        </thead>
                                        <tbody className="divide-y divide-gray-100">
                                          {c.stockFlow.map(f => (
                                            <tr key={f.week} className={f.fin < 0 ? 'bg-red-50' : 'bg-white'}>
                                              <td className="px-3 py-2 font-mono font-semibold">{f.week}</td>
                                              <td className="px-3 py-2 text-right font-mono">{fmt(f.debut)}</td>
                                              <td className="px-3 py-2 text-right font-mono text-blue-700">{fmt(f.besoin)}</td>
                                              <td className={`px-3 py-2 text-right font-mono font-bold ${f.fin < 0 ? 'text-red-600' : 'text-green-600'}`}>{fmt(f.fin)}</td>
                                              <td className="px-3 py-2 text-center">{f.fin < 0 ? '🔴 RUPTURE' : '🟢'}</td>
                                            </tr>
                                          ))}
                                        </tbody>
                                      </table>
                                    </div>
                                  )}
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
        </>
      )}

      {/* ══ VUE PRODUIT FINI ══ */}
      {view === 'pf' && (
        <>
          <div className="flex justify-end">
            <button onClick={exportPF} className="px-4 py-2 bg-emerald-600 text-white rounded-xl text-sm font-semibold hover:bg-emerald-700">📊 Excel</button>
          </div>
          <div className="bg-white rounded-xl shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-800 text-white">
                  <tr>
                    <th className="px-3 py-3 text-left text-xs font-semibold sticky left-0 bg-slate-800">Produit fini</th>
                    {weekKeys.map(w => <th key={w} className="px-3 py-3 text-right text-xs font-semibold bg-blue-800">{w}</th>)}
                    <th className="px-3 py-3 text-right text-xs font-semibold bg-indigo-800">Besoin total</th>
                    <th className="px-3 py-3 text-center text-xs font-semibold">BOM</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {mrp.pfView.map(v => (
                    <tr key={v.pf} className={!v.hasBOM ? 'bg-amber-50' : 'hover:bg-blue-50'}>
                      <td className="px-3 py-3 font-mono text-xs font-semibold sticky left-0 bg-inherit">{v.pf}</td>
                      {weekKeys.map(w => (
                        <td key={w} className="px-3 py-3 text-right font-mono text-xs text-blue-700">{v.besoinsNet[w] ? fmt(v.besoinsNet[w]) : '0'}</td>
                      ))}
                      <td className="px-3 py-3 text-right font-mono text-xs font-bold text-indigo-800">{fmt(v.besoinTotal)}</td>
                      <td className="px-3 py-3 text-center">
                        {v.hasBOM
                          ? <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-green-100 text-green-700">OK</span>
                          : <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-100 text-red-700">⚠️ BOM MANQUANTE</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* ══ DATA QUALITY ══ */}
      {view === 'quality' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white rounded-xl p-4 border border-gray-100 shadow-sm">
              <p className="text-xs text-gray-500 uppercase font-medium">PF dans le PDP</p>
              <p className="text-2xl font-bold text-gray-800 mt-1">{mrp.quality.nbPF}</p>
              <p className="text-xs text-gray-400 mt-1">{mrp.quality.nbPFWithBOM} avec BOM · {mrp.quality.nbPFWithoutBOM.length} sans BOM</p>
            </div>
            <div className="bg-white rounded-xl p-4 border border-gray-100 shadow-sm">
              <p className="text-xs text-gray-500 uppercase font-medium">Composants</p>
              <p className="text-2xl font-bold text-gray-800 mt-1">{mrp.quality.nbComponents}</p>
              <p className="text-xs text-gray-400 mt-1">{mrp.quality.nbComponentsWithStock} avec stock · {mrp.quality.nbComponentsWithoutStock.length} sans stock</p>
            </div>
            <div className="bg-white rounded-xl p-4 border border-gray-100 shadow-sm">
              <p className="text-xs text-gray-500 uppercase font-medium">Doublons BOM</p>
              <p className={`text-2xl font-bold mt-1 ${mrp.quality.nbDoublons > 0 ? 'text-purple-600' : 'text-green-600'}`}>{mrp.quality.nbDoublons}</p>
              <p className="text-xs text-gray-400 mt-1">couples Parent + Code ERP</p>
            </div>
            <div className="bg-white rounded-xl p-4 border border-gray-100 shadow-sm">
              <p className="text-xs text-gray-500 uppercase font-medium">Ruptures</p>
              <p className="text-2xl font-bold text-red-600 mt-1">{mrp.quality.nbRuptures}</p>
              <p className="text-xs text-gray-400 mt-1">{mrp.quality.nbRuptureHebdo} ruptures hebdo · {mrp.quality.nbSurplus} surplus</p>
            </div>
          </div>

          {/* Alerts */}
          {mrp.quality.nbPFWithoutBOM.length > 0 && (
            <div className="rounded-xl px-4 py-3 text-sm bg-amber-50 border border-amber-200 text-amber-700">
              <p className="font-semibold">⚠️ {mrp.quality.nbPFWithoutBOM.length} PF sans BOM</p>
              <p className="text-xs mt-1 break-all">{mrp.quality.nbPFWithoutBOM.join(' • ')}</p>
            </div>
          )}
          {mrp.quality.nbComponentsWithoutStock.length > 0 && (
            <div className="rounded-xl px-4 py-3 text-sm bg-amber-50 border border-amber-200 text-amber-700">
              <p className="font-semibold">⚠️ {mrp.quality.nbComponentsWithoutStock.length} composants sans ligne stock (Code ERP manquant)</p>
              <p className="text-xs mt-1 break-all">{mrp.quality.nbComponentsWithoutStock.slice(0, 40).join(' • ')}{mrp.quality.nbComponentsWithoutStock.length > 40 ? '…' : ''}</p>
            </div>
          )}
          {mrp.quality.nbDoublons > 0 && (
            <div className="rounded-xl px-4 py-3 text-sm bg-purple-50 border border-purple-200 text-purple-700">
              <p className="font-semibold">⚠️ {mrp.quality.nbDoublons} doublons BOM (Parent + Code ERP)</p>
              <div className="flex flex-wrap gap-2 mt-1">
                {mrp.quality.doublons.map((d, i) => (
                  <span key={i} className="px-2 py-0.5 rounded bg-purple-100 text-[11px] font-mono">{d.pf} + {d.codeERP} ×{d.count}</span>
                ))}
              </div>
            </div>
          )}

          {/* Checks */}
          <div className="bg-white rounded-xl shadow-sm overflow-hidden">
            <div className="px-4 py-3 bg-slate-800 text-white font-semibold text-sm">✅ Contrôles de validation</div>
            <div className="divide-y divide-gray-100">
              {mrp.checks.map(ch => (
                <div key={ch.id} className={`px-4 py-3 text-sm flex items-start gap-3 ${ch.ok ? 'bg-green-50/40' : 'bg-red-50'}`}>
                  <span className="text-lg shrink-0">{ch.ok ? '✅' : '❌'}</span>
                  <div className="min-w-0">
                    <p className={`font-medium ${ch.ok ? 'text-gray-800' : 'text-red-700'}`}>{ch.id}. {ch.label}</p>
                    <p className="text-xs mt-0.5 opacity-75 break-all">{ch.detail}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
