// 🎬 Monthly "Wrapped": the player, and the data for the scenes (wrapped-scenes.js). Standings are worked out from the
// quiz on this device; the photos and texts are only in the database: wrapped/<month> = { open, photos, awards, finale, table }.
// It opens at "open". "table" is the final standings, for somebody whose device can't see the last day's answers yet.
import { ref, get, onValue } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-database.js";
import { db, $, el, toast, errMsg, state, trDayKey, userInfo, USERS } from "./core.js?v=42";
import { quizCtx, onQuiz } from "./quiz.js?v=42";
import { addDays, monthOf, lastDayOf, scoresFrom, ranking, slotsOf } from "./quiz-core.js?v=42";
import { monthFacts } from "./stats.js?v=42";
import { titleOf } from "./stats-core.js?v=42";
import { left } from "./newyear.js?v=42";

const opens = {};                                // month -> time it opens (null = there is none)
const monthName = m => new Date(m + "-15T12:00:00Z").toLocaleDateString("tr-TR", { month: "long", timeZone: "UTC" }).replace(/^./, c => c.toLocaleUpperCase("tr"));
const candidate = () => { const t = trDayKey(); return t === lastDayOf(monthOf(t)) ? monthOf(t) : monthOf(addDays(monthOf(t) + "-01", -1)); };
const isUser = n => USERS.some(u => u.name === n);

function watchMonth(m) {
  if (m in opens) return; opens[m] = null;
  onValue(ref(db, `wrapped/${m}/open`), s => { opens[m] = s.val(); render(); document.dispatchEvent(new Event("wrapped")); }, () => {});
}
export function initWrapped() {
  watchMonth(candidate()); onQuiz(render); render();
  setInterval(() => { watchMonth(candidate()); render(); }, 30000);
  setInterval(() => {                            // live countdown on the card
    const c = document.querySelector("#wrapped-slot .wr-count"), t = opens[candidate()]; if (!c) return;
    if (t > Date.now()) c.textContent = left(t - Date.now()); else render();
  }, 1000);
}

// { ready } | { soon: time } | null
function status(m) {
  if (!opens[m]) return null;
  const today = trDayKey(), last = lastDayOf(m), c = quizCtx;
  if (today > last) return { ready: !!c.keys[last] };
  if (Date.now() < opens[m]) return { soon: opens[m] };
  return { ready: true };
}
function render() {
  const box = $("wrapped-slot"), m = candidate(), s = state.me && status(m), today = trDayKey();
  box.hidden = !s || (monthOf(today) !== m && today > monthOf(today) + "-05");       // later: from "Geçen aylar"
  if (box.hidden || $("wr-player")) return;
  const b = el("button", "wr-card" + (s.ready ? " ready" : "")); b.type = "button"; b.disabled = !s.ready;
  const txt = el("span", "wr-text"), sub = el("span", "wr-sub");
  txt.append(el("b", null, `${monthName(m)} Wrapped`), sub); b.append(el("span", "wr-play", s.ready ? "▶" : "🎁"), txt);
  if (s.ready) sub.textContent = "Ayın şampiyonları, özel ödüller ve senin karnen hazır!";
  else if (s.soon) { sub.append("Açılmasına ", el("b", "wr-count", left(s.soon - Date.now()))); }
  else sub.textContent = "Hazırlanıyor…";
  b.addEventListener("click", () => play(m)); box.replaceChildren(b);
}
// small replay button for the list of past months
export function wrappedButton(m) {
  watchMonth(m); if (!opens[m]) return null;
  const b = el("button", "wr-again", "🎬 Wrapped'i izle"); b.type = "button"; b.addEventListener("click", () => play(m)); return b;
}

