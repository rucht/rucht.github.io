// Comments (comments/<photo id, film id or song day>/<id>) and the AI card in the opened photo view: "Bu ne yemeği?"
// (ai_food/<photoId>) and "Tarifini ver" (ai_recipe/<photoId>), each asked once and saved for everyone.
// These nodes are small text, so they're read whole and kept live.
import { ref, onValue, push, set, remove, serverTimestamp }
  from "https://www.gstatic.com/firebasejs/13.5.1/firebase-database.js";
import { db, $, el, badge, toast, errMsg, state, timeAgo } from "./core.js?v=32";
import { likedText, onLikes } from "./likes.js?v=32";
import { identifyDish, dishRecipe, aiErrorText } from "./ai.js?v=32";

let comments = {}, aiInfo = {}, recipes = {}, current = null, thread = null, onCountsChange = null;
const aiBusy = new Set(), recipeBusy = new Set();

export const commentCount = id => Object.keys(comments[id] || {}).length;

// Quick emojis above the comment box, different for each kind of content
const EMOJIS = {
  song: ["🎶", "🔥", "💃", "🎧", "😭", "😴"],
  food: ["😋", "🤤", "👨‍🍳", "🌶️", "🍽️", "🤢"],
  drink: ["🍻", "🥂", "☕", "🧊", "😍", "🥴"],
  film: ["🍿", "🤯", "😂", "😭", "😱", "🥱"],
};
const ONLY_EMOJI = /^(?:\p{Extended_Pictographic}|\p{Emoji_Modifier}|\u200d|\ufe0f|\s)+$/u;

export function initPhotoExtras(onChange) {
  onCountsChange = onChange;
  onValue(ref(db, "comments"), s => {
    comments = s.val() || {}; onCountsChange?.();
    if (current) renderComments(); if (thread) renderItemComments();
  }, () => {});
  onValue(ref(db, "ai_food"), s => { aiInfo = s.val() || {}; if (current) renderAi(); }, () => {});
  onValue(ref(db, "ai_recipe"), s => { recipes = s.val() || {}; if (current) renderAi(); }, () => {});
  onLikes(() => { if (thread) renderItemComments(); });
  wireForm("lb-cform", "lb-cin", "lb-csend", () => current?.item.id);
  wireForm("fc-form", "fc-in", "fc-send", () => thread?.id);
  const close = () => { thread = null; $("fc-modal").classList.remove("on"); };
  $("fc-close").addEventListener("click", close);
  $("fc-modal").addEventListener("click", e => { if (e.target.id === "fc-modal") close(); });
}
async function sendComment(id, text) {
  try { await set(push(ref(db, `comments/${id}`)), { by: state.me.name, text, t: serverTimestamp() }); return true; }
  catch (err) { toast("Yorum gönderilemedi: " + errMsg(err), "err"); return false; }
}
function wireForm(form, input, button, getId) {
  $(form).addEventListener("submit", async e => {
    e.preventDefault();
    const inp = $(input), text = inp.value.trim().slice(0, 300), id = getId();
    if (!text || !id || !state.me) return;
    const btn = $(button); btn.disabled = true;
    if (await sendComment(id, text)) inp.value = "";
    btn.disabled = false;
  });
}
// Tap: sends the emoji as a comment. If something is already typed, the emoji is added to that text instead.
function emojiBar(barId, inputId, kind, id) {
  const bar = $(barId); bar.innerHTML = "";
  EMOJIS[kind].forEach(x => {
    const b = el("button", "emo", x); b.type = "button"; b.setAttribute("aria-label", `${x} gönder`);
    b.addEventListener("click", async () => {
      const inp = $(inputId);
      if (inp.value.trim()) { inp.value = `${inp.value.trimEnd()} ${x}`.slice(0, 300); inp.focus(); return; }
      if (!state.me) return;
      bar.querySelectorAll("button").forEach(y => { y.disabled = true; });
      await sendComment(id, x);
      bar.querySelectorAll("button").forEach(y => { y.disabled = false; });
    });
    bar.appendChild(b);
  });
}

