// Store — Firebase Firestore (cloud) + localStorage session
import {
  doc, getDoc, setDoc, onSnapshot, writeBatch,
} from 'firebase/firestore';
import { db, isFirebaseLive } from '../firebase';
import type {
  SharedData, SharedKey, SharedRows, StoredUser, User, Role, Entite,
  PDPRow, CorrespondanceRow, BOMRow, StockRow, EmballageRow,
} from '../types';
import { ENTITES } from '../types';
import { uid } from './fmt';
import { buildCorrespondanceSeed } from './prepare';

export const isLive = isFirebaseLive;

const LS_SESSION = 'mrp_session';
const LS_CORR_DIRTY = 'mrp_correspondance_dirty_v1';

// ── Shared data (Firestore) ────────────────────────────────────
// RÈGLE D'OR : un document Firestore est limité à 1 Mio. Chaque dataset y est
// stocké DANS SON PROPRE document « shared/<key> » → { rows: [...] }.
// Le BOM (>1 Mio) est découpé en chunks « shared/bom_0 », « shared/bom_1 »…
// répertoriés par « shared/bom_meta » → { count }.
const COLLECTION = 'shared' as const;
const CHUNK_SIZE = 600; // ~100 Ko / chunk → largement < 1 Mio

const docOf = (id: string) => doc(db!, COLLECTION, id);
const dataDoc = () => docOf('data');
const corrDoc = () => docOf('correspondancePrepare');
const bomMetaDoc = () => docOf('bom_meta');
const bomChunkDoc = (i: number) => docOf('bom_' + i);
// Sauvegarde de sécurité de la BOM (restauration après suppression/import)
const bakMetaDoc = () => docOf('bak_meta');
const bakChunkDoc = (i: number) => docOf('bak_' + i);

const markMigrated = (key: string): void => {
  try { localStorage.setItem('mrp_migrated_v1_' + key, '1'); } catch { /* */ }
};

// Marqueur : une fois que l'utilisateur a enregistré la table correspondance,
// la migration automatique depuis l'ancienne table ne s'applique plus.
const isCorrDirty = (): boolean => {
  try { return localStorage.getItem(LS_CORR_DIRTY) === '1'; } catch { return false; }
};
const markCorrDirty = (): void => {
  try { localStorage.setItem(LS_CORR_DIRTY, '1'); } catch { /* */ }
};

// Migre les anciens PDP à semaines fixes (s23..s27) vers le format dynamique "weeks"
const normalizePdp = (rows: unknown[]): PDPRow[] =>
  (rows as Record<string, unknown>[]).map(r => {
    const legacy = r.s23 !== undefined || r.s24 !== undefined || r.s25 !== undefined || r.s26 !== undefined || r.s27 !== undefined;
    if (!legacy) {
      const weeks = r.weeks as Record<string, number> | undefined;
      return { ...r, weeks: weeks && typeof weeks === 'object' ? weeks : {} } as PDPRow;
    }
    const weeks: Record<string, number> = {};
    ['s23', 's24', 's25', 's26', 's27'].forEach((k, i) => {
      const v = Number((r[k] as number) || 0);
      if (v) weeks['S' + (23 + i)] = v;
    });
    return { ...r, weeks } as PDPRow;
  });

const fieldRows = (d: Record<string, unknown>, k: string): unknown[] => (d[k] as unknown[] | undefined) ?? [];

// ── Lecteur legacy (fallback migration) ─────────────────────────
let _legacyCache: Record<string, unknown> | null = null;
const readLegacy = async (): Promise<Record<string, unknown>> => {
  if (_legacyCache !== null) return _legacyCache;
  if (!db) return (_legacyCache = {});
  try {
    const snap = await getDoc(dataDoc());
    _legacyCache = snap.exists() ? (snap.data() as Record<string, unknown>) : {};
  } catch (e) {
    _legacyCache = {};
  }
  return _legacyCache;
};

