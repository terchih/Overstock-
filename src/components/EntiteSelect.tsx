import type { Entite, User } from '../types';

interface Props {
  user: User;
  lastEntite: Entite | null;
  onSelect: (e: Entite) => void;
  onLogout: () => void;
  counts: Record<Entite, number>;
  isLive: boolean;
  /** Entités autorisées pour cet utilisateur (décidé par l'administrateur). */
  allowed: Entite[];
}

/* ── Géométrie ────────────────────────────────────────────────────────────
   W = largeur intérieure. top()/bot()/mid() AJOUTENT 2 caractères (bordures). */
const W = 60;
const GAP = 2;
const IND = 2;
const SMALL_W = (W - IND - 2 * GAP) / 2 - 2; // 26
const WIDE_W = W - IND - 4;                  // 54
const LINE_H = 18;                           // px, doit rester synchrone

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

/* ── Segments colorés ─────────────────────────────────────────────────────
   Chaque ligne est un tableau de { texte, classe Tailwind }.               */
type Seg = { t: string; c?: string };

const seg = (t: string, c?: string): Seg => ({ t, c });
const sgs = (t: string, c?: string): Seg[] => [{ t, c }];
const len = (s: Seg[]) => s.reduce((n, x) => n + x.t.length, 0);
const at = (s: Seg[], w: number): Seg[] => (len(s) >= w ? s : [...s, seg(' '.repeat(w - len(s)))]);

const C = {
  frame: 'text-slate-400',
  rule: 'text-slate-300',
  title: 'text-slate-900 font-bold',
  date: 'text-slate-500',
  sect: 'text-slate-700 font-bold',
  hint: 'text-slate-500',
  dim: 'text-slate-500',
  ok: 'text-emerald-600',
  warn: 'text-amber-600',
  user: 'text-indigo-600 font-bold',
  out: 'text-rose-600 font-bold',
};

const row = (s: Seg[]) => [seg('│', C.frame), ...at(s, W), seg('│', C.frame)];
const ruleTop = () => sgs('┌' + '─'.repeat(W) + '┐', C.rule);
const ruleMid = () => sgs('├' + '─'.repeat(W) + '┤', C.rule);
const ruleBot = () => sgs('└' + '─'.repeat(W) + '┘', C.rule);

const boxTop = (w: number, c: string) => sgs('┌' + '─'.repeat(w) + '┐', c);
const boxBot = (w: number, c: string) => sgs('└' + '─'.repeat(w) + '┘', c);
const boxMid = (w: number, s: Seg[], c: string) => [seg('│', c), ...at(s, w), seg('│', c)];

const ind = (s: Seg[]) => [seg(' '.repeat(IND)), ...s];
const gap = () => seg(' '.repeat(GAP));

/* Tronque une suite de segments à `n` caractères visibles. */
const truncSegs = (s: Seg[], n: number): Seg[] => {
  if (len(s) <= n) return s;
  const out: Seg[] = [];
  let left = n;
  for (const x of s) {
    if (left <= 0) break;
    const take = Math.min(x.t.length, left);
    out.push({ t: x.t.slice(0, take), c: x.c });
    left -= take;
  }
  return out;
};

/* Deux blocs opposés sur une même ligne : 1 espace de garde à gauche du bloc
   droit, 1 espace avant la bordure droite. Le bloc droit est tronqué si le nom
   d'utilisateur est trop long (donnée saisie librement). */
const fit2 = (l: Seg[], r: Seg[]): Seg[] => {
  const budget = W - len(l) - 2;
  if (len(r) <= budget) {
    return [...l, seg(' '.repeat(Math.max(1, W - len(l) - len(r) - 1))), ...r, seg(' ')];
  }
  const cut = truncSegs(r, budget);
  return [...l, seg(' '), ...cut, seg(' '.repeat(W - len(l) - 1 - len(cut)))];
};

interface Tone {
  border: string;
  name: string;
  sub: string;
  count: string;
  hover: string;
  locked: boolean;
}

