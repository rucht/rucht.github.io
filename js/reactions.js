// Emoji reactions on songs, films and photos: likes/<item id or song day>/<name> = emoji (true = ❤️, from the
// first version). One per person and item. Every kind of content has its own set of emojis and its own question.
// Photos also carry an older nameless counter ("reactions"), which is shown together with the new ones.
import { ref, get, onValue, set, remove } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-database.js";
import { db, el, toast, errMsg, state } from "./core.js?v=34";

const KINDS = {
  song:  { ask: "Bu şarkı sana ne yaptı?",  set: ["❤️", "🔥", "💃", "🎧", "🎶", "😭", "😴"], face: "🎶" },
  food:  { ask: "Nasıl görünüyor?",         set: ["❤️", "😋", "🤤", "👨‍🍳", "🌶️", "🍽️", "🤢"], face: "😋" },
  drink: { ask: "Bir yudum alır mıydın?",   set: ["❤️", "🍹", "🍻", "🥂", "☕", "🧊", "🥴"], face: "🍹" },
  film:  { ask: "Sence nasıl?",             set: ["❤️", "🍿", "🤯", "😂", "😭", "😱", "🥱"], face: "🍿" },
};
let data = null, emojis = false;                 // emojis = the database rules accept emojis (else only ❤️)
const listeners = [];
const me = () => state.me?.name;
export const reactionsReady = () => data !== null;
export const onReactions = fn => listeners.push(fn);
const tell = () => listeners.forEach(f => f());

export function initReactions() {
  onValue(ref(db, "likes"), s => { data = s.val() || {}; tell(); if (pop) fillPop(); }, () => {});
  get(ref(db, "likes_emoji")).then(() => { emojis = true; tell(); }, () => {});
}

/* ── reading ─────────────────────────────────────────────────────── */
const mark = v => typeof v === "string" ? v : "❤️";
const mineOf = id => data?.[id]?.[me()] === undefined ? null : mark(data[id][me()]);
// [[emoji, [names], nameless count], …], the most used first
function groups(id, kind, old) {
  const g = {};
  Object.entries(data?.[id] || {}).sort(([a], [b]) => a.localeCompare(b, "tr")).forEach(([n, v]) => { (g[mark(v)] ||= [[], 0])[0].push(n); });
  if (old?.count > 0) (g[KINDS[kind].face] ||= [[], 0])[1] = old.count;
  return Object.entries(g).map(([e, [names, extra]]) => [e, names, extra]).sort((a, b) => b[1].length + b[2] - a[1].length - a[2]);
}
const total = g => g.reduce((s, [, n, x]) => s + n.length + x, 0);
function whoLine(g) {
  const p = el("p", "rx-who");
  g.forEach(([e, names, extra]) => p.appendChild(el("span", null, `${e} ${[names.join(", "), extra && `${extra} kişi`].filter(Boolean).join(" + ")}`)));
  p.hidden = !g.length;
  return p;
}

/* ── writing ─────────────────────────────────────────────────────── */
async function choose(it, emoji, from) {
  if (!me()) return;
  const r = ref(db, `likes/${it.id}/${me()}`), off = mineOf(it.id) === emoji;
  if (!off) burst(emoji, from);
  try {
    await (off ? remove(r) : set(r, emoji === "❤️" ? true : emoji));
    if (it.old?.mine) { await it.old.toggle(); tell(); }   // this device's old nameless like becomes the new, named one
  } catch (e) { toast("Gönderilemedi: " + errMsg(e), "err"); }
}
// The chosen emoji floats up from where it was tapped
function burst(emoji, from) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const b = from.getBoundingClientRect(), box = el("div", "rx-burst");
  box.setAttribute("aria-hidden", "true"); box.style.left = b.left + b.width / 2 + "px"; box.style.top = b.top + b.height / 2 + "px";
  for (let i = 0; i < 7; i++) {
    const s = el("span", null, emoji);
    s.style.setProperty("--x", (i - 3) * 16 + Math.random() * 12 - 6 + "px"); s.style.setProperty("--y", -70 - Math.random() * 70 + "px");
    s.style.setProperty("--r", Math.random() * 60 - 30 + "deg"); s.style.animationDelay = Math.random() * .12 + "s";
    box.appendChild(s);
  }
  document.body.appendChild(box); setTimeout(() => box.remove(), 1300);
}
function emojiButtons(it, after) {
  const g = Object.fromEntries(groups(it.id, it.kind, it.old).map(x => [x[0], x[1].length + x[2]])), mine = mineOf(it.id);
  return KINDS[it.kind].set.map(e => {
    const b = el("button", "rx-e" + (mine === e ? " on" : "")); b.type = "button";
    b.append(el("span", null, e)); if (g[e]) b.append(el("i", null, String(g[e])));
    b.setAttribute("aria-pressed", String(mine === e)); b.setAttribute("aria-label", `${e} ${mine === e ? "geri al" : "bırak"}`);
    b.addEventListener("click", ev => { ev.stopPropagation(); choose(it, e, b); after?.(); });
    return b;
  });
}

