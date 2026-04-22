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

messaging.onBackgroundMessage((payload) => {
  self.registration.showNotification(payload.notification.title, {
    body: payload.notification.body,
  });
});