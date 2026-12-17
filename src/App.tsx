import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  PDPRow, BOMRow, StockRow, EmballageRow,
  SharedKey, SharedRows, User, Tab, Entite, CorrespondanceRow,
} from './types';
import { ENTITE_META, allowedEntitesOf, ADMIN_EMAILS } from './types';
import {
  isLive, saveSession, clearSession, getUsers, toPublicUser,
  ensureProfile, loadSharedData, saveSharedData, subscribeShared, backupBom,
} from './utils/store-supabase';
import type { BomStoreKey } from './utils/store-supabase';
import { onFbAuthChange, fbSignOut } from './utils/auth-fb';
import { computeSurplus, computeKits } from './utils/calc';
import { computeMrpEngine } from './utils/mrp';
import { computeMetal } from './utils/calc-metal';
import { computeEmballage } from './utils/calc-emballage';
import { uid } from './utils/fmt';
import { normCode } from './utils/prepare';
import AuthPage from './components/AuthPage';
import EntiteSelect from './components/EntiteSelect';
import ImportModal from './components/ImportModal';
import PDPTab from './components/tabs/PDPTab';
import BOMTab from './components/tabs/BOMTab';
import StockTab from './components/tabs/StockTab';
import BesoinSFTab from './components/tabs/BesoinSFTab';
import SurplusTab from './components/tabs/SurplusTab';
import SurplusMetalTab from './components/tabs/SurplusMetalTab';
import SurplusEmballageTab from './components/tabs/SurplusEmballageTab';
import EmballageTab from './components/tabs/EmballageTab';
import MetalDashboard from './components/tabs/MetalDashboard';
import EmballageDashboard from './components/tabs/EmballageDashboard';
import KitsTab from './components/tabs/KitsTab';
import DashboardTab from './components/tabs/DashboardTab';
import TeintureTab from './components/tabs/TeintureTab';
import CorrespondanceTab from './components/tabs/CorrespondanceTab';
import AccesTab from './components/tabs/AccesTab';

const ENTITE_KEY = 'mrp_entite_v1';
const RECENT_KEY = 'mrp_recent_planning_v1';