/* ── the button on a card, and the bubble it opens ───────────────── */
// old = { count, mine, toggle } for the photos' older nameless counter
export function reactButton(id, kind, title, old = null) {
  const g = groups(id, kind, old), n = total(g), mine = mineOf(id) || (old?.mine ? KINDS[kind].face : null);
  const b = el("button", "rx-btn" + (mine ? " on" : "") + (n ? "" : " none")); b.type = "button";
  b.dataset.rx = id;
  if (n) b.append(el("span", "rx-stack", g.slice(0, 3).map(x => x[0]).join("")), el("span", "rx-n", String(n)));
  else b.append(el("span", "rx-face", KINDS[kind].face), el("span", "rx-plus", "+"));
  b.setAttribute("aria-label", `${title}: emoji bırak (${n})`); b.setAttribute("aria-haspopup", "true");
  b.addEventListener("click", async e => {
    e.stopPropagation();
    const it = { id, kind, old };
    if (emojis) return openPop(it, b);
    if (!old) return choose(it, "❤️", b);
    try { await old.toggle(); } catch (err) { toast(errMsg(err), "err"); }
  });
  return b;
}
let pop = null;
function openPop(it, btn) {
  closePop();
  const box = el("div", "rx-pop"); box.setAttribute("role", "dialog"); box.setAttribute("aria-label", KINDS[it.kind].ask);
  document.body.appendChild(box); pop = { box, it, at: btn.getBoundingClientRect() }; fillPop();
  box.querySelector("button")?.focus({ preventScroll: true });
}
function fillPop() {
  const { box, it, at } = pop, row = el("div", "rx-row");
  row.append(...emojiButtons(it, closePop));
  box.replaceChildren(el("p", "rx-ask", KINDS[it.kind].ask), row, whoLine(groups(it.id, it.kind, it.old)));
  const w = box.offsetWidth, h = box.offsetHeight, up = at.top - h - 8 > 60;
  const left = Math.max(8, Math.min(at.left + at.width / 2 - w / 2, document.documentElement.clientWidth - w - 8));
  box.style.left = left + "px"; box.style.top = (up ? at.top - h - 8 : at.bottom + 8) + "px";
  box.style.transformOrigin = `${at.left + at.width / 2 - left}px ${up ? "100%" : "0"}`;
}
function closePop() { pop?.box.remove(); pop = null; }
// A tap outside only closes the bubble; it doesn't press what's underneath
document.addEventListener("click", e => { if (pop && !pop.box.contains(e.target)) { e.stopPropagation(); e.preventDefault(); closePop(); } }, true);
document.addEventListener("keydown", e => { if (e.key === "Escape") closePop(); });
addEventListener("scroll", closePop, { capture: true, passive: true }); addEventListener("resize", closePop);

/* ── the open view: all emojis with their counts and who chose them ─ */
export function reactBar(box, id, kind, old = null) {
  box.hidden = !emojis || !data; if (box.hidden) return;
  const row = el("div", "rx-row"); row.append(...emojiButtons({ id, kind, old }));
  box.replaceChildren(row, whoLine(groups(id, kind, old)));
}
