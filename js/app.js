import { ref, onValue, get, push, update, remove, runTransaction, query, limitToLast }
  from "https://www.gstatic.com/firebasejs/13.5.1/firebase-database.js";
import { GoogleAuthProvider, signInWithPopup, onAuthStateChanged, signOut }
  from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import { db, auth, $, el, PLACEHOLDER, safeUrl, safeImg, userInfo, badge, toast, confirm2, resizeToDataUrl,
  fetchWithTimeout, errMsg, state, canDelete, dayKey, USERS } from "./core.js?v=42";
import { initCities } from "./cities.js?v=42";
import { initPresence, renderPresence } from "./presence.js?v=42";
import { initQuiz } from "./quiz.js?v=42";
import { initSong, renderSong } from "./song.js?v=42";
import { initHolidays, loadTodayHolidays } from "./holidays.js?v=42";
import { initWrapped } from "./wrapped.js?v=42";
import { initNewYear } from "./newyear.js?v=42";
import { initStats } from "./stats.js?v=42";
import { initPanels, onPanelOpen, openPanel } from "./panels.js?v=42";
import { initActivity, addActivity, dropActivity, commit, isNew } from "./activity.js?v=42";
import { initPush } from "./push.js?v=42";
import { initDiag } from "./diag.js?v=42";
import { initPhotoExtras, showPhotoSide, hidePhotoSide, commentCount, commentButton, openFilmComments, openSongComments } from "./photo-extras.js?v=42";
import { initReactions, reactButton, reactionsReady, onReactions } from "./reactions.js?v=42";
import { pickFilms, aiErrorText } from "./ai.js?v=42";

/* ── THEME ───────────────────────────────────────────────────────── */
const themeBtn = $("theme-btn");
if (localStorage.getItem("theme") === "dark") { document.body.classList.add("dark"); themeBtn.textContent = "☀️"; }
themeBtn.addEventListener("click", () => {
  const d = document.body.classList.toggle("dark");
  themeBtn.textContent = d ? "☀️" : "🌙"; localStorage.setItem("theme", d ? "dark" : "light");
});

/* ── MOBILE TABS ─────────────────────────────────────────────────── */
document.querySelectorAll(".tab").forEach(t => t.addEventListener("click", () => {
  document.body.dataset.tab = t.dataset.tab;
  document.querySelectorAll(".tab").forEach(x => x.classList.toggle("on", x === t));
  window.scrollTo({ top: 0 });
}));

/* ── MODALS & LIGHTBOX ───────────────────────────────────────────── */
document.querySelectorAll(".modal-wrap").forEach(w => w.addEventListener("click", e => { if (e.target === w) w.classList.remove("on"); }));
$("ev-close").addEventListener("click", () => $("ev-modal").classList.remove("on"));

const lb = $("lightbox"), lbImg = $("lb-img");
let lbItems = [], lbIdx = 0, lbDbPath = "";
const fullCache = new Map();
const LB_TYPE = { foods: "food", drinks: "drink" };
async function loadFull(item) {
  if (!item.thumb) return item.url || null;      // old photos: the stored image already is the full one
  let full = fullCache.get(item.id);
  if (!full) {
    try { full = (await get(ref(db, `photos_full/${item.id}`))).val()?.img; if (full) fullCache.set(item.id, full); } catch {}
  }
  return full || null;
}
async function showLB(i) {
  lbIdx = (i + lbItems.length) % lbItems.length;
  const item = lbItems[lbIdx], idx = lbIdx;
  lbImg.src = safeImg(item.thumb || item.url) || "";
  showPhotoSide(item, LB_TYPE[lbDbPath] || "food", async () => (await loadFull(item)) || item.thumb || item.url);
  if (!item.thumb) return;
  const full = await loadFull(item);
  if (full && idx === lbIdx) lbImg.src = safeImg(full) || lbImg.src;
}
function closeLB() { lb.classList.remove("on"); hidePhotoSide(); }
function openLB(items, i, dbPath) {
  lbItems = items; lbDbPath = dbPath; lb.classList.add("on");
  const multi = items.length > 1;
  $("lb-prev").style.display = $("lb-next").style.display = multi ? "flex" : "none";
  showLB(i);
}
$("lb-close").addEventListener("click", closeLB);
lb.addEventListener("click", e => { if (e.target === lb || e.target.id === "lb-stage") closeLB(); });
$("lb-prev").addEventListener("click", e => { e.stopPropagation(); showLB(lbIdx - 1); });
$("lb-next").addEventListener("click", e => { e.stopPropagation(); showLB(lbIdx + 1); });
document.addEventListener("keydown", e => {
  if (!lb.classList.contains("on")) return;
  if (e.key === "Escape") { closeLB(); return; }
  if (e.target.closest?.("input, textarea")) return;       // typing a comment: arrows move the cursor
  if (e.key === "ArrowLeft" && lbItems.length > 1) showLB(lbIdx - 1);
  if (e.key === "ArrowRight" && lbItems.length > 1) showLB(lbIdx + 1);
});

/* ── LOGIN BACKGROUND (stored only on this device) ──────────────── */
const authEl = $("auth-overlay");
const savedBg = localStorage.getItem("authBg");
if (savedBg && savedBg.startsWith("data:image/")) authEl.style.backgroundImage = `url(${savedBg})`;
$("auth-bg-in").addEventListener("change", async e => {
  const f = e.target.files[0]; if (!f) return;
  const d = await resizeToDataUrl(f, 1600, .55);
  authEl.style.backgroundImage = `url(${d})`;
  try { localStorage.setItem("authBg", d); } catch { toast("Arka plan kaydedilemedi: çok büyük", "wrn"); }
});

initDiag();
// Ask the browser to keep this site's data (login, notification registration) even when the
// device is low on space. Home Screen apps on iPhone usually get this granted.
try { navigator.storage?.persist?.().catch(() => {}); } catch {}

/* ── AUTH ────────────────────────────────────────────────────────── */
let me = null;              // same object as state.me
let selectedName = null;

function showCard(which) {
  $("auth-signin").hidden = which !== "signin";
  $("auth-claim").hidden = which !== "claim";
  authEl.style.display = which ? "flex" : "none";
}

