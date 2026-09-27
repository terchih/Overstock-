// Couche de persistance unifiée : Firebase Firestore si configuré, sinon localStorage.
// Élimine l'erreur "Erreur de connexion au serveur" en offrant un mode local fonctionnel.

import { db, isFirebaseLive } from '../firebase';
import type { Firestore } from 'firebase/firestore';
import {
  doc,
  getDoc,
  setDoc,
  onSnapshot,
  collection,
  getDocs,
} from 'firebase/firestore';
import type {
  SharedData,
  SharedKey,
  SharedRows,
  StoredUser,
  User,
} from '../types';
import { hashPwd } from './fmt';

export const isLive = isFirebaseLive;

const LS_KEY = 'mrp_local_db_v2';
const LS_USERS = 'mrp_users_v1';
const LS_SESSION = 'mrp_session';

// Helper pour caster db (null-check fait en amont)
const d = (): Firestore => db as Firestore;

const hasAnySharedData = (data: SharedData): boolean =>
  (Object.values(data) as unknown[][]).some(arr => arr.length > 0);
function removeUndefined(obj: any): any {
  if (Array.isArray(obj)) {
    return obj
      .map(removeUndefined)
      .filter(item => item !== undefined);
  }

  if (obj && typeof obj === "object") {
    return Object.fromEntries(
      Object.entries(obj)
        .map(([key, value]) => [key, removeUndefined(value)])
        .filter(([, value]) => value !== undefined)
    );
  }

  return obj;
}
// ──────────────────────────────────────────────────────────────
// Firestore helpers
// ──────────────────────────────────────────────────────────────
const fsGetUsers = async (): Promise<StoredUser[]> => {
  const snap = await getDocs(collection(d(), 'users'));
  return snap.docs.map(x => ({ id: x.id, ...x.data() }) as StoredUser);
};

const fsSaveUser = async (u: StoredUser): Promise<void> => {
  await setDoc(doc(d(), 'users', u.email.toLowerCase()), u);
};

const SHARED_EMPTY: SharedData = { pdp: [], bom: [], stock: [], stockTeinture: [], stockMetal: [], emballage: [], correspondancePrepare: [] };

const fsLoadShared = async (): Promise<SharedData> => {
  const empty = SHARED_EMPTY;
  const keys: SharedKey[] = ['pdp', 'bom', 'stock', 'stockTeinture', 'stockMetal', 'emballage', 'correspondancePrepare'];
  const snaps = await Promise.all(keys.map(k => getDoc(doc(d(), 'shared', k))));
  const data = { ...empty };
  keys.forEach((k, i) => {
    (data as unknown as Record<string, unknown[]>)[k] = (snaps[i].data()?.rows || []) as unknown[];
  });
  return data;
};

const fsSaveShared = async (key: SharedKey, rows: SharedRows): Promise<void> => {
  const safeRows = rows ?? [];
  const cleanedRows = removeUndefined(safeRows) ?? [];

  // Defensive check: verify no undefined values remain
  if (Array.isArray(cleanedRows)) {
    cleanedRows.forEach((row: any, idx: number) => {
      if (row && typeof row === 'object') {
        Object.entries(row).forEach(([field, value]) => {
          if (value === undefined) {
            console.error(`⚠️ ${key}[${idx}].${field} is still undefined after cleanup`, row);
          }
        });
      }
    });
  }

  await setDoc(
    doc(d(), "shared", key),
    {
      rows: cleanedRows
    }
  );
};

// ──────────────────────────────────────────────────────────────
// localStorage helpers
// ──────────────────────────────────────────────────────────────
const lsLoad = (): SharedData => {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return { pdp: [], bom: [], stock: [], stockTeinture: [], stockMetal: [], emballage: [], correspondancePrepare: [] };
    // Une session enregistrée avant les entités Métal / Emballage n'a pas ces clés.
    const parsed = JSON.parse(raw) as Partial<SharedData>;
    return {
      ...SHARED_EMPTY,
      ...parsed,
      stockMetal: parsed.stockMetal || [],
      emballage: parsed.emballage || [],
    };
  } catch {
    return { pdp: [], bom: [], stock: [], stockTeinture: [], stockMetal: [], emballage: [], correspondancePrepare: [] };
  }
};

const lsSave = (data: SharedData): void => {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(data));
  } catch (err) {
    console.warn('[LocalStorage] Sauvegarde échouée', err);
  }
};

const lsGetUsers = (): StoredUser[] => {
  try {
    const raw = localStorage.getItem(LS_USERS);
    if (!raw) return [];
    return JSON.parse(raw) as StoredUser[];
  } catch {
    return [];
  }
};

const lsSaveUsers = (users: StoredUser[]): void => {
  try {
    localStorage.setItem(LS_USERS, JSON.stringify(users));
  } catch (err) {
    console.warn('[LocalStorage] Sauvegarde users échouée', err);
  }
};

// ──────────────────────────────────────────────────────────────
// API publique
// ──────────────────────────────────────────────────────────────
export async function getUsers(): Promise<StoredUser[]> {
  return isLive ? fsGetUsers() : Promise.resolve(lsGetUsers());
}

export async function saveUser(u: StoredUser): Promise<void> {
  // Forcer tous les utilisateurs à avoir le rôle 'admin'
  u.role = 'admin';
  if (isLive) return fsSaveUser(u);
  const users = lsGetUsers();
  const idx = users.findIndex(x => x.email.toLowerCase() === u.email.toLowerCase());
  if (idx >= 0) users[idx] = u;
  else users.push(u);
  lsSaveUsers(users);
}

