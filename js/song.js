// "Günün Şarkısı": everyone adds songs to a pool (songs/<id>); each day (Turkey time) one of them is the
// song of the day (song_days/<day>). The first visitor of a day writes the pick, which song-core.js works
// out the same way on every device; the database accepts only one per day. Song search: Apple's iTunes Search API.
import { ref, onValue, push, set, remove, serverTimestamp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-database.js";
import { db, $, el, badge, toast, confirm2, errMsg, safeUrl, state, trDayKey, fetchWithTimeout } from "./core.js?v=29";
import { pickSong, songKey, parseSongLink, openLinks, addDays, dayStart } from "./song-core.js?v=29";

const MAX_WAITING = 40;                        // songs one person can have waiting in the pool
const ua = navigator.userAgent;
const platform = /Android/i.test(ua) ? "android" : /iPhone|iPad|iPod/.test(ua) || (/Mac/.test(ua) && navigator.maxTouchPoints > 1) ? "ios" : /Mac/.test(ua) ? "mac" : "other";
let songs = null, days = null, failed = false, writing = false, chosen = null, seq = 0, timer = null;

const me = () => state.me?.name;
const cover = (u, size) => String(u || "").replace(/\/\d+x\d+(bb)?\.(jpg|png|webp)$/, `/${size}x${size}bb.jpg`);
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
  const id = pickSong(songs, days, today), s = songs[id];
  if (!s) return;
  writing = true;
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
  $("sg-form").addEventListener("submit", e => { e.preventDefault(); chosen ? add() : search(); });
  $("sg-q").addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(search, 400); });
  $("sg-link").addEventListener("input", linkHint);
  $("sg-back").addEventListener("click", () => choose(null));
  ["sg-add", "sg-open"].forEach(m => $(m + "-close").addEventListener("click", () => $(m).classList.remove("on")));
}
// Red dot on the phone tab until today's song has been looked at
const seenKey = () => { try { return localStorage.getItem("song:seen"); } catch { return null; } };
function markSeen() { try { if (days?.[trDayKey()]) localStorage.setItem("song:seen", trDayKey()); } catch {} dot(); }
function dot() { document.querySelector('.tab[data-tab="song"]').classList.toggle("song-new", !!days?.[trDayKey()] && seenKey() !== trDayKey()); }

/* ── the card ────────────────────────────────────────────────────── */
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
  } else box.appendChild(el("p", "qz-note", Object.keys(songs).length ? "Bugünün şarkısı seçiliyor…" : "Havuz boş. İlk şarkıyı ekle, hemen bugünün şarkısı olsun!"));

  const addBtn = el("button", "sg-addbtn", "＋ Havuza şarkı ekle"); addBtn.type = "button";
  addBtn.addEventListener("click", () => { choose(null); $("sg-q").value = ""; $("sg-results").innerHTML = ""; $("sg-add").classList.add("on"); $("sg-q").focus(); });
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
    old.forEach(k => { const r = row(days[k], badge(days[k].by, "fbadge")); r.classList.add("link"); r.tabIndex = 0; r.setAttribute("role", "button");
      r.addEventListener("click", () => openChooser(days[k])); r.addEventListener("keydown", e => { if (e.key === "Enter") openChooser(days[k]); }); d.appendChild(r); });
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
function openChooser(s) {
  const L = openLinks(s, platform), box = $("sg-apps");
  $("sg-open-song").replaceChildren(row(s));
  box.innerHTML = "";
  APPS.forEach(([k, name]) => {
    const r = el("div", "sg-app"), a = el("a", "sg-go " + k), w = el("a", "sg-web", "web");
    a.append(el("b", null, name), el("small", null, L.exact[k] ? "şarkıyı aç" : "şarkıyı aramada aç"));
    a.href = L.app[k]; w.href = L.web[k]; w.setAttribute("aria-label", `${name} web sitesinde aç`);
    [a, w].forEach(x => { x.rel = "noopener noreferrer"; if (x.href.startsWith("https:")) x.target = "_blank"; });
    r.appendChild(a); if (L.app[k] !== L.web[k]) r.appendChild(w);
    box.appendChild(r);
  });
  $("sg-open").classList.add("on");
}

