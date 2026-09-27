import { useMemo } from 'react';
import type { EmballageComputed } from '../../types';
import { fmt } from '../../utils/fmt';
import { kpisEmballage, societesOf } from '../../utils/calc-emballage';

interface Props {
  rows: EmballageComputed[];
}

export default function EmballageDashboard({ rows }: Props) {
  const kpi = useMemo(() => kpisEmballage(rows), [rows]);
  const societes = useMemo(() => societesOf(rows), [rows]);

  const parSociete = useMemo(() => societes.map(s => {
    const sub = rows.filter(r => r.societe === s);
    return { societe: s, ...kpisEmballage(sub) };
  }), [rows, societes]);

  const aCommander = useMemo(
    () => rows.filter(r => r.etat === 'LANCER_COMMANDE')
      .sort((a, b) => b.qteFinale - a.qteFinale)
      .slice(0, 10),
    [rows]
  );

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-bold text-gray-800">📦 Dashboard Emballage</h2>
        <p className="text-sm text-gray-500">Réapprovisionnement à niveau cible par société — conso mensuelle, stock, articles à recevoir.</p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-gradient-to-br from-blue-500 to-indigo-600 text-white rounded-xl p-4 shadow">
          <p className="text-blue-100 text-xs font-medium uppercase">Conso mensuelle</p>
          <p className="text-2xl font-bold mt-1">{fmt(kpi.totalConsoMensuelle)}</p>
          <p className="text-blue-200 text-xs mt-1">{kpi.nbRefs} références</p>
        </div>
        <div className="bg-gradient-to-br from-emerald-500 to-green-600 text-white rounded-xl p-4 shadow">
          <p className="text-emerald-100 text-xs font-medium uppercase">Position de stock</p>
          <p className="text-2xl font-bold mt-1">{fmt(kpi.totalStock + kpi.totalARecevoir)}</p>
          <p className="text-emerald-200 text-xs mt-1">
            {kpi.couvertureGlobale === null ? '—' : kpi.couvertureGlobale.toFixed(1)} mois de couverture
          </p>
        </div>
        <div className="bg-gradient-to-br from-red-500 to-rose-600 text-white rounded-xl p-4 shadow">
          <p className="text-red-100 text-xs font-medium uppercase">À commander</p>
          <p className="text-2xl font-bold mt-1">{fmt(kpi.totalQteCommander)}</p>
          <p className="text-red-200 text-xs mt-1">{kpi.nbCommande} référence(s)</p>
        </div>
        <div className="bg-white rounded-xl p-4 border border-gray-100 shadow-sm">
          <p className="text-xs text-gray-500 uppercase font-medium">Sociétés</p>
          <p className="text-2xl font-bold text-gray-800 mt-1">{societes.length}</p>
          <p className="text-xs text-gray-400 mt-1">{kpi.nbNormal} normales · {kpi.nbSansConso} sans conso</p>
        </div>
      </div>

      {societes.length > 0 && (
        <div className="bg-white rounded-xl shadow-sm overflow-hidden">
          <div className="px-4 py-3 bg-slate-800 text-white font-semibold text-sm">🏢 Détail par société</div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-xs text-gray-500">
                <tr>
                  <th className="px-3 py-2 text-left">Société</th>
                  <th className="px-3 py-2 text-right">Réf.</th>
                  <th className="px-3 py-2 text-right">Conso mensuelle</th>
                  <th className="px-3 py-2 text-right">Stock</th>
                  <th className="px-3 py-2 text-right">À recevoir</th>
                  <th className="px-3 py-2 text-right">Couverture</th>
                  <th className="px-3 py-2 text-right">À commander</th>
                  <th className="px-3 py-2 text-center">Commandes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {parSociete.map(s => (
                  <tr key={s.societe} className="hover:bg-emerald-50/50">
                    <td className="px-3 py-2 font-semibold text-xs">{s.societe}</td>
                    <td className="px-3 py-2 text-right font-mono text-xs">{s.nbRefs}</td>
                    <td className="px-3 py-2 text-right font-mono text-xs text-blue-700">{fmt(s.totalConsoMensuelle)}</td>
                    <td className="px-3 py-2 text-right font-mono text-xs">{fmt(s.totalStock)}</td>
                    <td className="px-3 py-2 text-right font-mono text-xs text-amber-700">{fmt(s.totalARecevoir)}</td>
                    <td className="px-3 py-2 text-right font-mono text-xs text-gray-600">
                      {s.couvertureGlobale === null ? '—' : s.couvertureGlobale.toFixed(1)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-xs font-bold text-indigo-800">{fmt(s.totalQteCommander)}</td>
                    <td className="px-3 py-2 text-center">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${s.nbCommande > 0 ? 'bg-red-100 text-red-700' : 'bg-green-100 text-green-700'}`}>
                        {s.nbCommande}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="bg-white rounded-xl shadow-sm overflow-hidden">
        <div className="px-4 py-3 bg-red-600 text-white font-semibold text-sm">🔴 Top 10 à commander</div>
        {aCommander.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-gray-400">
            {rows.length === 0 ? 'Aucune donnée — importez vos fichiers dans l\'onglet Emballage' : 'Aucune commande à lancer'}
          </p>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-xs text-gray-500">
              <tr>
                <th className="px-3 py-2 text-left">Société</th>
                <th className="px-3 py-2 text-left">Référence</th>
                <th className="px-3 py-2 text-left">Désignation</th>
                <th className="px-3 py-2 text-right">Conso</th>
                <th className="px-3 py-2 text-right">Stock + à recevoir</th>
                <th className="px-3 py-2 text-right">Qté à commander</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {aCommander.map(r => (
                <tr key={r.id} className="hover:bg-red-50">
                  <td className="px-3 py-2 text-xs">{r.societe || '—'}</td>
                  <td className="px-3 py-2 font-mono text-xs font-semibold">{r.reference}</td>
                  <td className="px-3 py-2 text-xs text-gray-600 max-w-[220px] truncate">{r.designation}</td>
                  <td className="px-3 py-2 text-right font-mono text-xs text-blue-700">{fmt(r.consoMensuelle)}</td>
                  <td className="px-3 py-2 text-right font-mono text-xs">{fmt(r.stockActuel + r.aRecevoir)}</td>
                  <td className="px-3 py-2 text-right">
                    <span className="px-2 py-1 rounded-full text-xs font-bold font-mono bg-red-500 text-white">{fmt(r.qteFinale)}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
