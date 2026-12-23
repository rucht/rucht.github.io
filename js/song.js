// "Günün Şarkısı": everyone adds songs to a pool (songs/<id>); each day (Turkey time) one of them is the
// song of the day (song_days/<day>). The first visitor of a day writes the pick, which song-core.js works
// out the same way on every device; the database accepts only one per day.
import { ref, onValue, push, set, remove, serverTimestamp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-database.js";
import { db, $, el, badge, toast, confirm2, errMsg, safeUrl, state, trDayKey, fetchWithTimeout } from "./core.js?v=32";
import { likeButton, likesReady, likedText } from "./likes.js?v=32";
import { commentButton, openSongComments } from "./photo-extras.js?v=32";
import { pickSong, songKey, openLinks, addDays, dayStart } from "./song-core.js?v=32";

const MAX_WAITING = 40;                        // songs one person can have waiting in the pool
const ua = navigator.userAgent;
const platform = /Android/i.test(ua) ? "android" : /iPhone|iPad|iPod/.test(ua) || (/Mac/.test(ua) && navigator.maxTouchPoints > 1) ? "ios" : /Mac/.test(ua) ? "mac" : "other";
let songs = null, days = null, failed = false, writing = false, seq = 0, timer = null;

const me = () => state.me?.name;
const cover = (u, size) => String(u || "").replace(/(dzcdn\.net\/.*)\/\d+x\d+-/, size > 200 ? "$1/500x500-" : "$1/250x250-").replace(/\/\d+x\d+(bb)?\.(jpg|png|webp)$/, `/${size}x${size}bb.jpg`);
function art(s, cls, size) {
  const box = el("div", cls), src = safeUrl(cover(s.art, size));
  if (src) { const i = el("img"); i.alt = ""; i.src = src; i.onerror = () => i.remove(); box.appendChild(i); }
  return box;
}
const played = () => new Set(Object.values(days || {}).map(d => d.id));

/* ── picking today's song ────────────────────────────────────────── */
async function ensureToday() {
  const today = trDayKey();
  if (!me() || !songs || !days || days[today] || writing) return;
  const id = pickSong(songs, days, today);
  if (!songs[id]) return;
  writing = true;
  const s = await withApple(songs[id]);
  const rec = { id, by: s.by, title: s.title, artist: s.artist, start: dayStart(today), t: serverTimestamp() };
  ["art", "appleSong", "appleAlbum", "cc", "spotify", "ytm"].forEach(k => { if (s[k]) rec[k] = s[k]; });
  try { await set(ref(db, `song_days/${today}`), rec); } catch {}     // someone else was first: their pick arrives by itself
  finally { writing = false; }
}

export function initSong() {
  const fail = () => { failed = true; render(); };
  onValue(ref(db, "songs"), s => { songs = s.val() || {}; render(); ensureToday(); }, fail);
  onValue(ref(db, "song_days"), s => { days = s.val() || {}; render(); ensureToday(); }, fail);
  let last = trDayKey();
  setInterval(() => { if (trDayKey() !== last) { last = trDayKey(); render(); } ensureToday(); }, 30000);
  document.querySelector('.tab[data-tab="song"]').addEventListener("click", markSeen);
  $("sg-form").addEventListener("submit", e => { e.preventDefault(); clearTimeout(timer); search(); });
  $("sg-q").addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(search, 400); });
  ["sg-add", "sg-open"].forEach(m => $(m + "-close").addEventListener("click", () => $(m).classList.remove("on")));
}
// Red dot on the phone tab until today's song has been looked at
const seenKey = () => { try { return localStorage.getItem("song:seen"); } catch { return null; } };
function markSeen() { try { if (days?.[trDayKey()]) localStorage.setItem("song:seen", trDayKey()); } catch {} dot(); }
function dot() { document.querySelector('.tab[data-tab="song"]').classList.toggle("song-new", !!days?.[trDayKey()] && seenKey() !== trDayKey()); }