// ── Chargement ──────────────────────────────────────────────────
const fromDedicated = async <T,>(
  id: string, legacyKey: string, norm: (r: unknown[]) => T[], le: Record<string, unknown>
): Promise<T[]> => {
  const s = await getDoc(docOf(id));
  if (s.exists()) {
    const rows = fieldRows(s.data() as Record<string, unknown>, 'rows');
    if (rows.length > 0) return norm(rows);
  }
  // Fallback : ancien document legacy
  const legacy = fieldRows(le, legacyKey);
  if (legacy.length > 0) {
    const n = norm(legacy);
    void setDoc(docOf(id), { rows: n }).catch(() => { /* best-effort */ });
    return n;
  }
  return [];
};

export async function loadSharedData(): Promise<SharedData> {
  const empty: SharedData = { pdp: [], bom: [], stock: [], stockTeinture: [], stockMetal: [], emballage: [], correspondancePrepare: [] };
  if (!db) return empty;
  try {
    const le = await readLegacy();

    const pdp = await fromDedicated('pdp', 'pdp', normalizePdp, le);
    const stock = await fromDedicated('stock', 'stock', (r) => r as StockRow[], le);
    const stockTeinture = await fromDedicated('stockTeinture', 'stockTeinture', (r) => r as StockRow[], le);
    const stockMetal = await fromDedicated('stockMetal', 'stockMetal', (r) => r as StockRow[], le);
    const emballage = await fromDedicated(
      'emballage', 'emballage',
      (r) => (r as EmballageRow[]).map(x => ({ ...x, multiple: x.multiple || 1, cibleMois: x.cibleMois || 2 })),
      le,
    );

    // BOM (chunké)
    let bom: BOMRow[] = [];
    const meta = await getDoc(bomMetaDoc());
    if (meta.exists()) {
      const count = (meta.data() as Record<string, unknown>).count as number | undefined ?? 0;
      for (let i = 0; i < count; i++) {
        const c = await getDoc(bomChunkDoc(i));
        if (c.exists()) bom = bom.concat(fieldRows(c.data() as Record<string, unknown>, 'rows') as BOMRow[]);
      }
    } else {
      const legacy = fieldRows(le, 'bom') as BOMRow[] | undefined ?? [];
      bom = legacy;
      if (legacy.length > 0) void migrateBom(legacy).catch(() => { /* */ });
    }

    // CorrespondancePrepare (propre document)
    const corrSnap = await getDoc(corrDoc());
    const corr = corrSnap.exists() ? ((corrSnap.data() as Record<string, unknown>).rows as CorrespondanceRow[] | undefined ?? []) : [];
    let correspondancePrepare: CorrespondanceRow[];
    if (corr.length > 0) {
      correspondancePrepare = corr;
    } else if (isCorrDirty()) {
      correspondancePrepare = [];
    } else {
      correspondancePrepare = buildCorrespondanceSeed(fieldRows(le, 'correspondance') as CorrespondanceRow[] | undefined ?? []);
    }

    return { pdp, bom, stock, stockTeinture, stockMetal, emballage, correspondancePrepare };
  } catch (err) {
    console.warn('Firestore loadSharedData failed:', err);
    return empty;
  }
};

// Découpe et écrit le BOM en chunks (migration best-effort)
const migrateBom = async (rows: BOMRow[]): Promise<void> => {
  const batch = writeBatch(db!);
  const parts: BOMRow[][] = [];
  for (let i = 0; i < rows.length; i += CHUNK_SIZE) parts.push(rows.slice(i, i + CHUNK_SIZE));
  for (let i = 0; i < parts.length; i++) batch.set(bomChunkDoc(i), { rows: parts[i] });
  batch.set(bomMetaDoc(), { count: parts.length, total: rows.length });
  markMigrated('bom');
  await batch.commit();
};

