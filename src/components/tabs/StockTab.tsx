import { useRef } from 'react';
import type { StockRow } from '../../types';
import { fmt } from '../../utils/fmt';

interface Props {
  data: StockRow[];
  onChange: (d: StockRow[]) => void;
  onImport: () => void;
  title?: string;
}

export default function StockTab({ data, onChange, onImport, title = '📦 Semi Fini Plastique' }: Props) {
  const empFileRef = useRef<HTMLInputElement | null>(null);
  const del = (id: string) => onChange(data.filter(r => r.id !== id));
  const upd = (id: string, f: keyof StockRow, v: string | number) =>
    onChange(data.map(r => (r.id === id ? { ...r, [f]: f === 'stock' ? Number(v) : v } : r)));

  const importEmplacement = () => {
    const f = empFileRef.current?.files?.[0];
    if (!f) return;
    const r = new FileReader();
    r.onload = ev => {
      const text = String(ev.target?.result || '');
      const lines = text.trim().split(/\r?\n/).filter(Boolean);
      if (lines.length < 2) return;
      const sep = lines[0].includes('\t') ? '\t' : lines[0].includes(';') ? ';' : ',';
      const empMap = new Map<string, string>();
      for (let i = 1; i < lines.length; i++) {
        const cells = lines[i].split(sep).map(x => x.trim().replace(/^"|"$/g, ''));
        if (cells.length < 2) continue;
        const codeERP = cells[0];
        const emplacement = cells[1];
        if (codeERP && emplacement) empMap.set(codeERP, emplacement);
      }
      const updated = data.map(r => {
        const emp = empMap.get(r.codeERP);
        if (emp) return { ...r, emplacement: emp };
        return r;
      });
      onChange(updated);
      if (empFileRef.current) empFileRef.current.value = '';
    };
    r.readAsText(f, 'UTF-8');
  };

  const total = data.reduce((a, r) => a + r.stock, 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3 justify-between items-center">
        <div>
          <h2 className="text-lg font-bold text-gray-800">{title}</h2>
          <p className="text-sm text-gray-500">
            {data.length} réf. • Total: {fmt(total)} pcs{' '}
            <span className="ml-2 px-2 py-0.5 bg-gray-100 text-gray-500 rounded-full text-xs font-medium">🔒 Code & Désignation figés</span>
          </p>
        </div>
        <div className="flex gap-2">
          <button onClick={onImport} className="px-4 py-2 bg-violet-600 text-white rounded-xl text-sm font-semibold hover:bg-violet-700">📥 Importer CSV</button>
          <button onClick={() => empFileRef.current?.click()} className="px-4 py-2 bg-teal-600 text-white rounded-xl text-sm font-semibold hover:bg-teal-700">📍 Emplacement</button>
          <input ref={empFileRef} type="file" accept=".csv,.txt" className="hidden" onChange={importEmplacement} />
          <button
            onClick={() => { if (window.confirm(`Supprimer tout le ${title?.replace(/\p{Emoji}/gu, '').trim() || 'stock'} ?`)) onChange([]); }}
            disabled={data.length === 0}
            className="px-4 py-2 bg-red-600 text-white rounded-xl text-sm font-semibold hover:bg-red-700 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            🗑️ Effacer
          </button>
        </div>
      </div>

      <div className="bg-white rounded-xl shadow-sm overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-slate-800 text-white">
            <tr>
              <th className="px-4 py-3 text-left text-xs font-semibold">Code ERP</th>
              <th className="px-4 py-3 text-left text-xs font-semibold">Désignation</th>
              <th className="px-4 py-3 text-left text-xs font-semibold">Emplacement</th>
              <th className="px-4 py-3 text-right text-xs font-semibold">Stock d'aujourd'hui</th>
              <th className="px-4 py-3 w-8"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {data.map(row => (
              <tr key={row.id} className="hover:bg-gray-50">
                <td className="px-4 py-2 font-mono text-xs text-gray-700 bg-gray-50">{row.codeERP || <span className="text-gray-300">—</span>}</td>
                <td className="px-4 py-2 text-xs text-gray-600 bg-gray-50">{row.designation || <span className="text-gray-300">—</span>}</td>
                <td className="px-4 py-2 text-xs text-gray-500">
                  <input
                    type="text"
                    value={row.emplacement || ''}
                    onChange={e => upd(row.id, 'emplacement', e.target.value)}
                    className="w-32 bg-transparent border border-gray-200 rounded px-2 py-1 text-xs focus:outline-none focus:border-blue-400"
                    placeholder="—"
                  />
                </td>
                <td className="px-4 py-2">
                  <input
                    type="number"
                    value={row.stock}
                    onChange={e => upd(row.id, 'stock', e.target.value)}
                    className="w-28 bg-transparent border border-gray-200 rounded px-2 py-1 text-xs text-right focus:outline-none focus:border-blue-400 font-mono"
                    min="0"
                  />
                </td>
                <td className="px-4 py-2 text-center"><button onClick={() => del(row.id)} className="text-red-400 hover:text-red-600">✕</button></td>
              </tr>
            ))}
            {data.length === 0 && (
              <tr>
                <td colSpan={5} className="text-center py-12 text-gray-400">Importez votre stock depuis Excel</td>
              </tr>
            )}
            {data.length > 0 && (
              <tr className="bg-gray-50 font-semibold">
                <td colSpan={3} className="px-4 py-3">TOTAL</td>
                <td className="px-4 py-3 text-right font-mono">{fmt(total)}</td>
                <td></td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
