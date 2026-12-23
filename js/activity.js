// Activity feed: every new photo, film or calendar event also writes a tiny record to
// activity/<same id> ({type, by, t, text?, day?}). It powers three things:
//   1. "N yeni" badges on sections, counted from what this device last looked at,
//   2. a small in-page pop-up when a friend adds something while the site is open,
//   3. the push notifications (a Cloud Function watches activity/ and sends them).
import { ref, onValue, query, limitToLast, serverTimestamp, update }
  from "https://www.gstatic.com/firebasejs/13.5.1/firebase-database.js";
import { db, el, toast, state } from "./core.js?v=33";

// type → panel key, mobile tab, label used in the in-page pop-up
const TYPES = {
  food:  { panel: "food",     tab: "home",  msg: by => `${by} yeni bir yemek fotoğrafı paylaştı 🍽️` },
  drink: { panel: "drink",    tab: "home",  msg: by => `${by} yeni bir içecek fotoğrafı paylaştı 🍹` },
  film:  { panel: "films",    tab: "films", msg: (by, a) => `${by} listeye film ekledi: ${a.text || "yeni film"} 🎬` },
  event: { panel: "calendar", tab: "cal",   msg: (by, a) => `${by} takvime ekledi: ${a.text || "yeni etkinlik"} 📅` },
};
const SEEN_DELAY = 3500;      // a section counts as "seen" after it has been on screen this long

let items = [];               // recent activity, newest last
let startedAt = Date.now();   // pop-ups only for things that arrive after the page opened
const seen = {};              // type → timestamp this device last looked at that section

function loadSeen() {
  for (const t of Object.keys(TYPES)) {
    let v = null;
    try { v = Number(localStorage.getItem("seen:" + t)); } catch {}
    // First visit on this device: start counting from now instead of flagging everything as new.
    if (!v) { v = Date.now(); try { localStorage.setItem("seen:" + t, String(v)); } catch {} }
    seen[t] = v;
  }
}
export const seenAt = type => seen[type] || 0;

/* ── writing ─────────────────────────────────────────────────────── */
// Add the activity record to a multi-path update, so content + activity are saved together.
export function addActivity(changes, type, id, extra = {}) {
  const me = state.me; if (!me) return changes;
  const a = { type, by: me.name, t: serverTimestamp() };
  if (extra.text) a.text = String(extra.text).slice(0, 160);
  if (extra.day) a.day = extra.day;
  changes[`activity/${id}`] = a;
  return changes;
}
export function dropActivity(changes, id) { changes[`activity/${id}`] = null; return changes; }

// Save content + activity together. If the database refuses the activity part (e.g. rules not
// published yet), save the content alone so posting never breaks because of notifications.
export async function commit(changes) {
  try { await update(ref(db), changes); }
  catch (e) {
    // extras (activity record, comments, AI answer) are optional: save the main content without them
    const keys = Object.keys(changes).filter(k => /^(activity|comments|likes|ai_food|ai_recipe)\//.test(k));
    if (!keys.length || !/permission/i.test(`${e?.code || ""} ${e?.message || ""}`)) throw e;
    const rest = { ...changes }; keys.forEach(k => delete rest[k]);
    await update(ref(db), rest);
  }
}

/* ── badges ──────────────────────────────────────────────────────── */
const panelEl = key => document.querySelector(`details.panel[data-panel="${key}"]`);
const isOnScreen = d => d && d.open && d.getClientRects().length > 0 && document.visibilityState === "visible";

function counts() {
  const me = state.me?.name, c = {};
  for (const a of items) {
    if (!TYPES[a.type] || a.by === me || typeof a.t !== "number") continue;
    if (a.t > seenAt(a.type)) c[a.type] = (c[a.type] || 0) + 1;
  }
  return c;
}
function renderBadges() {
  const c = counts(), tabs = {};
  for (const [type, cfg] of Object.entries(TYPES)) {
    const d = panelEl(cfg.panel); if (!d) continue;
    const sum = d.querySelector(":scope > summary");
    let pill = sum.querySelector(".new-pill");
    const n = c[type] || 0;
    if (n) {
      if (!pill) { pill = el("span", "new-pill"); sum.querySelector(".p-title").after(pill); }
      pill.textContent = `${n > 9 ? "9+" : n} yeni`;
      tabs[cfg.tab] = true;
    } else pill?.remove();
  }
  document.querySelectorAll(".tab[data-tab]").forEach(t => t.classList.toggle("has-new", !!tabs[t.dataset.tab]));
}

const timers = {};
function markSeenIfVisible() {
  for (const [type, cfg] of Object.entries(TYPES)) {
    if (!counts()[type] || timers[type]) continue;
    if (!isOnScreen(panelEl(cfg.panel))) continue;
    timers[type] = setTimeout(() => {
      timers[type] = null;
      if (!isOnScreen(panelEl(cfg.panel))) return;
      seen[type] = Date.now();
      try { localStorage.setItem("seen:" + type, String(seen[type])); } catch {}
      renderBadges();
    }, SEEN_DELAY);
  }
}

export function initActivity(onChange) {
  loadSeen(); startedAt = Date.now();
  onValue(query(ref(db, "activity"), limitToLast(60)), snap => {
    const d = snap.val() || {};
    const before = new Set(items.map(a => a.id));
    items = Object.entries(d).map(([id, a]) => ({ id, ...a })).filter(a => a && a.type);
    // pop-up for things friends add while this page is open
    const me = state.me?.name;
    items.filter(a => !before.has(a.id) && a.by !== me && TYPES[a.type] && typeof a.t === "number" && a.t > startedAt)
      .slice(-2).forEach(a => toast(TYPES[a.type].msg(a.by, a), "inf", 5000));
    renderBadges(); markSeenIfVisible(); onChange?.();
  }, () => {});
  document.querySelectorAll("details.panel[data-panel]").forEach(d => d.addEventListener("toggle", markSeenIfVisible));
  document.querySelectorAll(".tab").forEach(t => t.addEventListener("click", () => setTimeout(markSeenIfVisible, 50)));
  document.addEventListener("visibilitychange", markSeenIfVisible);
  window.addEventListener("scroll", () => markSeenIfVisible(), { passive: true });
}

// Is this item newer than the last time this device looked at its section?
export const isNew = (type, item) =>
  !!item && typeof item.timestamp === "number" && item.timestamp > seenAt(type) && item.uploader !== state.me?.name;
