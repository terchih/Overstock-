import type { Entite, User } from '../types';

interface Props {
  user: User;
  lastEntite: Entite | null;
  onSelect: (e: Entite) => void;
  onLogout: () => void;
  counts: Record<Entite, number>;
  isLive: boolean;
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
  frame: 'text-slate-600',
  rule: 'text-slate-700',
  ruleTop: 'text-cyan-500/40',
  title: 'text-cyan-200 font-bold',
  date: 'text-amber-300',
  sect: 'text-cyan-300 font-bold',
  hint: 'text-slate-500',
  dim: 'text-slate-400',
  ok: 'text-emerald-400',
  warn: 'text-amber-400',
  user: 'text-violet-300',
  out: 'text-rose-400',
};

const row = (s: Seg[]) => [seg('│', C.frame), ...at(s, W), seg('│', C.frame)];
const ruleTop = () => sgs('┌' + '─'.repeat(W) + '┐', C.ruleTop);
const ruleMid = () => sgs('├' + '─'.repeat(W) + '┤', C.rule);
const ruleBot = () => sgs('└' + '─'.repeat(W) + '┘', C.rule);

const boxTop = (w: number, c: string) => sgs('┌' + '─'.repeat(w) + '┐', c);
const boxBot = (w: number, c: string) => sgs('└' + '─'.repeat(w) + '┘', c);
const boxMid = (w: number, s: Seg[], c: string) => [seg('│', c), ...at(s, w), seg('│', c)];

const ind = (s: Seg[]) => [seg(' '.repeat(IND)), ...s];
const gap = () => seg(' '.repeat(GAP));

/* Deux blocs opposés sur une même ligne (1 espace de marge à droite). */
const fit2 = (l: Seg[], r: Seg[]): Seg[] =>
  [...l, seg(' '.repeat(Math.max(1, W - len(l) - len(r) - 1))), ...r, seg(' ')];

interface Tone {
  border: string;
  name: string;
  sub: string;
  count: string;
  hover: string;
  glow: string;
}

const TONE: Record<Entite, Tone> = {
  METAL: {
    border: 'text-sky-500/60',
    name: 'text-sky-200 font-bold',
    sub: 'text-sky-400/80',
    count: 'text-sky-300 font-bold',
    hover: 'hover:bg-sky-400/10 focus-visible:bg-sky-400/10 focus-visible:outline-sky-400',
    glow: 'rgba(56,189,248,0.55)',
  },
  PLASTIQUE: {
    border: 'text-emerald-500/60',
    name: 'text-emerald-200 font-bold',
    sub: 'text-emerald-400/80',
    count: 'text-emerald-300 font-bold',
    hover: 'hover:bg-emerald-400/10 focus-visible:bg-emerald-400/10 focus-visible:outline-emerald-400',
    glow: 'rgba(16,185,129,0.5)',
  },
  EMBALLAGE: {
    border: 'text-amber-500/60',
    name: 'text-amber-200 font-bold',
    sub: 'text-amber-400/80',
    count: 'text-amber-300 font-bold',
    hover: 'hover:bg-amber-400/10 focus-visible:bg-amber-400/10 focus-visible:outline-amber-400',
    glow: 'rgba(245,158,11,0.5)',
  },
};