$("google-btn").addEventListener("click", async () => {
  try { await signInWithPopup(auth, new GoogleAuthProvider()); }
  catch (e) { if (e.code !== "auth/popup-closed-by-user") toast("Giriş başarısız: " + e.message, "err", 6000); }
});
$("claim-signout").addEventListener("click", () => signOut(auth));
$("user-chip").addEventListener("click", async () => { if (await confirm2("Çıkış yapılsın mı?", "Çıkış")) signOut(auth); });

async function renderClaim() {
  let taken = {};
  try { taken = (await get(ref(db, "names"))).val() || {}; } catch {}
  const grid = $("user-grid"); grid.innerHTML = ""; selectedName = null;
  USERS.forEach(u => {
    const b = el("button", "user-btn", u.name);
    b.style.backgroundColor = u.color;
    if (u.light) { b.style.color = "#000"; b.style.textShadow = "none"; }
    if (taken[u.name]) { b.disabled = true; b.title = "Bu isim alınmış"; }
    b.addEventListener("click", () => {
      selectedName = u.name; claimMsg("");
      grid.querySelectorAll(".user-btn").forEach(x => x.classList.toggle("sel", x === b));
    });
    grid.appendChild(b);
  });
}

function claimMsg(text, ok = false) { const m = $("claim-msg"); m.textContent = text; m.classList.toggle("ok", ok); }
$("invite-inp").addEventListener("keydown", e => { if (e.key === "Enter") $("claim-btn").click(); });
$("claim-btn").addEventListener("click", async () => {
  const code = $("invite-inp").value.trim(), user = auth.currentUser, btn = $("claim-btn");
  if (!user) { claimMsg("Önce Google ile giriş yap"); showCard("signin"); return; }
  if (!selectedName) { claimMsg("Önce yukarıdan ismini seç 👆"); return; }
  if (!code) { claimMsg("Davet kodunu gir"); return; }
  btn.disabled = true; btn.textContent = "⏳"; claimMsg("");
  try {
    const write = update(ref(db), { [`members/${user.uid}`]: { name: selectedName, code }, [`names/${selectedName}`]: user.uid });
    const timeout = new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 12000));
    await Promise.race([write, timeout]);
    claimMsg("Hoş geldin! 🎉", true);
    enter(user.uid, selectedName);
  } catch (e) {
    console.warn("claim failed", e);
    claimMsg(e?.message === "timeout"
      ? "Sunucudan yanıt yok. İnternetini kontrol et ve sayfayı yenile."
      : "Katılamadın: davet kodu yanlış ya da bu isim alınmış.");
    const keep = selectedName; await renderClaim();
    const b = [...$("user-grid").children].find(x => x.textContent === keep && !x.disabled);
    if (b) { selectedName = keep; b.classList.add("sel"); }
  } finally { btn.disabled = false; btn.textContent = "Katıl"; }
});

onAuthStateChanged(auth, async user => {
  if (!user) {
    if (started) { location.reload(); return; }   // drop the old account's live listeners
    me = null; $("user-chip").classList.remove("on"); showCard("signin"); return;
  }
  try {
    const m = (await get(ref(db, `members/${user.uid}`))).val();
    if (m?.name) enter(user.uid, m.name);
    else { showCard("claim"); renderClaim(); }
  } catch (e) {
    toast("Veritabanına erişilemedi: " + errMsg(e), "err", 6000);
    showCard("claim"); renderClaim();
  }
});

let started = false;
function enter(uid, name) {
  me = state.me = { uid, ...userInfo(name) };
  const chip = $("user-chip");
  chip.textContent = me.name; chip.style.background = me.color; chip.style.color = me.light ? "#000" : "#fff";
  chip.classList.add("on");
  showCard(null);
  if (!started) { started = true; startData(); }
  else { renderFilms(); renderWheel(); }
}

/* ── FILM LOOKUP (no API keys needed) ────────────────────────────── */
async function imdbMeta(tt) {
  // Wikidata knows the IMDb id → title + English Wikipedia article; the article gives the poster.
  const q = `SELECT ?f ?fLabel ?art WHERE { ?f wdt:P345 "${tt}". OPTIONAL { ?art schema:about ?f; schema:isPartOf <https://en.wikipedia.org/> } SERVICE wikibase:label { bd:serviceParam wikibase:language "en,tr". } } LIMIT 1`;
  const r = await fetchWithTimeout("https://query.wikidata.org/sparql?format=json&query=" + encodeURIComponent(q));
  const b = (await r.json()).results.bindings[0];
  if (!b) return null;
  let img = null;
  if (b.art) {
    const title = decodeURIComponent(b.art.value.split("/wiki/")[1]);
    const p = await fetchWithTimeout(`https://en.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(title)}&prop=pageimages&pithumbsize=300&pilicense=any&format=json&origin=*`);
    img = Object.values((await p.json()).query.pages)[0]?.thumbnail?.source || null;
  }
  return { title: b.fLabel.value, img };
}
async function microlinkMeta(url) {
  const r = await fetchWithTimeout(`https://api.microlink.io/?url=${encodeURIComponent(url)}`);
  const d = await r.json();
  if (d.status !== "success" || !d.data?.title) return null;
  return { title: d.data.title.replace(/\s*[•|–-]\s*Letterboxd.*$/i, ""), img: d.data.image?.url || null };
}
function slugTitle(url) {
  const m = url.match(/letterboxd\.com\/film\/([^/]+)/i);
  return m ? m[1].replace(/-/g, " ").replace(/\b\w/g, c => c.toUpperCase()) : null;
}
async function fetchFilmMeta(url) {
  let meta = null;
  const tt = url.match(/imdb\.com\/(?:[a-z-]+\/)?title\/(tt\d+)/i)?.[1];
  try { meta = tt ? await imdbMeta(tt) : await microlinkMeta(url); } catch {}
  if (!meta) meta = { title: tt ? `IMDb ${tt}` : (slugTitle(url) || "Film"), img: null };
  const img = safeImg(meta.img);
  return { title: String(meta.title).slice(0, 150), img: img && img.startsWith("https://") ? img : PLACEHOLDER };
}

/* ── ADD A FILM: search by name (Wikidata) or paste a link ───────── */
const WD = "https://www.wikidata.org/w/api.php?format=json&origin=*&";
const fq = $("film-q"), fres = $("film-results"), fpick = $("film-pick"), fsearch = $("film-search"), fspin = $("film-spin");
const RATE_TXT = ["Puan vermeden de ekleyebilirsin", "1 · Beğenmedim", "2 · İdare eder", "3 · İyi", "4 · Çok iyi", "5 · Muhteşem"];
let pick = null, pickRating = 0, searchSeq = 0, searchTimer = null, results = [];

