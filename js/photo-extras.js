// Extras in the opened photo view (lightbox): who posted it, "Bu ne yemeği?" (Gemini, cached in
// ai_food/<photoId> so each photo is analysed once), and comments (comments/<photoId>/<id>).
// The comment and AI nodes are small text, so they're read whole and kept live.
import { ref, onValue, push, set, remove, serverTimestamp }
  from "https://www.gstatic.com/firebasejs/13.5.1/firebase-database.js";
import { db, $, el, badge, toast, errMsg, state, timeAgo } from "./core.js?v=20";
import { identifyDish, aiErrorText } from "./ai.js?v=20";

let comments = {}, aiInfo = {}, current = null, onCountsChange = null;
const aiBusy = new Set();

export const commentCount = id => Object.keys(comments[id] || {}).length;

export function initPhotoExtras(onChange) {
  onCountsChange = onChange;
  onValue(ref(db, "comments"), s => { comments = s.val() || {}; onCountsChange?.(); if (current) renderComments(); }, () => {});
  onValue(ref(db, "ai_food"), s => { aiInfo = s.val() || {}; if (current) renderAi(); }, () => {});
  $("lb-cform").addEventListener("submit", async e => {
    e.preventDefault();
    const inp = $("lb-cin"), text = inp.value.trim().slice(0, 300);
    if (!text || !current || !state.me) return;
    const btn = $("lb-csend"); btn.disabled = true;
    try {
      await set(push(ref(db, `comments/${current.item.id}`)), { by: state.me.name, text, t: serverTimestamp() });
      inp.value = "";
    } catch (err) { toast("Yorum gönderilemedi: " + errMsg(err), "err"); }
    finally { btn.disabled = false; }
  });
}

// Called by the lightbox each time it shows a photo. getImage() resolves to the best data URL available.
export function showPhotoSide(item, type, getImage) {
  current = { item, type, getImage };
  const meta = $("lb-meta"); meta.innerHTML = "";
  if (item.uploader) meta.appendChild(badge(item.uploader, "lb-ubadge"));
  meta.appendChild(el("span", "lb-when", item.timestamp ? timeAgo(item.timestamp) : ""));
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
    return;
  }
  const canAnalyse = typeof (item.thumb || item.url) === "string" && (item.thumb || item.url).startsWith("data:image/");
  if (!canAnalyse) return;
  const btn = el("button", "ai-btn", aiBusy.has(item.id) ? "🤖 Bakıyorum…" : type === "drink" ? "🤖 Bu ne içeceği?" : "🤖 Bu ne yemeği?");
  btn.type = "button"; btn.disabled = aiBusy.has(item.id);
  btn.addEventListener("click", () => analyse(item, type, btn));
  box.appendChild(btn);
}

async function analyse(item, type, btn) {
  if (aiBusy.has(item.id) || !state.me) return;
  aiBusy.add(item.id); btn.disabled = true; btn.textContent = "🤖 Bakıyorum…";
  try {
    const img = await current.getImage();
    const r = await identifyDish(img, type);
    const rec = { name: r.name || "Bilinmiyor", isFood: r.isFood, by: state.me.name, t: serverTimestamp() };
    ["origin", "about", "fact", "confidence"].forEach(k => { if (r[k]) rec[k] = r[k]; });
    aiInfo[item.id] = { ...rec, t: Date.now() };                 // show right away
    try { await set(ref(db, `ai_food/${item.id}`), rec); } catch {}  // someone else may have saved it first
  } catch (e) { console.error(e); toast(aiErrorText(e), "err", 15000); }
  finally { aiBusy.delete(item.id); if (current?.item.id === item.id) renderAi(); }
}

/* ── comments ────────────────────────────────────────────────────── */
function renderComments() {
  const list = $("lb-clist"); list.innerHTML = "";
  const id = current.item.id;
  const rows = Object.entries(comments[id] || {}).map(([k, c]) => ({ k, ...c })).sort((a, b) => (a.t || 0) - (b.t || 0));
  $("lb-ctitle").textContent = rows.length ? `💬 Yorumlar (${rows.length})` : "💬 Yorumlar";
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
    row.append(head, el("div", "lbc-text", c.text || ""));
    list.appendChild(row);
  });
  list.scrollTop = list.scrollHeight;
}