/** Trace l'entité ouverte pour afficher « Recent planning » sur le lanceur. */
const recordRecent = (e: Entite) => {
  try {
    localStorage.setItem(ENTITE_KEY, e);
    const prev = JSON.parse(localStorage.getItem(RECENT_KEY) || '{}') as Record<string, string>;
    prev[e] = new Date().toISOString();
    localStorage.setItem(RECENT_KEY, JSON.stringify(prev));
  } catch { /* stockage indisponible */ }
};

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  // Vrai seulement après le premier retour de Firebase Auth : évite d'afficher
  // l'écran de connexion à un utilisateur dont la session est encore restaurée.
  const [authReady, setAuthReady] = useState(false);
  const authChecked = useRef(false);
  const [entite, setEntite] = useState<Entite | null>(null);
  const [lastEntite, setLastEntite] = useState<Entite | null>(null);
  const [tab, setTab] = useState<Tab>('dashboard');

  const [pdp, setPdp] = useState<PDPRow[]>([]);
  const [bomPlastique, setBomPlastique] = useState<BOMRow[]>([]);
  const [bomEmballage, setBomEmballage] = useState<BOMRow[]>([]);
  const [bomMetal, setBomMetal] = useState<BOMRow[]>([]);
  const [stock, setStock] = useState<StockRow[]>([]);
  const [stockTeinture, setStockTeinture] = useState<StockRow[]>([]);
  const [stockMetal, setStockMetal] = useState<StockRow[]>([]);
  const [emballage, setEmballage] = useState<EmballageRow[]>([]);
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

  // ── Session ───────────────────────────────────────────────────
  // Firebase Auth décide SI on est connecté (et fournit l'email) ;
  // Firestore décide QUEL rôle et quelles entités on a.
  useEffect(() => {
    let dead = false;
    const unsub = onFbAuthChange(async (fb) => {
      if (dead) return;

      // Premier événement = restauration de session au démarrage de l'app.
      if (!authChecked.current) {
        authChecked.current = true;
        if (fb?.email) {
          const profile = await ensureProfile(fb.email, fb.displayName || '');
          if (dead) return;
          if (profile) {
            saveSession(profile);
            setUser(profile);
            await restoreData();
            // L'entité mémorisée sert uniquement à surligner la tuile :
            // le lanceur doit TOUJOURS s'afficher après connexion.
            try {
              const saved = localStorage.getItem(ENTITE_KEY) as Entite | null;
              if (saved && ENTITE_META[saved]) setLastEntite(saved);
            } catch { /* */ }
          }
        }
        if (!dead) setAuthReady(true);
        return;
      }

      // Après l'initialisation, seule la déconnexion (signOut) doit être
      // propagée : la connexion est déjà gérée par AuthPage via onAuth.
      if (!fb) {
        clearSession();
        setUser(null);
        setEntite(null);
      }
    });
    return () => { dead = true; unsub(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Abonnements temps réel : uniquement une fois connecté, sinon les lectures
  // échouent sur les règles Firestore (accès réservé aux utilisateurs authentifiés).
  useEffect(() => {
    if (!user) return;
    const unsub = subscribeShared((key, rows) => {
      switch (key) {
        case 'pdp': setPdp(rows as PDPRow[]); break;
        case 'bomPlastique': setBomPlastique(rows as BOMRow[]); break;
        case 'bomEmballage': setBomEmballage(rows as BOMRow[]); break;
        case 'bomMetal': setBomMetal(rows as BOMRow[]); break;
        case 'stock': setStock(rows as StockRow[]); break;
        case 'stockTeinture': setStockTeinture(rows as StockRow[]); break;
        case 'stockMetal': setStockMetal(rows as StockRow[]); break;
        case 'emballage': setEmballage(rows as EmballageRow[]); break;
        case 'correspondancePrepare': setCorrespondance(rows as CorrespondanceRow[]); break;
      }
      setLastSync(new Date().toLocaleTimeString('fr-FR'));
    });
    return () => unsub();
  }, [user]);

  const restoreData = async () => {
    try {
      const d = await loadSharedData();
      const hasData = [d.pdp, d.bomPlastique, d.bomEmballage, d.bomMetal, d.stock, d.stockTeinture, d.stockMetal, d.emballage, d.correspondancePrepare].some(arr => arr.length > 0);
      if (hasData) {
        setPdp(d.pdp);
        setBomPlastique(d.bomPlastique);
        setBomEmballage(d.bomEmballage);
        setBomMetal(d.bomMetal);
        setStock(d.stock);
        setStockTeinture(d.stockTeinture);
        setStockMetal(d.stockMetal);
        setEmballage(d.emballage);
        setCorrespondance(d.correspondancePrepare);
      }
      setLastSync(new Date().toLocaleTimeString('fr-FR'));
    } catch (err) {
      console.error('Erreur chargement:', err);
    }
  };

  const onAuth = async (u: User) => {
    // Revalide le rôle et les entités contre Firestore : un changement décidé
    // par l'admin (onglet « Accès ») prend effet dès cette connexion.
    let fresh = u;
    try {
      const rec = (await getUsers()).find(x => x.email.toLowerCase() === u.email.toLowerCase());
      if (rec) fresh = toPublicUser(rec);
    } catch (err) {
      console.warn('Revalidation de session impossible:', err);
    }
    saveSession(fresh);
    setUser(fresh);
    await restoreData();
    // L'entité mémorisée sert uniquement à surligner la tuile.
    try {
      const saved = localStorage.getItem(ENTITE_KEY) as Entite | null;
      if (saved && ENTITE_META[saved]) setLastEntite(saved);
    } catch { /* */ }
  };

  // Entités autorisées pour l'utilisateur connecté (règle définie par l'admin).
  const allowed = useMemo(() => allowedEntitesOf(user), [user]);
  const isAdmin = user?.role === 'admin';
  // L'onglet « Accès » n'appartient qu'à une liste blanche d'emails :
  // le rôle admin ne suffit pas (il ne donne que les droits d'édition BOM).
  const canManageAcces = !!user && ADMIN_EMAILS.includes(user.email.toLowerCase());

  // Une entité retirée des droits doit fermer l'écran de travail.
  useEffect(() => {
    if (entite && !allowed.includes(entite)) {
      setEntite(null);
      setTab('dashboard');
    }
  }, [entite, allowed]);

  // L'onglet « Accès » n'est ouvert qu'à la liste blanche ADMIN_EMAILS.
  useEffect(() => {
    if (tab === 'acces' && !canManageAcces) setTab('dashboard');
  }, [tab, canManageAcces]);

  const selectEntite = (e: Entite) => {
    if (!allowed.includes(e)) return;
    setEntite(e);
    setLastEntite(e);
    setTab('dashboard');
    recordRecent(e);
  };

  const changeEntite = (e: Entite) => {
    if (!allowed.includes(e)) return;
    setEntite(e);
    setLastEntite(e);
    setTab('dashboard');
    recordRecent(e);
  };

  const backToLauncher = () => {
    setEntite(null);
    if (entite) setLastEntite(entite);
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
  // BOM : 3 emplacements séparés par entité (PLASTIQUE / EMBALLAGE / METAL)
  const handleBomPlastique = (d: BOMRow[]) => { setBomPlastique(d); void persist('bomPlastique', d); };
  const handleBomEmballage = (d: BOMRow[]) => { setBomEmballage(d); void persist('bomEmballage', d); };
  const handleBomMetal = (d: BOMRow[]) => { setBomMetal(d); void persist('bomMetal', d); };
  const handleStock = (d: StockRow[]) => { setStock(d); void persist('stock', d); };
  const handleStockTeinture = (d: StockRow[]) => { setStockTeinture(d); void persist('stockTeinture', d); };
  const handleStockMetal = (d: StockRow[]) => { setStockMetal(d); void persist('stockMetal', d); };
  const handleEmballage = (d: EmballageRow[]) => { setEmballage(d); void persist('emballage', d); };
  const handleCorrespondance = (d: CorrespondanceRow[]) => { setCorrespondance(d); void persist('correspondancePrepare', d); };

  const bomStateOf = (k: BomStoreKey): BOMRow[] =>
    k === 'bomPlastique' ? bomPlastique : k === 'bomEmballage' ? bomEmballage : bomMetal;
  const setBomOf = (k: BomStoreKey, d: BOMRow[]) => {
    if (k === 'bomPlastique') handleBomPlastique(d);
    else if (k === 'bomEmballage') handleBomEmballage(d);
    else handleBomMetal(d);
  };

  const handleImport = (rows: SharedRows) => {
    if (!importTarget) return;
    switch (importTarget) {
      case 'pdp': handlePDP(rows as PDPRow[]); break;
      case 'bomPlastique':
      case 'bomEmballage':
      case 'bomMetal':
        // Réservé admin + jamais remplacer par un import vide ou raté.
        // Une sauvegarde automatique est créée avant tout remplacement (→ ♻️ Restaurer).
        {
          const incoming = rows as BOMRow[];
          if (user?.role !== 'admin' || incoming.length === 0) return;
          const key = importTarget;
          void (async () => {
            await backupBom(key, bomStateOf(key));
            setBomOf(key, incoming);
          })();
        }
        break;
      case 'stock': handleStock(rows as StockRow[]); break;
      case 'stockTeinture': handleStockTeinture(rows as StockRow[]); break;
      case 'stockMetal': handleStockMetal(rows as StockRow[]); break;
      case 'emballage': handleEmballage(rows as EmballageRow[]); break;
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
    // Ferme aussi la session Firebase Auth (le listener fera le reste).
    void fbSignOut();
    clearSession();
    setUser(null);
    setEntite(null);
    setPdp([]); setBomPlastique([]); setBomEmballage([]); setBomMetal([]); setStock([]); setStockTeinture([]); setStockMetal([]); setEmballage([]); setCorrespondance([]);
  };

  // ── Calculs par entité (chaque BOM dans son propre emplacement) ──

  const surplus = useMemo(
    () => computeSurplus(pdp, bomPlastique, stock),
    [pdp, bomPlastique, stock]
  );
  const kits = useMemo(
    () => computeKits(pdp, bomPlastique, stock, classeOverrides),
    [pdp, bomPlastique, stock, classeOverrides]
  );

  const besoinCount = surplus.filter(r => r.besoinTotal > 0).length;

  const mrp = useMemo(
    () => computeMrpEngine(pdp, bomPlastique, stock, correspondance),
    [pdp, bomPlastique, stock, correspondance]
  );

  const mrpMetal = useMemo(
    () => computeMetal(pdp, bomMetal, stockMetal),
    [pdp, bomMetal, stockMetal]
  );

  const emballageComputed = useMemo(() => computeEmballage(emballage), [emballage]);

  // Nombre de références distinctes par entité (affiché sur le lanceur)
  const entiteCounts = useMemo<Record<Entite, number>>(() => {
    const distinct = (codes: string[]) =>
      new Set(codes.map(c => String(c || '').trim().toUpperCase()).filter(Boolean)).size;
    return {
      METAL: distinct([...bomMetal.map(b => b.codeERP), ...stockMetal.map(s => s.codeERP)]),
      PLASTIQUE: distinct([...bomPlastique.map(b => b.codeERP), ...stock.map(s => s.codeERP)]),
      EMBALLAGE: emballage.length,
    };
  }, [bomMetal, bomPlastique, stock, stockMetal, emballage]);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#f6f7f9] flex items-center justify-center">
        <div className="flex items-center gap-3 text-sm text-slate-500">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-blue-600" />
          Chargement…
        </div>
      </div>
    );
  }
  if (!user) return <AuthPage onAuth={onAuth} />;
  if (!entite) {
    return (
      <EntiteSelect
        user={user}
        lastEntite={lastEntite}
        onSelect={selectEntite}
        onLogout={logout}
        counts={entiteCounts}
        allowed={allowed}
      />
    );
  }

  const meta = ENTITE_META[entite];

  // ── Onglets : une navigation par entité ──
  const navTabs: { id: Tab; label: string; badge?: number }[] =
    entite === 'PLASTIQUE' ? [
      { id: 'dashboard', label: '📈 Dashboard' },
      { id: 'pdp', label: '📊 PDP', badge: pdp.length },
      { id: 'bom', label: '🗂️ BOM', badge: bomPlastique.length },
      { id: 'stock', label: '📦 Stock Plastique', badge: stock.length },
      { id: 'stockTeinture', label: '🎨 Stock Teinture', badge: stockTeinture.length },
      { id: 'teinture', label: '🖌️ Teinture', badge: bomPlastique.filter(b => /metal/i.test(b.type)).length },
      { id: 'besoinSF', label: '📋 Besoin SF', badge: besoinCount },
      { id: 'surplus', label: '⚡ Surplus', badge: mrp.quality.nbRuptures },
      { id: 'kits', label: '🧩 Kits', badge: kits.length },
      { id: 'correspondance', label: '🔗 Correspondance', badge: correspondance.filter(r => r.actif).length },
    ] : entite === 'METAL' ? [
      { id: 'dashboard', label: '📈 Dashboard' },
      { id: 'pdp', label: '📊 PDP', badge: pdp.length },
      { id: 'bom', label: '🗂️ BOM', badge: bomMetal.length },
      { id: 'stockMetal', label: '⚙️ Stock Métal', badge: stockMetal.length },
      { id: 'surplusMetal', label: '⚡ Surplus', badge: mrpMetal.quality.nbRuptures },
    ] : [
      { id: 'dashboard', label: '📈 Dashboard' },
      { id: 'pdp', label: '📊 PDP', badge: pdp.length },
      { id: 'bom', label: '🗂️ BOM', badge: bomEmballage.length },
      { id: 'emballage', label: '📦 Emballage', badge: emballage.length },
      { id: 'stock', label: '🏷️ Stock', badge: stock.length },
      { id: 'surplusEmballage', label: '⚡ Surplus', badge: emballageComputed.filter(r => r.etat === 'LANCER_COMMANDE').length },
    ];

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col">
      <header className="sticky top-0 z-40 bg-slate-900/95 backdrop-blur text-white shadow-lg shadow-slate-900/10 border-b border-white/5">
        <div className="max-w-screen-2xl mx-auto px-4 h-16 flex items-center gap-3">
          <button
            onClick={backToLauncher}
            title="Retour au choix d'entité"
            className="w-9 h-9 shrink-0 flex items-center justify-center rounded-xl bg-white/5 hover:bg-white/15 text-white text-xl leading-none transition-colors"
          >
            ‹
          </button>

          <span
            className="w-10 h-10 shrink-0 rounded-xl flex items-center justify-center font-mono font-bold text-sm tracking-wider text-white shadow-lg"
            style={{ backgroundImage: `linear-gradient(135deg, ${entite === 'METAL' ? '#ef4444,#b91c1c' : entite === 'EMBALLAGE' ? '#10b981,#047857' : '#a855f7,#7e22ce'})` }}
          >
            {meta.code}
          </span>

          <div className="flex-1 min-w-0 leading-tight">
            <h1 className="text-sm font-bold flex items-center gap-2">
              <span className="hidden sm:inline">MRP</span>
              <span className="px-2 py-0.5 rounded-lg bg-white/10 text-[11px] font-semibold tracking-wide">
                {meta.label}
              </span>
              {import.meta.env.MODE !== 'prod' && (
                <span
                  title={`Environnement de développement — projet ${import.meta.env.VITE_FIREBASE_PROJECT_ID}`}
                  className="ml-1 px-2 py-0.5 rounded-lg bg-amber-400 text-amber-950 text-[11px] font-bold tracking-wide"
                >
                  DEV
                </span>
              )}
            </h1>
            <p className="text-[11px] text-slate-400 flex items-center gap-1.5">
              {syncing ? (
                <><span className="w-1.5 h-1.5 rounded-full bg-blue-400 animate-ping" /><span>Synchronisation…</span></>
              ) : (
                <>
                  <span className={`w-1.5 h-1.5 rounded-full ${isLive ? 'bg-emerald-400' : 'bg-amber-400'}`} />
                  <span>{isLive ? 'Cloud' : 'Local'} · {lastSync}</span>
                </>
              )}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <select
              value={entite}
              onChange={e => changeEntite(e.target.value as Entite)}
              title="Changer d'entité"
              className="hidden sm:block px-2.5 py-1.5 bg-white/5 hover:bg-white/15 text-white text-xs font-semibold rounded-xl border border-white/10 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer transition-colors"
            >
              {allowed.map(e => (
                <option key={e} value={e} className="bg-slate-900">
                  {ENTITE_META[e].label}
                </option>
              ))}
            </select>

            <div className="hidden md:flex items-center gap-2 pl-3 border-l border-white/10">
              <span
                className={`w-8 h-8 rounded-full flex items-center justify-center text-white text-xs font-bold ring-2 ring-white/10 ${
                  user.role === 'admin' ? 'bg-gradient-to-br from-amber-400 to-amber-600' : 'bg-gradient-to-br from-blue-500 to-indigo-600'
                }`}
              >
                {user.name.charAt(0).toUpperCase()}
              </span>
              <div className="leading-none">
                <p className="text-xs font-semibold flex items-center gap-1">
                  {user.name}
                  {user.role === 'admin' && (
                    <span className="px-1.5 py-0.5 bg-amber-400 text-amber-900 rounded text-[9px] font-bold">ADMIN</span>
                  )}
                </p>
                <p className="text-[11px] text-slate-400 mt-0.5">{user.email}</p>
              </div>
            </div>

            <button
              onClick={logout}
              title="Se déconnecter"
              className="w-9 h-9 flex items-center justify-center rounded-xl bg-white/5 hover:bg-red-500/30 text-slate-300 hover:text-red-200 transition-colors"
            >
              ⏻
            </button>
          </div>
        </div>
      </header>

      <nav className="sticky top-16 z-30 bg-white/90 backdrop-blur border-b border-slate-200">
        <div className="max-w-screen-2xl mx-auto px-3 flex gap-1 overflow-x-auto py-2">
          {navTabs.map(t => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-medium whitespace-nowrap transition-all ${
                tab === t.id
                  ? 'bg-slate-900 text-white shadow-md shadow-slate-900/20'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {t.label}
              {t.badge !== undefined && t.badge > 0 && (
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                    tab === t.id ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  {t.badge}
                </span>
              )}
            </button>
          ))}
          {canManageAcces && (
            <button
              onClick={() => setTab('acces')}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-medium whitespace-nowrap transition-all ${
                tab === 'acces'
                  ? 'bg-amber-500 text-white shadow-md shadow-amber-500/30'
                  : 'text-amber-700 hover:bg-amber-50'
              }`}
              title="Gérer les entités visibles par chaque utilisateur"
            >
              🔐 Accès
            </button>
          )}
        </div>
      </nav>

      <main className="flex-1 max-w-screen-2xl mx-auto w-full px-3 sm:px-6 py-6">
        {entite === 'PLASTIQUE' && (
          <>
            {tab === 'dashboard' && <DashboardTab surplus={surplus} stock={stock} kits={kits} />}
            {tab === 'pdp' && <PDPTab data={pdp} onChange={handlePDP} onImport={() => setImportTarget('pdp')} />}
            {tab === 'bom' && <BOMTab data={bomPlastique} onChange={handleBomPlastique} onImport={() => setImportTarget('bomPlastique')} isAdmin={isAdmin} bomKey="bomPlastique" />}
            {tab === 'stock' && <StockTab data={stock} onChange={handleStock} onImport={() => setImportTarget('stock')} title="📦 Stock Plastique" />}
            {tab === 'stockTeinture' && <StockTab data={stockTeinture} onChange={handleStockTeinture} onImport={() => setImportTarget('stockTeinture')} title="🎨 Stock Teinture" />}
            {tab === 'besoinSF' && <BesoinSFTab surplus={surplus} />}
            {tab === 'teinture' && <TeintureTab pdp={pdp} bom={bomPlastique} stock={stock} stockTeinture={stockTeinture} />}
            {tab === 'surplus' && <SurplusTab mrp={mrp} stock={stock} />}
            {tab === 'kits' && <KitsTab kits={kits} pdp={pdp} bom={bomPlastique} stock={stock} classeOverrides={classeOverrides} onClasseOverrides={setClasseOverrides} />}
            {tab === 'correspondance' && (
              <CorrespondanceTab
                correspondance={correspondance}
                onChange={handleCorrespondance}
                mrp={mrp}
                bom={bomPlastique}
                stock={stock}
                onImport={() => setImportTarget('correspondancePrepare')}
              />
            )}
          </>
        )}

        {entite === 'METAL' && (
          <>
            {tab === 'dashboard' && <MetalDashboard mrp={mrpMetal} stock={stockMetal} />}
            {tab === 'pdp' && <PDPTab data={pdp} onChange={handlePDP} onImport={() => setImportTarget('pdp')} />}
            {tab === 'bom' && <BOMTab data={bomMetal} onChange={handleBomMetal} onImport={() => setImportTarget('bomMetal')} isAdmin={isAdmin} bomKey="bomMetal" headerVariant="metal" />}
            {tab === 'stockMetal' && <StockTab data={stockMetal} onChange={handleStockMetal} onImport={() => setImportTarget('stockMetal')} title="⚙️ Stock Métal" />}
            {tab === 'surplusMetal' && <SurplusMetalTab mrp={mrpMetal} stock={stockMetal} />}
          </>
        )}

        {entite === 'EMBALLAGE' && (
          <>
            {tab === 'dashboard' && <EmballageDashboard rows={emballageComputed} />}
            {tab === 'pdp' && <PDPTab data={pdp} onChange={handlePDP} onImport={() => setImportTarget('pdp')} />}
            {tab === 'bom' && <BOMTab data={bomEmballage} onChange={handleBomEmballage} onImport={() => setImportTarget('bomEmballage')} isAdmin={isAdmin} bomKey="bomEmballage" />}
            {tab === 'emballage' && <EmballageTab data={emballage} onChange={handleEmballage} onImport={() => setImportTarget('emballage')} />}
            {tab === 'stock' && <StockTab data={stock} onChange={handleStock} onImport={() => setImportTarget('stock')} title="🏷️ Stock" />}
            {tab === 'surplusEmballage' && <SurplusEmballageTab data={emballage} />}
          </>
        )}

        {/* Gestion des accès : hors entités, visible uniquement par un admin. */}
        {tab === 'acces' && canManageAcces && <AccesTab me={user} />}
      </main>

      <footer className="border-t border-slate-200 bg-white/80 backdrop-blur py-4 text-center text-xs text-slate-400">
        MRP · {meta.label} — Données {isLive ? 'synchronisées sur le Cloud' : 'stockées localement'} · {user.name} · {new Date().toLocaleDateString('fr-FR')}
      </footer>

      {importTarget && (
        <ImportModal
          type={importTarget}
          onImport={handleImport}
          onClose={() => setImportTarget(null)}
          bomDefaultType={importTarget === 'bomMetal' ? 'METALE' : undefined}
          headers={importTarget === 'bomMetal' ? ['CODE PRODUIT FINI','Designation','CODE SF','Désignation','Quantité'] : undefined}
        />
      )}
    </div>
  );
}
