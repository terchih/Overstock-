// ─────────────────────────────────────────────────────────────────────
// AUTHENTIFICATION — Firebase Auth (identité) + Firestore (profil)
//   L'identité (email + mot de passe) est gérée par Firebase Auth : les mots
//   de passe ne transitent jamais par notre code ni par Firestore.
//   Le rôle et les entités autorisées restent dans « users/list », pilotés
//   par l'administrateur via l'onglet « Accès ».
// ─────────────────────────────────────────────────────────────────────

import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  type User as FbUser,
} from 'firebase/auth';
import { auth } from '../firebase';

const authErrorText = (code: string): string => {
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Email ou mot de passe incorrect';
    case 'auth/email-already-in-use':
      return 'Cet email est déjà utilisé';
    case 'auth/weak-password':
      return 'Mot de passe : 6 caractères minimum';
    case 'auth/invalid-email':
      return 'Adresse email invalide';
    case 'auth/too-many-requests':
      return 'Trop de tentatives. Réessayez plus tard';
    case 'auth/network-request-failed':
      return 'Problème de réseau. Vérifiez votre connexion';
    case 'auth/operation-not-allowed':
      return 'Connexion par email non activée dans Firebase';
    default:
      return code || 'Erreur inconnue';
  }
};

const mustAuth = (): NonNullable<typeof auth> => {
  if (!auth) throw new Error('Firebase Auth non initialisé');
  return auth;
};

export async function fbSignIn(email: string, password: string): Promise<FbUser> {
  const cred = await signInWithEmailAndPassword(mustAuth(), email.trim(), password);
  return cred.user;
}

export async function fbSignUp(email: string, password: string, name: string): Promise<FbUser> {
  const cred = await createUserWithEmailAndPassword(mustAuth(), email.trim(), password);
  if (name) await updateProfile(cred.user, { displayName: name });
  return cred.user;
}

export async function fbSignOut(): Promise<void> {
  if (!auth) return;
  await signOut(auth);
}

/** Notifie à chaque changement d'état (connexion, déconnexion, restauration). */
export function onFbAuthChange(cb: (u: FbUser | null) => void): () => void {
  if (!auth) { cb(null); return () => { /* rien */ }; }
  return onAuthStateChanged(
    auth,
    u => cb(u),
    e => { console.warn('Firebase Auth state error:', e); cb(null); },
  );
}

/** Message affichable depuis une erreur Firebase Auth. */
export const fbErrorText = (e: unknown): string => {
  const code = (e as { code?: string } | null | undefined)?.code;
  if (code) return authErrorText(code);
  const msg = (e as { message?: string } | null | undefined)?.message;
  return msg || 'Erreur inconnue';
};
