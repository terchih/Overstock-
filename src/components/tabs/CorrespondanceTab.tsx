import { useMemo } from 'react';
import type {
  CorrespondanceRow, MrpResult, BOMRow, StockRow,
  PrepareExists, PrepareSource, PrepareConfiance,
} from '../../types';
import { downloadExcel, uid } from '../../utils/fmt';
import {
  normCode, isPrepareCode, scorePair,
} from '../../utils/prepare';

interface Props {
  correspondance: CorrespondanceRow[];
  onChange: (rows: CorrespondanceRow[]) => void;
  mrp: MrpResult;
  bom: BOMRow[];
  stock: StockRow[];
  onImport: () => void;
}

const EXISTS_OPTS: PrepareExists[] = ['OUI', 'NON', 'A_VERIFIER'];
const SOURCE_OPTS: PrepareSource[] = ['MANUEL', 'BOM', 'AUTOMATIQUE', 'A_VERIFIER'];
const CONF_OPTS: PrepareConfiance[] = ['CERTAIN', 'PROBABLE', 'A_VERIFIER'];

const CONF_STYLE: Record<PrepareConfiance, string> = {
  CERTAIN: 'bg-green-100 text-green-700',
  PROBABLE: 'bg-blue-100 text-blue-700',
  A_VERIFIER: 'bg-amber-100 text-amber-700',
};
const SOURCE_STYLE: Record<PrepareSource, string> = {
  MANUEL: 'bg-green-100 text-green-700',
  BOM: 'bg-indigo-100 text-indigo-700',
  AUTOMATIQUE: 'bg-blue-100 text-blue-700',
  A_VERIFIER: 'bg-amber-100 text-amber-700',
};