// ── Sauvegarde de sécurité BOM (pour « Restaurer ») ────────────
// Même découpage en chunks que la BOM elle-même (limite 1 Mio/doc).
export async function backupBom(rows: BOMRow[]): Promise<void> {
  if (!db || rows.length === 0) return;
  const parts: BOMRow[][] = [];
  for (let i = 0; i < rows.length; i += CHUNK_SIZE) parts.push(rows.slice(i, i + CHUNK_SIZE));
  const batch = writeBatch(db);
  for (let i = 0; i < parts.length; i++) batch.set(bakChunkDoc(i), { rows: parts[i] });
  batch.set(bakMetaDoc(), { count: parts.length, total: rows.length, savedAt: new Date().toISOString() });
  await batch.commit();
}

export async function hasBomBackup(): Promise<boolean> {
  if (!db) return false;
  try {
    const meta = await getDoc(bakMetaDoc());
    if (!meta.exists()) return false;
    return (((meta.data() as Record<string, unknown>).total as number | undefined) ?? 0) > 0;
  } catch { return false; }
}

export async function loadBomBackup(): Promise<BOMRow[]> {
  if (!db) return [];
  try {
    const meta = await getDoc(bakMetaDoc());
    if (!meta.exists()) return [];
    const count = ((meta.data() as Record<string, unknown>).count as number | undefined) ?? 0;
    let bak: BOMRow[] = [];
    for (let i = 0; i < count; i++) {
      const c = await getDoc(bakChunkDoc(i));
      if (c.exists()) bak = bak.concat(((c.data() as Record<string, unknown>).rows as BOMRow[] | undefined) ?? []);
    }
    return bak;
  } catch { return []; }
}

// ── Sauvegarde ──────────────────────────────────────────────────
export async function saveSharedData(key: SharedKey, rows: SharedRows): Promise<void> {
  if (!db) throw new Error('Firestore not initialized');
  const data = rows ?? [];

  if (key === 'correspondancePrepare') {
    markCorrDirty();
    await setDoc(corrDoc(), { rows: data });
    return;
  }

  if (key === 'bom') {
    markMigrated('bom');
    const batch = writeBatch(db);
    const parts: BOMRow[][] = [];
    for (let i = 0; i < data.length; i += CHUNK_SIZE) parts.push(data.slice(i, i + CHUNK_SIZE) as BOMRow[]);
    for (let i = 0; i < parts.length; i++) batch.set(bomChunkDoc(i), { rows: parts[i] });
    // supprime les chunks excédentaires
    const meta = await getDoc(bomMetaDoc());
    const oldCount = meta.exists() ? ((meta.data() as Record<string, unknown>).count as number | undefined ?? 0) : 0;
    for (let i = parts.length; i < oldCount; i++) batch.set(bomChunkDoc(i), { rows: [] });
    batch.set(bomMetaDoc(), { count: parts.length, total: data.length });
    await batch.commit();
    return;
  }

  if (key === 'pdp' || key === 'stock' || key === 'stockTeinture' || key === 'stockMetal' || key === 'emballage') {
    markMigrated(key);
    await setDoc(docOf(key), { rows: data });
    return;
  }

  // Fallback (devrait ne pas arriver) : legacy merge.
  await setDoc(dataDoc(), { [key]: data }, { merge: true });
}