/* ── comments on a film, a series or a day's song ────────────────── */
function openThread(id, kind, title) {
  thread = { id }; $("fc-in").value = "";
  $("fc-film").textContent = title;
  emojiBar("fc-emo", "fc-in", kind, id);
  renderItemComments();
  $("fc-modal").classList.add("on");
}
export const openFilmComments = f => openThread(f.id, "film", (f.title || "Film") + (f.year ? ` (${f.year})` : ""));
export const openSongComments = (day, s) => openThread(day, "song", `🎵 ${s.title} – ${s.artist}`);
function renderItemComments() {
  const t = likedText(thread.id); $("fc-likes").textContent = t; $("fc-likes").hidden = !t;
  renderThread(thread.id, $("fc-list"), $("fc-title"));
}
export function commentButton(id, title, onOpen, empty = "💬 Yorum yaz") {
  const n = commentCount(id), b = el("button", "fc-btn" + (n ? " has" : ""), n ? `💬 ${n}` : empty);
  b.type = "button"; b.setAttribute("aria-label", `${title} yorumları`);
  b.addEventListener("click", e => { e.stopPropagation(); onOpen(); });
  return b;
}

// Called by the lightbox each time it shows a photo. getImage() resolves to the best data URL available.
export function showPhotoSide(item, type, getImage) {
  current = { item, type, getImage };
  const meta = $("lb-meta"); meta.innerHTML = "";
  if (item.uploader) meta.appendChild(badge(item.uploader, "lb-ubadge"));
  meta.appendChild(el("span", "lb-when", item.timestamp ? timeAgo(item.timestamp) : ""));
  emojiBar("lb-emo", "lb-cin", type === "drink" ? "drink" : "food", item.id);
  renderAi(); renderComments();
}
export function hidePhotoSide() { current = null; }

/* ── AI card ─────────────────────────────────────────────────────── */
function renderAi() {
  const box = $("lb-ai"); box.innerHTML = "";
  const { item, type } = current;
  const info = aiInfo[item.id];
  if (info) {
    const card = el("div", "ai-card");
    if (info.isFood === false) {
      card.appendChild(el("div", "ai-name", "🤔 Burada yemek ya da içecek göremedim"));
    } else {
      card.appendChild(el("div", "ai-name", "🤖 " + (info.name || "Bilinmiyor")));
      if (info.origin) card.appendChild(el("div", "ai-origin", "📍 " + info.origin));
      if (info.about) card.appendChild(el("p", "ai-about", info.about));
      if (info.fact) card.appendChild(el("p", "ai-fact", "💡 " + info.fact));
    }
    card.appendChild(el("div", "ai-foot", `Yapay zekâ tahmini${info.confidence ? " · emin olma: " + info.confidence : ""}`));
    box.appendChild(card);
    if (info.isFood !== false) box.appendChild(recipes[item.id] ? recipeCard(recipes[item.id]) : recipeButton(item, type));
    return;
  }
  const canAnalyse = typeof (item.thumb || item.url) === "string" && (item.thumb || item.url).startsWith("data:image/");
  if (!canAnalyse) return;
  const btn = el("button", "ai-btn", aiBusy.has(item.id) ? "🤖 Bakıyorum…" : type === "drink" ? "🤖 Bu ne içeceği?" : "🤖 Bu ne yemeği?");
  btn.type = "button"; btn.disabled = aiBusy.has(item.id);
  btn.addEventListener("click", () => analyse(item, type));
  box.append(btn, recipeButton(item, type));
}
function recipeButton(item, type) {
  const busy = recipeBusy.has(item.id);
  const b = el("button", "ai-btn recipe", busy ? "🍳 Tarif yazılıyor…" : type === "drink" ? "🍹 Tarifini ver" : "🍳 Tarifini ver");
  b.type = "button"; b.disabled = busy;
  b.addEventListener("click", () => makeRecipe(item, type));
  return b;
}
function recipeCard(r) {
  const card = el("div", "ai-card recipe");
  card.append(el("div", "ai-name", "🍳 " + (r.name || "Tarif")), el("div", "ai-origin", [r.serves && "👥 " + r.serves, r.time && "⏱️ " + r.time].filter(Boolean).join(" · ")));
  const ing = el("ul", "rc-ing"), steps = el("ol", "rc-steps");
  String(r.ing || "").split("\n").forEach(x => ing.appendChild(el("li", null, x)));
  String(r.steps || "").split("\n").forEach(x => steps.appendChild(el("li", null, x)));
  card.append(el("div", "rc-h", "Malzemeler"), ing, el("div", "rc-h", "Yapılışı"), steps);
  if (r.tip) card.appendChild(el("p", "ai-fact", "💡 " + r.tip));
  card.appendChild(el("div", "ai-foot", "Yapay zekâ tarifi, fotoğraftaki tabağın birebir tarifi olmayabilir"));
  return card;
}
async function makeRecipe(item, type) {
  if (recipeBusy.has(item.id) || !state.me) return;
  recipeBusy.add(item.id); renderAi();
  try {
    if (!aiInfo[item.id]) await analyse(item, type);             // the recipe needs to know the dish first
    const info = aiInfo[item.id];
    if (!info || info.isFood === false) return;
    const r = await dishRecipe(info, type);
    if (!r) { toast("Bunun evde yapılacak bir tarifi yok gibi 🤷", "inf", 5000); return; }
    const rec = { name: info.name, by: state.me.name, t: serverTimestamp(), ing: r.ing, steps: r.steps };
    ["serves", "time", "tip"].forEach(k => { if (r[k]) rec[k] = r[k]; });
    recipes[item.id] = { ...rec, t: Date.now() };
    try { await set(ref(db, `ai_recipe/${item.id}`), rec); } catch {}  // someone else may have saved it first
  } catch (e) { console.error(e); toast(aiErrorText(e), "err", 15000); }
  finally { recipeBusy.delete(item.id); if (current?.item.id === item.id) renderAi(); }
}