/* ── adding a song ───────────────────────────────────────────────── */
async function itunes(q, cc) {
  const r = await fetchWithTimeout(`https://itunes.apple.com/search?media=music&entity=song&limit=12&country=${cc}&term=${encodeURIComponent(q)}`, 9000);
  if (!r.ok) throw new Error("Arama şu an yoğun, birazdan tekrar dene");
  return ((await r.json()).results || []).filter(x => x.trackName && x.artistName).map(x => ({
    title: x.trackName.slice(0, 150), artist: x.artistName.slice(0, 150), album: x.collectionName || "", art: x.artworkUrl100 || "",
    appleSong: String(x.trackId || ""), appleAlbum: String(x.collectionId || ""), cc: cc.toLowerCase(),
  }));
}
async function search() {
  const q = $("sg-q").value.trim(), out = $("sg-results"), my = ++seq;
  if (q.length < 2) { out.innerHTML = ""; return; }
  out.replaceChildren(el("p", "qz-note", "Aranıyor…"));
  try {
    let list = await itunes(q, "TR");
    if (list.length < 4) list = list.concat(await itunes(q, "US").catch(() => []));
    if (my !== seq) return;
    const seen = new Set(); list = list.filter(s => !seen.has(songKey(s)) && seen.add(songKey(s))).slice(0, 8);
    out.innerHTML = "";
    if (!list.length) out.appendChild(el("p", "qz-note", "Bulunamadı. Şarkı ve sanatçı adını birlikte dene."));
    list.forEach(s => { const b = el("button", "sg-res"); b.type = "button"; b.appendChild(row(s)); b.addEventListener("click", () => choose(s)); out.appendChild(b); });
  } catch (e) { if (my === seq) out.replaceChildren(el("p", "qz-note", "Arama çalışmadı: " + errMsg(e))); }
}
function choose(s) {
  if (s) {
    const done = played(), same = Object.entries(songs || {}).find(([, x]) => songKey(x) === songKey(s));
    if (same) { toast(done.has(same[0]) ? "Bu şarkı daha önce günün şarkısı oldu" : "Bu şarkı zaten havuzda", "wrn"); return; }
    if (Object.entries(songs || {}).filter(([id, x]) => x.by === me() && !done.has(id)).length >= MAX_WAITING) { toast(`Sırada en fazla ${MAX_WAITING} şarkın olabilir`, "wrn"); return; }
  }
  chosen = s; $("sg-link").value = ""; linkHint();
  $("sg-find").hidden = !!s; $("sg-pick").hidden = !s;
  if (s) $("sg-picked").replaceChildren(row(s));
}
function linkHint() {
  const v = $("sg-link").value.trim(), p = parseSongLink(v);
  $("sg-link-hint").textContent = !v ? "Eklemezsen bu iki uygulamada şarkı aramada açılır." : p ? `✓ ${p.spotify ? "Spotify" : "YouTube Music"} linki tamam` : "Bu bir Spotify ya da YouTube Music şarkı linki değil";
  $("sg-save").disabled = !!v && !p;
}
async function add() {
  const s = chosen, v = $("sg-link").value.trim(), link = v ? parseSongLink(v) : {};
  if (!s || !me() || !link) return;
  const btn = $("sg-save"); btn.disabled = true;
  try {
    const rec = { title: s.title, artist: s.artist, by: me(), t: serverTimestamp(), ...link };
    ["art", "appleSong", "appleAlbum", "cc"].forEach(k => { if (s[k]) rec[k] = s[k]; });
    const first = !days?.[trDayKey()];
    await set(push(ref(db, "songs")), rec);
    toast(first ? `“${s.title}” eklendi 🎵` : `“${s.title}” havuza eklendi 🎵`, "ok");
    choose(null); $("sg-q").value = ""; $("sg-results").innerHTML = ""; $("sg-add").classList.remove("on");
  } catch (e) { toast("Eklenemedi: " + errMsg(e), "err"); }
  finally { btn.disabled = false; }
}