export default function CorrespondanceTab({ correspondance, onChange, mrp, bom, stock, onImport }: Props) {
  // Codes NON préparés (SP) connus : BOM + stock
  const nonPrepared = useMemo(() => {
    const m = new Map<string, string>();
    bom.forEach(b => {
      if (!isPrepareCode(b.codeERP)) { const k = normCode(b.codeERP); if (!m.has(k) && b.designation) m.set(k, b.designation); }
    });
    stock.forEach(s => {
      if (!isPrepareCode(s.codeERP)) { const k = normCode(s.codeERP); if (!m.has(k) && s.designation) m.set(k, s.designation); }
    });
    return [...m.entries()].map(([code, desig]) => ({ code, desig }));
  }, [bom, stock]);

  const bomByPf = useMemo(() => {
    const m = new Map<string, BOMRow[]>();
    bom.forEach(b => { const k = normCode(b.parentPF); const a = m.get(k) || []; a.push(b); m.set(k, a); });
    return m;
  }, [bom]);

  // Suggestion du code SP pour une ligne PRÉPARÉ (même PF d'abord, puis global)
  const suggestFor = (row: CorrespondanceRow): { code: string; desig: string; score: number } | null => {
    if (!row.designationSFPP) return null;
    let best: { code: string; desig: string; score: number } | null = null;
    const pfRows = bomByPf.get(normCode(row.codePF)) || [];
    for (const b of pfRows) {
      if (isPrepareCode(b.codeERP)) continue;
      const s = scorePair(row.designationSFPP, b.designation);
      if (s >= 0.4 && (!best || s > best.score)) best = { code: b.codeERP, desig: b.designation, score: s };
    }
    if (best) return best;
    for (const nb of nonPrepared) {
      if (!nb.desig) continue;
      const s = scorePair(row.designationSFPP, nb.desig);
      if (s >= 0.5 && (!best || s > best.score)) best = { code: nb.code, desig: nb.desig, score: s };
    }
    return best;
  };

  const suggestions = useMemo(() => {
    const m = new Map<string, ReturnType<typeof suggestFor>>();
    correspondance.forEach(r => {
      if (!r.codeSP && r.codeSFPP) m.set(r.id, suggestFor(r));
    });
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [correspondance, bomByPf, nonPrepared]);

  const update = (id: string, patch: Partial<CorrespondanceRow>) => {
    onChange(correspondance.map(r => (r.id === id ? { ...r, ...patch } : r)));
  };

  const remove = (id: string) => {
    if (!confirm('Supprimer cette correspondance ?')) return;
    onChange(correspondance.filter(r => r.id !== id));
  };

  const clearAll = () => {
    if (!confirm(`Vider toute la table (${correspondance.length} lignes) ? Cette action est définitive.`)) return;
    onChange([]);
  };

  const addRow = () => {
    onChange([
      ...correspondance,
      {
        id: uid(), codePF: '', codeSP: '', designationSP: '',
        codeSFPP: '', designationSFPP: '', quantite: 1,
        prepareExiste: 'OUI', consommeDansPF: 'A_VERIFIER',
        source: 'MANUEL', confiance: 'CERTAIN', commentaire: '', actif: true,
      },
    ]);
  };

  const applySuggestion = (id: string, cand: { code: string; desig: string }) => {
    update(id, { codeSP: cand.code, designationSP: cand.desig, confiance: 'A_VERIFIER', source: 'AUTOMATIQUE' });
  };

  const exportXlsx = () => {
    const headers = ['Code PF', 'Code SFPP', 'Désignation SFPP', 'Code SP', 'Désignation SP', 'Quantité', 'Préparé existe', 'Consommé PF', 'Source', 'Confiance', 'Commentaire', 'Actif'];
    const rows = correspondance.map(r => [
      r.codePF, r.codeSFPP, r.designationSFPP, r.codeSP, r.designationSP, r.quantite,
      r.prepareExiste, r.consommeDansPF, r.source, r.confiance, r.commentaire, r.actif ? 'OUI' : 'NON',
    ]);
    downloadExcel(`correspondance_prepare_${new Date().toISOString().slice(0, 10)}.xlsx`, headers, rows);
  };

  const nbActif = correspondance.filter(r => r.actif).length;
  const nbAVerifier = correspondance.filter(r => r.confiance === 'A_VERIFIER').length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3 justify-between items-center">
        <div>
          <h2 className="text-lg font-bold text-gray-800">🔗 Table de correspondance PRÉPARÉ (SP ↔ SFPP)</h2>
          <p className="text-sm text-gray-500">
            Maintenue par l'utilisateur — séparée du calcul. Le moteur la lit pour décider SP / SFPP.
          </p>
        </div>
        <div className="flex gap-2">
          <button onClick={onImport} className="px-4 py-2 bg-slate-700 text-white rounded-xl text-sm font-semibold hover:bg-slate-800">📥 Import</button>
          <button onClick={addRow} className="px-4 py-2 bg-blue-600 text-white rounded-xl text-sm font-semibold hover:bg-blue-700">➕ Ajouter</button>
          <button onClick={exportXlsx} className="px-4 py-2 bg-emerald-600 text-white rounded-xl text-sm font-semibold hover:bg-emerald-700">📊 Excel</button>
          <button onClick={clearAll} className="px-4 py-2 bg-red-600 text-white rounded-xl text-sm font-semibold hover:bg-red-700">🗑 Vider la table</button>
        </div>
      </div>

      {/* KPI */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-xl p-4 border border-gray-100 shadow-sm">
          <p className="text-xs text-gray-500 uppercase font-medium">Correspondances</p>
          <p className="text-2xl font-bold text-gray-800 mt-1">{correspondance.length}</p>
          <p className="text-xs text-gray-400 mt-1">{nbActif} actives</p>
        </div>
        <div className="bg-white rounded-xl p-4 border border-gray-100 shadow-sm">
          <p className="text-xs text-gray-500 uppercase font-medium">À vérifier</p>
          <p className="text-2xl font-bold text-amber-600 mt-1">{nbAVerifier}</p>
          <p className="text-xs text-gray-400 mt-1">correspondances non certifiées</p>
        </div>
        <div className="bg-white rounded-xl p-4 border border-gray-100 shadow-sm">
          <p className="text-xs text-gray-500 uppercase font-medium">Propositions moteur</p>
          <p className="text-2xl font-bold text-blue-600 mt-1">{mrp.preparedProposals.length}</p>
          <p className="text-xs text-gray-400 mt-1">jamais appliquées seules</p>
        </div>
        <div className="bg-white rounded-xl p-4 border border-gray-100 shadow-sm">
          <p className="text-xs text-gray-500 uppercase font-medium">PRÉPARÉs en stock</p>
          <p className="text-2xl font-bold text-purple-600 mt-1">{new Set(stock.filter(s => isPrepareCode(s.codeERP)).map(s => normCode(s.codeERP))).size}</p>
          <p className="text-xs text-gray-400 mt-1">codes SFPP</p>
        </div>
      </div>

      {/* ══ TABLE ÉDITABLE ══ */}
      <div className="bg-white rounded-xl shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-800 text-white">
              <tr>
                <th className="px-3 py-3 text-left text-xs font-semibold">Code PF</th>
                <th className="px-3 py-3 text-left text-xs font-semibold">Code SFPP</th>
                <th className="px-3 py-3 text-left text-xs font-semibold min-w-[170px]">Désignation SFPP</th>
                <th className="px-3 py-3 text-left text-xs font-semibold">Code SP</th>
                <th className="px-3 py-3 text-left text-xs font-semibold min-w-[170px]">Désignation SP</th>
                <th className="px-3 py-3 text-right text-xs font-semibold">Qté</th>
                <th className="px-3 py-3 text-center text-xs font-semibold">Préparé existe</th>
                <th className="px-3 py-3 text-center text-xs font-semibold">Consommé PF</th>
                <th className="px-3 py-3 text-center text-xs font-semibold">Source</th>
                <th className="px-3 py-3 text-center text-xs font-semibold">Confiance</th>
                <th className="px-3 py-3 text-left text-xs font-semibold min-w-[120px]">Commentaire</th>
                <th className="px-3 py-3 text-center text-xs font-semibold">Actif</th>
                <th className="px-3 py-3"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {correspondance.length === 0 && (
                <tr><td colSpan={13} className="text-center py-12 text-gray-400">
                  Aucune correspondance. Ajoutez-en une ou confirmez les propositions du moteur.
                </td></tr>
              )}
              {correspondance.map(r => {
                const sug = suggestions.get(r.id);
                return (
                  <tr key={r.id} className={`hover:bg-blue-50/50 ${r.actif ? '' : 'opacity-50'}`}>
                    <td className="px-2 py-2">
                      <input value={r.codePF} onChange={e => update(r.id, { codePF: e.target.value })}
                        className="w-20 px-2 py-1 border border-gray-200 rounded text-xs font-mono" />
                    </td>
                    <td className="px-2 py-2">
                      <input value={r.codeSFPP} onChange={e => update(r.id, { codeSFPP: e.target.value })}
                        className="w-24 px-2 py-1 border border-gray-200 rounded text-xs font-mono text-purple-700 font-semibold" />
                    </td>
                    <td className="px-2 py-2">
                      <input value={r.designationSFPP} onChange={e => update(r.id, { designationSFPP: e.target.value })}
                        className="w-full px-2 py-1 border border-gray-200 rounded text-xs" />
                    </td>
                    <td className="px-2 py-2">
                      <input value={r.codeSP} onChange={e => update(r.id, { codeSP: e.target.value })}
                        className="w-24 px-2 py-1 border border-gray-200 rounded text-xs font-mono font-semibold" />
                      {sug && !r.codeSP && (
                        <div className="mt-1">
                          <button onClick={() => applySuggestion(r.id, sug)}
                            className="px-2 py-1 bg-blue-50 border border-blue-200 text-blue-700 rounded text-[10px] font-bold hover:bg-blue-100">
                            💡 {sug.code} <span className="font-normal">({Math.round(sug.score * 100)}%)</span>
                          </button>
                        </div>
                      )}
                    </td>
                    <td className="px-2 py-2">
                      <input value={r.designationSP} onChange={e => update(r.id, { designationSP: e.target.value })}
                        className="w-full px-2 py-1 border border-gray-200 rounded text-xs" />
                    </td>
                    <td className="px-2 py-2">
                      <input type="number" value={r.quantite} onChange={e => update(r.id, { quantite: parseFloat(e.target.value) || 0 })}
                        className="w-16 px-2 py-1 border border-gray-200 rounded text-xs font-mono text-right" />
                    </td>
                    <td className="px-2 py-2 text-center">
                      <select value={r.prepareExiste} onChange={e => update(r.id, { prepareExiste: e.target.value as PrepareExists })}
                        className="px-2 py-1 border border-gray-200 rounded text-xs">
                        {EXISTS_OPTS.map(o => <option key={o} value={o}>{o}</option>)}
                      </select>
                    </td>
                    <td className="px-2 py-2 text-center">
                      <select value={r.consommeDansPF} onChange={e => update(r.id, { consommeDansPF: e.target.value as PrepareExists })}
                        className="px-2 py-1 border border-gray-200 rounded text-xs">
                        {EXISTS_OPTS.map(o => <option key={o} value={o}>{o}</option>)}
                      </select>
                    </td>
                    <td className="px-2 py-2 text-center">
                      <select value={r.source} onChange={e => update(r.id, { source: e.target.value as PrepareSource })}
                        className={`px-2 py-1 rounded text-xs font-bold ${SOURCE_STYLE[r.source]}`}>
                        {SOURCE_OPTS.map(o => <option key={o} value={o}>{o}</option>)}
                      </select>
                    </td>
                    <td className="px-2 py-2 text-center">
                      <select value={r.confiance} onChange={e => update(r.id, { confiance: e.target.value as PrepareConfiance })}
                        className={`px-2 py-1 rounded text-xs font-bold ${CONF_STYLE[r.confiance]}`}>
                        {CONF_OPTS.map(o => <option key={o} value={o}>{o}</option>)}
                      </select>
                    </td>
                    <td className="px-2 py-2">
                      <input value={r.commentaire} onChange={e => update(r.id, { commentaire: e.target.value })}
                        className="w-full px-2 py-1 border border-gray-200 rounded text-xs" />
                    </td>
                    <td className="px-2 py-2 text-center">
                      <input type="checkbox" checked={r.actif} onChange={e => update(r.id, { actif: e.target.checked })}
                        className="w-4 h-4 accent-emerald-600" />
                    </td>
                    <td className="px-2 py-2">
                      <button onClick={() => remove(r.id)}
                        className="px-2 py-1 bg-red-50 border border-red-200 text-red-600 rounded-lg text-[10px] font-bold hover:bg-red-100 whitespace-nowrap">
                        🗑 Supprimer
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <p className="text-xs text-gray-400">
        Astuce : les lignes migrées depuis l'ancienne table ont un Code SP vide. Utilisez les suggestions <span className="text-blue-600">💡</span>
        pour proposer le SP (désignation, même PF), puis renseignez/confirmez. Seules les lignes <b>actives</b> et avec Code SP + Code SFPP
        sont utilisées par le moteur MRP.
      </p>
    </div>
  );
}
