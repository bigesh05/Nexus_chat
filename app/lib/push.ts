import { doc, updateDoc } from "firebase/firestore";
import { getToken } from "firebase/messaging";
import { db, getMessagingIfSupported } from "./firebase";

// Public Web Push key from Firebase console > Project settings > Cloud Messaging.
const VAPID_KEY = "BEPURQ5xBmuTSDkjWSaPX7M9O0-A0PHzksQHnjQLPAL4DOmVtcxYTQqEQcU8EN6XAhFiBz3sr8mJjITiNkaaOJk";

/**
 * Asks for notification permission and saves this browser's push token on the
 * user's profile, so the sendChatPush Cloud Function can reach them.
 * Does nothing in browsers without push support.
 */
export const registerPushToken = async (userId: string) => {
  if (typeof window === "undefined" || typeof Notification === "undefined") return;

  try {
    const messaging = await getMessagingIfSupported();
    if (!messaging) return;

    const permission = await Notification.requestPermission();
    if (permission !== "granted") return;

    const registration = await navigator.serviceWorker.register("/firebase-messaging-sw.js");
    const token = await getToken(messaging, {
      vapidKey: VAPID_KEY,
      serviceWorkerRegistration: registration,
    });

    if (token) {
      await updateDoc(doc(db, "users", userId), { fcmToken: token });
    }
  } catch (error) {
    console.warn("Push notification setup failed:", error);
  }
};