/* ── the card ────────────────────────────────────────────────────── */
export const renderSong = () => { if (songs && days) render(); };
function render() {
  const box = $("song-body"); if (!box) return;
  box.innerHTML = "";
  if (failed) { box.appendChild(el("p", "qz-note", "Günün şarkısı birazdan açılıyor. Sayfayı biraz sonra yenile.")); return; }
  if (!songs || !days) { box.appendChild(el("p", "qz-note", "Yükleniyor…")); return; }
  const today = trDayKey(), s = days[today];
  if (s) {
    const b = el("button", "sg-card"); b.type = "button"; b.setAttribute("aria-label", `${s.title}, ${s.artist}: uygulamada aç`);
    const play = el("span", "sg-play", "▶"), pic = art(s, "sg-art", 600); pic.appendChild(play);
    b.append(pic, el("span", "sg-title", s.title), el("span", "sg-artist", s.artist));
    b.addEventListener("click", () => openChooser(s));
    const by = el("div", "sg-by"); by.append(badge(s.by, "fbadge"), el("span", null, "önerdi"));
    box.append(b, by);
    if (likesReady()) {                          // comments on songs came with the same rules as the likes
      const bar = el("div", "sg-social"); bar.append(likeButton(today, s.title, "Beğen"), commentButton(today, s.title, () => openSongComments(today, s))); box.appendChild(bar);
      const t = likedText(today); if (t) box.appendChild(el("p", "liked", t));
    }
  } else box.appendChild(el("p", "qz-note", Object.keys(songs).length ? "Bugünün şarkısı seçiliyor…" : "Havuz boş. İlk şarkıyı ekle, hemen bugünün şarkısı olsun!"));

  const addBtn = el("button", "sg-addbtn", "＋ Havuza şarkı ekle"); addBtn.type = "button";
  addBtn.addEventListener("click", () => { $("sg-q").value = ""; $("sg-results").innerHTML = ""; $("sg-add").classList.add("on"); $("sg-q").focus(); });
  box.appendChild(addBtn);

  const done = played(), waiting = Object.entries(songs).filter(([id]) => !done.has(id)), mine = waiting.filter(([, x]) => x.by === me());
  const n = {}; waiting.forEach(([, x]) => { n[x.by] = (n[x.by] || 0) + 1; });
  if (waiting.length) {
    const p = el("div", "sg-pool"); p.appendChild(el("span", null, `Sırada ${waiting.length} şarkı:`));
    Object.entries(n).sort((a, b) => b[1] - a[1]).forEach(([name, c]) => p.append(badge(name, "fbadge"), el("span", null, String(c))));
    box.appendChild(p);
  } else if (s) box.appendChild(el("p", "sg-pool", "Sırada yeni şarkı yok. Eklenmezse eskiler yeniden çalar."));
  if (mine.length) {
    const d = el("details", "sg-more"); d.appendChild(el("summary", null, `Benim şarkılarım (${mine.length})`));
    mine.sort((a, b) => (b[1].t || 0) - (a[1].t || 0)).forEach(([id, x]) => {
      const x2 = el("button", "lbc-del", "×"); x2.type = "button"; x2.setAttribute("aria-label", `${x.title} şarkısını havuzdan çıkar`);
      x2.addEventListener("click", async () => {
        if (!await confirm2(`“${x.title}” havuzdan çıkarılsın mı?`, "Çıkar")) return;
        try { await remove(ref(db, `songs/${id}`)); } catch (e) { toast("Çıkarılamadı: " + errMsg(e), "err"); }
      });
      d.appendChild(row(x, x2));
    });
    keepOpen(d, "mine"); box.appendChild(d);
  }
  const old = Object.keys(days).filter(k => k < today).sort().reverse().slice(0, 7);
  if (old.length) {
    const d = el("details", "sg-more"); d.appendChild(el("summary", null, "Önceki günler"));
    old.forEach(k => { const end = el("div", "sg-end"); end.appendChild(badge(days[k].by, "fbadge"));
      if (likesReady()) end.append(likeButton(k, days[k].title), commentButton(k, days[k].title, () => openSongComments(k, days[k]), "💬"));
      const r = row(days[k], end); r.classList.add("link"); r.tabIndex = 0; r.setAttribute("role", "button");
      r.addEventListener("click", () => openChooser(days[k])); r.addEventListener("keydown", e => { if (e.key === "Enter" && e.target === r) openChooser(days[k]); }); d.appendChild(r); });
    keepOpen(d, "old"); box.appendChild(d);
  }
  dot(); if (document.body.dataset.tab === "song") markSeen();
}
const open = {};
function keepOpen(d, k) { d.open = !!open[k]; d.addEventListener("toggle", () => { open[k] = d.open; }); }
function row(s, end) {
  const r = el("div", "sg-row"), i = el("div", "sg-info");
  i.append(el("div", "sg-rt", s.title), el("div", "sg-ra", s.artist));
  r.append(art(s, "sg-thumb", 100), i); if (end) r.appendChild(end);
  return r;
}