/* ── data for the scenes ─────────────────────────────────────────── */
async function build(m) {
  const [extra, facts] = await Promise.all([get(ref(db, `wrapped/${m}`)).then(s => s.val() || {}), monthFacts(m)]);
  const last = lastDayOf(m), c = quizCtx, blind = !c.keys[last] || (trDayKey() === last && slotsOf(c.slots, last).some(k => typeof c.bonusKeys[k] !== "number"));
  const rows = ranking(blind && extra.table ? extra.table : scoresFrom(c, last)).filter(([n]) => isUser(n)), most = Math.max(...rows.map(([, p]) => p.played), 0);
  const who = i => { const [name, p] = rows[i], u = userInfo(name); return { name, color: u.color, light: !!u.light, pts: p.ok, played: p.played, rank: i + 1 }; };
  const gap = (i, j) => rows[i] && rows[j] ? rows[i][1].ok - rows[j][1].ok : 0;
  const LINE = [
    gap(0, 1) ? `En yakın rakibine ${gap(0, 1)} puan fark attı.` : "Puanlar eşit, ama daha az soruyla zirvede!",
    gap(1, 2) ? `Gümüşü ${gap(1, 2)} puan farkla kaptı.` : "Puanlar eşit, ama daha az soruyla ikinci!",
    gap(1, 2) ? `Gümüş kupayı ${gap(1, 2)} puanla kaçırdı.` : "Gümüş kupayı kıl payı kaçırdı."];
  const picture = async src => { if (typeof src !== "string" || !src.startsWith("data:image/")) return null; const img = new Image(); img.src = src; try { await img.decode(); return img; } catch { return null; } };
  const podium = await Promise.all(rows.slice(0, 3).map(async (_, i) => {
    const p = who(i); return { ...p, line: LINE[i], img: await picture(extra.photos?.[p.name]) };
  }));
  const awards = rows.slice(3).map((_, k) => {
    const p = who(k + 3), a = extra.awards?.[p.name] || { art: "rosette", title: "Ayın Yarışmacısı", text: "{n} soruda {pts} puan topladı. Yeni ayda gözü kürsüde!" };
    const v = { n: p.played, pts: p.pts, rank: p.rank, less: most - p.played, gap: gap(2, k + 3) };
    return { ...p, art: a.art, title: a.title, text: a.text.replace(/\{(\w+)\}/g, (_, x) => v[x] ?? "") };
  }).reverse().slice(-6);
  const mine = rows.findIndex(([n]) => n === state.me.name), trap = facts?.traps[0], fact = facts?.people[state.me.name], next = addDays(lastDayOf(m), 1);
  // the group's joke award: the two with the fewest points per question, among people with enough answers
  const min = extra.finale?.min || 10, per = i => rows[i][1].ok / rows[i][1].played;
  const finale = extra.finale && { ...extra.finale, img: await picture(extra.finale.img), note: String(extra.finale.note).replace("{min}", min),
    who: rows.map((_, i) => i).filter(i => rows[i][1].played >= min).sort((a, b) => per(a) - per(b)).slice(0, 2).map(i => ({ ...who(i), per: per(i).toFixed(2).replace(".", ",") })) };
  return {
    finale, month: monthName(m), year: +m.slice(0, 4), next: monthName(monthOf(next)), nextYear: +next.slice(0, 4), podium, awards,
    nums: [[rows.length, "yarışmacı"], [rows.reduce((s, [, p]) => s + p.played, 0), "cevap"], [rows.reduce((s, [, p]) => s + p.ok, 0), "puan"]],
    nightmare: trap ? { q: trap.q, right: trap.o[trap.right], of: trap.of, ok: trap.of - trap.missed } : null,
    me: mine >= 0 ? { ...who(mine), title: fact?.n ? titleOf(fact).replace(/^\S+\s/, "") : "" } : { name: state.me.name, color: state.me.color, light: state.me.light, played: 0 },
  };
}

// iPhones mute web music while the ring switch is on silent, unless the page counts as a media player:
// newer iOS has a setting for it; on older ones a silent, looping sound file has the same effect.
function mediaSound() {
  try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch {}
  const n = 8000, v = new DataView(new ArrayBuffer(44 + n)), w = (o, t) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, "RIFF"); v.setUint32(4, 36 + n, true); w(8, "WAVEfmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); w(36, "data"); v.setUint32(40, n, true);
  for (let i = 0; i < n; i++) v.setUint8(44 + i, 128);
  const url = URL.createObjectURL(new Blob([v], { type: "audio/wav" })), a = new Audio(url); a.loop = true; a.setAttribute("playsinline", ""); a.play().catch(() => {});
  return { play: () => a.play().catch(() => {}), pause: () => a.pause(), stop() { a.pause(); a.removeAttribute("src"); URL.revokeObjectURL(url); try { if (navigator.audioSession) navigator.audioSession.type = "auto"; } catch {} } };
}

