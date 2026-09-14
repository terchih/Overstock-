import { useMemo } from 'react';
import type { PDPRow } from '../../types';
import { fmt, sortWeeks, uid } from '../../utils/fmt';

interface Props {
  data: PDPRow[];
  onChange: (d: PDPRow[]) => void;
  onImport: () => void;
}

const rowTotal = (r: PDPRow): number => Object.values(r.weeks || {}).reduce((a, v) => a + (Number(v) || 0), 0);

export default function PDPTab({ data, onChange, onImport }: Props) {
  const weeks = useMemo(() => {
    const set = new Set<string>();
    data.forEach(r => Object.keys(r.weeks || {}).forEach(w => set.add(w)));
    return sortWeeks([...set]);
  }, [data]);

  const add = () =>
    onChange([
      ...data,
      { id: uid(), atelier: '', chaine: '', marque: '', produitFini: '', weeks: Object.fromEntries(weeks.map(w => [w, 0])) },
    ]);
  const del = (id: string) => onChange(data.filter(r => r.id !== id));
  const updText = (id: string, f: 'atelier' | 'chaine' | 'marque' | 'produitFini', v: string) => {
    onChange(data.map(r => (r.id === id ? { ...r, [f]: v } : r)));
  };
  const updWeek = (id: string, w: string, v: string) => {
    onChange(data.map(r =>
      r.id === id ? { ...r, weeks: { ...r.weeks, [w]: Number(v) || 0 } } : r
    ));
  };
  const effacer = () => {
    if (window.confirm('Effacer tout le Plan Directeur de Production (PDP) ?')) {
      onChange([]);
    }
  };

  const colSpan = 4 + weeks.length + 2;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3 justify-between items-center">
        <div>
          <h2 className="text-lg font-bold text-gray-800">📊 Plan Directeur de Production</h2>
          <p className="text-sm text-gray-500">
            {data.length} lignes · {weeks.length} semaine{weeks.length > 1 ? 's' : ''}
            {weeks.length > 0 ? ` (${weeks.join(', ')})` : ''}
          </p>
        </div>
        <div className="flex gap-2">
          <button onClick={onImport} className="px-4 py-2 bg-violet-600 text-white rounded-xl text-sm font-semibold hover:bg-violet-700">
            📥 Importer CSV
          </button>
          <button onClick={add} className="px-4 py-2 bg-blue-600 text-white rounded-xl text-sm font-semibold hover:bg-blue-700">
            + Ajouter
          </button>
          <button
            onClick={effacer}
            disabled={data.length === 0}
            className="px-4 py-2 bg-red-600 text-white rounded-xl text-sm font-semibold hover:bg-red-700 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            🗑️ Effacer
          </button>
        </div>
      </div>

      <div className="bg-white rounded-xl shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-800 text-white">
              <tr>
                <th className="px-3 py-3 text-left text-xs font-semibold">Atelier</th>
                <th className="px-3 py-3 text-left text-xs font-semibold">Chaine</th>
                <th className="px-3 py-3 text-left text-xs font-semibold">Marque</th>
                <th className="px-3 py-3 text-left text-xs font-semibold">Produit-fini</th>
                {weeks.map(w => (
                  <th key={w} className="px-3 py-3 text-center text-xs font-semibold bg-blue-700">{w}</th>
                ))}
                <th className="px-3 py-3 text-center text-xs font-semibold bg-slate-700">Total</th>
                <th className="px-3 py-3 w-8"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {data.map(row => (
                <tr key={row.id} className="hover:bg-blue-50">
                  <td className="px-3 py-2 text-xs text-gray-600 bg-gray-50">
                    <input
                      type="text"
                      value={row.atelier}
                      onChange={e => updText(row.id, 'atelier', e.target.value)}
                      className="w-full bg-transparent focus:outline-none focus:bg-white focus:ring-1 focus:ring-blue-300 rounded px-1 py-0.5"
                      placeholder="—"
                    />
                  </td>
                  <td className="px-3 py-2 text-xs text-gray-600 bg-gray-50">
                    <input
                      type="text"
                      value={row.chaine}
                      onChange={e => updText(row.id, 'chaine', e.target.value)}
                      className="w-full bg-transparent focus:outline-none focus:bg-white focus:ring-1 focus:ring-blue-300 rounded px-1 py-0.5"
                      placeholder="—"
                    />
                  </td>
                  <td className="px-3 py-2 text-xs text-gray-600 bg-gray-50">
                    <input
                      type="text"
                      value={row.marque}
                      onChange={e => updText(row.id, 'marque', e.target.value)}
                      className="w-full bg-transparent focus:outline-none focus:bg-white focus:ring-1 focus:ring-blue-300 rounded px-1 py-0.5"
                      placeholder="—"
                    />
                  </td>
                  <td className="px-3 py-2 text-xs text-gray-600 bg-gray-50">
                    <input
                      type="text"
                      value={row.produitFini}
                      onChange={e => updText(row.id, 'produitFini', e.target.value)}
                      className="w-full bg-transparent focus:outline-none focus:bg-white focus:ring-1 focus:ring-blue-300 rounded px-1 py-0.5"
                      placeholder="—"
                    />
                  </td>
                  {weeks.map(w => (
                    <td key={w} className="px-2 py-2 bg-blue-50">
                      <input
                        type="number"
                        value={row.weeks?.[w] ?? 0}
                        onChange={e => updWeek(row.id, w, e.target.value)}
                        className="w-20 bg-white border border-blue-200 rounded px-1 py-0.5 text-xs text-right focus:outline-none focus:border-blue-500 font-mono"
                      />
                    </td>
                  ))}
                  <td className="px-3 py-2 text-center font-mono font-bold text-slate-700">
                    {fmt(rowTotal(row))}
                  </td>
                  <td className="px-2 py-2 text-center">
                    <button onClick={() => del(row.id)} className="text-red-400 hover:text-red-600">✕</button>
                  </td>
                </tr>
              ))}
              {data.length === 0 && (
                <tr>
                  <td colSpan={colSpan} className="text-center py-12 text-gray-400">
                    Importez votre PDP depuis Excel — les semaines (S23, S24, ...) sont détectées automatiquement dans le fichier
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
