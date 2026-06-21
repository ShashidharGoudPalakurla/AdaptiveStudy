import { initializeApp, getApp, getApps } from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js';
import {
  getAuth,
  GoogleAuthProvider,
  setPersistence,
  browserLocalPersistence,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail
} from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js';

const firebaseConfig = window.__ADAPTIVE_STUDY_FIREBASE_CONFIG__ ?? {
  apiKey: 'REPLACE_ME',
  authDomain: 'REPLACE_ME.firebaseapp.com',
  projectId: 'REPLACE_ME',
  appId: 'REPLACE_ME',
  storageBucket: 'REPLACE_ME.appspot.com',
  messagingSenderId: 'REPLACE_ME'
};

function hasValidConfig(config) {
  const values = [config.apiKey, config.authDomain, config.projectId, config.appId];
  return values.every((value) => typeof value === 'string' && value.trim() && !value.includes('REPLACE_ME'));
}

export const firebaseConfigured = hasValidConfig(firebaseConfig);
export const firebaseApp = firebaseConfigured ? (getApps().length ? getApp() : initializeApp(firebaseConfig)) : null;
export const firebaseAuth = firebaseApp ? getAuth(firebaseApp) : null;
export const googleProvider = firebaseApp ? new GoogleAuthProvider() : null;

if (googleProvider) {
  googleProvider.setCustomParameters({ prompt: 'select_account' });
}

if (firebaseAuth) {
  setPersistence(firebaseAuth, browserLocalPersistence).catch((error) => {
    console.warn('Firebase persistence could not be set:', error);
  });
}

export function getFirebaseSetupMessage() {
  return firebaseConfigured
    ? 'Firebase is ready.'
    : 'Firebase config is missing. Replace the placeholder values in login-page/firebase.js.';
}

export async function signInWithGoogle() {
  if (!firebaseAuth || !googleProvider) {
    throw new Error('Firebase is not configured yet.');
  }
  return signInWithPopup(firebaseAuth, googleProvider);
}

export async function signInWithEmail(email, password) {
  if (!firebaseAuth) {
    throw new Error('Firebase is not configured yet.');
  }
  return signInWithEmailAndPassword(firebaseAuth, email, password);
}

export async function signUpWithEmail(email, password) {
  if (!firebaseAuth) {
    throw new Error('Firebase is not configured yet.');
  }
  return createUserWithEmailAndPassword(firebaseAuth, email, password);
}

export async function sendResetEmail(email) {
  if (!firebaseAuth) {
    throw new Error('Firebase is not configured yet.');
  }
  return sendPasswordResetEmail(firebaseAuth, email);
}
