// app/lib/firebase.ts
import { initializeApp, getApps, getApp } from "firebase/app";
import { getAuth, type Auth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { getMessaging } from "firebase/messaging";

// Firebase configuration (client-safe)
const firebaseConfig = {
  apiKey: "AIzaSyDqKpStjhXnUndG-R4ujZirJbp_F5UhofE",
  authDomain: "dologaming-4278e.firebaseapp.com",
  projectId: "dologaming-4278e",
  storageBucket: "dologaming-4278e.appspot.com",
  messagingSenderId: "954624715874",
  appId: "1:954624715874:web:cea8569c8d10990b9ef53b",
};

// Initialize Firebase only once
const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

// Firestore can be safely exported
export const db = getFirestore(app);

// Auth MUST be initialized only on the client
export const getFirebaseAuth = (): Auth | null => {
  if (typeof window === "undefined") return null;
  return getAuth(app);
};

export const messaging =
  typeof window !== "undefined" ? getMessaging() : null;