/* ── player ──────────────────────────────────────────────────────── */
async function play(m) {
  if ($("wr-player")) return;
  const media = mediaSound(), AC = window.AudioContext || window.webkitAudioContext, ac = AC ? new AC() : null; ac?.resume();      // must start inside the tap
  const box = el("div"), bars = el("div", "wr-bars"), canvas = el("canvas"), stage = el("div", "wr-stage"), load = el("p", "wr-load", "🎬 Hazırlanıyor…");
  box.id = "wr-player"; box.setAttribute("role", "dialog"); box.setAttribute("aria-label", `${monthName(m)} Wrapped`);
  const btn = (t, label, fn) => { const b = el("button", "wr-btn", t); b.type = "button"; b.setAttribute("aria-label", label); b.addEventListener("click", e => { e.stopPropagation(); fn(b); }); return b; };
  let S = null, i = 0, t = 0, last = 0, raf = 0, paused = false, ended = false, muted = false, out = null, master = null, closed = false;
  const top = el("div", "wr-top"), pauseB = btn("⏸", "Duraklat", () => setPaused(!paused));
  top.append(pauseB, btn("🔊", "Sesi aç veya kapat", b => { muted = !muted; b.textContent = muted ? "🔇" : "🔊"; if (master) master.gain.value = muted ? 0 : .8; }), btn("×", "Kapat", close));
  stage.append(canvas, bars, top); box.append(stage, load); document.body.append(box); document.body.classList.add("wr-open");
  if (ac) { master = ac.createDynamicsCompressor ? ac.createGain() : ac.createGain(); master.gain.value = .8; const c = ac.createDynamicsCompressor(); master.connect(c).connect(ac.destination); }
  function close() { closed = true; cancelAnimationFrame(raf); removeEventListener("keydown", key); removeEventListener("resize", size); document.removeEventListener("visibilitychange", hide); ac?.close().catch(() => {}); media.stop(); box.remove(); document.body.classList.remove("wr-open"); render(); }
  const key = e => { if (e.key === "Escape") close(); else if (e.key === "ArrowRight") go(i + 1); else if (e.key === "ArrowLeft") go(i - 1); else if (e.key === " ") { e.preventDefault(); setPaused(!paused); } };
  const hide = () => { if (document.hidden) setPaused(true); };
  addEventListener("keydown", key); addEventListener("resize", size); document.addEventListener("visibilitychange", hide);
  let lib, D;
  try { [lib, D] = await Promise.all([import("./wrapped-scenes.js?v=42"), build(m), ...["600 50px Poppins", "800 50px Poppins"].map(f => document.fonts.load(f, "aşğİ").catch(() => {}))]); }
  catch (e) { toast("Wrapped açılamadı: " + errMsg(e), "err"); if (!closed) close(); return; }
  if (closed) return;
  S = lib.buildScenes(D); load.remove(); const g = canvas.getContext("2d"); let scale = 1;
  S.forEach(() => { const b = el("i"); b.appendChild(el("b")); bars.appendChild(b); });
  function size() { if (!lib) return; const r = stage.getBoundingClientRect(); scale = Math.min(1, r.width * Math.min(devicePixelRatio || 1, 2.5) / lib.W); canvas.width = Math.round(lib.W * scale); canvas.height = Math.round(lib.H * scale); draw(); }
  function draw() {
    if (!S) return; g.setTransform(scale, 0, 0, scale, 0, 0); g.globalAlpha = 1; S[i].draw(g, t, S[i].dur);
    [...bars.children].forEach((b, k) => { b.firstChild.style.transform = `scaleX(${k < i ? 1 : k > i ? 0 : t / S[i].dur})`; });
  }
  function sound() { if (!ac) return; if (out) { out.gain.value = 0; out.disconnect(); } out = ac.createGain(); out.connect(master); try { S[i].sound(ac, out, ac.currentTime + .04); } catch {} }
  function go(n) {
    if (!S || n >= S.length) return; i = Math.max(0, n); t = 0; ended = false; box.querySelector(".wr-end")?.remove(); if (paused) setPaused(false); sound(); draw();
  }
  function setPaused(p) { paused = p; pauseB.textContent = p ? "▶" : "⏸"; if (p) { ac?.suspend(); media.pause(); } else { ac?.resume(); media.play(); } }
  function end() {
    ended = true; const e = el("div", "wr-end"), again = el("button", "wr-endb", "↺ Tekrar izle"), bye = el("button", "wr-endb main", "Kapat");
    again.addEventListener("click", x => { x.stopPropagation(); go(0); }); bye.addEventListener("click", x => { x.stopPropagation(); close(); }); e.append(again, bye); stage.appendChild(e);
  }
  // tap: right = next, left = back; hold = pause
  let held = 0;
  stage.addEventListener("click", () => { if (ac && !paused && ac.state !== "running") { ac.resume(); media.play(); sound(); } });     // still silent: any tap wakes it
  stage.addEventListener("pointerdown", e => { if (e.target.closest("button")) return; held = Date.now(); if (!paused) setTimeout(() => { if (held && Date.now() - held >= 300) setPaused(true); }, 310); });
  stage.addEventListener("pointercancel", () => { if (held && paused) setPaused(false); held = 0; });
  stage.addEventListener("pointerup", e => { if (!held) return; const long = Date.now() - held >= 300, r = stage.getBoundingClientRect(); held = 0; if (long || paused) return setPaused(false); if (!ended) go((e.clientX - r.left) / r.width < .3 ? i - 1 : i + 1); });
  function tick(now) {
    if (closed) return; raf = requestAnimationFrame(tick); const dt = Math.min(.1, (now - last) / 1000); last = now; if (paused || ended) return;
    t += dt; if (t >= S[i].dur) { if (i === S.length - 1) { t = S[i].dur; draw(); return end(); } i++; t -= S[i - 1].dur; sound(); } draw();
  }
  size(); sound(); last = performance.now(); raf = requestAnimationFrame(tick);
}
