import { initializeApp, type FirebaseApp } from "firebase/app";
import { initializeFirestore, type Firestore } from "firebase/firestore";
import { getAuth, type Auth } from "firebase/auth";

const firebaseConfig = {
  apiKey: "AIzaSyCqkKW3i6NiycVU81n_hwe1elVcIMvnJ40",
  authDomain: "overstock-a8b24.firebaseapp.com",
  projectId: "overstock-a8b24",
  storageBucket: "overstock-a8b24.firebasestorage.app",
  messagingSenderId: "172871080954",
  appId: "1:172871080954:web:760116c07ff3a054ce2243",
  measurementId: "G-3D54SVN0QZ",
};

let _db: Firestore | null = null;
let _auth: Auth | null = null;
let _isLive = false;

try {
  const app: FirebaseApp = initializeApp(firebaseConfig);
  console.log("Firebase Project :", app.options.projectId);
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
