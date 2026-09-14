import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  PDPRow, BOMRow, StockRow,
  SharedKey, SharedRows, User, Tab, CorrespondanceRow,
} from './types';
import {
  isLive, getSession, clearSession,
  seedDefaultUsers, loadSharedData, saveSharedData, subscribeShared, backupBom,
} from './utils/store-supabase';
import { computeSurplus, computeKits } from './utils/calc';
import { computeMrpEngine } from './utils/mrp';
import { uid } from './utils/fmt';
import { normCode } from './utils/prepare';
import AuthPage from './components/AuthPage';
import ImportModal from './components/ImportModal';
import PDPTab from './components/tabs/PDPTab';
import BOMTab from './components/tabs/BOMTab';
import StockTab from './components/tabs/StockTab';
import BesoinSFTab from './components/tabs/BesoinSFTab';
import SurplusTab from './components/tabs/SurplusTab';
import KitsTab from './components/tabs/KitsTab';
import DashboardTab from './components/tabs/DashboardTab';
import TeintureTab from './components/tabs/TeintureTab';
import CorrespondanceTab from './components/tabs/CorrespondanceTab';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [tab, setTab] = useState<Tab>('dashboard');

  const [pdp, setPdp] = useState<PDPRow[]>([]);
  const [bom, setBom] = useState<BOMRow[]>([]);
  const [stock, setStock] = useState<StockRow[]>([]);
  const [stockTeinture, setStockTeinture] = useState<StockRow[]>([]);
  const [correspondance, setCorrespondance] = useState<CorrespondanceRow[]>([]);

  const [syncing, setSyncing] = useState(false);
  const [lastSync, setLastSync] = useState('—');
  const [importTarget, setImportTarget] = useState<SharedKey | null>(null);
  const [classeOverrides, setClasseOverrides] = useState<Record<string, string>>(() => {
    try {
      return JSON.parse(localStorage.getItem('mrp_kit_classe_overrides_v1') || '{}');
    } catch { return {}; }
  });

  useEffect(() => {
    try { localStorage.setItem('mrp_kit_classe_overrides_v1', JSON.stringify(classeOverrides)); } catch { /* */ }
  }, [classeOverrides]);

  useEffect(() => {
    const init = async () => {
      await seedDefaultUsers();
      const u = getSession();
      if (u) {
        setUser(u);
        await restoreData();
      }
    };
    init();
  }, []);

  useEffect(() => {
    const unsub = subscribeShared((key, rows) => {
      switch (key) {
        case 'pdp': setPdp(rows as PDPRow[]); break;
        case 'bom': setBom(rows as BOMRow[]); break;
        case 'stock': setStock(rows as StockRow[]); break;
        case 'stockTeinture': setStockTeinture(rows as StockRow[]); break;
        case 'correspondancePrepare': setCorrespondance(rows as CorrespondanceRow[]); break;
      }
      setLastSync(new Date().toLocaleTimeString('fr-FR'));
    });
    return () => unsub();
  }, []);

  const restoreData = async () => {
    try {
      const d = await loadSharedData();
      const hasData = [d.pdp, d.bom, d.stock, d.stockTeinture, d.correspondancePrepare].some(arr => arr.length > 0);
      if (hasData) {
        setPdp(d.pdp);
        setBom(d.bom);
        setStock(d.stock);
        setStockTeinture(d.stockTeinture);
        setCorrespondance(d.correspondancePrepare);
      }
      setLastSync(new Date().toLocaleTimeString('fr-FR'));
    } catch (err) {
      console.error('Erreur chargement:', err);
    }
  };

  const onAuth = async (u: User) => {
    setUser(u);
    await restoreData();
  };

  const persist = useCallback(async (key: SharedKey, rows: SharedRows) => {
    setSyncing(true);
    try {
      await saveSharedData(key, rows);
      setLastSync(new Date().toLocaleTimeString('fr-FR'));
    } catch (err) {
      console.error('Erreur sauvegarde:', err);
    } finally {
      setSyncing(false);
    }
  }, []);

  const handlePDP = (d: PDPRow[]) => { setPdp(d); void persist('pdp', d); };
  const handleBOM = (d: BOMRow[]) => { setBom(d); void persist('bom', d); };
  const handleStock = (d: StockRow[]) => { setStock(d); void persist('stock', d); };
  const handleStockTeinture = (d: StockRow[]) => { setStockTeinture(d); void persist('stockTeinture', d); };
  const handleCorrespondance = (d: CorrespondanceRow[]) => { setCorrespondance(d); void persist('correspondancePrepare', d); };

  const handleImport = (rows: SharedRows) => {
    if (!importTarget) return;
    switch (importTarget) {
      case 'pdp': handlePDP(rows as PDPRow[]); break;
      case 'bom':
        // Réservé admin + jamais remplacer par un import vide ou raté.
        // Une sauvegarde automatique est créée avant tout remplacement (→ ♻️ Restaurer).
        {
          const incoming = rows as BOMRow[];
          if (user?.role !== 'admin' || incoming.length === 0) return;
          void (async () => {
            await backupBom(bom);
            handleBOM(incoming);
          })();
        }
        break;
      case 'stock': handleStock(rows as StockRow[]); break;
      case 'stockTeinture': handleStockTeinture(rows as StockRow[]); break;
      case 'correspondancePrepare':
        // Fusion : ne remplace jamais la table (un import vide ou raté ne doit
        // pas faire disparaître les lignes existantes). Les lignes déjà présentes
        // (même code PF + SFPP + SP) sont mises à jour, les nouvelles ajoutées.
        {
          const incoming = rows as CorrespondanceRow[];
          if (incoming.length === 0) return;
          const keyOf = (r: CorrespondanceRow) =>
            [r.codePF, r.codeSFPP, r.codeSP].map(c => normCode(c || '')).join('|');
          const merged = [...correspondance];
          for (const inc of incoming) {
            const k = keyOf(inc);
            const idx = merged.findIndex(r => keyOf(r) === k);
            if (idx >= 0) {
              // Ligne existante : on ne réécrit que les colonnes de données du CSV,
              // les métadonnées (confiance/source/…) saisies/manutillées par l'utilisateur
              // sont PRESERVÉES (un ré-import ne doit pas "fixer" les valeurs au défaut).
              merged[idx] = {
                ...merged[idx],
                codePF: inc.codePF,
                codeSFPP: inc.codeSFPP,
                designationSFPP: inc.designationSFPP,
                codeSP: inc.codeSP,
                designationSP: inc.designationSP,
                quantite: inc.quantite,
                id: merged[idx].id,
              };
            } else merged.push({ ...inc, id: inc.id || uid() });
          }
          handleCorrespondance(merged);
        }
        break;
    }
  };

  const logout = () => {
    clearSession();
    setUser(null);
    setPdp([]); setBom([]); setStock([]); setStockTeinture([]); setCorrespondance([]);
  };

  const surplus = useMemo(
    () => computeSurplus(pdp, bom, stock),
    [pdp, bom, stock]
  );

  const kits = useMemo(
    () => computeKits(pdp, bom, stock, classeOverrides),
    [pdp, bom, stock, classeOverrides]
  );

  const besoinCount = surplus.filter(r => r.besoinTotal > 0).length;

  const mrp = useMemo(
    () => computeMrpEngine(pdp, bom, stock, correspondance),
    [pdp, bom, stock, correspondance]
  );

  if (!user) return <AuthPage onAuth={onAuth} />;

  const navTabs: { id: Tab; label: string; badge?: number }[] = [
    { id: 'dashboard', label: '📈 Dashboard' },
    { id: 'pdp', label: '📊 PDP', badge: pdp.length },
    { id: 'bom', label: '🗂️ BOM', badge: bom.length },
    { id: 'stock', label: '📦 Stock Plastique', badge: stock.length },
    { id: 'stockTeinture', label: '🎨 Stock Teinture', badge: stockTeinture.length },
    { id: 'teinture', label: '🖌️ Teinture', badge: bom.filter(b => /metal/i.test(b.type)).length },
    { id: 'besoinSF', label: '📋 Besoin SF', badge: besoinCount },
    { id: 'surplus', label: '⚡ Surplus', badge: mrp.quality.nbRuptures },
    { id: 'kits', label: '🧩 Kits', badge: kits.length },
    { id: 'correspondance', label: '🔗 Correspondance', badge: correspondance.filter(r => r.actif).length },
  ];

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col">
      <header className="bg-slate-800 text-white sticky top-0 z-40 shadow-lg">
        <div className="max-w-screen-xl mx-auto px-4 py-3 flex items-center gap-4">
          <span className="text-2xl">🏭</span>
          <div className="flex-1 min-w-0">
            <h1 className="text-base font-bold leading-tight">MRP</h1>
            <div className="flex items-center gap-2 text-xs text-gray-400">
              {syncing ? (
                <><div className="w-2 h-2 rounded-full bg-blue-400 animate-ping" /><span>Sync…</span></>
              ) : (
                <><div className={`w-2 h-2 rounded-full ${isLive ? 'bg-green-500' : 'bg-amber-500'}`} />
                <span>{isLive ? 'Cloud' : 'Local'} • Sauvegardé {lastSync}</span></>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className={`w-8 h-8 rounded-full flex items-center justify-center text-white text-sm font-bold ${user.role === 'admin' ? 'bg-amber-500' : 'bg-blue-500'}`}>
              {user.name.charAt(0).toUpperCase()}
            </div>
            <div className="hidden sm:block">
              <p className="text-xs font-semibold leading-none flex items-center gap-1">
                {user.name}
                {user.role === 'admin' && <span className="px-1.5 py-0.5 bg-amber-400 text-amber-900 rounded text-[10px] font-bold">ADMIN</span>}
              </p>
              <p className="text-xs text-slate-400 leading-none mt-0.5">{user.email}</p>
            </div>
            <button onClick={logout} className="ml-1 px-2 py-1 bg-red-600/20 hover:bg-red-600/40 text-red-300 text-xs rounded-lg">⏻</button>
          </div>
        </div>
      </header>

      <nav className="bg-white border-b border-gray-200 sticky top-14 z-30">
        <div className="max-w-screen-xl mx-auto px-2 flex overflow-x-auto gap-0.5 py-1">
          {navTabs.map(t => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-colors ${tab === t.id ? 'bg-slate-800 text-white' : 'text-gray-600 hover:bg-gray-100'}`}
            >
              {t.label}
              {t.badge !== undefined && t.badge > 0 && (
                <span className={`px-1.5 py-0.5 rounded-full text-xs font-bold ${tab === t.id ? 'bg-white/20 text-white' : 'bg-blue-100 text-blue-600'}`}>
                  {t.badge}
                </span>
              )}
            </button>
          ))}
        </div>
      </nav>

      <main className="flex-1 max-w-screen-xl mx-auto w-full px-3 sm:px-6 py-5">
        {tab === 'dashboard' && <DashboardTab surplus={surplus} stock={stock} kits={kits} />}
        {tab === 'pdp' && <PDPTab data={pdp} onChange={handlePDP} onImport={() => setImportTarget('pdp')} />}
        {tab === 'bom' && <BOMTab data={bom} onChange={handleBOM} onImport={() => setImportTarget('bom')} isAdmin={user.role === 'admin'} />}
        {tab === 'stock' && <StockTab data={stock} onChange={handleStock} onImport={() => setImportTarget('stock')} title="📦 Stock Plastique" />}
        {tab === 'stockTeinture' && <StockTab data={stockTeinture} onChange={handleStockTeinture} onImport={() => setImportTarget('stockTeinture')} title="🎨 Stock Teinture" />}
        {tab === 'besoinSF' && <BesoinSFTab surplus={surplus} />}
        {tab === 'teinture' && <TeintureTab pdp={pdp} bom={bom} stock={stock} stockTeinture={stockTeinture} />}
        {tab === 'surplus' && <SurplusTab mrp={mrp} stock={stock} />}
        {tab === 'kits' && <KitsTab kits={kits} pdp={pdp} bom={bom} stock={stock} classeOverrides={classeOverrides} onClasseOverrides={setClasseOverrides} />}
        {tab === 'correspondance' && (
          <CorrespondanceTab
            correspondance={correspondance}
            onChange={handleCorrespondance}
            mrp={mrp}
            bom={bom}
            stock={stock}
            onImport={() => setImportTarget('correspondancePrepare')}
          />
        )}
      </main>

      <footer className="border-t border-gray-200 bg-white py-3 text-center text-xs text-gray-400">
        🏭 MRP Semi Fini plastique — Données {isLive ? 'synchronisées sur le Cloud' : 'stockées localement'} • {user.name} • {new Date().toLocaleDateString('fr-FR')}
      </footer>

      {importTarget && (
        <ImportModal
          type={importTarget}
          onImport={handleImport}
          onClose={() => setImportTarget(null)}
        />
      )}
    </div>
  );
}
