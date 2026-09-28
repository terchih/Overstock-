import { useState, useRef, useEffect, useMemo, Fragment } from 'react';
import type { KitRow, BOMRow, StockRow, PDPRow } from '../../types';
import { downloadExcel, fmt } from '../../utils/fmt';
import { normCode } from '../../utils/prepare';

interface Props {
  kits: KitRow[];
  pdp: PDPRow[];
  bom: BOMRow[];
  stock: StockRow[];
  classeOverrides: Record<string, string>;
  onClasseOverrides: (fn: Record<string, string> | ((prev: Record<string, string>) => Record<string, string>)) => void;
}

type Decision = 'produire' | 'broyer' | null;

interface KitDecision {
  decision: Decision;
  comment: string;
}

const LS_DECISIONS = 'mrp_kit_decisions_v1';

const loadDecisions = (): Record<string, KitDecision> => {
  try {
    const raw = localStorage.getItem(LS_DECISIONS);
    return raw ? JSON.parse(raw) : {};
  } catch { return {}; }
};

const saveDecisions = (d: Record<string, KitDecision>) => {
  try { localStorage.setItem(LS_DECISIONS, JSON.stringify(d)); } catch { /* */ }
};

const STATUS_STYLE: Record<string, string> = {
  MANQUE: 'bg-red-100 text-red-700',
  'BOM MANQUANTE': 'bg-orange-100 text-orange-700',
  COMPLET: 'bg-green-100 text-green-700',
};

const CLASSE_STYLE: Record<string, string> = {
  A: 'bg-green-600',
  B: 'bg-amber-500',
  C: 'bg-gray-500',
};

