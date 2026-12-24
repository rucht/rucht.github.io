// Push notifications (Firebase Cloud Messaging). Each device that turns them on stores its
// token at push_tokens/<name>/<key>; the Cloud Function in /functions sends to every token
// except the poster's. iPhone/iPad only allow this when the site is opened from the Home Screen.
import { getMessaging, getToken, deleteToken, isSupported }
  from "https://www.gstatic.com/firebasejs/13.5.1/firebase-messaging.js";
import { ref, set, remove, push, serverTimestamp }
  from "https://www.gstatic.com/firebasejs/13.5.1/firebase-database.js";
import { app, db, $, toast, errMsg, state } from "./core.js?v=36";

const LS_KEY = "push:key", LS_TOKEN = "push:token", LS_NUDGE = "push:nudge-dismissed";
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const isStandalone = () => navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;
const lsGet = k => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} };

let supported = false, messaging = null;

async function hashKey(token) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return [...new Uint8Array(buf)].slice(0, 12).map(b => b.toString(16).padStart(2, "0")).join("");
}
function deviceLabel() {
  const ua = navigator.userAgent;
  const os = /iPhone|iPad/.test(ua) || isIOS ? "iOS" : /Android/.test(ua) ? "Android" : /Mac/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : "Diğer";
  const br = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Tarayıcı";
  return `${os} · ${br}`;
}
const enabled = () => supported && Notification.permission === "granted" && !!lsGet(LS_KEY);

// state of this device: "on" | "off" | "denied" | "ios-home" (needs Home Screen) | "unsupported"
function status() {
  if (isIOS && !isStandalone()) return "ios-home";
  if (!supported) return "unsupported";
  if (Notification.permission === "denied") return "denied";
  return enabled() ? "on" : "off";
}

async function registerToken() {
  const reg = await navigator.serviceWorker.register("./firebase-messaging-sw.js");
  await navigator.serviceWorker.ready;
  const token = await getToken(messaging, { serviceWorkerRegistration: reg });
  if (!token) throw new Error("token alınamadı");
  const key = await hashKey(token), me = state.me.name;
  const oldKey = lsGet(LS_KEY);
  if (lsGet(LS_TOKEN) !== token || oldKey !== key) {
    await set(ref(db, `push_tokens/${me}/${key}`), { token, t: Date.now(), device: deviceLabel() });
    if (oldKey && oldKey !== key) remove(ref(db, `push_tokens/${me}/${oldKey}`)).catch(() => {});
    lsSet(LS_KEY, key); lsSet(LS_TOKEN, token);
  }
}

async function turnOn() {
  const perm = await Notification.requestPermission();
  if (perm !== "granted") { render(); toast(perm === "denied" ? "Bildirim izni verilmedi" : "Bildirimler açılmadı", "wrn"); return false; }
  await registerToken();
  render(); toast("Bildirimler açık 🔔", "ok");
  return true;
}
async function turnOff() {
  const key = lsGet(LS_KEY), me = state.me?.name;
  try { await deleteToken(messaging); } catch {}
  if (key && me) await remove(ref(db, `push_tokens/${me}/${key}`)).catch(() => {});
  lsSet(LS_KEY, null); lsSet(LS_TOKEN, null);
  render(); toast("Bu cihazda bildirimler kapandı", "inf");
}
async function sendTest() {
  await set(push(ref(db, "activity")), { type: "test", by: state.me.name, t: serverTimestamp() });
  toast("Deneme bildirimi gönderildi, birkaç saniye içinde gelmeli", "inf", 5000);
}

/* ── UI ──────────────────────────────────────────────────────────── */
const TEXT = {
  on:  ["Bildirimler bu cihazda açık ✓", "Arkadaşların yemek, içecek, film ya da takvime etkinlik eklediğinde haber gelir. Kendi eklediklerin için bildirim gelmez."],
  off: ["Yeni içerikten haberdar ol", "Arkadaşların yemek, içecek, film ya da takvime etkinlik eklediğinde bu cihaza bildirim gelsin."],
  denied: ["Bildirim izni kapalı", "Bu tarayıcıda site için bildirim izni engellenmiş. Tarayıcı ayarlarından rucht.github.io için bildirimlere izin verip sayfayı yenile."],
  unsupported: ["Bu tarayıcı desteklemiyor", "Bu tarayıcı web bildirimlerini desteklemiyor. Chrome, Edge, Firefox ya da Safari'nin güncel sürümünü dene."],
  "ios-home": ["iPhone'da bildirim için bir adım", ""],
};
function render() {
  const s = status(), btn = $("push-btn");
  btn.textContent = s === "on" ? "🔔" : "🔕";
  btn.title = s === "on" ? "Bildirimler açık" : "Bildirimleri aç";
  btn.classList.toggle("off", s !== "on");
  $("push-title").textContent = TEXT[s][0];
  $("push-text").textContent = TEXT[s][1];
  $("push-ios").hidden = s !== "ios-home";
  $("push-on").hidden = s !== "off";
  $("push-off").hidden = s !== "on";
  $("push-test").hidden = s !== "on";
  const nudge = $("push-nudge");
  nudge.hidden = !(s === "off" || s === "ios-home") || !!lsGet(LS_NUDGE);
}
function busy(btn, fn) {
  return async () => {
    btn.disabled = true;
    try { await fn(); } catch (e) { toast("Bildirim hatası: " + errMsg(e), "err"); console.error(e); }
    finally { btn.disabled = false; }
  };
}

export async function initPush() {
  try { supported = "serviceWorker" in navigator && "Notification" in window && await isSupported(); } catch { supported = false; }
  if (supported) messaging = getMessaging(app);
  const modal = $("push-modal");
  const open = () => { render(); modal.classList.add("on"); };
  $("push-btn").hidden = false;
  $("push-btn").addEventListener("click", open);
  $("push-close").addEventListener("click", () => modal.classList.remove("on"));
  $("push-on").addEventListener("click", busy($("push-on"), async () => { if (await turnOn()) setTimeout(() => modal.classList.remove("on"), 900); }));
  $("push-off").addEventListener("click", busy($("push-off"), turnOff));
  $("push-test").addEventListener("click", busy($("push-test"), sendTest));
  $("push-nudge-open").addEventListener("click", () => { status() === "off" ? busy($("push-nudge-open"), turnOn)() : open(); });
  $("push-nudge-close").addEventListener("click", () => { lsSet(LS_NUDGE, "1"); render(); });
  render();
  // Tokens can change over time; refresh quietly on each visit when notifications are on.
  if (enabled()) registerToken().catch(e => console.warn("push token refresh failed", e));
}