const TONE: Record<Entite, Tone> = {
  METAL: {
    border: 'text-sky-400',
    name: 'text-sky-700 font-bold',
    sub: 'text-sky-600',
    count: 'text-sky-700 font-bold',
    hover: 'hover:bg-sky-100 focus-visible:bg-sky-100 focus-visible:outline-sky-500',
    locked: false,
  },
  PLASTIQUE: {
    border: 'text-emerald-400',
    name: 'text-emerald-700 font-bold',
    sub: 'text-emerald-600',
    count: 'text-emerald-700 font-bold',
    hover: 'hover:bg-emerald-100 focus-visible:bg-emerald-100 focus-visible:outline-emerald-500',
    locked: false,
  },
  EMBALLAGE: {
    border: 'text-amber-400',
    name: 'text-amber-700 font-bold',
    sub: 'text-amber-600',
    count: 'text-amber-700 font-bold',
    hover: 'hover:bg-amber-100 focus-visible:bg-amber-100 focus-visible:outline-amber-500',
    locked: false,
  },
};

/** Rendu d'une entité non autorisée : visible mais non cliquable. */
const LOCKED_TONE: Tone = {
  border: 'text-slate-300',
  name: 'text-slate-400 font-bold',
  sub: 'text-slate-300',
  count: 'text-slate-400 font-bold',
  hover: '',
  locked: true,
};