/* ── "open it in…" ───────────────────────────────────────────────── */
const APPS = [["spotify", "Spotify"], ["apple", "Apple Music"], ["ytm", "YouTube Music"]];
async function openChooser(s) {
  showChooser(s);
  if (s.appleSong) return;
  const x = await withApple(s);                 // swap Apple's search link for the exact song once it's found
  if (x.appleSong && shown === s) showChooser(x);
}
let shown = null;
function showChooser(s) {
  shown = s;
  const L = openLinks(s, platform), box = $("sg-apps");
  $("sg-open-song").replaceChildren(row(s));
  box.innerHTML = "";
  APPS.forEach(([k, name]) => {
    const r = el("div", "sg-app"), a = el("a", "sg-go " + k, name);
    const side = L.desktop[k] ? [L.desktop[k], "uygulama"] : L.app[k] !== L.web[k] ? [L.web[k], "web"] : null;
    a.href = L.app[k]; r.appendChild(a);
    if (side) { const w = el("a", "sg-web", side[1]); w.href = side[0]; w.setAttribute("aria-label", `${name}: ${side[1]} ile aç`); r.appendChild(w); }
    r.querySelectorAll("a").forEach(x => { x.rel = "noopener noreferrer"; if (x.href.startsWith("https:")) x.target = "_blank"; });
    box.appendChild(r);
  });
  $("sg-open").classList.add("on");
}

