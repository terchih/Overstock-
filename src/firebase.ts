import { initializeApp, type FirebaseApp } from "firebase/app";
import { initializeFirestore, type Firestore } from "firebase/firestore";
import { getAuth, type Auth } from "firebase/auth";

// La config est injectée par Vite selon le mode :
//   vite --mode dev  → .env.dev  → projet overstock-dev-mrp
//   vite build --mode prod → .env.prod → projet overstock-a8b24
// Ce sont des identifiants CLIENT publics (jamais des secrets).
const env = import.meta.env;

const REQUIRED = [
  "VITE_FIREBASE_API_KEY",
  "VITE_FIREBASE_AUTH_DOMAIN",
  "VITE_FIREBASE_PROJECT_ID",
  "VITE_FIREBASE_SENDER_ID",
  "VITE_FIREBASE_APP_ID",
] as const;

const missing = REQUIRED.filter(k => !env[k]);
if (missing.length > 0) {
  // Échec BRUYANT : mieux vaut un écran cassé qu'un build silencieusement
  // branché sur le mauvais environnement.
  console.error(
    `[Firebase] Configuration manquante : ${missing.join(', ')}. ` +
    `Vérifie que le fichier .env.${env.MODE} est présent et renseigné.`
  );
}

const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: env.VITE_FIREBASE_SENDER_ID,
  appId: env.VITE_FIREBASE_APP_ID,
  measurementId: env.VITE_FIREBASE_MEASUREMENT_ID,
};

let _db: Firestore | null = null;
let _auth: Auth | null = null;
let _isLive = false;

try {
  if (missing.length > 0) throw new Error(`config incomplète : ${missing.join(', ')}`);
  const app: FirebaseApp = initializeApp(firebaseConfig);
  console.log("Environnement :", env.MODE, "| Firebase Project :", app.options.projectId);
  _db = initializeFirestore(app, { ignoreUndefinedProperties: true });
  _auth = getAuth(app);
  _isLive = true;
} catch (err) {
  console.error("Firebase error :", err);
  _isLive = false;
}

export const db = _db;
export const auth = _auth;
export const isFirebaseLive = _isLive;
