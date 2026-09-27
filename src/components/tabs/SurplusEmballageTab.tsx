import { useMemo, useState } from 'react';
import type { EmballageRow, EmballageComputed, EmballageEtat } from '../../types';
import { fmt, downloadExcel } from '../../utils/fmt';
import { computeEmballage, kpisEmballage, societesOf } from '../../utils/calc-emballage';

interface Props {
  data: EmballageRow[];
}

const ETAT_META: Record<EmballageEtat, { label: string; bg: string; text: string; icon: string }> = {
  LANCER_COMMANDE: { label: 'LANCER LA COMMANDE', bg: 'bg-red-100', text: 'text-red-700', icon: '🔴' },
  STOCK_NORMAL: { label: 'STOCK NORMAL', bg: 'bg-green-100', text: 'text-green-700', icon: '🟢' },
  SANS_CONSO: { label: 'SANS CONSOMMATION', bg: 'bg-gray-100', text: 'text-gray-600', icon: '⚪' },
};

const COUV_STYLE = (c: number | null): string => {
  if (c === null) return 'text-gray-300';
  if (c < 1) return 'text-red-600 font-bold';
  if (c < 2) return 'text-orange-600 font-semibold';
  return 'text-green-700';
};

export default function SurplusEmballageTab({ data }: Props) {
  const [societeFilter, setSocieteFilter] = useState('all');
  const [etatFilter, setEtatFilter] = useState<'all' | EmballageEtat>('all');
  const [search, setSearch] = useState('');

  const computed = useMemo(() => computeEmballage(data), [data]);
  const societes = useMemo(() => societesOf(computed), [computed]);

  const q = search.trim().toLowerCase();
  const filtered = computed
    .filter(r => societeFilter === 'all' || r.societe === societeFilter)
    .filter(r => etatFilter === 'all' || r.etat === etatFilter)
    .filter(r => !q || r.reference.toLowerCase().includes(q) || r.designation.toLowerCase().includes(q));

  const kpi = useMemo(() => kpisEmballage(filtered), [filtered]);

  const exportXlsx = () => {
    const headers = [
      'Référence interne', 'Désignation', 'Société',
      'Consommation mensuelle', 'Consommation 2 mois', 'Stock actuel',
      'Couverture de stock (en mois)', 'Articles à recevoir (bon de commande)',
      'Couverture de stock + commande (en mois)', 'Quantité à commander', 'État de stock',
    ];
    const rows = filtered.map(r => [
      r.reference, r.designation, r.societe,
      r.consoMensuelle, r.conso2Mois, r.stockActuel,
      r.couverture === null ? '' : Number(r.couverture.toFixed(2)),
      r.aRecevoir,
      r.couvPlusCmd === null ? '' : Number(r.couvPlusCmd.toFixed(2)),
      r.qteFinale,
      ETAT_META[r.etat].label,
    ]);
    downloadExcel(`surplus_emballage_${new Date().toISOString().slice(0, 10)}.xlsx`, headers, rows);
  };

  const etatCounts = useMemo(() => {
    const m = new Map<EmballageEtat, number>();
    computed.forEach(r => m.set(r.etat, (m.get(r.etat) || 0) + 1));
    return m;
  }, [computed]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3 justify-between items-center">
        <div>
          <h2 className="text-lg font-bold text-gray-800">📦 Surplus / Commande Emballage</h2>
          <p className="text-sm text-gray-500">
            Qté à commander = (Conso mensuelle × Cible) − (Stock actuel + À recevoir) — arrondie au conditionnement, mini MOQ
          </p>
        </div>
        <div className="flex gap-2">
          <button onClick={exportXlsx} className="px-4 py-2 bg-emerald-600 text-white rounded-xl text-sm font-semibold hover:bg-emerald-700">📊 Excel</button>
          <button onClick={() => window.print()} className="px-4 py-2 bg-rose-600 text-white rounded-xl text-sm font-semibold hover:bg-rose-700">🖨️ PDF</button>
        </div>
      </div>

      {/* KPI */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-gradient-to-br from-blue-500 to-indigo-600 text-white rounded-xl p-4 shadow">
          <p className="text-blue-100 text-xs font-medium uppercase">Conso mensuelle</p>
          <p className="text-2xl font-bold mt-1">{fmt(kpi.totalConsoMensuelle)}</p>
          <p className="text-blue-200 text-xs mt-1">pcs / mois</p>
        </div>
        <div className="bg-gradient-to-br from-emerald-500 to-green-600 text-white rounded-xl p-4 shadow">
          <p className="text-emerald-100 text-xs font-medium uppercase">Position de stock</p>
          <p className="text-2xl font-bold mt-1">{fmt(kpi.totalStock + kpi.totalARecevoir)}</p>
          <p className="text-emerald-200 text-xs mt-1">
            couverture {kpi.couvertureGlobale === null ? '—' : kpi.couvertureGlobale.toFixed(1)} mois
          </p>
        </div>
        <div className="bg-gradient-to-br from-red-500 to-rose-600 text-white rounded-xl p-4 shadow">
          <p className="text-red-100 text-xs font-medium uppercase">À commander</p>
          <p className="text-2xl font-bold mt-1">{fmt(kpi.totalQteCommander)}</p>
          <p className="text-red-200 text-xs mt-1">{kpi.nbCommande} référence(s)</p>
        </div>
        <div className="bg-white rounded-xl p-4 border border-gray-100 shadow-sm">
          <p className="text-xs text-gray-500 uppercase font-medium">Références</p>
          <p className="text-2xl font-bold text-gray-800 mt-1">{kpi.nbRefs}</p>
          <p className="text-xs text-gray-400 mt-1">
            {kpi.nbNormal} normales · {kpi.nbSansConso} sans conso
          </p>
        </div>
      </div>

      {/* Filtres */}
      <div className="flex flex-wrap gap-3">
        <div className="flex flex-wrap rounded-xl overflow-hidden border border-gray-200 bg-white">
          <button
            onClick={() => setEtatFilter('all')}
            className={`px-3 py-2 text-sm font-medium transition-colors ${etatFilter === 'all' ? 'bg-slate-800 text-white' : 'text-gray-600 hover:bg-gray-50'}`}
          >
            Tout ({computed.length})
          </button>
          {(['LANCER_COMMANDE', 'STOCK_NORMAL', 'SANS_CONSO'] as EmballageEtat[]).map(e => (
            etatCounts.get(e) ? (
              <button
                key={e}
                onClick={() => setEtatFilter(etatFilter === e ? 'all' : e)}
                className={`px-3 py-2 text-sm font-medium transition-colors ${etatFilter === e ? 'bg-slate-800 text-white' : 'text-gray-600 hover:bg-gray-50'}`}
              >
                {ETAT_META[e].icon} {ETAT_META[e].label} ({etatCounts.get(e)})
              </button>
            ) : null
          ))}
        </div>
        {societes.length > 0 && (
          <select
            value={societeFilter}
            onChange={e => setSocieteFilter(e.target.value)}
            className="px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="all">Toutes les sociétés</option>
            {societes.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
        )}
        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          className="flex-1 min-w-[200px] px-4 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          placeholder="🔍 Rechercher une référence…"
        />
      </div>

      {/* Tableau */}
      <div className="bg-white rounded-xl shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-800 text-white">
              <tr>
                <th className="px-3 py-3 text-left text-xs font-semibold sticky left-0 bg-slate-800">Référence interne</th>
                <th className="px-3 py-3 text-left text-xs font-semibold min-w-[200px]">Désignation</th>
                {societes.length > 1 && <th className="px-3 py-3 text-left text-xs font-semibold">Société</th>}
                <th className="px-3 py-3 text-right text-xs font-semibold bg-blue-800">Conso mensuelle</th>
                <th className="px-3 py-3 text-right text-xs font-semibold bg-blue-800">Conso 2 mois</th>
                <th className="px-3 py-3 text-right text-xs font-semibold">Stock actuel</th>
                <th className="px-3 py-3 text-right text-xs font-semibold">Couverture (mois)</th>
                <th className="px-3 py-3 text-right text-xs font-semibold bg-amber-700">Articles à recevoir</th>
                <th className="px-3 py-3 text-right text-xs font-semibold bg-amber-700">Couv. + cmde</th>
                <th className="px-3 py-3 text-right text-xs font-semibold bg-indigo-800">Qté à commander</th>
                <th className="px-3 py-3 text-center text-xs font-semibold">État de stock</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={11} className="text-center py-12 text-gray-400">
                    {data.length === 0 ? 'Aucune donnée emballage — importez vos fichiers dans l\'onglet Emballage' : 'Aucun résultat'}
                  </td>
                </tr>
              )}
              {filtered.map((r: EmballageComputed) => {
                const m = ETAT_META[r.etat];
                const commander = r.qteFinale > 0;
                return (
                  <tr
                    key={r.id}
                    className={r.etat === 'SANS_CONSO' ? 'bg-gray-50/50' : commander ? 'bg-red-50/60 hover:bg-red-100' : 'bg-green-50/50 hover:bg-green-100'}
                  >
                    <td className="px-3 py-3 font-mono text-xs font-semibold sticky left-0 bg-inherit">{r.reference}</td>
                    <td className="px-3 py-3 text-xs text-gray-700 max-w-[240px] truncate">{r.designation}</td>
                    {societes.length > 1 && (
                      <td className="px-3 py-3 text-xs text-gray-600">{r.societe || '—'}</td>
                    )}
                    <td className="px-3 py-3 text-right font-mono text-xs text-blue-700">{fmt(r.consoMensuelle)}</td>
                    <td className="px-3 py-3 text-right font-mono text-xs text-blue-700">{fmt(r.conso2Mois)}</td>
                    <td className="px-3 py-3 text-right font-mono text-xs font-semibold">{fmt(r.stockActuel)}</td>
                    <td className={`px-3 py-3 text-right font-mono text-xs ${COUV_STYLE(r.couverture)}`}>
                      {r.couverture === null ? '—' : r.couverture.toFixed(1)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-xs text-amber-700">{fmt(r.aRecevoir)}</td>
                    <td className={`px-3 py-3 text-right font-mono text-xs ${COUV_STYLE(r.couvPlusCmd)}`}>
                      {r.couvPlusCmd === null ? '—' : r.couvPlusCmd.toFixed(1)}
                    </td>
                    <td className="px-3 py-3 text-right">
                      <span className={`px-2 py-1 rounded-full text-xs font-bold font-mono ${commander ? 'bg-red-500 text-white' : 'bg-gray-200 text-gray-600'}`}>
                        {commander ? fmt(r.qteFinale) : '—'}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-center">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap ${m.bg} ${m.text}`}>
                        {m.icon} {m.label}
                      </span>
                    </td>
                  </tr>
                );
              })}
              {filtered.length > 0 && (
                <tfoot className="bg-gray-50 font-semibold text-sm">
                  <tr>
                    <td colSpan={societes.length > 1 ? 3 : 2} className="px-3 py-3">TOTAL ({filtered.length})</td>
                    <td className="px-3 py-3 text-right font-mono text-blue-700">{fmt(kpi.totalConsoMensuelle)}</td>
                    <td className="px-3 py-3 text-right font-mono text-blue-700">{fmt(kpi.totalConsoMensuelle * 2)}</td>
                    <td className="px-3 py-3 text-right font-mono">{fmt(kpi.totalStock)}</td>
                    <td className="px-3 py-3 text-right font-mono text-gray-500">
                      {kpi.couvertureGlobale === null ? '—' : kpi.couvertureGlobale.toFixed(1)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-amber-700">{fmt(kpi.totalARecevoir)}</td>
                    <td className="px-3 py-3 text-right font-mono text-gray-500">
                      {kpi.couvertureGlobale === null ? '—' : ((kpi.totalStock + kpi.totalARecevoir) / Math.max(1, kpi.totalConsoMensuelle)).toFixed(1)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-indigo-800 font-bold">{fmt(kpi.totalQteCommander)}</td>
                    <td></td>
                  </tr>
                </tfoot>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="bg-blue-50 border border-blue-200 rounded-xl px-4 py-3 text-xs text-blue-800 space-y-1">
        <p className="font-semibold">📐 Formule appliquée</p>
        <p><b>Conso 2 mois</b> = Consommation mensuelle × Cible (2 mois par défaut)</p>
        <p><b>Position de stock</b> = Stock actuel + Articles à recevoir (commandes confirmées)</p>
        <p><b>Qté à commander</b> = (Conso mensuelle × Cible) − Position de stock, arrondie au conditionnement et ≥ MOQ</p>
        <p><b>État</b> = Qté &gt; 0 → lancer la commande, sinon stock normal</p>
        <p className="text-blue-600">
          C'est un réapprovisionnement à <b>niveau cible</b> : la commande comble exactement l'écart
          au stock cible, ce qui évite le surstock et le double réapprovisionnement.
        </p>
      </div>
    </div>
  );
}