// ── Subscription en temps réel ──────────────────────────────────
// Un snapshot vide ne doit JAMAIS écraser l'état courant (sinon un document
// qui n'existe pas ou une MAJ trop rapide vide la table). On notifie que quand
// une vraie donnée est présente.
export function subscribeShared(
  callback: (key: SharedKey, rows: SharedRows) => void
): () => void {
  if (!db) return () => {};
  const unsubs: Array<() => void> = [];

  const emitNonEmpty = (key: SharedKey, raw: unknown[]) => {
    if (raw.length === 0) return;
    callback(key, key === 'pdp' ? normalizePdp(raw) : (raw as SharedRows));
  };

  // PDP
  unsubs.push(onSnapshot(docOf('pdp'), snap => {
    emitNonEmpty('pdp', snap.exists() ? fieldRows(snap.data() as Record<string, unknown>, 'rows') : []);
  }, e => { console.warn('sub pdp', e); }));

  // Stock
  unsubs.push(onSnapshot(docOf('stock'), snap => {
    emitNonEmpty('stock', snap.exists() ? fieldRows(snap.data() as Record<string, unknown>, 'rows') : []);
  }, e => { console.warn('sub stock', e); }));

  // Stock teinture
  unsubs.push(onSnapshot(docOf('stockTeinture'), snap => {
    emitNonEmpty('stockTeinture', snap.exists() ? fieldRows(snap.data() as Record<string, unknown>, 'rows') : []);
  }, e => { console.warn('sub stockTeinture', e); }));

  // Stock métal (entité Métal)
  unsubs.push(onSnapshot(docOf('stockMetal'), snap => {
    emitNonEmpty('stockMetal', snap.exists() ? fieldRows(snap.data() as Record<string, unknown>, 'rows') : []);
  }, e => { console.warn('sub stockMetal', e); }));

  // Emballage (entité Emballage)
  unsubs.push(onSnapshot(docOf('emballage'), snap => {
    emitNonEmpty('emballage', snap.exists() ? fieldRows(snap.data() as Record<string, unknown>, 'rows') : []);
  }, e => { console.warn('sub emballage', e); }));

  // BOM (rechargé complet via la métadonnée)
  unsubs.push(onSnapshot(bomMetaDoc(), async snap => {
    let bom: BOMRow[] = [];
    if (snap.exists()) {
      const count = (snap.data() as Record<string, unknown>).count as number | undefined ?? 0;
      for (let i = 0; i < count; i++) {
        const c = await getDoc(bomChunkDoc(i));
        if (c.exists()) bom = bom.concat(fieldRows(c.data() as Record<string, unknown>, 'rows') as BOMRow[]);
      }
    }
    emitNonEmpty('bom', bom);
  }, e => { console.warn('sub bom', e); }));

  // CorrespondancePrepare (le vide est autorisé une fois l'utilisateur avoir sauvegardé)
  unsubs.push(onSnapshot(corrDoc(), snap => {
    const rows = snap.exists() ? ((snap.data() as Record<string, unknown>).rows as CorrespondanceRow[] | undefined ?? []) : [];
    if (rows.length === 0 && !isCorrDirty()) return;
    callback('correspondancePrepare', rows);
  }, e => { console.warn('sub corr', e); }));

  return () => unsubs.forEach(u => u());
}

// ── Users (Firestore) ──────────────────────────────────────────

/**
 * Assainit un enregistrement utilisateur venu de Firestore.
 * Les documents écrits avant la migration n'ont ni `role` valide ni `entites` :
 * on applique les valeurs par défaut sans les persistre.
 *
 * L'objet est reconstruit champ par champ (jamais spreadé) : les anciens
 * `passwordHash` hérités de l'authentification maison sont donc **supprimés**
 * à la lecture, puis effacés de Firestore au prochain écrit.
 */
const normalizeUser = (raw: unknown): StoredUser | null => {
  const u = raw as Partial<StoredUser> | null;
  if (!u || typeof u.email !== 'string' || !u.email) return null;
  const out: StoredUser = {
    id: u.id || u.email.toLowerCase(),
    email: u.email,
    name: u.name || u.email.split('@')[0],
    createdAt: u.createdAt || new Date().toISOString(),
    role: u.role === 'admin' ? 'admin' : 'user',
  };
  if (Array.isArray(u.entites)) {
    const clean = ENTITES.filter(e => (u.entites as Entite[]).includes(e));
    // Les 3 cochées = règle par défaut : on n'écrit rien (données plus propres).
    if (clean.length !== ENTITES.length) out.entites = clean;
  }
  return out;
};