function ComponentTable({ kit, bom, emplacementMap }: { kit: KitRow; bom: BOMRow[]; emplacementMap: Map<string, string> }) {
  const manquants = kit.components.filter(c => c.manquant > 0);
  const bomLines = bom.filter(b => b.parentPF === kit.produitFini);

  return (
    <>
      {manquants.length > 0 && (
        <div className="mb-3 bg-red-50 border border-red-200 rounded-lg p-3">
          <p className="text-xs font-bold text-red-700 mb-2">
            ⚠️ Composants en manque — à ajouter pour couvrir la demande PDP :
          </p>
          <div className="flex flex-wrap gap-2">
            {manquants.map(c => (
              <span key={c.codeERP} className="px-2 py-1 bg-red-100 text-red-700 rounded text-xs font-mono font-semibold">
                {c.codeERP} : +{fmt(c.manquant)}
              </span>
            ))}
          </div>
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-gray-500 border-b border-gray-200">
              <th className="py-2 text-left">Code ERP</th>
              <th className="py-2 text-left">Désignation</th>
              <th className="py-2 text-right">Qté/kit</th>
              <th className="py-2 text-right">Stock Dispo</th>
              <th className="py-2 text-right">Besoin PDP</th>
              <th className="py-2 text-right">Surplus</th>
              <th className="py-2 text-right">Kits possibles</th>
              <th className="py-2 text-right">À ajouter</th>
            </tr>
          </thead>
          <tbody>
            {bomLines.length === 0 ? (
              <tr><td colSpan={8} className="py-4 text-center text-gray-400">Aucune ligne BOM associée</td></tr>
            ) : bomLines.map(b => {
              const c = kit.components.find(x => x.codeERP === b.codeERP);
              const stockDisponible = c?.stockDisponible ?? 0;

              return (
                <tr key={b.codeERP} className={`border-b border-gray-100 ${c?.estLimitant ? 'bg-red-50' : ''}`}>
                  <td className="py-2 font-mono font-semibold">
                    <span title={emplacementMap.get(b.codeERP) ? `📍 Emplacement: ${emplacementMap.get(b.codeERP)}` : ''} className={emplacementMap.get(b.codeERP) ? 'cursor-help border-b border-dashed border-gray-400' : ''}>
                      {c?.estLimitant ? <><span title="Composant limitant">🔴</span>&nbsp;</> : null}{b.codeERP}
                    </span>
                  </td>
                  <td className="py-2 text-gray-600">{c?.designation || b.designation || ''}</td>
                  <td className="py-2 text-right font-mono">{c?.quantite ?? b.quantite}</td>
                  <td className="py-2 text-right font-mono">{fmt(stockDisponible)}</td>
                  <td className="py-2 text-right font-mono text-blue-700">{fmt(c?.besoinPDP ?? 0)}</td>
                  <td className={`py-2 text-right font-mono font-semibold ${(c?.surplus ?? 0) < 0 ? 'text-red-600' : 'text-green-600'}`}>
                    {(c?.surplus ?? 0) > 0 ? '+' : ''}{fmt(c?.surplus ?? 0)}
                  </td>
                  <td className="py-2 text-right font-mono font-bold">{fmt(c?.kitsPossibles ?? 0)}</td>
                  <td className={`py-2 text-right font-mono font-bold ${(c?.manquant ?? 0) > 0 ? 'text-red-600' : 'text-gray-300'}`}>
                    {(c?.manquant ?? 0) > 0 ? `+${fmt(c?.manquant ?? 0)}` : '—'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

export default function KitsTab({ kits, pdp, bom, stock, classeOverrides, onClasseOverrides }: Props) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'MANQUE' | 'BOM MANQUANTE' | 'COMPLET'>('all');
  const [classeFilter, setClasseFilter] = useState<'all' | 'A' | 'B' | 'C'>('all');
  const [marqueFilter, setMarqueFilter] = useState('all');
  const [expanded, setExpanded] = useState<string | null>(null);
  const [expandedBrainstorm, setExpandedBrainstorm] = useState<string | null>(null);
  const [decisions, setDecisions] = useState<Record<string, KitDecision>>(loadDecisions);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => { saveDecisions(decisions); }, [decisions]);

  const emplacementMap = useMemo(() => {
    const map = new Map<string, string>();
    stock.forEach(s => { if (s.emplacement) map.set(s.codeERP, s.emplacement); });
    return map;
  }, [stock]);

  const getClasse = (k: KitRow) => classeOverrides[k.produitFini] || k.classe || '-';
  const getDecision = (id: string): KitDecision => decisions[id] || { decision: null, comment: '' };

  const setDecision = (id: string, field: 'decision' | 'comment', value: Decision | string) => {
    setDecisions(prev => ({
      ...prev,
      [id]: { ...getDecision(id), [field]: value },
    }));
  };

  const toggleClasseFilter = (classe: 'all' | 'A' | 'B' | 'C') => {
    setClasseFilter(prev => prev === classe ? 'all' : classe);
  };

  const allMarques = [...new Set(kits.map(k => k.marque).filter(Boolean))].sort();

  // N'afficher que les kits dont le Produit-fini n'est PAS dans le PDP
  const pdpCodes = useMemo(() => new Set(pdp.map(p => normCode(p.produitFini))), [pdp]);
  const visibleKits = useMemo(() => kits.filter(k => !pdpCodes.has(normCode(k.produitFini))), [kits, pdpCodes]);

  const filtered = visibleKits
    .filter(k => statusFilter === 'all' ? true : k.status === statusFilter)
    .filter(k => classeFilter === 'all' ? true : getClasse(k) === classeFilter)
    .filter(k => marqueFilter === 'all' ? true : k.marque === marqueFilter)
    .filter(k =>
      !search ||
      k.produitFini.toLowerCase().includes(search.toLowerCase()) ||
      k.atelier.toLowerCase().includes(search.toLowerCase()) ||
      k.chaine.toLowerCase().includes(search.toLowerCase()) ||
      k.marque.toLowerCase().includes(search.toLowerCase())
    );

  const manqueCount = visibleKits.filter(k => k.status === 'MANQUE').length;
  const completCount = visibleKits.filter(k => k.status === 'COMPLET').length;
  const aCount = visibleKits.filter(k => getClasse(k) === 'A').length;
  const bCount = visibleKits.filter(k => getClasse(k) === 'B').length;
  const cCount = visibleKits.filter(k => getClasse(k) === 'C').length;
  const cKits = filtered.filter(k => getClasse(k) === 'C');
  const cProduceCount = cKits.filter(k => getDecision(k.produitFini).decision === 'produire').length;
  const cBroyerCount = cKits.filter(k => getDecision(k.produitFini).decision === 'broyer').length;
  const cPendingCount = cKits.filter(k => !getDecision(k.produitFini).decision).length;

  const exportExcel = () => {
    const headers = [
      'Produit-fini', 'Classe', 'Atelier', 'Chaine', 'Marque', 'Kits productibles',
      'Composant limitant', 'Statut',
      'Composant', 'Désignation', 'Qté/kit',
      'Stock Dispo', 'Besoin PDP', 'Surplus', 'Kits possibles', 'À ajouter',
      'Décision', 'Commentaire',
    ];
    const rows: (string | number)[][] = [];

    filtered.forEach(k => {
      const d = getDecision(k.produitFini);
      if (k.components.length === 0) {
        rows.push([k.produitFini, getClasse(k), k.atelier, k.chaine, k.marque, k.maxKits, k.composantLimitant, k.status, '', '', '', '', '', '', '', '', d.decision ?? '', d.comment]);
      } else {
        k.components.forEach(c => {
          rows.push([
            k.produitFini, getClasse(k), k.atelier, k.chaine, k.marque, k.maxKits,
            k.composantLimitant, k.status,
            c.codeERP, c.designation, c.quantite,
            c.stockDisponible, c.besoinPDP, c.surplus, c.kitsPossibles, c.manquant,
            d.decision ?? '', d.comment,
          ]);
        });
      }
    });
    downloadExcel(`kits_${new Date().toISOString().slice(0, 10)}.xlsx`, headers, rows);
  };

  const exportBOM = () => {
    const headers = ['Code PF', 'Code ERP', 'Désignation', 'Qté/kit', 'Type'];
    const rows: (string | number)[][] = bom.map(b => [b.parentPF, b.codeERP, b.designation, b.quantite, b.type]);
    downloadExcel(`bom_${new Date().toISOString().slice(0, 10)}.xlsx`, headers, rows);
  };

  const classeCard = (label: string, count: number, classe: 'A' | 'B' | 'C', color: string, bgColor: string, borderColor: string) => (
    <button
      key={classe}
      onClick={() => toggleClasseFilter(classe)}
      className={`rounded-xl p-4 border-2 shadow-sm text-left transition-all cursor-pointer ${
        classeFilter === classe
          ? `${bgColor} ${borderColor} ring-2 ring-offset-1 ring-slate-800`
          : `${bgColor} ${borderColor} hover:shadow-md`
      }`}
    >
      <p className={`text-xs uppercase font-medium ${color}`}>{label}</p>
      <p className={`text-2xl font-bold mt-1 ${color}`}>{count}</p>
      {classeFilter === classe && <p className="text-[10px] text-gray-400 mt-1">Cliquez pour désactiver</p>}
    </button>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3 justify-between items-center">
        <div>
          <h2 className="text-lg font-bold text-gray-800">🧩 Kits — Allocation ABC</h2>
        </div>
        <div className="flex gap-2 flex-wrap">
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="min-w-[180px] px-4 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            placeholder="Rechercher un kit..."
          />
          <select
            value={marqueFilter}
            onChange={e => setMarqueFilter(e.target.value)}
            className="px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="all">Toutes marques</option>
            {allMarques.map(m => <option key={m} value={m}>{m}</option>)}
          </select>
          <button onClick={exportExcel} className="px-4 py-2 bg-emerald-600 text-white rounded-xl text-sm font-semibold hover:bg-emerald-700 whitespace-nowrap">📊 Excel Kits</button>
          <button onClick={exportBOM} className="px-4 py-2 bg-emerald-700 text-white rounded-xl text-sm font-semibold hover:bg-emerald-800 whitespace-nowrap">📋 BOM</button>
          <button onClick={() => fileRef.current?.click()} className="px-4 py-2 bg-blue-600 text-white rounded-xl text-sm font-semibold hover:bg-blue-700 whitespace-nowrap">📥 Importer classes</button>
          <input ref={fileRef} type="file" accept=".csv,.txt" className="hidden" onChange={e => {
            const f = e.target.files?.[0];
            if (!f) return;
            const r = new FileReader();
            r.onload = ev => {
              const t = String(ev.target?.result || '');
              const lines = t.trim().split(/\r?\n/).filter(Boolean);
              if (lines.length === 0) return;
              const first = lines[0];
              const sep = first.includes('\t') ? '\t' : first.includes(';') ? ';' : ',';
              const map: Record<string, string> = {};
              for (let i = 0; i < lines.length; i++) {
                const cells = lines[i].split(sep).map(x => x.trim().replace(/^"|"$/g, ''));
                if (i === 0) {
                  const h0 = (cells[0] || '').toLowerCase();
                  if (h0.includes('produit') || h0.includes('code') || h0.includes('pf')) continue;
                }
                if (cells.length < 2) continue;
                const pf = cells[0];
                const cl = (cells[1] || '').toUpperCase();
                if (!pf || !/^[ABC]$/.test(cl)) continue;
                map[pf] = cl;
              }
              onClasseOverrides(prev => ({ ...prev, ...map }));
              if (fileRef.current) fileRef.current.value = '';
            };
            r.readAsText(f, 'UTF-8');
          }} />
        </div>
      </div>

      {/* ── CARTES CLASSES (cliquables) ── */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {classeCard('Classe A', aCount, 'A', 'text-green-700', 'bg-green-50', 'border-green-100')}
        {classeCard('Classe B', bCount, 'B', 'text-amber-700', 'bg-amber-50', 'border-amber-100')}
        {classeCard('Classe C', cCount, 'C', 'text-gray-700', 'bg-gray-50', 'border-gray-200')}
        <div className="bg-green-50 rounded-xl p-4 border border-green-100 shadow-sm">
          <p className="text-xs text-green-700 uppercase font-medium">Kits Complets</p>
          <p className="text-2xl font-bold text-green-600 mt-1">{completCount}</p>
        </div>
        <div className="bg-red-50 rounded-xl p-4 border border-red-100 shadow-sm">
          <p className="text-xs text-red-700 uppercase font-medium">Manque</p>
          <p className="text-2xl font-bold text-red-600 mt-1">{manqueCount}</p>
        </div>
      </div>

      {classeFilter !== 'all' && (
        <p className="text-xs text-blue-600 font-medium">
          Filtre actif : classe {classeFilter} ({filtered.length} produit{filtered.length > 1 ? 's' : ''})
          <button onClick={() => setClasseFilter('all')} className="ml-2 underline hover:text-blue-800">✕ Effacer</button>
        </p>
      )}

      {/* ── BRAINSTORM CLASSE C ── */}
      {cKits.length > 0 && (
        <div className="bg-purple-50 border-2 border-purple-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-purple-800">Classe C</h3>
            <span className="text-xs text-purple-500">
              {cProduceCount} produit(s) · {cBroyerCount} broyé(s) · {cPendingCount} en attente
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-purple-600 border-b border-purple-200">
                  <th className="py-2 text-center">Classe</th>
                  <th className="py-2 text-left">Produit</th>
                  <th className="py-2 text-left">Atelier</th>
                  <th className="py-2 text-left">Marque</th>
                  <th className="py-2 text-right">Kits possibles</th>
                  <th className="py-2 text-center">Statut</th>
                  <th className="py-2 text-center">Décision</th>
                  <th className="py-2 text-left">Commentaire</th>
                  <th className="py-2 text-center">Détails</th>
                </tr>
              </thead>
              <tbody>
                {cKits.sort((a, b) => (b.maxKits ?? 0) - (a.maxKits ?? 0)).map(k => {
                  const d = getDecision(k.produitFini);
                  const classe = getClasse(k);
                  const isOpen = expandedBrainstorm === k.produitFini;
                  return (
                    <Fragment key={k.produitFini}>
                      <tr className="border-b border-purple-100 hover:bg-purple-100/50">
                        <td className="py-2 text-center">
                          <span className={`inline-block w-7 h-7 rounded-full text-xs font-bold text-white leading-7 text-center ${CLASSE_STYLE[classe] || 'bg-gray-400'}`}>
                            {classe}
                          </span>
                        </td>
                        <td className="py-2 font-mono font-bold text-gray-800">{k.produitFini}</td>
                        <td className="py-2 text-gray-600">{k.atelier}</td>
                        <td className="py-2 text-gray-600">{k.marque}</td>
                        <td className="py-2 text-right font-mono font-bold">{fmt(k.maxKits)}</td>
                        <td className="py-2 text-center">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${STATUS_STYLE[k.status] || 'bg-gray-100 text-gray-700'}`}>{k.status}</span>
                        </td>
                        <td className="py-2 text-center">
                          <div className="flex gap-1 justify-center">
                            <button
                              onClick={() => setDecision(k.produitFini, 'decision', d.decision === 'produire' ? null : 'produire')}
                              className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition-all ${
                                d.decision === 'produire'
                                  ? 'bg-green-600 text-white border-green-600'
                                  : 'bg-white text-green-700 border-green-300 hover:border-green-500'
                              }`}
                            >
                              ✅ Produire
                            </button>
                            <button
                              onClick={() => setDecision(k.produitFini, 'decision', d.decision === 'broyer' ? null : 'broyer')}
                              className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition-all ${
                                d.decision === 'broyer'
                                  ? 'bg-red-600 text-white border-red-600'
                                  : 'bg-white text-red-700 border-red-300 hover:border-red-500'
                              }`}
                            >
                              🔨 Broyer
                            </button>
                          </div>
                        </td>
                        <td className="py-2">
                          <input
                            type="text"
                            value={d.comment}
                            onChange={e => setDecision(k.produitFini, 'comment', e.target.value)}
                            placeholder="Commentaire..."
                            className="w-full px-2 py-1 border border-purple-200 rounded text-[10px] focus:outline-none focus:ring-1 focus:ring-purple-400"
                          />
                        </td>
                        <td className="py-2 text-center">
                          <button
                            onClick={() => setExpandedBrainstorm(isOpen ? null : k.produitFini)}
                            className="text-blue-600 hover:text-blue-800 text-[10px] font-bold underline"
                          >
                            {isOpen ? 'Fermer' : 'Détails'}
                          </button>
                        </td>
                      </tr>
                      {isOpen && (
                        <tr className="bg-purple-50/50">
                          <td colSpan={9} className="px-4 py-3">
                            <p className="text-[10px] font-bold text-purple-700 mb-2">
                              Composants de <span className="font-mono">{k.produitFini}</span> — {fmt(k.maxKits)} kits possibles
                            </p>
                            <ComponentTable kit={k} bom={bom} emplacementMap={emplacementMap} />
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
      )}

      {/* ── FILTRES STATUT ── */}
      <div className="flex rounded-xl overflow-hidden border border-gray-200 bg-white w-fit">
        {([
          { id: 'all' as const, label: 'Tout' },
          { id: 'MANQUE' as const, label: '❌ Manque' },
          { id: 'COMPLET' as const, label: '✅ Complet' },
          { id: 'BOM MANQUANTE' as const, label: '⚠️ BOM manquante' },
        ]).map(f => (
          <button
            key={f.id}
            onClick={() => setStatusFilter(f.id)}
            className={`px-4 py-2 text-sm font-medium transition-colors ${statusFilter===f.id ? 'bg-slate-800 text-white' : 'text-gray-600 hover:bg-gray-50'}`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* ── TABLEAU PRINCIPAL ── */}
      <div className="bg-white rounded-xl shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-800 text-white">
              <tr>
                <th className="px-3 py-3 text-left text-xs font-semibold">Produit-fini</th>
                <th className="px-3 py-3 text-center text-xs font-semibold">Classe</th>
                <th className="px-3 py-3 text-left text-xs font-semibold">Atelier</th>
                <th className="px-3 py-3 text-left text-xs font-semibold">Chaine</th>
                <th className="px-3 py-3 text-left text-xs font-semibold">Marque</th>
                <th className="px-3 py-3 text-right text-xs font-semibold bg-green-800">Kits</th>
                <th className="px-3 py-3 text-left text-xs font-semibold">Limitant</th>
                <th className="px-3 py-3 text-center text-xs font-semibold">Statut</th>
                <th className="px-3 py-3 w-8"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filtered.length === 0 && <tr><td colSpan={9} className="text-center py-12 text-gray-400">Aucun kit trouvé</td></tr>}
              {filtered.map(kit => {
                const isOpen = expanded === kit.id;
                const classe = getClasse(kit);

                return (
                  <Fragment key={kit.id}>
                    <tr className={`transition-colors ${
                      kit.status === 'BOM MANQUANTE' ? 'bg-orange-50 hover:bg-orange-100' :
                      kit.status === 'COMPLET' ? 'bg-green-50 hover:bg-green-100' :
                      'bg-red-50 hover:bg-red-100'
                    }`}>
                      <td className="px-3 py-3 font-mono text-xs font-bold text-gray-800">{kit.produitFini}</td>
                      <td className="px-3 py-3 text-center">
                        <span className={`inline-block w-7 h-7 rounded-full text-xs font-bold text-white leading-7 text-center ${CLASSE_STYLE[classe] || 'bg-gray-400'}`}>
                          {classe}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-xs text-gray-600">{kit.atelier}</td>
                      <td className="px-3 py-3 text-xs text-gray-600">{kit.chaine}</td>
                      <td className="px-3 py-3 text-xs text-gray-600">{kit.marque}</td>
                      <td className="px-3 py-3 text-right font-mono text-sm font-bold text-green-700 bg-green-50">{fmt(kit.maxKits)}</td>
                      <td className="px-3 py-3 text-xs font-mono text-gray-600">{kit.composantLimitant}</td>
                      <td className="px-3 py-3 text-center">
                        <span className={`px-2 py-1 rounded-full text-xs font-bold ${STATUS_STYLE[kit.status] || 'bg-gray-100 text-gray-700'}`}>{kit.status}</span>
                      </td>
                      <td className="px-3 py-3 text-center">
                        <button onClick={() => setExpanded(isOpen ? null : kit.id)} className="text-blue-600 hover:text-blue-800 text-xs font-bold">
                          {isOpen ? '−' : '+'}
                        </button>
                      </td>
                    </tr>

                    {isOpen && (
                      <tr className="bg-slate-50">
                        <td colSpan={9} className="px-6 py-4">
                          <p className="text-xs font-bold text-gray-600 mb-2">
                            Composants du kit — <span className="text-blue-600">Surplus = Stock Disponible − Besoin PDP</span>
                          </p>
                          <ComponentTable kit={kit} bom={bom} emplacementMap={emplacementMap} />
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
    </div>
  );
}
