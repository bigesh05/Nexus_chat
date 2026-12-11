importScripts("https://www.gstatic.com/firebasejs/10.7.0/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/10.7.0/firebase-messaging-compat.js");

firebase.initializeApp({
  apiKey: "AIzaSyDqKpStjhXnUndG-R4ujZirJbp_F5UhofE",
  authDomain: "dologaming-4278e.firebaseapp.com",
  projectId: "dologaming-4278e",
  messagingSenderId: "954624715874",
  appId: "1:954624715874:web:cea8569c8d10990b9ef53b",
});

const messaging = firebase.messaging();

// Messages that include a "notification" block are shown by Firebase itself.
// Only data-only messages need to be shown here, otherwise they would appear twice.
messaging.onBackgroundMessage((payload) => {
  if (payload.notification) return;

  const data = payload.data || {};
  self.registration.showNotification(data.title || "New message", {
    body: data.body || "",
    icon: "/icon.svg",
    data: { link: data.link || "/" },
  });
});

self.addEventListener("notificationclick", (event) => {
  const link = (event.notification.data && event.notification.data.link) || "/";
  event.notification.close();
  event.waitUntil(clients.openWindow(link));
});
