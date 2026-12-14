import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js";
import { getDatabase } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-database.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";
import { FIREBASE_CONFIG, USERS } from "./config.js?v=16";

// Shared Firebase handles + small DOM helpers used by every module.
const app = initializeApp(FIREBASE_CONFIG);
const db = getDatabase(app);
const auth = getAuth(app);

/* ── HELPERS ─────────────────────────────────────────────────────── */
const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const PLACEHOLDER = "https://placehold.co/80x120/333/fff?text=Film";

// Only http(s) links are ever put into href/src, so a stored "javascript:" link can't run code.
function safeUrl(u) {
  try { const x = new URL(u); return x.protocol === "https:" || x.protocol === "http:" ? x.href : null; } catch { return null; }
}
function safeImg(u) {
  if (typeof u !== "string") return null;
  if (u.startsWith("data:image/")) return u;
  return safeUrl(u);
}
function userInfo(name) { return USERS.find(u => u.name === name) || { name, color: "#888" }; }
function badge(name, cls) {
  const u = userInfo(name), b = el("span", cls, name);
  b.style.background = u.color;
  b.style.color = u.light ? "#000" : "#fff";
  b.style.textShadow = u.light ? "none" : "0 1px 2px rgba(0,0,0,.6)";
  return b;
}

function toast(msg, type = "inf", dur = 3200) {
  const d = el("div", `toast ${type}`, msg);
  $("toast-wrap").appendChild(d);
  setTimeout(() => { d.style.transition = "opacity .35s"; d.style.opacity = "0"; setTimeout(() => d.remove(), 380); }, dur);
}

function confirm2(msg, yesLabel = "Sil") {
  return new Promise(res => {
    const m = $("confirm-modal"), yes = $("conf-yes"), no = $("conf-no");
    $("conf-msg").textContent = msg; yes.textContent = yesLabel; m.classList.add("on");
    const done = v => { m.classList.remove("on"); yes.removeEventListener("click", onY); no.removeEventListener("click", onN); res(v); };
    const onY = () => done(true), onN = () => done(false);
    yes.addEventListener("click", onY); no.addEventListener("click", onN);
  });
}

function resizeToDataUrl(file, maxW = 900, quality = .75) {
  return new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onload = ev => {
      const img = new Image();
      img.onload = () => {
        const cv = document.createElement("canvas"); let w = img.width, h = img.height;
        if (w > maxW) { h = Math.round(h * (maxW / w)); w = maxW; }
        cv.width = w; cv.height = h; cv.getContext("2d").drawImage(img, 0, 0, w, h);
        res(cv.toDataURL("image/jpeg", quality));
      };
      img.onerror = rej; img.src = ev.target.result;
    };
    fr.onerror = rej; fr.readAsDataURL(file);
  });
}

async function fetchWithTimeout(url, ms = 6000) {
  const ctrl = new AbortController(), tid = setTimeout(() => ctrl.abort(), ms);
  try { return await fetch(url, { signal: ctrl.signal }); } finally { clearTimeout(tid); }
}

const errMsg = e => (e?.code === "PERMISSION_DENIED" || /permission/i.test(e?.message || "")) ? "Yetkin yok" : (e?.message || "Bilinmeyen hata");

// Logged-in member ({ uid, name, color, light }), set after login.
const state = { me: null };
const canDelete = item => state.me && (!item.uploader || item.uploader === state.me.name);

// Date helpers. The quiz day and "today" are counted in Turkey time (UTC+3, no DST),
// so everyone around the world shares the same question.
const pad2 = n => String(n).padStart(2, "0");
const dayKey = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
function trDayKey(ts = Date.now()) { const d = new Date(ts + 3 * 3600e3); return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`; }
function timeAgo(ts) {
  const s = Math.max(0, (Date.now() - ts) / 1000);
  if (s < 90) return "az önce";
  const m = s / 60; if (m < 60) return `${Math.round(m)} dk önce`;
  const h = m / 60; if (h < 24) return `${Math.round(h)} saat önce`;
  const d = h / 24; if (d < 30) return `${Math.round(d)} gün önce`;
  const mo = d / 30; if (mo < 12) return `${Math.round(mo)} ay önce`;
  return `${Math.round(mo / 12)} yıl önce`;
}

export { app, db, auth, $, el, PLACEHOLDER, safeUrl, safeImg, userInfo, badge, toast, confirm2, resizeToDataUrl,
  fetchWithTimeout, errMsg, state, canDelete, pad2, dayKey, trDayKey, timeAgo, USERS };
