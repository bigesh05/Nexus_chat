// app/lib/firebase.ts
import { initializeApp, getApps, getApp } from "firebase/app";
import { connectAuthEmulator, getAuth, type Auth } from "firebase/auth";
import { connectFirestoreEmulator, getFirestore } from "firebase/firestore";
import { connectStorageEmulator, getStorage } from "firebase/storage";
import { getMessaging, isSupported, type Messaging } from "firebase/messaging";

// Firebase configuration (client-safe)
const firebaseConfig = {
  apiKey: "AIzaSyDqKpStjhXnUndG-R4ujZirJbp_F5UhofE",
  authDomain: "dologaming-4278e.firebaseapp.com",
  projectId: "dologaming-4278e",
  storageBucket: "dologaming-4278e.firebasestorage.app",
  messagingSenderId: "954624715874",
  appId: "1:954624715874:web:cea8569c8d10990b9ef53b",
};

// Initialize Firebase only once
const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

// Firestore can be safely exported
export const db = getFirestore(app);

// Local testing only: NEXT_PUBLIC_USE_FIREBASE_EMULATORS=1 points the app at the
// Firebase emulators (npx firebase-tools emulators:start), never at live data.
const useEmulators = process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS === "1";
let emulatorsConnected = false;

const connectEmulatorsOnce = (auth: Auth) => {
  if (!useEmulators || emulatorsConnected) return;
  emulatorsConnected = true;
  connectFirestoreEmulator(db, "127.0.0.1", 8080);
  connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
  connectStorageEmulator(getStorage(app), "127.0.0.1", 9199);
};

// Auth MUST be initialized only on the client
export const getFirebaseAuth = (): Auth | null => {
  if (typeof window === "undefined") return null;
  const auth = getAuth(app);
  connectEmulatorsOnce(auth);
  return auth;
};

// Push messaging is not available in every browser (for example some Safari
// versions and in-app browsers). Check support first so the app never crashes.
let messagingPromise: Promise<Messaging | null> | null = null;

export const getMessagingIfSupported = (): Promise<Messaging | null> => {
  if (typeof window === "undefined") return Promise.resolve(null);

  messagingPromise ??= isSupported()
    .then((supported) => (supported ? getMessaging(app) : null))
    .catch(() => null);

  return messagingPromise;
};
