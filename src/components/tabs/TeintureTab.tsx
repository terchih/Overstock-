import { useMemo, useState } from 'react';
import type { PDPRow, BOMRow, StockRow } from '../../types';
import { downloadExcel, fmt, sortWeeks } from '../../utils/fmt';
import { computeSimpleNeeds } from '../../utils/calc';

interface Props {
  pdp: PDPRow[];
  bom: BOMRow[];
  stock: StockRow[];
  stockTeinture: StockRow[];
}

export default function TeintureTab({ pdp, bom, stock, stockTeinture }: Props) {
  const [teintFilter, setTeintFilter] = useState<'ALL' | 'METALISE' | 'FABRIQUE'>('ALL');
  const [marqueFilter, setMarqueFilter] = useState('all');
  const [search, setSearch] = useState('');

  const weekKeys = useMemo(() => {
    const set = new Set<string>();
    pdp.forEach(p => Object.keys(p.weeks || {}).forEach(w => set.add(w)));
    return sortWeeks([...set]);
  }, [pdp]);

  const marqueByPF = useMemo(() => {
    const map = new Map<string, string>();
    pdp.forEach(p => { if (!map.has(p.produitFini)) map.set(p.produitFini, p.marque || ''); });
    return map;
  }, [pdp]);

  const normalizeType = (type?: string): 'METALISE' | 'FABRIQUE' => {
    const value = (type ?? '')
      .trim()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase()
      .replace(/[^A-Z]/g, '');

    if (value.includes('METAL')) return 'METALISE';
    if (value.includes('FABRI')) return 'FABRIQUE';
    return 'FABRIQUE';
  };

  const emplacementMap = useMemo(() => {
    const map = new Map<string, string>();
    stock.forEach(s => { if (s.emplacement) map.set(s.codeERP, s.emplacement); });
    return map;
  }, [stock]);

  const typeByERP = useMemo(() => {
    const map = new Map<string, 'METALISE' | 'FABRIQUE'>();
    bom.forEach(b => {
      if (!map.has(b.codeERP)) map.set(b.codeERP, normalizeType(b.type));
    });
    return map;
  }, [bom]);

  const marqueByERP = useMemo(() => {
    const map = new Map<string, string>();
    bom.forEach(b => {
      const m = marqueByPF.get(b.parentPF);
      if (m && !map.has(b.codeERP)) map.set(b.codeERP, m);
    });
    return map;
  }, [bom, marqueByPF]);

  const allMarques = useMemo(() => {
    const set = new Set<string>();
    bom.forEach(b => {
      const m = marqueByPF.get(b.parentPF);
      if (m) set.add(m);
    });
    return [...set].sort();
  }, [bom, marqueByPF]);

  const teintureList = useMemo(() => {
    const needs = computeSimpleNeeds(pdp, bom);
    const needMap = new Map(needs.map(n => [n.codeERP, n]));
    const stockMap = new Map<string, number>();
    stock.forEach(s => stockMap.set(s.codeERP, (stockMap.get(s.codeERP) || 0) + s.stock));
    const stockTeintMap = new Map<string, number>();
    stockTeinture.forEach(s => stockTeintMap.set(s.codeERP, (stockTeintMap.get(s.codeERP) || 0) + s.stock));

    const erpSet = new Set<string>([...needMap.keys(), ...stockTeintMap.keys()]);

    return Array.from(erpSet).map(erp => {
      const nd = needMap.get(erp);
      const besoinsNet = nd?.besoinsNet ?? {};
      const besoinTotal = nd?.besoinTotal ?? 0;
      const stk = stockMap.get(erp) || 0;
      const stkTeint = stockTeintMap.get(erp) || 0;
      return {
        id: erp,
        codeERP: erp,
        codePF: nd?.codePF || '',
        marque: marqueByERP.get(erp) || '',
        type: typeByERP.get(erp) || 'FABRIQUE',
        designation: nd?.designation || '',
        besoinsNet,
        besoinTotal,
        stock: stk,
        stockTeinture: stkTeint,
        manquantTeinture: Math.max(0, besoinTotal - stkTeint),
      };
    }).filter(x => teintFilter === 'ALL' ? true : x.type === teintFilter)
      .filter(x => marqueFilter === 'all' ? true : x.marque === marqueFilter)
      .filter(r =>
        !search ||
        r.codeERP.toLowerCase().includes(search.toLowerCase()) ||
        r.codePF.toLowerCase().includes(search.toLowerCase()) ||
        r.designation.toLowerCase().includes(search.toLowerCase())
      );
  }, [pdp, bom, stock, stockTeinture, teintFilter, marqueFilter, search, marqueByERP, typeByERP]);

  const exportTeinture = () => {
    const headers = ['Type', 'Code ERP', 'Code PF', 'Marque', 'Désignation', 'Stock', 'Stock Teinture', ...weekKeys, 'Besoin total', 'Manquant teinture'];
    const rows = teintureList.map(r => [r.type, r.codeERP, r.codePF, r.marque, r.designation, r.stock, r.stockTeinture, ...weekKeys.map(w => r.besoinsNet[w] ?? 0), r.besoinTotal, r.manquantTeinture]);
    downloadExcel(`besoin_teinture_${new Date().toISOString().slice(0,10)}.xlsx`, headers, rows);
  };

  const totalBesoin = teintureList.reduce((a, r) => a + r.besoinTotal, 0);
  const totalManquant = teintureList.reduce((a, r) => a + r.manquantTeinture, 0);
  const totalZero = teintureList.filter(r => r.stockTeinture === r.besoinTotal).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3 justify-between items-center">
        <div>
          <h2 className="text-lg font-semibold text-gray-800">🎨 Analyse Teinture</h2>
          <p className="text-sm text-gray-500">Stock Teinture et besoins par composant BOM</p>
        </div>
        <div className="flex gap-2">
          <button onClick={exportTeinture} className="px-4 py-2 bg-emerald-600 text-white rounded-xl text-sm font-semibold hover:bg-emerald-700 flex items-center gap-1">📊 Excel</button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-gradient-to-br from-green-500 to-emerald-600 text-white rounded-xl p-4 shadow">
          <p className="text-green-100 text-xs font-medium uppercase">Besoin total</p>
          <p className="text-2xl font-semibold mt-1">{fmt(totalBesoin)}</p>
          <p className="text-green-200 text-xs mt-1">Composants teinture</p>
        </div>
        <div className="bg-gradient-to-br from-red-500 to-rose-600 text-white rounded-xl p-4 shadow">
          <p className="text-red-100 text-xs font-medium uppercase">Manquant total</p>
          <p className="text-2xl font-semibold mt-1">{fmt(totalManquant)}</p>
          <p className="text-red-200 text-xs mt-1">Quantité à recharger</p>
        </div>
        <div className="bg-gradient-to-br from-amber-500 to-orange-500 text-white rounded-xl p-4 shadow">
          <p className="text-amber-100 text-xs font-medium uppercase">Équilibrés</p>
          <p className="text-2xl font-semibold mt-1">{fmt(totalZero)}</p>
          <p className="text-amber-200 text-xs mt-1">Stock = Besoin</p>
        </div>
        <div className="bg-white rounded-xl p-4 border border-gray-100 shadow-sm">
          <p className="text-xs text-gray-500 uppercase font-medium">Total références</p>
          <p className="text-2xl font-semibold text-gray-800 mt-1">{teintureList.length}</p>
        </div>
      </div>

      <div className="flex flex-wrap gap-3">
        <div className="flex rounded-xl overflow-hidden border border-gray-200 bg-white">
          {([
            { v: 'ALL', label: 'Tout' },
            { v: 'METALISE', label: '⚪ METALISE' },
            { v: 'FABRIQUE', label: '⚪ FABRIQUE' },
          ] as { v: 'ALL' | 'METALISE' | 'FABRIQUE'; label: string }[]).map(f => (
            <button
              key={f.v}
              onClick={() => setTeintFilter(f.v)}
              className={`px-4 py-2 text-sm font-medium transition-colors ${teintFilter===f.v ? 'bg-slate-800 text-white' : 'text-gray-600 hover:bg-gray-50'}`}
            >
              {f.label}
            </button>
          ))}
        </div>
        {allMarques.length > 0 && (
          <select
            value={marqueFilter}
            onChange={e => setMarqueFilter(e.target.value)}
            className="px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="all">Toutes marques</option>
            {allMarques.map(m => <option key={m} value={m}>{m}</option>)}
          </select>
        )}
        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          className="flex-1 min-w-[200px] px-4 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          placeholder="Rechercher…"
        />
      </div>

      <div className="bg-white rounded-xl shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-800 text-white">
              <tr>
                <th className="px-3 py-3 text-left text-xs font-medium sticky left-0 bg-slate-800">Code ERP</th>
                <th className="px-3 py-3 text-left text-xs font-medium">Code PF</th>
                <th className="px-3 py-3 text-left text-xs font-medium">Marque</th>
                <th className="px-3 py-3 text-left text-xs font-medium min-w-[160px]">Désignation</th>
                <th className="px-3 py-3 text-right text-xs font-medium">Stock</th>
                {weekKeys.map(w => (
                  <th key={w} className="px-3 py-3 text-right text-xs font-medium bg-blue-800">{w}</th>
                ))}
                <th className="px-3 py-3 text-right text-xs font-medium bg-indigo-800">Besoin</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {teintureList.length === 0 && (
                <tr><td colSpan={6 + weekKeys.length + 1} className="text-center py-12 text-gray-400">Aucun besoin</td></tr>
              )}
              {teintureList.map(row => (
                <tr key={row.id} className="hover:bg-blue-50 transition-colors">
                  <td className="px-3 py-3 font-mono text-xs font-semibold sticky left-0 bg-inherit">
                    <span
                      title={emplacementMap.get(row.codeERP) ? `📍 Emplacement: ${emplacementMap.get(row.codeERP)}` : ''}
                      className={emplacementMap.get(row.codeERP) ? 'cursor-help border-b border-dashed border-gray-400' : ''}
                    >
                      {row.codeERP}
                    </span>
                  </td>
                  <td className="px-3 py-3 font-mono text-xs text-gray-700">{row.codePF}</td>
                  <td className="px-3 py-3 text-xs text-gray-600">{row.marque}</td>
                  <td className="px-3 py-3 text-xs text-gray-700 max-w-[200px] truncate">{row.designation}</td>
                  <td className="px-3 py-3 text-right font-mono">{fmt(row.stock)}</td>
                  {weekKeys.map(w => (
                    <td key={w} className="px-3 py-3 text-right font-mono text-xs text-blue-700">
                      {row.besoinsNet[w] ? fmt(row.besoinsNet[w]) : <span className="text-gray-300">—</span>}
                    </td>
                  ))}
                  <td className="px-3 py-3 text-right">
                    <span className="px-2 py-1 bg-indigo-100 text-indigo-800 rounded-full text-xs font-bold font-mono">{fmt(row.besoinTotal)}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
