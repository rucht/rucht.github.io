// Service worker for push notifications. It runs in the background, so friends get a
// notification even when the site is closed.
// We handle the push ourselves (instead of Firebase's ready-made handler) so a notification is
// ALWAYS shown, also while the site is open on screen; Firebase's handler would hand it to the
// open page silently. iPhones also require every push to show a notification.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));

self.addEventListener("push", event => {
  let p = {};
  try { p = event.data ? event.data.json() : {}; }
  catch { p = { notification: { body: event.data ? event.data.text() : "" } }; }
  const n = p.notification || {};
  const link = (p.fcmOptions && p.fcmOptions.link) || (p.fcm_options && p.fcm_options.link) ||
               (n.data && n.data.link) || n.click_action || "./";
  const options = {
    body: n.body || "Yeni bir şey eklendi",
    icon: n.icon || "icon-192.png",
    badge: n.badge || "icon-192.png",
    data: { link },
  };
  if (n.tag) { options.tag = n.tag; options.renotify = n.renotify === true || n.renotify === "true"; }
  event.waitUntil(self.registration.showNotification(n.title || "Fortunately", options));
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const url = new URL((event.notification.data && event.notification.data.link) || "./", self.location.href).href;
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const w of wins) {
      if (w.url.startsWith(self.registration.scope)) {
        try { await w.navigate(url); } catch {}
        return w.focus();
      }
    }
    return self.clients.openWindow(url);
  })());
});