/* ── adding a song ───────────────────────────────────────────────── */
// Song search with two sources, because Apple's doesn't answer every iPhone:
//   1. Apple's iTunes Search API (two addresses); gives the exact Apple Music song
//   2. Deezer's catalogue. It only answers as a script, so that runs in a sandboxed frame that can't touch this page.
const APPLE = ["https://itunes.apple.com/search?", "https://itunes.apple.com/WebObjects/MZStoreServices.woa/ws/wsSearch?"];
let appleUrl = 0;                              // the address that works on this device; APPLE.length = none
async function apple(q, cc) {
  for (; appleUrl < APPLE.length; appleUrl++) {
    try {
      const r = await fetchWithTimeout(`${APPLE[appleUrl]}media=music&entity=song&limit=12&country=${cc}&term=${encodeURIComponent(q)}`, 6000);
      if (!r.ok) throw new Error("HTTP " + r.status);
      return ((await r.json()).results || []).filter(x => x.trackName && x.artistName).map(x => ({
        title: String(x.trackName).slice(0, 150), artist: String(x.artistName).slice(0, 150), art: x.artworkUrl100 || "",
        appleSong: String(x.trackId || ""), appleAlbum: String(x.collectionId || ""), cc: cc.toLowerCase(),
      }));
    } catch (e) { console.warn("Apple search failed", appleUrl, e); }
  }
  setTimeout(() => { appleUrl = 0; }, 600000);  // maybe it was only busy: try again in 10 minutes
  throw new Error("Apple search unavailable");
}
function deezer(q) {
  return new Promise((resolve, reject) => {
    const f = document.createElement("iframe"), url = `https://api.deezer.com/search?limit=12&output=jsonp&callback=cb&q=${encodeURIComponent(q)}`;
    const done = (err, v) => { removeEventListener("message", on); clearTimeout(t); f.remove(); err ? reject(err) : resolve(v); };
    const on = e => { if (e.source === f.contentWindow) Array.isArray(e.data) ? done(null, e.data) : done(new Error("Bağlantı kurulamadı")); };
    const t = setTimeout(() => done(new Error("Zaman aşımı")), 9000);
    addEventListener("message", on);
    f.setAttribute("sandbox", "allow-scripts"); f.hidden = true;
    f.srcdoc = `<script>function cb(d){parent.postMessage((d.data||[]).map(function(x){return{title:x.title,artist:x.artist&&x.artist.name,art:x.album&&x.album.cover_medium}}),"*")}</` +
      `script><script src="${url.replace(/&/g, "&amp;")}" onerror="parent.postMessage(0,'*')"></` + "script>";
    document.body.appendChild(f);
  }).then(l => l.filter(x => x?.title && x.artist).map(x => ({ title: String(x.title).slice(0, 150), artist: String(x.artist).slice(0, 150), art: String(x.art || "") })));
}
async function findSongs(q) {
  let list = [];
  try { list = await apple(q, "TR"); if (list.length < 4) list = list.concat(await apple(q, "US")); } catch {}
  return list.length ? list : deezer(q);
}
// The exact Apple Music song for one that was found on Deezer (left out when Apple doesn't answer here)
async function withApple(s) {
  if (s.appleSong) return s;
  try {
    const hit = (await apple(`${s.artist} ${s.title}`, "TR")).find(x => songKey(x) === songKey(s));
    return hit ? { ...s, appleSong: hit.appleSong, appleAlbum: hit.appleAlbum, cc: hit.cc } : s;
  } catch { return s; }
}
async function search() {
  const q = $("sg-q").value.trim(), out = $("sg-results"), my = ++seq;
  if (q.length < 2) { out.innerHTML = ""; return; }
  out.replaceChildren(el("p", "qz-note", "Aranıyor…"));
  try {
    let list = await findSongs(q);
    if (my !== seq) return;
    const seen = new Set(); list = list.filter(s => !seen.has(songKey(s)) && seen.add(songKey(s))).slice(0, 8);
    out.innerHTML = "";
    if (!list.length) out.appendChild(el("p", "qz-note", "Bulunamadı. Şarkı ve sanatçı adını birlikte dene."));
    list.forEach(s => {
      const b = el("button", "sg-res"), tag = el("span", "sg-tag", inPool(s) ? "✓ Havuzda" : "Ekle"); b.type = "button"; b.disabled = !!inPool(s);
      b.appendChild(row(s, tag)); b.addEventListener("click", () => add(s, b, tag)); out.appendChild(b);
    });
  } catch (e) { if (my === seq) out.replaceChildren(el("p", "qz-note", "Arama şu an çalışmıyor. İnternetini kontrol edip tekrar dene.")); }
}
const inPool = s => Object.values(songs || {}).some(x => songKey(x) === songKey(s));
// One tap adds the song; the window stays open so several can be added in a row.
async function add(s, btn, tag) {
  if (!me() || btn.disabled) return;
  if (inPool(s)) { btn.disabled = true; tag.textContent = "✓ Havuzda"; return; }
  const done = played();
  if (Object.entries(songs || {}).filter(([id, x]) => x.by === me() && !done.has(id)).length >= MAX_WAITING) { toast(`Sırada en fazla ${MAX_WAITING} şarkın olabilir`, "wrn"); return; }
  btn.disabled = true; tag.textContent = "…";
  try {
    const rec = { title: s.title, artist: s.artist, by: me(), t: serverTimestamp() };
    ["art", "appleSong", "appleAlbum", "cc"].forEach(k => { if (s[k]) rec[k] = s[k]; });
    await set(push(ref(db, "songs")), rec);
    tag.textContent = "✓ Eklendi";
  } catch (e) { toast("Eklenemedi: " + errMsg(e), "err"); btn.disabled = false; tag.textContent = "Ekle"; }
}