export default function EntiteSelect({ user, lastEntite, onSelect, onLogout, counts, isLive }: Props) {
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
  L.push(row(sgs('  Select a planning environment', C.hint)));
  L.push(row([]));

  /* ── Cartes 01 / 02 ── */
  const TM = TONE.METAL;
  const TP = TONE.PLASTIQUE;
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
    ...boxMid(SMALL_W, [seg(` ${counts.METAL}`, TM.count), seg(' REF.', C.dim), seg('  →', TM.sub)], TM.border), gap(),
    ...boxMid(SMALL_W, [seg(` ${counts.PLASTIQUE}`, TP.count), seg(' REF.', C.dim), seg('  →', TP.sub)], TP.border),
  ])));
  L.push(row(ind([...boxBot(SMALL_W, TM.border), gap(), ...boxBot(SMALL_W, TP.border)])));

  zones.push({ id: 'METAL', top: smallTop, left: IND, w: SMALL_W, h: L.length - smallTop, tone: TM.hover });
  zones.push({ id: 'PLASTIQUE', top: smallTop, left: IND + SMALL_W + GAP, w: SMALL_W, h: L.length - smallTop, tone: TP.hover });

  L.push(row([]));

  /* ── Carte 03 ── */
  const TE = TONE.EMBALLAGE;
  const wideTop = L.length;

  L.push(row(ind([...boxTop(WIDE_W, TE.border)])));
  L.push(row(ind([...boxMid(WIDE_W, [seg(` ${marker('EMBALLAGE')}`, TE.count), seg('03  /  EMBALLAGE', TE.name)], TE.border)])));
  L.push(row(ind([...boxMid(WIDE_W, [], TE.border)])));
  L.push(row(ind([...boxMid(WIDE_W, [seg(' PAR SOCIÉTÉ · NIVEAU CIBLE', TE.sub), seg('  →', TE.count)], TE.border)])));
  L.push(row(ind([...boxMid(WIDE_W, [], TE.border)])));
  L.push(row(ind([...boxMid(WIDE_W, [seg(` ${counts.EMBALLAGE}`, TE.count), seg(' REFERENCES', C.dim)], TE.border)])));
  L.push(row(ind([...boxBot(WIDE_W, TE.border)])));

  zones.push({ id: 'EMBALLAGE', top: wideTop, left: IND, w: WIDE_W, h: L.length - wideTop, tone: TE.hover });

  /* ── Pied ── */
  L.push(row([]));
  L.push(row(fit2(sgs('  SYSTEM STATUS', C.sect), sgs(`● ERP ${isLive ? 'CONNECTED' : 'LOCAL'}`, isLive ? C.ok : C.warn))));
  L.push(row(fit2(sgs('  ● MRP READY', C.ok), sgs(`● ${user.name.toUpperCase()}`, C.user))));

  const logoutTop = L.length;
  L.push(row([seg('  SESSION', C.hint), seg(' '.repeat(10)), seg('[ SIGN OUT ]', `${C.out} font-bold`)]));

  L.push(ruleBot());
  zones.push({ id: 'LOGOUT', top: logoutTop, left: 19, w: 12, h: 1, tone: 'hover:bg-rose-500/15 focus-visible:bg-rose-500/15 focus-visible:outline-rose-400' });

  return (
    <div className="relative min-h-screen overflow-hidden bg-[#080d14] font-mono flex flex-col items-center justify-center p-4 sm:p-8">
      {/* Halos de couleur */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(55% 45% at 18% 12%, rgba(56,189,248,0.16), transparent 65%),' +
            'radial-gradient(50% 42% at 82% 22%, rgba(16,185,129,0.14), transparent 65%),' +
            'radial-gradient(60% 50% at 50% 92%, rgba(245,158,11,0.14), transparent 65%)',
        }}
      />

      <div className="relative rounded-xl border border-slate-700/70 bg-slate-900/40 p-4 sm:p-6 shadow-[0_0_70px_-20px_rgba(56,189,248,0.45)] backdrop-blur-sm">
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

      <div className="relative mt-6 flex items-center gap-2 text-[10px] tracking-widest">
        <span className="h-1.5 w-1.5 rounded-full bg-cyan-400" />
        <span className="text-slate-500">SELECT AN ENVIRONMENT TO BEGIN PLANNING</span>
      </div>

      {/* Lueur d'accent par entité, sous le panneau */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-40" style={{ background: `linear-gradient(to top, ${TONE.EMBALLAGE.glow}00, transparent)` }} />
    </div>
  );
}
