// The one service worker for Nexus Chat (scope "/"):
// 1. Push notifications through Firebase Cloud Messaging.
// 2. The installable app: a cached offline page and app icons.
// Bump CACHE_VERSION when offline.html or the icons change.

// If the Firebase scripts can't load (offline on first install, blocked network),
// the app part below must still work, so push setup is guarded.
let messaging = null;
try {
  importScripts("https://www.gstatic.com/firebasejs/10.7.0/firebase-app-compat.js");
  importScripts("https://www.gstatic.com/firebasejs/10.7.0/firebase-messaging-compat.js");

  firebase.initializeApp({
    apiKey: "AIzaSyDqKpStjhXnUndG-R4ujZirJbp_F5UhofE",
    authDomain: "dologaming-4278e.firebaseapp.com",
    projectId: "dologaming-4278e",
    messagingSenderId: "954624715874",
    appId: "1:954624715874:web:cea8569c8d10990b9ef53b",
  });

  messaging = firebase.messaging();
} catch (error) {
  console.warn("Firebase messaging unavailable in service worker:", error);
}

// Messages that include a "notification" block are shown by Firebase itself.
// Only data-only messages need to be shown here, otherwise they would appear twice.
if (messaging) {
  messaging.onBackgroundMessage((payload) => {
    if (payload.notification) return;

    const data = payload.data || {};
    self.registration.showNotification(data.title || "New message", {
      body: data.body || "",
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      data: { link: data.link || "/" },
    });
  });
}

// Open the chat: reuse an open Nexus Chat window when there is one.
self.addEventListener("notificationclick", (event) => {
  const link = (event.notification.data && event.notification.data.link) || "/";
  event.notification.close();
  event.waitUntil((async () => {
    const target = new URL(link, self.location.origin);
    const windows = await clients.matchAll({ type: "window", includeUncontrolled: true });
    const sameOrigin = windows.find((client) => new URL(client.url).origin === target.origin);
    if (sameOrigin) {
      await sameOrigin.focus();
      if (new URL(sameOrigin.url).pathname !== target.pathname && "navigate" in sameOrigin) {
        await sameOrigin.navigate(target.href).catch(() => undefined);
      }
      return;
    }
    await clients.openWindow(target.href);
  })());
});

// ---------- installable app ----------

const CACHE_VERSION = "nexus-v1";
const OFFLINE_URL = "/offline.html";
const PRECACHE = [OFFLINE_URL, "/icons/icon-192.png", "/icons/icon-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith("nexus-") && key !== CACHE_VERSION).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

// Pages always come from the network (chat must be live); the offline page is
// only a fallback when there is no connection. Only the app icons are served from
// the cache; nothing else is intercepted.
self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  // The offline page's own icon, served from the cache.
  const url = new URL(request.url);
  if (url.origin === self.location.origin && PRECACHE.includes(url.pathname) && url.pathname !== OFFLINE_URL) {
    event.respondWith(caches.match(request).then((cached) => cached || fetch(request)));
    return;
  }

  if (request.mode !== "navigate") return;

  event.respondWith((async () => {
    try {
      return await fetch(request);
    } catch {
      const cache = await caches.open(CACHE_VERSION);
      return (await cache.match(OFFLINE_URL)) || Response.error();
    }
  })());
});