export default function EntiteSelect({ user, lastEntite, onSelect, onLogout, counts, isLive, allowed }: Props) {
  const d = new Date();
  const dateStr = `${String(d.getDate()).padStart(2, '0')} ${MONTHS[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`;

  const L: Seg[][] = [];
  const zones: { id: Entite | 'LOGOUT'; top: number; left: number; w: number; h: number; tone: string }[] = [];

  /* ── En-tête ── */
  L.push(ruleTop());
  L.push(row(fit2(sgs('  MRP CONTROL', C.title), sgs(dateStr, C.date))));
  L.push(ruleMid());
  L.push(row([]));
  L.push(row(sgs('  MATERIAL STREAMS', C.sect)));
  L.push(row(allowed.length === 0
    ? sgs('  *** AUCUNE ENTITÉ AUTORISÉE — CONTACTEZ UN ADMIN', 'text-rose-600 font-bold')
    : sgs('  Select a planning environment', C.hint)));
  L.push(row([]));

  /* ── Cartes 01 / 02 ── */
  const toneOf = (id: Entite): Tone => (allowed.includes(id) ? TONE[id] : LOCKED_TONE);
  const TM = toneOf('METAL');
  const TP = toneOf('PLASTIQUE');
  const smallTop = L.length;
  const marker = (id: Entite) => (lastEntite === id ? '▸' : ' ');

  L.push(row(ind([...boxTop(SMALL_W, TM.border), gap(), ...boxTop(SMALL_W, TP.border)])));
  L.push(row(ind([
    ...boxMid(SMALL_W, [seg(` ${marker('METAL')}`, TM.count), seg('01', TM.name)], TM.border), gap(),
    ...boxMid(SMALL_W, [seg(` ${marker('PLASTIQUE')}`, TP.count), seg('02', TP.name)], TP.border),
  ])));
  L.push(row(ind([...boxMid(SMALL_W, [], TM.border), gap(), ...boxMid(SMALL_W, [], TP.border)])));
  L.push(row(ind([
    ...boxMid(SMALL_W, sgs(' METAL', TM.name), TM.border), gap(),
    ...boxMid(SMALL_W, sgs(' PLASTIQUE', TP.name), TP.border),
  ])));
  L.push(row(ind([...boxMid(SMALL_W, [], TM.border), gap(), ...boxMid(SMALL_W, [], TP.border)])));
  L.push(row(ind([
    ...boxMid(SMALL_W, sgs(' MRP SIMPLE', TM.sub), TM.border), gap(),
    ...boxMid(SMALL_W, sgs(' MRP COMPLET', TP.sub), TP.border),
  ])));
  L.push(row(ind([
    ...boxMid(SMALL_W, sgs(' STOCK DÉDIÉ', TM.sub), TM.border), gap(),
    ...boxMid(SMALL_W, sgs(' KITS · TEINTE', TP.sub), TP.border),
  ])));
  L.push(row(ind([...boxMid(SMALL_W, [], TM.border), gap(), ...boxMid(SMALL_W, [], TP.border)])));
  L.push(row(ind([
    ...boxMid(SMALL_W, TM.locked
      ? [seg(' ···', TM.count)]
      : [seg(` ${counts.METAL}`, TM.count), seg(' REF.', C.dim), seg('  →', TM.sub)], TM.border), gap(),
    ...boxMid(SMALL_W, TP.locked
      ? [seg(' ···', TP.count)]
      : [seg(` ${counts.PLASTIQUE}`, TP.count), seg(' REF.', C.dim), seg('  →', TP.sub)], TP.border),
  ])));
  L.push(row(ind([...boxBot(SMALL_W, TM.border), gap(), ...boxBot(SMALL_W, TP.border)])));

  if (!TM.locked) zones.push({ id: 'METAL', top: smallTop, left: IND, w: SMALL_W, h: L.length - smallTop, tone: TM.hover });
  if (!TP.locked) zones.push({ id: 'PLASTIQUE', top: smallTop, left: IND + SMALL_W + GAP, w: SMALL_W, h: L.length - smallTop, tone: TP.hover });

  L.push(row([]));

  /* ── Carte 03 ── */
  const TE = toneOf('EMBALLAGE');
  const wideTop = L.length;

  L.push(row(ind([...boxTop(WIDE_W, TE.border)])));
  L.push(row(ind([...boxMid(WIDE_W, [seg(` ${marker('EMBALLAGE')}`, TE.count), seg('03  /  EMBALLAGE', TE.name)], TE.border)])));
  L.push(row(ind([...boxMid(WIDE_W, [], TE.border)])));
  L.push(row(ind([...boxMid(WIDE_W, TE.locked
    ? [seg(' ENTITÉ NON AUTORISÉ POUR VOTRE COMPTE', TE.sub)]
    : [seg(' PAR SOCIÉTÉ · NIVEAU CIBLE', TE.sub), seg('  →', TE.count)], TE.border)])));
  L.push(row(ind([...boxMid(WIDE_W, [], TE.border)])));
  L.push(row(ind([...boxMid(WIDE_W, TE.locked
    ? [seg(' ···', TE.count)]
    : [seg(` ${counts.EMBALLAGE}`, TE.count), seg(' REFERENCES', C.dim)], TE.border)])));
  L.push(row(ind([...boxBot(WIDE_W, TE.border)])));

  if (!TE.locked) zones.push({ id: 'EMBALLAGE', top: wideTop, left: IND, w: WIDE_W, h: L.length - wideTop, tone: TE.hover });

  /* ── Pied ── */
  L.push(row([]));
  L.push(row(fit2(sgs('  SYSTEM STATUS', C.sect), sgs(`● ERP ${isLive ? 'CONNECTED' : 'LOCAL'}`, isLive ? C.ok : C.warn))));
  L.push(row(fit2(sgs('  ● MRP READY', C.ok), sgs(`● ${user.name.toUpperCase()}`, C.user))));

  const logoutTop = L.length;
  L.push(row([seg('  SESSION', C.hint), seg(' '.repeat(10)), seg('[ SIGN OUT ]', C.out)]));

  L.push(ruleBot());
  zones.push({ id: 'LOGOUT', top: logoutTop, left: 19, w: 12, h: 1, tone: 'hover:bg-rose-100 focus-visible:bg-rose-100 focus-visible:outline-rose-500' });

  return (
    <div className="relative min-h-screen bg-slate-100 font-mono flex flex-col items-center justify-center p-4 sm:p-8">
      <div className="relative w-full max-w-3xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        {/* Filet de couleur : une teinte par entité */}
        <div aria-hidden className="h-1 w-full bg-gradient-to-r from-sky-500 via-emerald-500 to-amber-500" />

        <div className="px-4 py-6 sm:px-8 sm:py-8 flex justify-center">
          {/* La taille de police est sur ce wrapper : les zones cliquables
              utilisent l'unité `ch` et doivent partager les métriques du <pre>. */}
          <div className="relative inline-block font-mono text-[12px] sm:text-[13px] leading-[18px]">
            <pre className="m-0 whitespace-pre" style={{ lineHeight: `${LINE_H}px` }}>
              {L.map((line, i) => (
                <span key={i} className="block">
                  {line.map((s, j) => (s.c ? <span key={j} className={s.c}>{s.t}</span> : s.t))}
                </span>
              ))}
            </pre>

            {zones.map(z => (
              <button
                key={z.id}
                onClick={() => (z.id === 'LOGOUT' ? onLogout() : onSelect(z.id as Entite))}
                title={z.id === 'LOGOUT' ? 'Se déconnecter' : `Ouvrir ${z.id}`}
                className={`absolute rounded-sm transition-colors ${z.tone} focus-visible:outline focus-visible:outline-1`}
                style={{
                  left: `${z.left}ch`,
                  width: `${z.w}ch`,
                  top: `${z.top * LINE_H}px`,
                  height: `${z.h * LINE_H}px`,
                }}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