export async function loadSharedData(): Promise<SharedData> {
  if (isLive) {
    try {
      const cloud = await fsLoadShared();
      const cloudHasData = hasAnySharedData(cloud);
      const local = lsLoad();
      const localHasData = hasAnySharedData(local);

      if (cloudHasData || !localHasData) {
        return cloud;
      }

      return local;
    } catch (err) {
      console.warn('[Firestore] Chargement échoué, retour au stockage local.', err);
    }
  }
  return lsLoad();
}

export async function saveSharedData(key: SharedKey, rows: SharedRows): Promise<void> {
  const data = lsLoad();
  (data as unknown as Record<string, unknown[]>)[key] = rows as unknown[];
  lsSave(data);

  if (isLive) {
    try {
      await fsSaveShared(key, rows);
      return;
    } catch (err) {
      console.warn('[Firestore] Sauvegarde échouée, fallback localStorage.', err);
    }
  }
}

export function subscribeShared(
  onData: (key: SharedKey, rows: unknown[]) => void
): () => void {
  if (isLive && db) {
    const keys: SharedKey[] = ['pdp', 'bom', 'stock', 'stockTeinture', 'stockMetal', 'emballage', 'correspondancePrepare'];
    const unsubs = keys.map(key =>
      onSnapshot(doc(d(), 'shared', key), snap => {
        const rows = snap.data()?.rows || [];
        onData(key, rows as unknown[]);
      })
    );
    return () => unsubs.forEach(u => u());
  }
  const data = lsLoad();
  (Object.keys(data) as SharedKey[]).forEach(k => {
    onData(k, data[k] as unknown[]);
  });
  const handler = (e: StorageEvent) => {
    if (e.key === LS_KEY && e.newValue) {
      try {
        const fresh = JSON.parse(e.newValue) as SharedData;
        (Object.keys(fresh) as SharedKey[]).forEach(k => {
          onData(k, fresh[k] as unknown[]);
        });
      } catch {/* ignore */}
    }
  };
  window.addEventListener('storage', handler);
  return () => window.removeEventListener('storage', handler);
}

// ──────────────────────────────────────────────────────────────
// Session
// ──────────────────────────────────────────────────────────────
export const getSession = (): User | null => {
  try {
    const s = localStorage.getItem(LS_SESSION);
    if (!s) return null;
    const parsed = JSON.parse(s) as { user: User; expires: number };
    if (parsed.expires <= Date.now()) return null;
    const u = parsed.user;
    if (!u.role) {
      // Considérer tous les utilisateurs comme admins
      u.role = 'admin';
    }
    return u;
  } catch {
    return null;
  }
};

export const saveSession = (u: User): void => {
  localStorage.setItem(
    LS_SESSION,
    JSON.stringify({ user: u, expires: Date.now() + 86400000 * 7 })
  );
};

export const clearSession = (): void => localStorage.removeItem(LS_SESSION);

export async function seedDefaultUsers(): Promise<void> {
  const users = await getUsers();
  if (users.length > 0) return;
  const defaults: StoredUser[] = [
    {
      id: 'admin001',
      email: 'admin@mrp.com',
      name: 'Administrateur',
      createdAt: new Date().toISOString(),
      passwordHash: hashPwd('admin123'),
      role: 'admin',
    },
        {
      id: 'Dj.akli',
      email: 'Dj.akli@mrp.com',
      name: 'Utilisateur',
      createdAt: new Date().toISOString(),
      passwordHash: hashPwd('Dj.akli1234'),
      role: 'admin',
    },
            {
      id: 'A.saidoune',
      email: 'A.saidoune@mrp.com',
      name: 'Utilisateur',
      createdAt: new Date().toISOString(),
      passwordHash: hashPwd('A.saidoune1234'),
      role: 'admin',
    },
                {
      id: 'laadjal.athmane',
      email: 'laadjal.athmane@mrp.com',
      name: 'Utilisateur',
      createdAt: new Date().toISOString(),
      passwordHash: hashPwd('laadjal.athmane1234'),
      role: 'user',
    },
            {
      id: 'Fazia.Harikenchikh',
      email: 'Fazia.Harikenchikh@mrp.com',
      name: 'Utilisateur',
      createdAt: new Date().toISOString(),
      passwordHash: hashPwd('Fazia.Harikenchikh1234'),
      role: 'user',
    },
        {
      id: 'S.Kadi',
      email: 'S.Kadi@mrp.com',
      name: 'Utilisateur',
      createdAt: new Date().toISOString(),
      passwordHash: hashPwd('S.Kadi1234'),
      role: 'admin',
    },
                {
      id: 'Nada',
      email: 'Nada@mrp.com',
      name: 'Utilisateur',
      createdAt: new Date().toISOString(),
      passwordHash: hashPwd('Nada1234'),
      role: 'admin',
    },
                {
      id: 'Riad-mono',
      email: 'Riad-mono@mrp.com',
      name: 'Utilisateur',
      createdAt: new Date().toISOString(),
      passwordHash: hashPwd('Riad-mono1234'),
      role: 'admin',
    },
        {
      id: 'S.ilhem',
      email: 'S.ilhem@mrp.com',
      name: 'Utilisateur',
      createdAt: new Date().toISOString(),
      passwordHash: hashPwd('S.ilhem1234'),
      role: 'admin',
    },
      {
      id: 'M.mouassi',
      email: 'M.mouassi@mrp.com',
      name: 'Utilisateur',
      createdAt: new Date().toISOString(),
      passwordHash: hashPwd('M.mouassi1234'),
      role: 'admin',
    },
          {
      id: 'B.fateh',
      email: 'B.fateh@mrp.com',
      name: 'Utilisateur',
      createdAt: new Date().toISOString(),
      passwordHash: hashPwd('B.fateh1234'),
      role: 'admin',
    },
  ];
  for (const u of defaults) await saveUser(u);
}
