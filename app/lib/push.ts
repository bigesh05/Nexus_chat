import { deleteField, doc, getDoc, updateDoc } from "firebase/firestore";
import { deleteToken, getToken } from "firebase/messaging";
import { db, getMessagingIfSupported } from "./firebase";
import { isPushOptedOut, setPushOptedOut } from "./preferences";

// Public Web Push key from Firebase console > Project settings > Cloud Messaging.
const VAPID_KEY = "BEPURQ5xBmuTSDkjWSaPX7M9O0-A0PHzksQHnjQLPAL4DOmVtcxYTQqEQcU8EN6XAhFiBz3sr8mJjITiNkaaOJk";

// The one service worker for the whole app: push messages and the installable app.
export const SERVICE_WORKER_URL = "/firebase-messaging-sw.js";

export type PushState = "unsupported" | "blocked" | "off" | "on";

export const getPushState = async (): Promise<PushState> => {
  if (typeof window === "undefined" || typeof Notification === "undefined") return "unsupported";
  if (!(await getMessagingIfSupported())) return "unsupported";
  if (Notification.permission === "denied") return "blocked";
  if (Notification.permission !== "granted" || isPushOptedOut()) return "off";
  return "on";
};

/**
 * Saves this browser's push token on the user's profile, so the sendChatPush
 * Cloud Function can reach them. With prompt: false it only refreshes the token
 * when permission was already given (browsers want a tap before asking).
 * Does nothing in browsers without push support.
 */
export const registerPushToken = async (userId: string, { prompt = false }: { prompt?: boolean } = {}) => {
  if (typeof window === "undefined" || typeof Notification === "undefined") return false;
  if (!prompt && (isPushOptedOut() || Notification.permission !== "granted")) return false;

  try {
    const messaging = await getMessagingIfSupported();
    if (!messaging) return false;

    const permission = prompt ? await Notification.requestPermission() : Notification.permission;
    if (permission !== "granted") return false;

    const registration = await navigator.serviceWorker.register(SERVICE_WORKER_URL);
    const token = await getToken(messaging, {
      vapidKey: VAPID_KEY,
      serviceWorkerRegistration: registration,
    });

    if (!token) return false;
    await updateDoc(doc(db, "users", userId), { fcmToken: token });
    setPushOptedOut(false);
    return true;
  } catch (error) {
    console.warn("Push notification setup failed:", error);
    return false;
  }
};

// Stops push on this device. The profile holds one token (the last device that
// turned push on), so it is only cleared when it is this device's token.
export const disablePush = async (userId: string) => {
  setPushOptedOut(true);
  try {
    const messaging = await getMessagingIfSupported();
    if (!messaging || Notification.permission !== "granted") return;

    const registration = await navigator.serviceWorker.getRegistration(SERVICE_WORKER_URL);
    const myToken = registration
      ? await getToken(messaging, { vapidKey: VAPID_KEY, serviceWorkerRegistration: registration }).catch(() => null)
      : null;
    await deleteToken(messaging).catch(() => undefined);

    const profileRef = doc(db, "users", userId);
    const profile = await getDoc(profileRef);
    if (myToken && profile.get("fcmToken") === myToken) {
      await updateDoc(profileRef, { fcmToken: deleteField() });
    }
  } catch (error) {
    console.warn("Turning push off failed:", error);
  }
};
