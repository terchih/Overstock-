import { useEffect, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import type { Entite, User } from '../types';
import { isLive } from '../utils/store-supabase';

interface Props {
  user: User;
  lastEntite: Entite | null;
  onSelect: (e: Entite) => void;
  onLogout: () => void;
  counts: Record<Entite, number>;
  /** Entités autorisées pour cet utilisateur (décidé par l'administrateur). */
  allowed: Entite[];
}

const RECENT_KEY = 'mrp_recent_planning_v1';
const ORDER: Entite[] = ['METAL', 'PLASTIQUE', 'EMBALLAGE'];

/** Vrai quand l'app a été buildée/va tourner sur le projet de développement. */
const IS_DEV = import.meta.env.MODE !== 'prod';

/** Pastille « DEV » — deux environnements aux aspects strictement identiques. */
const DevBadge = ({ withProject = false }: { withProject?: boolean }) => (
  <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-normal text-amber-800 ring-1 ring-amber-200">
    DEV
    {withProject && import.meta.env.VITE_FIREBASE_PROJECT_ID && (
      <span className="font-mono font-semibold normal-case opacity-70">
        · {import.meta.env.VITE_FIREBASE_PROJECT_ID}
      </span>
    )}
  </span>
);

const FLOW: Record<Entite, { name: string; line1: string; line2: string }> = {
  METAL: { name: 'METAL', line1: 'Planification matières premières', line2: 'MRP simple · Stock dédié' },
  PLASTIQUE: { name: 'PLASTIQUE', line1: 'Injection · Kits · Teinture', line2: 'MRP complet' },
  EMBALLAGE: { name: 'EMBALLAGE', line1: 'Société · Niveau cible', line2: 'Réapprovisionnement' },
};

/* ── Pictogrammes industriels (géométriques, aucun emoji) ── */

const IconMetal = ({ className = 'h-9 w-9' }: { className?: string }) => (
  <svg viewBox="0 0 40 40" className={className} fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <circle cx="15" cy="20" r="10.5" />
    <circle cx="15" cy="20" r="3.5" />
    <path d="M24.6 14.5 H37 V21 H25" />
  </svg>
);

const IconPlastique = ({ className = 'h-9 w-9' }: { className?: string }) => (
  <svg viewBox="0 0 40 40" className={className} fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M9.5 7.5 H30.5 L24.8 19 H15.2 Z" />
    <circle cx="17.4" cy="11.4" r="1.7" fill="currentColor" stroke="none" />
    <circle cx="22.6" cy="11.9" r="1.7" fill="currentColor" stroke="none" />
    <circle cx="20" cy="15.2" r="1.7" fill="currentColor" stroke="none" />
    <path d="M16.6 19 V23.2 H23.4 V19" />
    <rect x="12.5" y="23.2" width="15" height="9.4" rx="2.2" />
  </svg>
);

const IconEmballage = ({ className = 'h-9 w-9' }: { className?: string }) => (
  <svg viewBox="0 0 40 40" className={className} fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M10 14 L22 7.5 L34 14 L22 20.5 Z" />
    <path d="M10 14 V27.5 L22 34 L34 27.5 V14" />
    <path d="M22 20.5 V34" />
    <path d="M16 10.75 L28 17.25" />
  </svg>
);

const ICON: Record<Entite, ({ className }: { className?: string }) => ReactElement> = {
  METAL: IconMetal,
  PLASTIQUE: IconPlastique,
  EMBALLAGE: IconEmballage,
};

const readRecent = (): Record<string, string> => {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : null;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
};

const fmtDate = (iso?: string): string => {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};

export default function EntiteSelect({ user, lastEntite, onSelect, onLogout, counts, allowed }: Props) {
  const [recent, setRecent] = useState<Record<string, string>>(readRecent);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // Rafraîchit la liste « recent planning » quand on revient de l'application.
  useEffect(() => { setRecent(readRecent()); }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onClick = (ev: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(ev.target as Node)) setMenuOpen(false);
    };
    const onKey = (ev: KeyboardEvent) => { if (ev.key === 'Escape') setMenuOpen(false); };
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  const history = ORDER
    .filter(e => recent[e])
    .filter(e => allowed.includes(e))
    .sort((a, b) => (recent[b] || '').localeCompare(recent[a] || ''))
    .slice(0, 4);

  return (
    <div className="min-h-screen bg-[#f6f7f9] text-slate-900 flex flex-col">
      {/* ── Barre supérieure ── */}
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/80 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-5 sm:px-8">
          <div className="flex items-baseline gap-2">
            <span className="text-[15px] font-semibold tracking-tight text-slate-900">MRP</span>
            <span className="text-slate-300">/</span>
            <span className="text-[13px] text-slate-500">Planification matière</span>
          </div>

          <div className="flex items-center gap-5">
            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOpen(v => !v)}
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                className="flex items-center gap-2.5 rounded-lg py-1 pl-1 pr-2 transition-colors hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                <span
                  className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold text-white ${
                    user.role === 'admin' ? 'bg-blue-700' : 'bg-slate-500'
                  }`}
                >
                  {user.name.charAt(0).toUpperCase()}
                </span>
                <span className="hidden text-[13px] font-medium text-slate-700 sm:block">{user.name}</span>
                <svg viewBox="0 0 12 12" className={`h-3 w-3 text-slate-400 transition-transform ${menuOpen ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M3 4.5 L6 7.5 L9 4.5" />
                </svg>
              </button>

              {menuOpen && (
                <div role="menu" className="absolute right-0 top-full mt-2 w-56 overflow-hidden rounded-lg border border-slate-200 bg-white py-1.5 shadow-lg">
                  <div className="px-4 py-2.5">
                    <p className="truncate text-[13px] font-medium text-slate-900">{user.name}</p>
                    <p className="truncate text-xs text-slate-500">{user.email}</p>
                    <p className="mt-1 inline-block rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-600">
                      {user.role === 'admin' ? 'Administrateur' : 'Utilisateur'}
                    </p>
                  </div>
                  <div className="my-1 border-t border-slate-100" />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={onLogout}
                    className="w-full px-4 py-2 text-left text-[13px] text-slate-700 transition-colors hover:bg-slate-50 focus:bg-slate-50 focus:outline-none"
                  >
                    Se déconnecter
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* ── Corps ── */}
      <main className="mx-auto w-full max-w-5xl flex-1 px-5 sm:px-8 py-12 sm:py-16">
        <p className="flex flex-wrap items-center gap-2.5 text-xs font-medium uppercase tracking-[0.14em] text-slate-400">
          Espace de travail
          {IS_DEV && <DevBadge withProject />}
        </p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-900 sm:text-4xl">
          Planification matière
        </h1>
        <p className="mt-3 text-[15px] text-slate-500">
          Sélectionnez l&apos;environnement dans lequel vous souhaitez travailler.
        </p>

        <div className="mt-8 border-t border-slate-200" />

        {allowed.length === 0 && (
          <div className="mt-8 rounded-xl border border-slate-200 bg-white p-8 text-center">
            <p className="text-[15px] font-medium text-slate-900">Aucune entité disponible</p>
            <p className="mt-1.5 text-sm text-slate-500">
              Votre compte n&apos;a accès à aucun planning pour le moment. Contactez un administrateur.
            </p>
          </div>
        )}

        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {ORDER.map(e => {
            const enabled = allowed.includes(e);
            const Icon = ICON[e];
            const flow = FLOW[e];
            const count = enabled ? counts[e].toLocaleString('fr-FR') : '—';
            const isLast = lastEntite === e;

            return (
              <button
                key={e}
                type="button"
                disabled={!enabled}
                onClick={() => onSelect(e)}
                title={enabled ? `Ouvrir ${flow.name}` : 'Entité non disponible pour votre compte'}
                className={`group flex flex-col rounded-xl border p-6 text-left transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 focus-visible:ring-offset-[#f6f7f9] ${
                  enabled
                    ? 'border-slate-200 bg-white hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-[0_8px_24px_-12px_rgba(30,58,138,0.35)]'
                    : 'border-slate-200 bg-slate-50 opacity-60 cursor-not-allowed'
                }`}
              >
                <span
                  className={`inline-flex h-11 w-11 items-center justify-center rounded-lg transition-colors ${
                    enabled ? 'bg-blue-50 text-blue-700 group-hover:bg-blue-100' : 'bg-slate-100 text-slate-400'
                  }`}
                >
                  <Icon />
                </span>

                <span className="mt-5 text-[15px] font-semibold tracking-tight text-slate-900">
                  {flow.name}
                </span>
                <span className="mt-1 text-sm text-slate-500">{flow.line1}</span>
                <span className="mt-0.5 text-xs text-slate-400">{flow.line2}</span>

                <span className="mt-6 text-sm font-medium text-slate-900">
                  {count}
                  <span className="ml-1 font-normal text-slate-400">références</span>
                </span>

                <span className="mt-auto flex items-center justify-between border-t border-slate-100 pt-4">
                  <span className="text-[11px] uppercase tracking-wide text-slate-400">
                    {enabled ? (isLast ? 'Dernière utilisation' : '') : 'Indisponible'}
                  </span>
                  {enabled && (
                    <span className="flex items-center gap-1.5 text-sm font-medium text-blue-700 transition-colors group-hover:text-blue-800">
                      Ouvrir le planning
                      <span aria-hidden className="transition-transform group-hover:translate-x-0.5">→</span>
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </div>

        {/* ── Historique ── */}
        {history.length > 0 && (
          <section className="mt-16">
            <div className="flex items-baseline justify-between">
              <h2 className="text-xs font-medium uppercase tracking-[0.14em] text-slate-400">
                Plannings récents
              </h2>
              <span className="text-xs text-slate-400">Dernière ouverture</span>
            </div>

            <ul className="mt-4 divide-y divide-slate-200 border-t border-slate-200">
              {history.map(e => (
                <li key={e}>
                  <button
                    type="button"
                    onClick={() => onSelect(e)}
                    className="group flex w-full items-center justify-between gap-4 py-3.5 text-left transition-colors hover:bg-white focus:outline-none focus-visible:bg-white"
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded bg-slate-100 text-blue-700">
                        {(() => { const I = ICON[e]; return <I className="h-4 w-4" />; })()}
                      </span>
                      <span className="truncate text-sm font-medium text-slate-800">{FLOW[e].name}</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-3">
                      <span className="text-xs text-slate-400">{fmtDate(recent[e])}</span>
                      <span aria-hidden className="text-sm text-blue-700 opacity-0 transition-opacity group-hover:opacity-100">→</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>

      <footer className="border-t border-slate-200 py-5">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2 px-5 text-xs text-slate-400 sm:px-8">
          <span>MRP · Planification matière</span>
          <span className="flex flex-wrap items-center gap-1.5">
            {IS_DEV && <DevBadge />}
            {isLive ? 'Données synchronisées' : 'Données locales'} · {user.email}
          </span>
        </div>
      </footer>
    </div>
  );
}
