import { useMemo, useState } from 'react';
import type { EmballageRow } from '../../types';
import { fmt, uid, downloadExcel } from '../../utils/fmt';
import { CIBLE_MOIS_DEFAUT } from '../../utils/calc-emballage';
import { normSociete } from '../../utils/calc-metal';

interface Props {
  data: EmballageRow[];
  onChange: (d: EmballageRow[]) => void;
  onImport: () => void;
}

const BLANK = (): EmballageRow => ({
  id: uid(),
  societe: '',
  reference: '',
  designation: '',
  consoMensuelle: 0,
  stockActuel: 0,
  aRecevoir: 0,
  cibleMois: CIBLE_MOIS_DEFAUT,
  moq: 0,
  multiple: 1,
});

const numInput = (
  value: number,
  onChange: (v: number) => void,
  cls = 'w-24 bg-transparent border border-gray-200 rounded px-2 py-1 text-xs text-right focus:outline-none focus:border-blue-400 font-mono',
) => (
  <input
    type="number"
    value={Number.isFinite(value) ? value : 0}
    onChange={e => onChange(Number(e.target.value) || 0)}
    className={cls}
  />
);

export default function EmballageTab({ data, onChange, onImport }: Props) {
  const [search, setSearch] = useState('');
  const [societeFilter, setSocieteFilter] = useState('all');

  const societes = useMemo(
    () => [...new Set(data.map(r => r.societe).filter(Boolean))]
      .sort((a, b) => normSociete(a).localeCompare(normSociete(b))),
    [data]
  );

  const q = search.trim().toLowerCase();
  const filtered = data.filter(r => {
    if (societeFilter !== 'all' && r.societe !== societeFilter) return false;
    if (!q) return true;
    return (
      r.reference.toLowerCase().includes(q) ||
      r.designation.toLowerCase().includes(q) ||
      r.societe.toLowerCase().includes(q)
    );
  });

  const upd = (id: string, patch: Partial<EmballageRow>) =>
    onChange(data.map(r => (r.id === id ? { ...r, ...patch } : r)));

  const del = (id: string) => onChange(data.filter(r => r.id !== id));

  const addRow = () => onChange([...data, { ...BLANK(), societe: societeFilter !== 'all' ? societeFilter : '' }]);

  const effacer = () => {
    if (!window.confirm(`Supprimer toutes les lignes d'emballage (${data.length}) ?`)) return;
    onChange([]);
  };

  const exportXlsx = () => {
    const headers = [
      'Société', 'Référence interne', 'Désignation', 'Consommation mensuelle',
      'Stock actuel', 'Articles à recevoir', 'Cible (mois)', 'MOQ', 'Conditionnement',
    ];
    const rows = filtered.map(r => [
      r.societe, r.reference, r.designation, r.consoMensuelle,
      r.stockActuel, r.aRecevoir, r.cibleMois, r.moq, r.multiple,
    ]);
    downloadExcel(`emballage_${new Date().toISOString().slice(0, 10)}.xlsx`, headers, rows);
  };

  const totalConso = filtered.reduce((a, r) => a + r.consoMensuelle, 0);
  const totalStock = filtered.reduce((a, r) => a + r.stockActuel, 0);
  const totalRec = filtered.reduce((a, r) => a + r.aRecevoir, 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3 justify-between items-center">
        <div>
          <h2 className="text-lg font-bold text-gray-800">📦 Données Emballage</h2>
          <p className="text-sm text-gray-500">
            Consommation mensuelle, stock actuel et articles à recevoir — par société.
            Les colonnes calculées (conso 2 mois, couverture, quantité à commander) sont dans l'onglet <b>Surplus</b>.
          </p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <button onClick={onImport} className="px-4 py-2 bg-violet-600 text-white rounded-xl text-sm font-semibold hover:bg-violet-700">📥 Importer</button>
          <button onClick={addRow} className="px-4 py-2 bg-blue-600 text-white rounded-xl text-sm font-semibold hover:bg-blue-700">➕ Ajouter</button>
          <button onClick={exportXlsx} className="px-4 py-2 bg-emerald-600 text-white rounded-xl text-sm font-semibold hover:bg-emerald-700">📊 Excel</button>
          <button
            onClick={effacer}
            disabled={data.length === 0}
            className="px-4 py-2 bg-red-600 text-white rounded-xl text-sm font-semibold hover:bg-red-700 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            🗑️ Effacer
          </button>
        </div>
      </div>

      {/* KPI */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-xl p-4 border border-gray-100 shadow-sm">
          <p className="text-xs text-gray-500 uppercase font-medium">Références</p>
          <p className="text-2xl font-bold text-gray-800 mt-1">{filtered.length}</p>
          <p className="text-xs text-gray-400 mt-1">{societes.length} société(s)</p>
        </div>
        <div className="bg-white rounded-xl p-4 border border-gray-100 shadow-sm">
          <p className="text-xs text-gray-500 uppercase font-medium">Conso mensuelle</p>
          <p className="text-2xl font-bold text-blue-700 mt-1">{fmt(totalConso)}</p>
          <p className="text-xs text-gray-400 mt-1">pcs / mois</p>
        </div>
        <div className="bg-white rounded-xl p-4 border border-gray-100 shadow-sm">
          <p className="text-xs text-gray-500 uppercase font-medium">Stock actuel</p>
          <p className="text-2xl font-bold text-gray-800 mt-1">{fmt(totalStock)}</p>
          <p className="text-xs text-gray-400 mt-1">position physique</p>
        </div>
        <div className="bg-white rounded-xl p-4 border border-gray-100 shadow-sm">
          <p className="text-xs text-gray-500 uppercase font-medium">À recevoir</p>
          <p className="text-2xl font-bold text-amber-600 mt-1">{fmt(totalRec)}</p>
          <p className="text-xs text-gray-400 mt-1">commandes confirmées</p>
        </div>
      </div>

      <div className="flex flex-wrap gap-3">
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
          className="flex-1 min-w-[220px] px-4 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          placeholder="🔍 Rechercher une référence, une désignation, une société…"
        />
      </div>

      <div className="bg-white rounded-xl shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-800 text-white">
              <tr>
                <th className="px-3 py-3 text-left text-xs font-semibold">Société</th>
                <th className="px-3 py-3 text-left text-xs font-semibold">Référence interne</th>
                <th className="px-3 py-3 text-left text-xs font-semibold min-w-[200px]">Désignation</th>
                <th className="px-3 py-3 text-right text-xs font-semibold bg-blue-800">Conso mensuelle</th>
                <th className="px-3 py-3 text-right text-xs font-semibold">Stock actuel</th>
                <th className="px-3 py-3 text-right text-xs font-semibold bg-amber-700">Articles à recevoir</th>
                <th className="px-3 py-3 text-right text-xs font-semibold">Cible (mois)</th>
                <th className="px-3 py-3 text-right text-xs font-semibold">MOQ</th>
                <th className="px-3 py-3 text-right text-xs font-semibold">Condit.</th>
                <th className="px-3 py-3 w-8"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={10} className="text-center py-12 text-gray-400">
                    {data.length === 0
                      ? 'Aucune donnée — importez votre fichier Excel ou cliquez sur Ajouter'
                      : 'Aucun résultat'}
                  </td>
                </tr>
              )}
              {filtered.map(r => (
                <tr key={r.id} className="hover:bg-blue-50/50">
                  <td className="px-2 py-2">
                    <input
                      value={r.societe}
                      onChange={e => upd(r.id, { societe: e.target.value })}
                      className="w-36 bg-transparent border border-gray-200 rounded px-2 py-1 text-xs focus:outline-none focus:border-blue-400"
                      placeholder="—"
                    />
                  </td>
                  <td className="px-2 py-2">
                    <input
                      value={r.reference}
                      onChange={e => upd(r.id, { reference: e.target.value })}
                      className="w-28 bg-transparent border border-gray-200 rounded px-2 py-1 text-xs font-mono font-semibold focus:outline-none focus:border-blue-400"
                      placeholder="—"
                    />
                  </td>
                  <td className="px-2 py-2">
                    <input
                      value={r.designation}
                      onChange={e => upd(r.id, { designation: e.target.value })}
                      className="w-full bg-transparent border border-gray-200 rounded px-2 py-1 text-xs focus:outline-none focus:border-blue-400"
                      placeholder="—"
                    />
                  </td>
                  <td className="px-2 py-2">{numInput(r.consoMensuelle, v => upd(r.id, { consoMensuelle: v }))}</td>
                  <td className="px-2 py-2">{numInput(r.stockActuel, v => upd(r.id, { stockActuel: v }))}</td>
                  <td className="px-2 py-2">{numInput(r.aRecevoir, v => upd(r.id, { aRecevoir: v }))}</td>
                  <td className="px-2 py-2">{numInput(r.cibleMois, v => upd(r.id, { cibleMois: v }))}</td>
                  <td className="px-2 py-2">{numInput(r.moq, v => upd(r.id, { moq: v }))}</td>
                  <td className="px-2 py-2">{numInput(r.multiple, v => upd(r.id, { multiple: v }))}</td>
                  <td className="px-2 py-2 text-center">
                    <button onClick={() => del(r.id)} className="text-red-400 hover:text-red-600">✕</button>
                  </td>
                </tr>
              ))}
              {filtered.length > 0 && (
                <tr className="bg-gray-50 font-semibold">
                  <td colSpan={3} className="px-3 py-3">TOTAL ({filtered.length} lignes)</td>
                  <td className="px-3 py-3 text-right font-mono text-blue-700">{fmt(totalConso)}</td>
                  <td className="px-3 py-3 text-right font-mono">{fmt(totalStock)}</td>
                  <td className="px-3 py-3 text-right font-mono text-amber-600">{fmt(totalRec)}</td>
                  <td colSpan={4}></td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <p className="text-xs text-gray-400">
        💡 <b>Articles à recevoir</b> : ne saisissez que les commandes <b>confirmées</b> (en cours d'acheminement).
        C'est ce qui évite le double réapprovisionnement et donc le surstock.
        L'import accepte vos fichiers Excel : les colonnes sont reconnues par leur intitulé
        (Société, Référence interne, Consommation mensuelle, Stock actuel, Articles à recevoir…).
      </p>
    </div>
  );
}