/** Lecture stricte : propage l'erreur, jamais de liste vide silencieuse. */
const readUsers = async (): Promise<StoredUser[]> => {
  if (!db) throw new Error('Firestore non initialisé');
  const snap = await getDoc(doc(db, 'users', 'list'));
  if (!snap.exists()) return [];
  const items = (snap.data().items ?? []) as unknown[];
  return items.map(normalizeUser).filter((u): u is StoredUser => u !== null);
};

/** Lecture tolérante (affichage) : renvoie [] si la lecture échoue. */
export async function getUsers(): Promise<StoredUser[]> {
  try { return await readUsers(); } catch { return []; }
}

export async function saveUser(u: StoredUser): Promise<void> {
  // Lecture stricte : une erreur transitoire doit faire échouer l'écriture,
  // pas réécrire la liste avec un seul utilisateur (perte des rôles).
  const users = await readUsers();
  const idx = users.findIndex(x => x.email.toLowerCase() === u.email.toLowerCase());
  if (idx >= 0) users[idx] = u;
  else users.push(u);
  await setDoc(doc(db!, 'users', 'list'), { items: users });
}

/** Applique une mutation à un utilisateur puis réécrit la liste. */
const patchUser = async (email: string, patch: Partial<StoredUser>): Promise<void> => {
  const users = await readUsers();
  const idx = users.findIndex(x => x.email.toLowerCase() === email.toLowerCase());
  if (idx < 0) throw new Error(`Utilisateur introuvable : ${email}`);
  users[idx] = { ...users[idx], ...patch };
  await setDoc(doc(db!, 'users', 'list'), { items: users });
};

/**
 * Restreint (ou libère) les entités visibles par un utilisateur.
 * On retire le champ `entites` quand les 3 sont accordées (= défaut « tout »).
 */
export async function updateUserEntites(email: string, entites: Entite[]): Promise<void> {
  const clean = ENTITES.filter(e => entites.includes(e));
  const next: Partial<StoredUser> = clean.length === ENTITES.length ? {} : { entites: clean };
  await patchUser(email, next);
}

export async function updateUserRole(email: string, role: Role): Promise<void> {
  await patchUser(email, { role });
}

/**
 * Pont entre Firebase Auth (identité) et Firestore (profil).
 *
 * Firebase Auth dit SI l'utilisateur est connecté ; ce document dit QUEL rôle
 * et quelles entités il a. Si le profil n'existe pas encore — compte créé
 * directement dans la console Firebase — on le crée en « user » : jamais
 * administrateur par défaut, il faudra que l'admin le promeuve.
 *
 * En cas d'échec de lecture on renvoie `null` SANS créer de profil : une
 * panne de Firestore ne doit jamais rétrograder un administrateur en « user ».
 */
export async function ensureProfile(email: string, name: string): Promise<User | null> {
  try {
    const users = await readUsers();
    const found = users.find(u => u.email.toLowerCase() === email.toLowerCase());
    if (found) return toPublicUser(found);

    const fresh: StoredUser = {
      id: uid(),
      email,
      name: name || email.split('@')[0],
      createdAt: new Date().toISOString(),
      role: 'user',
    };
    await saveUser(fresh);
    return toPublicUser(fresh);
  } catch (e) {
    console.warn('ensureProfile impossible:', e);
    return null;
  }
}

// ── Cache local du profil (localStorage) ───────────────────────
// La session d'authentification elle-même appartient à Firebase Auth
// (IndexedDB) : ici on ne garde qu'une copie de lecture du profil.

export function saveSession(u: User): void {
  localStorage.setItem(LS_SESSION, JSON.stringify(u));
}

export function clearSession(): void {
  localStorage.removeItem(LS_SESSION);
}

/** Reconstruit un `User` public depuis un enregistrement Firestore. */
export const toPublicUser = (u: StoredUser): User => ({
  id: u.id,
  email: u.email,
  name: u.name,
  createdAt: u.createdAt,
  role: u.role,
  ...(u.entites ? { entites: u.entites } : {}),
});
