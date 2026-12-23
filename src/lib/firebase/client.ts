import { getApp, getApps, initializeApp, type FirebaseApp } from "firebase/app";
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  browserSessionPersistence,
  getAuth,
  initializeAuth,
  type Auth,
} from "firebase/auth";
import { getFirestore, type Firestore } from "firebase/firestore";

const config = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

export function getFirebaseApp(): FirebaseApp {
  return getApps().length ? getApp() : initializeApp(config);
}

let auth: Auth | null = null;

/**
 * Login state lives in localStorage, not IndexedDB. The real session is the
 * httpOnly cookie, so this is only scratch space for the OAuth hand-off, and
 * IndexedDB can fail mid-sign-in ("The database connection is closing") when
 * the page is backgrounded behind the Google popup, notably in Safari/WebKit.
 */
export function getFirebaseAuth(): Auth {
  if (auth) return auth;
  const app = getFirebaseApp();
  try {
    auth = initializeAuth(app, {
      persistence: [browserLocalPersistence, browserSessionPersistence],
      popupRedirectResolver: browserPopupRedirectResolver,
    });
  } catch {
    // Already initialised (e.g. hot reload): reuse it.
    auth = getAuth(app);
  }
  return auth;
}

export function getDb(): Firestore {
  // Firestore sends requests signed out, and the rules refuse them, unless Auth
  // has been started on this page first.
  getFirebaseAuth();
  return getFirestore(getFirebaseApp());
}