const isLink = s => /^(https?:\/\/)?([\w-]+\.)+[a-z]{2,}\/\S*/i.test(s) && !/\s/.test(s);
const normT = s => String(s || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
function inList(f) {
  return allFilms.find(x => (f.tt && (x.tt === f.tt || (x.url || "").includes(f.tt))) || (f.url && x.url === f.url) ||
    (normT(x.title) && normT(x.title) === normT(f.title) && (!f.year || !x.year || String(x.year) === String(f.year))));
}
function posterBox(src, cls, eager) {
  const box = el("div", cls);
  const img = safeImg(src);
  if (img && img.startsWith("https://") && !img.includes("placehold.co")) {
    const i = el("img"); i.alt = ""; if (!eager) i.loading = "lazy"; i.src = img;
    i.onerror = () => { i.remove(); box.classList.add("noimg"); };
    box.appendChild(i);
  } else box.classList.add("noimg");
  return box;
}

// Wikidata "instance of" values: series kinds, and things with an IMDb id that aren't watchable titles
// TV series, miniseries, anime series, animated series (old + new id), web series, TV programme, drama series
const SERIES_P31 = new Set(["Q5398426", "Q1259759", "Q63952888", "Q581714", "Q117467246", "Q526877", "Q15416", "Q1366112"]);
// episode, video game, TV season, episode, human, album, single, adult film, adult parody
const SKIP_P31 = new Set(["Q21191270", "Q7889", "Q3464665", "Q1983062", "Q5", "Q482994", "Q134556", "Q185529", "Q20442589"]);
const claimTime = (x, p) => (x?.claims?.[p]?.[0]?.mainsnak?.datavalue?.value?.time || "").slice(1, 5);
const isSeries = f => f?.kind === "series";

// one Wikidata entity → watchlist entry (or null when it isn't a film/series)
function fromEntity(x, h = {}) {
  const tt = x?.claims?.P345?.[0]?.mainsnak?.datavalue?.value;
  if (typeof tt !== "string" || !/^tt\d+$/.test(tt)) return null;
  const p31 = (x.claims.P31 || []).map(c => c.mainsnak?.datavalue?.value?.id).filter(Boolean);
  const desc = h.description || x.descriptions?.en?.value || "";
  if (p31.some(id => SKIP_P31.has(id)) || /\b(video game|episode of|season \d+ of|porn\w*|xxx)\b/i.test(desc) || /\bxxx\b/i.test(x.labels?.en?.value || "")) return null;
  const series = p31.some(id => SERIES_P31.has(id)) || /\b(tv|television|web|anime|animated)\s+series\b|miniseries|sitcom|\bdizi/i.test(desc);
  const en = x.labels?.en?.value || x.labels?.mul?.value || (h.display?.label?.language !== "tr" ? h.label : null), tr = x.labels?.tr?.value;
  let year = claimTime(x, "P577");
  if (series) {
    const a = claimTime(x, "P580") || year, z = claimTime(x, "P582");
    year = a ? (z && z !== a ? `${a}–${z}` : z === a ? a : `${a}–`) : "";
  }
  return {
    tt, kind: series ? "series" : "film",
    title: en || tr || h.label || tt, alt: tr && en && normT(tr) !== normT(en) ? tr : "",
    year, desc, wiki: x.sitelinks?.enwiki?.title || null, img: null,
    // Letterboxd only has films; series open on IMDb
    url: series ? `https://www.imdb.com/title/${tt}/` : `https://letterboxd.com/imdb/${tt}/`,
  };
}
async function addPosters(films) {
  const titles = films.filter(f => f.wiki).map(f => f.wiki);
  if (!titles.length) return films;
  try {
    const p = (await fetchWithTimeout(`https://en.wikipedia.org/w/api.php?action=query&prop=pageimages&pithumbsize=200&pilicense=any&redirects=1&format=json&origin=*&titles=${encodeURIComponent(titles.join("|"))}`).then(r => r.json())).query || {};
    const alias = {}; [...(p.normalized || []), ...(p.redirects || [])].forEach(n => alias[n.from] = n.to);
    const img = {}; Object.values(p.pages || {}).forEach(pg => { if (pg.thumbnail) img[pg.title] = pg.thumbnail.source; });
    films.forEach(f => { let t = f.wiki; for (let k = 0; k < 3 && alias[t]; k++) t = alias[t]; f.img = f.wiki ? img[t] || null : null; });
  } catch {}
  return films;
}
const getEntities = ids => fetchWithTimeout(WD + `action=wbgetentities&props=claims|labels|descriptions|sitelinks&languages=en|mul|tr&sitefilter=enwiki&ids=${ids.join("|")}`).then(r => r.json());

async function wdSearch(q) {
  const find = lang => fetchWithTimeout(WD + `action=wbsearchentities&type=item&limit=20&language=${lang}&uselang=en&search=${encodeURIComponent(q)}`)
    .then(r => r.json()).then(d => d.search || []).catch(() => []);
  // full-text search too (handles missing punctuation like "avatar the last airbender"), only items with an IMDb id
  const full = fetchWithTimeout(WD + `action=query&list=search&srlimit=12&srsearch=${encodeURIComponent(q + " haswbstatement:P345")}`)
    .then(r => r.json()).then(d => (d.query?.search || []).map(x => ({ id: x.title }))).catch(() => []);
  const [en, tr, ft] = await Promise.all([find("en"), find("tr"), full]);
  const seen = new Set(), hits = [];
  for (const h of [...en, ...tr, ...ft]) if (!seen.has(h.id)) { seen.add(h.id); hits.push(h); }
  if (!hits.length) return [];
  const e = await getEntities(hits.slice(0, 50).map(h => h.id));
  const films = [];
  for (const h of hits) {
    const f = fromEntity(e.entities?.[h.id], h);
    if (f) films.push(f);
    if (films.length >= 7) break;
  }
  return addPosters(films);
}
// IMDb link → the matching Wikidata entry (title, year, film or series, poster)
async function wdByImdb(tt) {
  const s = await fetchWithTimeout(WD + `action=query&list=search&srlimit=1&srsearch=${encodeURIComponent("haswbstatement:P345=" + tt)}`).then(r => r.json());
  const id = s.query?.search?.[0]?.title;
  if (!id) return null;
  const f = fromEntity((await getEntities([id])).entities?.[id]);
  return f ? (await addPosters([f]))[0] : null;
}

function showResults(list, note) {
  results = list; fres.innerHTML = ""; fres.hidden = false;
  if (note) fres.appendChild(el("div", "fr-note", note));
  list.forEach(f => {
    const b = el("button", "fr-item"); b.type = "button";
    const info = el("div", "fr-info");
    const t = el("div", "fr-title", f.title); if (f.year) t.appendChild(el("span", "fr-year", ` (${f.year})`));
    if (f.kind) t.prepend(el("span", "kind-tag " + f.kind, f.kind === "series" ? "DİZİ" : "FİLM"));
    info.appendChild(t);
    const sub = [f.alt, f.desc && !/^\d{4}$/.test(f.desc) ? f.desc : ""].filter(Boolean).join(" · ");
    if (sub) info.appendChild(el("div", "fr-sub", sub));
    b.append(posterBox(f.img, f.link ? "fr-poster link" : "fr-poster", true), info);
    const dup = inList(f);
    if (dup) { b.classList.add("dup"); info.appendChild(el("div", "fr-dup", `✓ Listede · ${dup.uploader || "?"} ekledi`)); }
    b.addEventListener("click", () => choose(f));
    fres.appendChild(b);
  });
}
function hideResults() { fres.hidden = true; fres.innerHTML = ""; results = []; }

async function runSearch() {
  const q = fq.value.trim(), seq = ++searchSeq;
  if (isLink(q)) {
    let url = /^https?:\/\//i.test(q) ? q : "https://" + q;
    url = safeUrl(url.replace(/^http:\/\//i, "https://"));
    if (!url) { showResults([], "Bu link geçersiz görünüyor."); return; }
    const tt = url.match(/imdb\.com\/(?:[a-z-]+\/)?title\/(tt\d+)/i)?.[1] || null;
    showResults([{ link: true, url, tt, title: "Bu linki ekle", desc: url.replace(/^https:\/\/(www\.)?/, "").slice(0, 60) }]);
    return;
  }
  if (q.length < 2) { hideResults(); return; }
  fspin.hidden = false;
  try {
    const list = await wdSearch(q);
    if (seq !== searchSeq) return;
    showResults(list, list.length ? null : "Bulunamadı. Farklı yaz ya da Letterboxd/IMDb linkini yapıştır.");
  } catch { if (seq === searchSeq) showResults([], "Arama şu an çalışmadı. Linki yapıştırarak ekleyebilirsin."); }
  finally { if (seq === searchSeq) fspin.hidden = true; }
}
fq.addEventListener("input", () => { clearTimeout(searchTimer); searchTimer = setTimeout(runSearch, 350); });
fq.addEventListener("keydown", e => {
  if (e.key === "Enter") { e.preventDefault(); clearTimeout(searchTimer); if (results[0]) choose(results[0]); else runSearch(); }
  if (e.key === "Escape") { fq.value = ""; hideResults(); }
});

const starsEl = $("fp-stars"), hintEl = $("fp-hint");
function paintRate(v, preview) {
  [...starsEl.children].forEach((b, i) => { b.classList.toggle("on", i < v); b.setAttribute("aria-checked", String(i + 1 === pickRating)); });
  hintEl.textContent = RATE_TXT[v]; hintEl.classList.toggle("set", v > 0 && !preview);
}
for (let s = 1; s <= 5; s++) {
  const b = el("button", null, "★"); b.type = "button"; b.setAttribute("role", "radio"); b.setAttribute("aria-label", `${s} yıldız`);
  b.addEventListener("mouseenter", () => paintRate(s, true));
  b.addEventListener("mouseleave", () => paintRate(pickRating));
  b.addEventListener("click", () => { pickRating = pickRating === s ? 0 : s; paintRate(pickRating); });
  starsEl.appendChild(b);
}

async function choose(f) {
  const dup = inList(f);
  if (dup) { toast(`Bu zaten listede (${dup.uploader || "?"} ekledi)`, "wrn"); return; }
  if (f.link) {
    showResults([], "Bilgiler alınıyor…");
    let found = null;
    if (f.tt) { try { found = await wdByImdb(f.tt); } catch {} }
    if (found) f = { ...found, url: f.url };
    else {
      const meta = await fetchFilmMeta(f.url);
      f = { ...f, link: false, title: meta.title, img: meta.img, desc: "", kind: /letterboxd\.com/i.test(f.url) ? "film" : undefined };
    }
    if (inList(f)) { toast("Bu zaten listede", "wrn"); hideResults(); return; }
  }
  pick = f; pickRating = 0;
  hideResults(); fsearch.hidden = true; fpick.hidden = false;
  const pb = $("fp-poster"); pb.replaceWith(Object.assign(posterBox(f.img, "fp-poster", true), { id: "fp-poster" }));
  $("fp-title").textContent = f.title + (f.year ? ` (${f.year})` : "");
  $("fp-sub").textContent = [isSeries(f) ? "📺 Dizi" : f.kind === "film" ? "🎬 Film" : "", f.alt, f.desc].filter(Boolean).join(" · ");
  paintRate(0);
  starsEl.children[0].focus({ preventScroll: true });
}
function resetAdd() {
  pick = null; pickRating = 0; fpick.hidden = true; fsearch.hidden = false; fq.value = ""; hideResults();
}
$("fp-cancel").addEventListener("click", () => { resetAdd(); fq.focus(); });
$("fp-add").addEventListener("click", async () => {
  if (!pick || !me) return;
  const btn = $("fp-add"); btn.disabled = true; btn.textContent = "Ekleniyor…";
  try {
    const img = safeImg(pick.img);
    const item = { url: pick.url, title: String(pick.title).slice(0, 150), rating: pickRating || "?", timestamp: Date.now(), uploader: me.name, color: me.color };
    if (img && img.startsWith("https://") && !img.includes("placehold.co")) item.img = img;
    if (pick.year) item.year = pick.year;
    if (pick.tt) item.tt = pick.tt;
    if (isSeries(pick)) item.kind = "series";
    const id = push(ref(db, "films")).key, r = Number(item.rating);
    // "📺 " marks a series in the notification text
    await commit(addActivity({ [`films/${id}`]: item }, "film", id,
      { text: (isSeries(item) ? "📺 " : "") + item.title + (item.year ? ` (${item.year})` : "") + (r >= 1 ? " " + "★".repeat(r) : "") }));
    toast(`${item.title} eklendi ${isSeries(item) ? "📺" : "🎬"}`, "ok"); resetAdd();
  } catch (e) { toast("Eklenemedi: " + errMsg(e), "err"); }
  finally { btn.disabled = false; btn.textContent = "Listeye ekle"; }
});

let allFilms = [];

function starLine(r) {
  const n = Number(r), line = el("div", "film-stars");
  if (!(n >= 1 && n <= 5)) { line.appendChild(el("span", "unrated", "Puansız")); return line; }
  for (let i = 1; i <= 5; i++) line.appendChild(el("span", i <= n ? "on" : null, "★"));
  return line;
}
function mkFilm(f) {
  const div = el("div", "film-item");
  if (isNew("film", f)) div.classList.add("is-new");
  const href = safeUrl(f.url);
  const poster = posterBox(f.img, "film-poster");
  const info = el("div", "film-info");
  const t = el(href ? "a" : "div", "film-title-txt", f.title || "Film");
  if (href) { t.href = href; t.target = "_blank"; t.rel = "noopener noreferrer"; }
  if (f.year) t.appendChild(el("span", "film-year", ` ${f.year}`));
  if (isSeries(f)) t.prepend(el("span", "kind-tag series", "DİZİ"));
  if (div.classList.contains("is-new")) t.prepend(el("span", "new-tag", "YENİ"));
  const meta = el("div", "film-meta");
  if (f.uploader) meta.appendChild(badge(f.uploader, "fbadge"));
  meta.appendChild(starLine(f.rating));
  const social = el("div", "film-social");
  if (reactionsReady()) social.appendChild(reactButton(f.id, "film", f.title || "Film"));
  social.appendChild(commentButton(f.id, f.title || "Film", () => openFilmComments(f)));
  info.append(t, meta, social);
  div.append(poster, info);
  if (canDelete(f)) {
    const d = el("button", "del-film-btn", "×"); d.setAttribute("aria-label", "Listeden sil"); d.title = "Sil";
    d.addEventListener("click", async () => {
      if (!await confirm2(`“${f.title || "Film"}” listeden silinsin mi?`)) return;
      try { await commit(dropActivity({ [`films/${f.id}`]: null, [`comments/${f.id}`]: null, ...(reactionsReady() && { [`likes/${f.id}`]: null }) }, f.id)); toast("Film silindi", "inf"); } catch (e) { toast("Silinemedi: " + errMsg(e), "err"); }
    });
    div.appendChild(d);
  }
  return div;
}
let listFilter = "all";
try { listFilter = localStorage.getItem("films:filter") || "all"; } catch {}
const FILTERS = [["all", "Hepsi"], ["film", "🎬 Film"], ["series", "📺 Dizi"]];
function renderFilterBar() {
  const bar = $("film-filter"); bar.innerHTML = "";
  const nS = allFilms.filter(isSeries).length, n = { all: allFilms.length, series: nS, film: allFilms.length - nS };
  FILTERS.forEach(([k, label]) => {
    const b = el("button", "ff-btn" + (k === listFilter ? " on" : ""), `${label} ${n[k]}`); b.type = "button";
    b.addEventListener("click", () => { listFilter = k; try { localStorage.setItem("films:filter", k); } catch {} renderFilms(); });
    bar.appendChild(b);
  });
}
function renderFilms() {
  renderFilterBar();
  const list = $("film-list"); list.innerHTML = "";
  const shown = allFilms.filter(f => listFilter === "all" || (listFilter === "series") === isSeries(f));
  if (!shown.length) {
    list.appendChild(el("p", "film-empty", !allFilms.length ? "Henüz bir şey yok. Yukarıdan ilk filmi ya da diziyi ekle!"
      : listFilter === "series" ? "Henüz dizi yok. Yukarıdan ara ve ekle!" : "Henüz film yok."));
    return;
  }
  shown.forEach(f => list.appendChild(mkFilm(f)));
}

/* ── FILM WHEEL ──────────────────────────────────────────────────── */
const WHEEL_COLORS = ["#e74c3c","#e67e22","#f1c40f","#2ecc71","#1abc9c","#3498db","#9b59b6","#e91e63","#00bcd4","#ff5722","#795548","#607d8b","#8bc34a","#ffc107","#673ab7"];
const WHEEL_SIZE = 230;
const canvas = $("wheel-canvas"), ctx = canvas.getContext("2d");
const dpr = window.devicePixelRatio || 1;
canvas.width = WHEEL_SIZE * dpr; canvas.height = WHEEL_SIZE * dpr; ctx.scale(dpr, dpr);
let wheelAngle = 0, spinning = false;
const wheelFilms = () => allFilms.filter(f => !me || f.uploader !== me.name);

function drawWheel(films) {
  const cx = WHEEL_SIZE / 2, cy = cx, r = cx - 4;
  ctx.clearRect(0, 0, WHEEL_SIZE, WHEEL_SIZE);
  const slice = Math.PI * 2 / films.length, n = films.length;
  const fontSize = n > 10 ? 9 : n > 6 ? 11 : 13, maxLen = n > 8 ? 10 : n > 5 ? 14 : 20;
  films.forEach((f, i) => {
    const start = wheelAngle + i * slice;
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, r, start, start + slice); ctx.closePath();
    ctx.fillStyle = WHEEL_COLORS[i % WHEEL_COLORS.length]; ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,.25)"; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(start + slice / 2);
    ctx.textAlign = "right"; ctx.fillStyle = "#fff"; ctx.shadowColor = "rgba(0,0,0,.8)"; ctx.shadowBlur = 3;
    ctx.font = `bold ${fontSize}px Poppins, sans-serif`;
    let title = (isSeries(f) ? "📺 " : "") + (f.title || "Film"); if (title.length > maxLen) title = title.slice(0, maxLen) + "…";
    ctx.fillText(title, r - 10, 4); ctx.restore();
  });
  ctx.beginPath(); ctx.arc(cx, cy, 20, 0, Math.PI * 2); ctx.fillStyle = "#1a1a2e"; ctx.fill();
  ctx.strokeStyle = "#f59e0b"; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.font = "bold 13px Poppins"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("🎬", cx, cy);
  ctx.textBaseline = "alphabetic";
}
function renderWheel() {
  if (spinning) return;
  const films = wheelFilms(), none = films.length === 0;
  $("wheel-no-film").style.display = none ? "block" : "none";
  $("wheel-outer").style.display = none ? "none" : "block";
  $("wheel-spin-btn").style.display = none ? "none" : "inline-flex";
  if (!none) drawWheel(films);
}
function showWinner(w) {
  const box = $("wheel-result"); box.innerHTML = ""; box.style.display = "block";
  const img = el("img"); img.alt = ""; img.src = safeImg(w.img) || PLACEHOLDER; img.onerror = () => { img.src = PLACEHOLDER; };
  const by = el("div", "wr-uploader", "Öneren: "); by.appendChild(el("strong", null, w.uploader || "?"));
  box.append(img, el("div", "wr-title", (isSeries(w) ? "📺 " : "") + (w.title || "Film") + (w.year ? ` (${w.year})` : "")), el("div", "wr-rating", Number(w.rating) >= 1 ? "★".repeat(Number(w.rating)) : "Puansız"), by);
  const href = safeUrl(w.url);
  if (href) { const a = el("a", "wr-link", isSeries(w) ? "Diziye Git →" : "Filme Git →"); a.href = href; a.target = "_blank"; a.rel = "noopener noreferrer"; box.appendChild(a); }
}
/* ── MOOD PICKER (Gemini picks from friends' films) ─────────────── */
const MOOD_CHIPS = [["😂", "Güldürsün, hafif bir şey"], ["😱", "Gerilim, heyecan"], ["🥹", "Duygusal, dokunaklı"],
  ["🧠", "Düşündürsün, sonu tartışılsın"], ["⏱️", "Kısa olsun, 90 dakika civarı"], ["🍿", "Arkadaşlarla izlemelik, eğlenceli"],
  ["📺", "Dizi olsun, bölüm bölüm izlemelik"]];
MOOD_CHIPS.forEach(([e, txt]) => {
  const c = el("button", "mood-chip", `${e} ${txt.split(",")[0]}`); c.type = "button";
  c.addEventListener("click", () => { $("mood-in").value = txt; $("mood-form").requestSubmit(); });
  $("mood-chips").appendChild(c);
});
$("mood-form").addEventListener("submit", async e => {
  e.preventDefault();
  const mood = $("mood-in").value.trim(), out = $("mood-out"), go = $("mood-go");
  if (!mood) { $("mood-in").focus(); return; }
  let films = wheelFilms(); if (!films.length) films = allFilms;
  if (!films.length) { out.textContent = "Listede henüz film ya da dizi yok."; return; }
  go.disabled = true; go.textContent = "…"; out.innerHTML = "";
  out.appendChild(el("div", "mood-wait", "🤖 Listeye bakıyorum…"));
  try {
    const { picks, note } = await pickFilms(mood, films);
    out.innerHTML = "";
    if (!picks.length) { out.appendChild(el("p", "mood-note", note || "Bu isteğe uyan bir şey bulamadım 🤷")); return; }
    picks.forEach((p, i) => {
      const f = p.film, href = safeUrl(f.url);
      const card = el(href ? "a" : "div", "mood-pick" + (i === 0 ? " top" : ""));
      if (href) { card.href = href; card.target = "_blank"; card.rel = "noopener noreferrer"; }
      const info = el("div", "mp-info");
      const t = el("div", "mp-title", (i === 0 ? "⭐ " : "") + (f.title || "Film")); if (f.year) t.appendChild(el("span", "film-year", ` ${f.year}`));
      if (isSeries(f)) t.appendChild(el("span", "kind-tag series after", "DİZİ"));
      const by = el("div", "mp-by"); if (f.uploader) by.append(badge(f.uploader, "fbadge"), el("span", null, "önerdi"));
      info.append(t, el("div", "mp-reason", p.reason), by);
      card.append(posterBox(f.img, "film-poster", true), info);
      out.appendChild(card);
    });
  } catch (err) { console.error(err); out.innerHTML = ""; out.appendChild(el("p", "mood-note err", aiErrorText(err))); }
  finally { go.disabled = false; go.textContent = "Öner"; }
});

$("wheel-spin-btn").addEventListener("click", () => {
  const films = wheelFilms();
  if (!films.length) { toast("Başkalarının eklediği film ya da dizi yok!", "wrn"); return; }
  const btn = $("wheel-spin-btn"), slice = Math.PI * 2 / films.length;
  const winner = Math.floor(Math.random() * films.length);
  // pointer sits at the top (-π/2): rotate so the winner's slice centre lands there
  const target = -Math.PI / 2 - winner * slice - slice / 2;
  const base = wheelAngle - ((wheelAngle - target) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
  const finalAngle = base - (5 + Math.floor(Math.random() * 3)) * Math.PI * 2;
  const startAngle = wheelAngle, duration = 4000 + Math.random() * 1000, t0 = performance.now();
  spinning = true; btn.disabled = true; $("wheel-result").style.display = "none";
  const ease = t => 1 - Math.pow(1 - t, 3.5);
  (function frame(now) {
    const t = Math.min((now - t0) / duration, 1);
    wheelAngle = startAngle + (finalAngle - startAngle) * ease(t);
    drawWheel(films);
    if (t < 1) requestAnimationFrame(frame);
    else { spinning = false; btn.disabled = false; showWinner(films[winner]); }
  })(t0);
});

/* ── CALENDAR ────────────────────────────────────────────────────── */
let calDate = new Date(), selKey = null, evData = {};

function renderTodayEvents() {
  const evs = evData[dayKey(new Date())], box = $("today-events-preview"), list = $("today-events-list");
  const n = evs ? Object.keys(evs).length : 0;
  $("cal-meta").textContent = n ? `bugün ${n} etkinlik` : "";
  if (!n) { box.style.display = "none"; return; }
  list.innerHTML = "";
  Object.values(evs).forEach(ev => {
    const item = el("div", "tev-item");
    if (ev.uploader) item.appendChild(badge(ev.uploader, "tev-badge"));
    item.appendChild(el("span", "tev-desc", ev.desc));
    list.appendChild(item);
  });
  box.style.display = "block";
}
function renderCal() {
  const y = calDate.getFullYear(), m = calDate.getMonth();
  $("cal-my").textContent = new Date(y, m).toLocaleString("tr-TR", { month: "long", year: "numeric" });
  const grid = $("cal-grid"); grid.innerHTML = "";
  const first = new Date(y, m, 1).getDay(), startI = first === 0 ? 6 : first - 1, days = new Date(y, m + 1, 0).getDate(), todayKey = dayKey(new Date());
  for (let i = 0; i < startI; i++) grid.appendChild(el("div", "cal-day faded"));
  for (let d = 1; d <= days; d++) {
    const key = dayKey(new Date(y, m, d)), div = el("div", "cal-day", d);
    if (key === todayKey) div.classList.add("today");
    if (evData[key]) div.classList.add("has-event");
    div.addEventListener("click", () => {
      selKey = key;
      $("ev-date-title").textContent = new Date(key + "T12:00").toLocaleDateString("tr-TR", { weekday: "long", day: "numeric", month: "long" });
      renderEvList(key); $("ev-modal").classList.add("on"); $("ev-desc").focus();
    });
    grid.appendChild(div);
  }
}
function renderEvList(key) {
  const c = $("ev-list"); c.innerHTML = "";
  const evs = evData[key];
  if (!evs) { const p = el("p", null, "Etkinlik yok."); p.style.cssText = "opacity:.5;font-size:.85rem;text-align:center;padding:10px 0"; c.appendChild(p); return; }
  Object.entries(evs).forEach(([k, ev]) => {
    const row = el("div", "ev-item"), left = el("div", "ev-item-left");
    if (ev.uploader) left.appendChild(badge(ev.uploader, "ev-item-badge"));
    left.appendChild(el("span", "ev-item-desc", ev.desc));
    row.appendChild(left);
    if (canDelete(ev)) {
      const del = el("button", "ev-del", "×"); del.setAttribute("aria-label", "Etkinliği sil");
      del.addEventListener("click", async () => {
        if (!await confirm2("Etkinliği silmek istiyor musun?")) return;
        try { await commit(dropActivity({ [`calendar_events/${key}/${k}`]: null }, k)); toast("Etkinlik silindi", "inf"); } catch (e) { toast("Silinemedi: " + errMsg(e), "err"); }
      });
      row.appendChild(del);
    }
    c.appendChild(row);
  });
}
$("ev-add").addEventListener("click", async () => {
  const desc = $("ev-desc").value.trim().slice(0, 200);
  if (!desc || !selKey || !me) return;
  try {
    const id = push(ref(db, `calendar_events/${selKey}`)).key;
    await commit(addActivity({ [`calendar_events/${selKey}/${id}`]: { desc, uploader: me.name, color: me.color, timestamp: Date.now() } },
      "event", id, { text: desc, day: selKey }));
    $("ev-desc").value = ""; toast("Etkinlik eklendi 📅", "ok");
  } catch (e) { toast("Eklenemedi: " + errMsg(e), "err"); }
});
$("ev-desc").addEventListener("keydown", e => { if (e.key === "Enter") $("ev-add").click(); });
$("cal-prev").addEventListener("click", () => { calDate.setMonth(calDate.getMonth() - 1, 1); renderCal(); });
$("cal-next").addEventListener("click", () => { calDate.setMonth(calDate.getMonth() + 1, 1); renderCal(); });
renderCal();

/* ── PHOTO GALLERIES ─────────────────────────────────────────────── */
// New photos are stored twice: a small thumbnail in the list (loads fast) and the full image
// in photos_full/<id>, fetched only when someone opens it. Only the newest PAGE photos load at first.
const PAGE = 12;
// The first version's nameless like counter on a photo (one per device); see reactions.js
function oldLikes(dbPath, id, count) {
  const key = "lkd_" + id, get1 = () => { try { return !!localStorage.getItem(key); } catch { return false; } };
  const old = { count: Number(count) || 0, get mine() { return get1(); }, async toggle() {
    const on = get1();
    await runTransaction(ref(db, `${dbPath}/${id}/reactions`), cur => on ? Math.max((cur || 0) - 1, 0) : (cur || 0) + 1);
    try { on ? localStorage.removeItem(key) : localStorage.setItem(key, "1"); } catch {}
    old.count = Math.max(old.count + (on ? -1 : 1), 0);
  } };
  return old;
}
function setupGallery(inputId, dbPath, galleryId, moreId, type) {
  const moreBtn = $(moreId), gal = $(galleryId);
  let items = [], limit = PAGE, unsub = null;

  function render() {
    gal.innerHTML = "";
    items.forEach((item, i) => {
      const wrap = el("div", "gallery-item");
      if (item.uploader) wrap.appendChild(badge(item.uploader, "ubadge"));
      if (isNew(type, item)) { wrap.classList.add("is-new"); wrap.appendChild(el("span", "new-tag on-photo", "YENİ")); }
      const img = el("img"); img.loading = "lazy"; img.alt = ""; img.src = safeImg(item.thumb || item.url) || "";
      img.addEventListener("click", () => openLB(items, i, dbPath));
      wrap.append(img, reactButton(item.id, type, type === "drink" ? "İçecek" : "Yemek", item.oldLikes));
      const nC = commentCount(item.id);
      if (nC) wrap.appendChild(el("span", "cmt-chip", `💬 ${nC}`));
      if (canDelete(item)) {
        const del = el("button", "del-btn", "🗑️"); del.setAttribute("aria-label", "Fotoğrafı sil");
        del.addEventListener("click", async e => {
          e.stopPropagation();
          if (!await confirm2("Bu fotoğrafı silmek istiyor musun?")) return;
          const changes = dropActivity({ [`${dbPath}/${item.id}`]: null, [`comments/${item.id}`]: null, [`likes/${item.id}`]: null, [`ai_food/${item.id}`]: null, [`ai_recipe/${item.id}`]: null }, item.id);
          if (item.thumb) changes[`photos_full/${item.id}`] = null;
          try { await commit(changes); toast("Fotoğraf silindi", "inf"); } catch (err) { toast("Silinemedi: " + errMsg(err), "err"); }
        });
        wrap.appendChild(del);
      }
      gal.appendChild(wrap);
    });
    moreBtn.style.display = items.length >= limit ? "block" : "none";
  }

  function subscribe() {
    if (unsub) unsub();
    unsub = onValue(query(ref(db, dbPath), limitToLast(limit)), snap => {
      const d = snap.val() || {};
      items = Object.keys(d).reverse().map(k => ({ id: k, ...d[k], oldLikes: oldLikes(dbPath, k, d[k].reactions) }));
      render();
    }, err => toast("Fotoğraflar yüklenemedi: " + errMsg(err), "err"));
  }
  moreBtn.addEventListener("click", () => { limit += PAGE; subscribe(); });

  const inp = $(inputId);
  inp.addEventListener("change", async () => {
    const file = inp.files[0]; if (!file || !me) return;
    const label = inp.closest("label"); label.style.opacity = ".55"; label.style.pointerEvents = "none";
    toast("Yükleniyor…", "inf", 6000);
    try {
      const [thumb, full] = await Promise.all([resizeToDataUrl(file, 480, .65), resizeToDataUrl(file, 1400, .8)]);
      const id = push(ref(db, dbPath)).key;
      await commit(addActivity({
        [`${dbPath}/${id}`]: { thumb, reactions: 0, uploader: me.name, color: me.color, timestamp: Date.now() },
        [`photos_full/${id}`]: { img: full, uploader: me.name }
      }, type, id));
      toast("Fotoğraf yüklendi 📸", "ok");
    } catch (e) { toast("Yükleme başarısız: " + errMsg(e), "err"); }
    finally { label.style.opacity = "1"; label.style.pointerEvents = ""; inp.value = ""; }
  });
  return { subscribe, render };
}
const foodGallery = setupGallery("food-in", "foods", "food-gallery", "food-more", "food");
const drinkGallery = setupGallery("drink-in", "drinks", "drink-gallery", "drink-more", "drink");

/* ── CURRENCY ────────────────────────────────────────────────────── */
async function fetchEurRates() {
  const sources = [
    ["https://api.frankfurter.app/latest?from=EUR&to=USD,TRY", d => d.rates],
    ["https://open.er-api.com/v6/latest/EUR", d => d.result === "success" && d.rates],
    ["https://api.exchangerate-api.com/v4/latest/EUR", d => d.rates]
  ];
  for (const [url, pick] of sources) {
    try { const r = await fetchWithTimeout(url, 5000); if (r.ok) { const rates = pick(await r.json()); if (rates?.USD && rates?.TRY) return { usd: rates.USD, tryR: rates.TRY }; } } catch {}
  }
  return null;
}
async function fetchGoldPrice(usdTry) {
  try { const r = await fetchWithTimeout("https://api.gold-api.com/price/XAU", 4000); if (r.ok) { const d = await r.json(); if (d.price) return Math.round(d.price / 31.1035 * usdTry); } } catch {}
  return null;
}
async function updateCurrency() {
  const usdEl = document.querySelector("#eur-usd span"), tryEl = document.querySelector("#eur-try span"), goldEl = document.querySelector("#gram-gold span");
  const rates = await fetchEurRates();
  if (!rates) { [usdEl, tryEl, goldEl].forEach(e => { if (e.classList.contains("cur-loading")) e.textContent = "—"; }); setTimeout(updateCurrency, 30000); return; }
  usdEl.textContent = rates.usd.toFixed(2); tryEl.textContent = rates.tryR.toFixed(2);
  usdEl.classList.remove("cur-loading"); tryEl.classList.remove("cur-loading");
  const gold = await fetchGoldPrice(rates.tryR / rates.usd);
  goldEl.textContent = gold ? gold.toLocaleString("tr-TR") + " TL" : "—"; goldEl.classList.remove("cur-loading");
}

/* ── START ───────────────────────────────────────────────────────── */
// A notification links to e.g. rucht.github.io/#films: open that section (and its mobile tab).
const HASH_TAB = { films: "films", calendar: "cal", wheel: "films", song: "song", food: "home", drink: "home" };
function openFromHash() {
  const [key, photoId] = location.hash.slice(1).split("/");
  if (!key || !document.querySelector(`details.panel[data-panel="${key}"]`)) return;
  document.querySelector(`.tab[data-tab="${HASH_TAB[key] || "home"}"]`)?.click();
  setTimeout(() => openPanel(key), 150);
  history.replaceState(null, "", location.pathname);
  // a comment notification links to #food/<photoId>: open that photo
  if (key === "films" && photoId && /^[\w-]+$/.test(photoId))
    get(ref(db, `films/${photoId}`)).then(s => { if (s.exists()) openFilmComments({ id: photoId, ...s.val() }); }).catch(() => {});
  if (key === "song" && /^\d{4}-\d\d-\d\d$/.test(photoId || ""))
    get(ref(db, `song_days/${photoId}`)).then(s => { if (s.exists()) openSongComments(photoId, s.val()); }).catch(() => {});
  const path = { food: "foods", drink: "drinks" }[key];
  if (path && photoId && /^[\w-]+$/.test(photoId)) {
    get(ref(db, `${path}/${photoId}`)).then(s => { if (s.exists()) openLB([{ id: photoId, ...s.val(), oldLikes: oldLikes(path, photoId, s.val().reactions) }], 0, path); }).catch(() => {});
  }
}

// Public data (clock, weather, sky, currency, holidays) runs right away; group data only after login.
const cities = initCities();
initNewYear();
updateCurrency(); setInterval(updateCurrency, 60 * 60 * 1000);
loadTodayHolidays().then(map => cities.setHolidays(map)).catch(() => {});
initPanels();
onPanelOpen("holidays", () => initHolidays());

function startData() {
  initActivity(() => { renderFilms(); foodGallery.render(); drinkGallery.render(); });
  initPush();
  initPhotoExtras(() => { foodGallery.render(); drinkGallery.render(); renderFilms(); renderSong(); });
  onReactions(() => { foodGallery.render(); drinkGallery.render(); renderFilms(); renderSong(); }); initReactions();
  openFromHash();
  cities.subscribePhotos();
  initPresence();
  initQuiz();
  initWrapped();
  initSong();
  onPanelOpen("stats", () => initStats());
  onPanelOpen("food", () => foodGallery.subscribe());
  onPanelOpen("drink", () => drinkGallery.subscribe());
  onValue(ref(db, "films"), snap => {
    const d = snap.val() || {};
    allFilms = Object.keys(d).map(k => ({ id: k, ...d[k] })).sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
    renderFilms(); renderWheel();
    const nS = allFilms.filter(isSeries).length;
    $("films-meta").textContent = `${allFilms.length - nS} film${nS ? ` · ${nS} dizi` : ""}`;
  });
  onValue(ref(db, "calendar_events"), snap => {
    evData = snap.val() || {};
    renderCal(); renderTodayEvents();
    if (selKey && $("ev-modal").classList.contains("on")) renderEvList(selKey);
  });
}
