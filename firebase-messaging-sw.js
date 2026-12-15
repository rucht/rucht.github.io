// Service worker for push notifications. It runs in the background, so friends get a
// notification even when the site is closed. Firebase shows the notification itself;
// tapping it opens (or focuses) the site at the right section.
importScripts("https://www.gstatic.com/firebasejs/11.6.0/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/11.6.0/firebase-messaging-compat.js");

firebase.initializeApp({
  apiKey: "AIzaSyBIuecLaaz-fgDHL4d6ZjavZOzMbHam2lY",
  authDomain: "unfortunately-8bbc7.firebaseapp.com",
  databaseURL: "https://unfortunately-8bbc7-default-rtdb.europe-west1.firebasedatabase.app",
  projectId: "unfortunately-8bbc7",
  storageBucket: "unfortunately-8bbc7.firebasestorage.app",
  messagingSenderId: "309007298935",
  appId: "1:309007298935:web:ab95b3909c5553def83172",
});
firebase.messaging();

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
