import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js";
import { getDatabase, ref, onValue, get, push, update, remove, runTransaction, query, limitToLast }
  from "https://www.gstatic.com/firebasejs/11.6.0/firebase-database.js";
import { getAuth, GoogleAuthProvider, signInWithPopup, onAuthStateChanged, signOut }
  from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";
import { FIREBASE_CONFIG, USERS, CITIES } from "./config.js?v=4";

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
async function showLB(i) {
  lbIdx = (i + lbItems.length) % lbItems.length;
  const item = lbItems[lbIdx], idx = lbIdx;
  lbImg.src = safeImg(item.thumb || item.url) || "";
  if (!item.thumb) return;                       // old photos: the stored image already is the full one
  let full = fullCache.get(item.id);
  if (!full) {
    try { full = (await get(ref(db, `photos_full/${item.id}`))).val()?.img; if (full) fullCache.set(item.id, full); } catch {}
  }
  if (full && idx === lbIdx) lbImg.src = safeImg(full) || lbImg.src;
}
function openLB(items, i, dbPath) {
  lbItems = items; lbDbPath = dbPath; lb.classList.add("on");
  const multi = items.length > 1;
  $("lb-prev").style.display = $("lb-next").style.display = multi ? "flex" : "none";
  showLB(i);
}
$("lb-close").addEventListener("click", () => lb.classList.remove("on"));
lb.addEventListener("click", e => { if (e.target === lb) lb.classList.remove("on"); });
$("lb-prev").addEventListener("click", e => { e.stopPropagation(); showLB(lbIdx - 1); });
$("lb-next").addEventListener("click", e => { e.stopPropagation(); showLB(lbIdx + 1); });
document.addEventListener("keydown", e => {
  if (!lb.classList.contains("on")) return;
  if (e.key === "Escape") lb.classList.remove("on");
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

/* ── AUTH ────────────────────────────────────────────────────────── */
let me = null;              // { uid, name, color, light }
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
  me = { uid, ...userInfo(name) };
  const chip = $("user-chip");
  chip.textContent = me.name; chip.style.background = me.color; chip.style.color = me.light ? "#000" : "#fff";
  chip.classList.add("on");
  showCard(null);
  if (!started) { started = true; startData(); }
  else { renderFilms(); renderWheel(); }
}

/* ── STAR PICKER ─────────────────────────────────────────────────── */
let starRating = 0;
const starBox = $("stars-film"), starVal = $("starval-film");
function paintStars(v) {
  [...starBox.children].forEach((b, i) => b.classList.toggle("on", i < v));
  starVal.textContent = v > 0 ? v + " ★" : "—";
}
for (let s = 1; s <= 5; s++) {
  const b = el("button", null, "★"); b.type = "button"; b.setAttribute("aria-label", `${s} yıldız`);
  b.addEventListener("mouseenter", () => paintStars(s));
  b.addEventListener("mouseleave", () => paintStars(starRating));
  b.addEventListener("click", () => { starRating = starRating === s ? 0 : s; paintStars(starRating); });
  starBox.appendChild(b);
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

$("film-url").addEventListener("keydown", e => { if (e.key === "Enter") $("film-add").click(); });
$("film-add").addEventListener("click", async () => {
  const urlEl = $("film-url"), btn = $("film-add");
  let raw = urlEl.value.trim();
  if (!raw) { toast("Link gir!", "wrn"); return; }
  if (!/^https?:\/\//i.test(raw)) raw = "https://" + raw;
  raw = raw.replace(/^http:\/\//i, "https://");
  const url = safeUrl(raw);
  if (!url) { toast("Geçersiz link", "err"); return; }
  btn.textContent = "⏳"; btn.disabled = true;
  try {
    const meta = await fetchFilmMeta(url);
    await push(ref(db, "films"), { url, title: meta.title, img: meta.img, rating: starRating || "?", timestamp: Date.now(), uploader: me.name, color: me.color });
    toast("Film eklendi 🎬", "ok"); urlEl.value = ""; starRating = 0; paintStars(0);
  } catch (e) { toast("Film eklenemedi: " + errMsg(e), "err"); }
  finally { btn.textContent = "+"; btn.disabled = false; }
});

let allFilms = [];
const canDelete = item => me && (!item.uploader || item.uploader === me.name);

function mkFilm(f) {
  const div = el("div", "film-item");
  if (f.uploader) div.appendChild(badge(f.uploader, "ubadge"));
  const img = el("img", "film-poster"); img.loading = "lazy"; img.alt = ""; img.src = safeImg(f.img) || PLACEHOLDER;
  const info = el("div", "film-info");
  const t = el("div", "film-title-txt"), href = safeUrl(f.url);
  if (href) { const a = el("a", null, f.title || "Film"); a.href = href; a.target = "_blank"; a.rel = "noopener noreferrer"; a.style.cssText = "color:inherit;text-decoration:none"; t.appendChild(a); }
  else t.textContent = f.title || "Film";
  info.append(t, el("div", "film-star", `⭐ ${f.rating ?? "?"}`));
  div.append(img, info);
  if (canDelete(f)) {
    const d = el("button", "del-film-btn", "×"); d.setAttribute("aria-label", "Filmi sil");
    d.addEventListener("click", async () => {
      if (!await confirm2("Bu filmi silmek istiyor musun?")) return;
      try { await remove(ref(db, `films/${f.id}`)); toast("Film silindi", "inf"); } catch (e) { toast("Silinemedi: " + errMsg(e), "err"); }
    });
    div.appendChild(d);
  }
  return div;
}
function renderFilms() {
  const list = $("film-list"); list.innerHTML = "";
  if (!allFilms.length) { list.appendChild(el("p", null, "Henüz film yok.")).style.cssText = "text-align:center;opacity:.6;font-size:.8rem"; return; }
  allFilms.forEach(f => list.appendChild(mkFilm(f)));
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
    let title = f.title || "Film"; if (title.length > maxLen) title = title.slice(0, maxLen) + "…";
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
  const img = el("img"); img.alt = ""; img.src = safeImg(w.img) || PLACEHOLDER;
  const by = el("div", "wr-uploader", "Öneren: "); by.appendChild(el("strong", null, w.uploader || "?"));
  box.append(img, el("div", "wr-title", w.title || "Film"), el("div", "wr-rating", `⭐ ${w.rating ?? "?"}`), by);
  const href = safeUrl(w.url);
  if (href) { const a = el("a", "wr-link", "Filme Git →"); a.href = href; a.target = "_blank"; a.rel = "noopener noreferrer"; box.appendChild(a); }
}
$("wheel-spin-btn").addEventListener("click", () => {
  const films = wheelFilms();
  if (!films.length) { toast("Başkalarının eklediği film yok!", "wrn"); return; }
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
const dayKey = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

function renderTodayEvents() {
  const evs = evData[dayKey(new Date())], box = $("today-events-preview"), list = $("today-events-list");
  if (!evs || !Object.keys(evs).length) { box.style.display = "none"; return; }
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
        try { await remove(ref(db, `calendar_events/${key}/${k}`)); toast("Etkinlik silindi", "inf"); } catch (e) { toast("Silinemedi: " + errMsg(e), "err"); }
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
    await push(ref(db, `calendar_events/${selKey}`), { desc, uploader: me.name, color: me.color, timestamp: Date.now() });
    $("ev-desc").value = ""; toast("Etkinlik eklendi 📅", "ok");
  } catch (e) { toast("Eklenemedi: " + errMsg(e), "err"); }
});
$("ev-desc").addEventListener("keydown", e => { if (e.key === "Enter") $("ev-add").click(); });
$("cal-prev").addEventListener("click", () => { calDate.setMonth(calDate.getMonth() - 1, 1); renderCal(); });
$("cal-next").addEventListener("click", () => { calDate.setMonth(calDate.getMonth() + 1, 1); renderCal(); });
renderCal();

/* ── CITIES ──────────────────────────────────────────────────────── */
const WX = { 0: "☀️ Açık", 1: "🌤 Az bulutlu", 2: "⛅ Parçalı bulutlu", 3: "☁️ Kapalı", 45: "🌫 Sis", 48: "🌫 Kırağılı sis",
  51: "🌦 Çisenti", 53: "🌦 Çisenti", 55: "🌦 Yoğun çisenti", 61: "🌦 Hafif yağmur", 63: "🌧 Yağmur", 65: "🌧 Sağanak",
  71: "🌨 Hafif kar", 73: "🌨 Kar", 75: "❄️ Yoğun kar", 77: "🌨 Kar taneleri", 80: "🌧 Sağanak", 81: "🌧 Sağanak", 82: "⛈ Şiddetli sağanak",
  85: "🌨 Kar sağanağı", 86: "🌨 Kar sağanağı", 95: "⛈ Fırtına", 96: "⛈ Dolulu fırtına", 99: "⛈ Dolulu fırtına" };

CITIES.forEach(city => {
  const card = el("div", "city-card"), wrap = el("div", "city-img-wrap skeleton");
  const img = el("img", "loading"); img.alt = city.name;
  const setImg = url => {
    const tmp = new Image();
    tmp.onload = () => { img.src = url; img.classList.remove("loading"); wrap.classList.remove("skeleton"); };
    tmp.onerror = () => { if (url !== city.img) setImg(city.img); };
    tmp.src = url;
  };
  const prog = el("div", "up-overlay"); prog.append(el("div", "spinner"), el("span", "up-txt", "Yükleniyor…"));
  wrap.append(img, prog);
  const info = el("div", "city-info");
  city.timeEl = el("p", "city-time", "--:--"); city.tempEl = el("p", "city-temp", "-- °C"); city.condEl = el("p", "city-cond", "--");
  info.append(el("h3", null, city.name), city.timeEl, city.tempEl, city.condEl);
  const actions = el("div", "city-actions"), lbl = el("label", "upload-label-btn", "📷 Fotoğraf");
  const fileIn = el("input"); fileIn.type = "file"; fileIn.accept = "image/*"; fileIn.hidden = true;
  lbl.appendChild(fileIn); actions.appendChild(lbl); info.appendChild(actions);
  card.append(wrap, info); $("cities").appendChild(card);
  setImg(city.img);
  fileIn.addEventListener("change", async () => {
    const file = fileIn.files[0]; if (!file || !me) return; prog.classList.add("on");
    try { await update(ref(db, `cities/${city.key}`), { img: await resizeToDataUrl(file, 800, .72) }); toast(`${city.name} güncellendi ✅`, "ok"); }
    catch (e) { toast("Yükleme başarısız: " + errMsg(e), "err"); }
    finally { prog.classList.remove("on"); fileIn.value = ""; }
  });
  city.subscribe = () => onValue(ref(db, `cities/${city.key}/img`), s => { const u = safeImg(s.val()); if (u) setImg(u); });
});

async function updateWeather() {
  await Promise.all(CITIES.map(async city => {
    try {
      const r = await fetchWithTimeout(`https://api.open-meteo.com/v1/forecast?latitude=${city.lat}&longitude=${city.lon}&current_weather=true`);
      const w = (await r.json()).current_weather;
      city.tempEl.textContent = `${Math.round(w.temperature)} °C`; city.condEl.textContent = WX[w.weathercode] || "—";
    } catch {}
  }));
}
function updateTime() {
  const now = new Date();
  CITIES.forEach(c => c.timeEl.textContent = now.toLocaleTimeString("tr-TR", { timeZone: c.tz, hour: "2-digit", minute: "2-digit" }));
}

/* ── PHOTO GALLERIES ─────────────────────────────────────────────── */
// New photos are stored twice: a small thumbnail in the list (loads fast) and the full image
// in photos_full/<id>, fetched only when someone opens it. Only the newest PAGE photos load at first.
const PAGE = 12;
function setupGallery(inputId, dbPath, galleryId, moreId, emoji) {
  const moreBtn = $(moreId), gal = $(galleryId);
  let items = [], limit = PAGE, unsub = null;

  function render() {
    gal.innerHTML = "";
    items.forEach((item, i) => {
      const wrap = el("div", "gallery-item");
      if (item.uploader) wrap.appendChild(badge(item.uploader, "ubadge"));
      const img = el("img"); img.loading = "lazy"; img.alt = ""; img.src = safeImg(item.thumb || item.url) || "";
      img.addEventListener("click", () => openLB(items, i, dbPath));
      const react = el("button", "react-btn", `${emoji} ${item.reactions ? (item.reactions > 8 ? "8+" : item.reactions) : ""}`);
      if (localStorage.getItem("lkd_" + item.id)) react.classList.add("liked");
      react.addEventListener("click", e => {
        e.stopPropagation();
        const key = "lkd_" + item.id, liked = localStorage.getItem(key);
        runTransaction(ref(db, `${dbPath}/${item.id}/reactions`), cur => liked ? Math.max((cur || 0) - 1, 0) : (cur || 0) + 1)
          .then(() => liked ? localStorage.removeItem(key) : localStorage.setItem(key, "1"))
          .catch(err => toast(errMsg(err), "err"));
      });
      wrap.append(img, react);
      if (canDelete(item)) {
        const del = el("button", "del-btn", "🗑️"); del.setAttribute("aria-label", "Fotoğrafı sil");
        del.addEventListener("click", async e => {
          e.stopPropagation();
          if (!await confirm2("Bu fotoğrafı silmek istiyor musun?")) return;
          const changes = { [`${dbPath}/${item.id}`]: null };
          if (item.thumb) changes[`photos_full/${item.id}`] = null;
          try { await update(ref(db), changes); toast("Fotoğraf silindi", "inf"); } catch (err) { toast("Silinemedi: " + errMsg(err), "err"); }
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
      items = Object.keys(d).reverse().map(k => ({ id: k, ...d[k] }));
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
      await update(ref(db), {
        [`${dbPath}/${id}`]: { thumb, reactions: 0, uploader: me.name, color: me.color, timestamp: Date.now() },
        [`photos_full/${id}`]: { img: full, uploader: me.name }
      });
      toast("Fotoğraf yüklendi 📸", "ok");
    } catch (e) { toast("Yükleme başarısız: " + errMsg(e), "err"); }
    finally { label.style.opacity = "1"; label.style.pointerEvents = ""; inp.value = ""; }
  });
  return { subscribe, render };
}
const foodGallery = setupGallery("food-in", "foods", "food-gallery", "food-more", "😋");
const drinkGallery = setupGallery("drink-in", "drinks", "drink-gallery", "drink-more", "🍹");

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
// Public data (clock, weather, currency) runs right away; group data only after login.
updateTime(); setInterval(updateTime, 1000);
updateWeather(); setInterval(updateWeather, 10 * 60 * 1000);
updateCurrency(); setInterval(updateCurrency, 60 * 60 * 1000);

function startData() {
  CITIES.forEach(c => c.subscribe());
  foodGallery.subscribe(); drinkGallery.subscribe();
  onValue(ref(db, "films"), snap => {
    const d = snap.val() || {};
    allFilms = Object.keys(d).map(k => ({ id: k, ...d[k] })).sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
    renderFilms(); renderWheel();
  });
  onValue(ref(db, "calendar_events"), snap => {
    evData = snap.val() || {};
    renderCal(); renderTodayEvents();
    if (selKey && $("ev-modal").classList.contains("on")) renderEvList(selKey);
  });
}