async function analyse(item, type) {
  if (aiBusy.has(item.id) || !state.me || !current) return;
  const getImage = current.getImage;
  aiBusy.add(item.id); renderAi();
  try {
    const img = await getImage();
    const r = await identifyDish(img, type);
    const rec = { name: r.name || "Bilinmiyor", isFood: r.isFood, by: state.me.name, t: serverTimestamp() };
    ["origin", "about", "fact", "confidence"].forEach(k => { if (r[k]) rec[k] = r[k]; });
    aiInfo[item.id] = { ...rec, t: Date.now() };                 // show right away
    try { await set(ref(db, `ai_food/${item.id}`), rec); } catch {}  // someone else may have saved it first
  } catch (e) { console.error(e); toast(aiErrorText(e), "err", 15000); }
  finally { aiBusy.delete(item.id); if (current?.item.id === item.id) renderAi(); }
}

/* ── comments ────────────────────────────────────────────────────── */
const renderComments = () => renderThread(current.item.id, $("lb-clist"), $("lb-ctitle"));
function renderThread(id, list, title) {
  list.innerHTML = "";
  const rows = Object.entries(comments[id] || {}).map(([k, c]) => ({ k, ...c })).sort((a, b) => (a.t || 0) - (b.t || 0));
  title.textContent = rows.length ? `💬 Yorumlar (${rows.length})` : "💬 Yorumlar";
  if (!rows.length) { list.appendChild(el("p", "lbc-empty", "İlk yorumu sen yaz!")); return; }
  rows.forEach(c => {
    const row = el("div", "lbc-item");
    const head = el("div", "lbc-head");
    head.append(badge(c.by || "?", "lbc-badge"), el("span", "lbc-when", typeof c.t === "number" ? timeAgo(c.t) : ""));
    if (c.by === state.me?.name) {
      const del = el("button", "lbc-del", "×"); del.type = "button"; del.title = "Yorumu sil"; del.setAttribute("aria-label", "Yorumu sil");
      del.addEventListener("click", async () => { try { await remove(ref(db, `comments/${id}/${c.k}`)); } catch (e) { toast("Silinemedi: " + errMsg(e), "err"); } });
      head.appendChild(del);
    }
    row.append(head, el("div", "lbc-text" + (ONLY_EMOJI.test(c.text || "") ? " big" : ""), c.text || ""));
    list.appendChild(row);
  });
  list.scrollTop = list.scrollHeight;
}
