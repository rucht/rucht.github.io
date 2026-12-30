// "Günün Soruları": two Kim Milyoner-style questions per day (Turkey time), one answer per question,
// plus up to two bonus questions written by friends (1 point each). Questions and answers live in the database and
// open up step by step: a day's questions when the day begins, its answers once you've answered.
// Rules and points: quiz-core.js. Writing a bonus question: bonus-form.js.
import { ref, onValue, get, set, serverTimestamp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-database.js";
import { db, $, el, badge, toast, errMsg, state, trDayKey, USERS } from "./core.js?v=41";
import { START, PER_DAY, addDays, dayEnd, afterReset, valid, scoresFrom, streakOf, monthOf, monthsUntil, lastDayOf, ranking, slotDay, slotsOf, bonusWorth } from "./quiz-core.js?v=41";
import { wrappedButton } from "./wrapped.js?v=41";
import { initBonusForm, openBonusForm, withdrawBonus } from "./bonus-form.js?v=41";

const LETTERS = ["A", "B", "C", "D"];
const ctx = { trivia: {}, keys: {}, slots: {}, bonusAns: {}, bonusKeys: {} };
export const quizCtx = ctx;                    // also read by the analysis (stats.js)
const watchers = [];
export const onQuiz = fn => watchers.push(fn);
let round = null, asked = null;                // bonus round number, and who has written in which round (null = not loaded)
const days = {}, bonus = {};                  // loaded questions: days[<day>] = [{c,q,o}] | null, bonus[<slot>] = {q,o}
let started = false, picked = null, bPicked = {}, ready = false, dayError = "";

/* ── loading ─────────────────────────────────────────────────────── */
// Answers of finished days never change, so they're remembered on the device.
const LS = "quiz:keys";
let store = { d: {}, b: {} };
try { const s = JSON.parse(localStorage.getItem(LS) || "null"); if (s?.d && s?.b) store = s; } catch {}
const saveStore = () => { try { localStorage.setItem(LS, JSON.stringify(store)); } catch {} };

const wait = ms => new Promise(r => setTimeout(r, ms));
// Right after answering, the database may need a moment before it opens the answer: try a few times.
async function read(path, tries = 1) {
  for (let i = 1; ; i++) {
    try { return (await get(ref(db, path))).val(); }
    catch (e) { if (i >= tries) throw e; await wait(700 * i); }
  }
}
const me = () => state.me?.name;
const answered = (k, n = me()) => [0, 1].every(i => ctx.trivia[k]?.[n]?.[i] != null && afterReset(ctx.trivia[k][n][i], k));

let loading = null, again = false;
function load() {                              // one run at a time; a change during a run triggers one more
  if (loading) { again = true; return loading; }
  loading = (async () => { do { again = false; await loadOnce(); render(); } while (again); })().finally(() => { loading = null; });
  return loading;
}
async function loadOnce() {
  if (!me()) return;
  const today = trDayKey(), jobs = [];
  if (days[today] === undefined) jobs.push(read(`quiz_days/${today}/q`, 2)
    .then(v => { days[today] = v ? Object.values(v) : null; dayError = ""; }).catch(e => { dayError = errMsg(e); }));
  for (let k = START; k <= today; k = addDays(k, 1)) {
    if (ctx.keys[k]) continue;
    if (store.d[k]) { ctx.keys[k] = store.d[k]; continue; }
    if (k === today && !answered(k)) continue;
    const day = k;
    jobs.push(read(`quiz_keys/${day}`, day === today ? 5 : 1)
      .then(v => { if (v) { ctx.keys[day] = Object.values(v); if (day < today) { store.d[day] = ctx.keys[day]; } } }).catch(() => {}));
  }
  for (const [k, s] of Object.entries(ctx.slots)) {
    const d = slotDay(k);
    if (d > today) continue;
    if (d === today && bonus[k] === undefined) jobs.push(read(`bonus/${k}`, 2).then(v => { if (v) bonus[k] = { q: v.q, o: Object.values(v.o || {}) }; }).catch(() => {}));
    if (typeof ctx.bonusKeys[k] === "number") continue;
    if (typeof store.b[k] === "number") { ctx.bonusKeys[k] = store.b[k]; continue; }
    if (d === today && s.by !== me() && !ctx.bonusAns[k]?.[me()]) continue;
    jobs.push(read(`bonus_keys/${k}`, d === today ? 5 : 1)
      .then(v => { if (typeof v === "number") { ctx.bonusKeys[k] = v; if (d < today) store.b[k] = v; } }).catch(() => {}));
  }
  if (jobs.length) { await Promise.all(jobs); saveStore(); }
  ready = true;
}

export function initQuiz() {
  if (started) return; started = true;
  initBonusForm({ slots: () => ctx.slots, round: () => round || 1 });
  document.addEventListener("wrapped", render);
  onValue(ref(db, "bonus_round"), s => { round = s.val() || 1; render(); }, () => { round = 1; render(); });
  onValue(ref(db, "bonus_pending"), s => { asked = s.val() || {}; render(); }, () => { asked = {}; render(); });
  const watch = (path, field) => onValue(ref(db, path), s => { ctx[field] = s.val() || {}; render(); load(); },
    e => { if (field === "trivia") $("quiz-body").textContent = "Sorular yüklenemedi: " + errMsg(e); });
  watch("trivia", "trivia"); watch("bonus_slots", "slots"); watch("bonus_ans", "bonusAns");
  let lastKey = trDayKey();
  setInterval(() => {
    const k = trDayKey();
    if (k !== lastKey) { lastKey = k; picked = null; bPicked = {}; load(); }
    else if (days[k] === undefined) load();     // not open yet (this device's clock runs ahead) or no connection
    else updateCountdown();
  }, 30000);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && trDayKey() !== lastKey) { lastKey = trDayKey(); picked = null; bPicked = {}; load(); } });
}

/* ── small pieces ────────────────────────────────────────────────── */
function updateCountdown() {
  const c = $("quiz-countdown"); if (!c) return;
  const ms = dayEnd(trDayKey()) - Date.now(), h = Math.floor(ms / 3600e3), m = Math.floor(ms % 3600e3 / 60000);
  c.textContent = `Yeni sorular ${h ? h + " sa " : ""}${m} dk sonra`;
}
function optionButton(text, i, cls) {
  const b = el("button", "qz-opt " + (cls || "")); b.type = "button";
  b.append(el("span", "qz-letter", LETTERS[i]), el("span", "qz-otext", text));
  return b;
}
// The four options as buttons to choose from
function chooser(options, chosen, onPick) {
  const opts = el("div", "qz-opts");
  options.forEach((o, i) => {
    const b = optionButton(o, i, chosen === i ? "picked" : "");
    b.addEventListener("click", () => onPick(i));
    opts.appendChild(b);
  });
  return opts;
}
function sendButton(chosen, path, onSaved) {
  const send = el("button", "qz-send", chosen == null ? "Bir şık seç" : `${LETTERS[chosen]} şıkkı, son kararım!`);
  send.type = "button"; send.disabled = chosen == null;
  send.addEventListener("click", async () => {
    if (chosen == null) return;
    send.disabled = true; send.textContent = "⏳";
    try { await set(ref(db, path), { a: chosen, t: serverTimestamp() }); onSaved(); render(); load(); }
    catch (e) { toast("Kaydedilemedi: " + errMsg(e), "err"); send.disabled = false; send.textContent = "Tekrar dene"; }
  });
  return send;
}
// The four options with the right one marked, my pick, and who picked what. picks = { name: option index }
function results(options, correct, picks) {
  const opts = el("div", "qz-opts");
  options.forEach((o, i) => {
    const row = optionButton(o, i, "static" + (i === correct ? " correct" : picks[me()] === i ? " wrong" : "")); row.disabled = true;
    if (i === correct) row.querySelector(".qz-letter").textContent = "✓";
    const who = el("span", "qz-pickers");
    Object.entries(picks).forEach(([n, a]) => { if (a === i) who.appendChild(badge(n, "qz-badge")); });
    row.appendChild(who); opts.appendChild(row);
  });
  return opts;
}
// 🔥, 🔥🔥, 🔥🔥🔥 …; long streaks also get a number so the row stays short
function flames(n) {
  const s = el("span", "qz-fire"); s.title = `${n} gün üst üste 2/2`; s.setAttribute("aria-label", s.title);
  for (let i = 0; i < Math.min(n, 5); i++) s.appendChild(el("i", null, "🔥"));
  if (n > 5) s.appendChild(el("b", null, String(n)));
  return s;
}
const MONTHS = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];
const dayText = slot => { const k = slotDay(slot); return k === addDays(trDayKey(), 1) ? "yarın" : `${Number(k.slice(8))} ${MONTHS[Number(k.slice(5, 7)) - 1]}`; };

/* ── the two daily questions ─────────────────────────────────────── */
function dailyCard(today, todayData) {
  const card = el("div", "qz-card"), qs = days[today], mine = todayData[me()] || {};
  if (!qs) {
    card.appendChild(el("p", "qz-note", qs === null ? "Bugün için soru yok. Yeni sorular hazırlanıyor!"
      : dayError ? "Sorular açılamadı: " + dayError + ". Birazdan tekrar denenecek." : "Sorular yükleniyor…"));
    return card;
  }
  const next = [0, 1].find(i => mine[i] == null), done = next === undefined;
  const head = el("div", "qz-head"), count = el("span", "qz-count"); count.id = "quiz-countdown";
  head.append(el("span", "qz-tag", done ? "📅 Bugünün soruları" : `📅 Soru ${next + 1} / ${PER_DAY} · ${qs[next].c}`), count);
  card.appendChild(head);
  if (!done) {
    card.append(el("div", "qz-q", qs[next].q), chooser(qs[next].o, picked, i => { picked = i; render(); }),
      sendButton(picked, `trivia/${today}/${me()}/${next}`, () => { picked = null; }),
      el("p", "qz-note", next === 0 ? "Her sorunun tek cevap hakkı var. İki soruyu bitirince cevaplar ve puanlar hemen açılır." : "Son soru! Cevaplayınca sonuçları göreceksin."));
    const finished = Object.keys(todayData).filter(n => todayData[n][0] != null && todayData[n][1] != null);
    if (finished.length) {
      const w = el("div", "qz-who"); w.appendChild(el("span", null, "Bugün bitirenler: "));
      finished.forEach(n => w.appendChild(badge(n, "qz-badge")));
      card.appendChild(w);
    }
    return card;
  }
  const keys = ctx.keys[today];
  if (!keys) { card.appendChild(el("p", "qz-note", "Cevaplar açılıyor…")); return card; }
  const right = [0, 1].filter(i => mine[i].a === keys[i]).length;
  card.appendChild(el("div", "qz-result", right === 2 ? "🎉 2/2 · Harikasın!" : right === 1 ? "👍 1/2 · Fena değil!" : "😅 0/2 · Yarın telafi edersin!"));
  const streak = streakOf(ctx, me(), today);
  if (streak) {
    const s = el("div", "qz-streak"); s.append(flames(streak), el("span", null, streak === 1 ? "Seri başladı! Yarın da 2/2 yap, büyüsün." : `${streak} gün üst üste 2/2!`));
    card.appendChild(s);
  }
  qs.forEach((q, qi) => {
    const picks = Object.fromEntries(Object.entries(todayData).filter(([, a]) => a[qi] != null).map(([n, a]) => [n, a[qi].a]));
    const block = el("div", "qz-review");
    block.append(el("div", "qz-mini", `${qi + 1}. soru · ${q.c}`), el("div", "qz-q small", q.q), results(q.o, keys[qi], picks));
    card.appendChild(block);
  });
  return card;
}

/* ── the bonus questions of friends ──────────────────────────────── */
function bonusCard(key0, nth, of) {
  const slot = ctx.slots[key0], b = bonus[key0], worth = bonusWorth(key0);
  if (!slot || !b) return null;
  const mineQ = slot.by === me(), key = ctx.bonusKeys[key0], ans = ctx.bonusAns[key0] || {}, my = ans[me()];
  const picks = Object.fromEntries(Object.entries(ans).filter(([n]) => n !== slot.by).map(([n, a]) => [n, a.a]));
  const card = el("div", "qz-card bonus"), head = el("div", "qz-head"), by = el("span", "qz-asker");
  by.append(el("span", null, "Soran:"), badge(slot.by, "qz-badge"));
  head.append(el("span", "qz-tag", `⭐ Bonus soru${of > 1 ? ` ${nth}/${of}` : ""} · ${worth} puan`), by);
  card.append(head, el("div", "qz-q", b.q));
  if (mineQ) {
    const n = Object.keys(picks).length, ok = Object.values(picks).filter(a => a === key).length;
    card.append(results(b.o, key, picks), el("p", "qz-note", n ? `Bu bonus soru senden! ${n} kişi cevapladı, ${ok} kişi bildi.` : "Bu bonus soru senden! Henüz cevaplayan yok."));
  } else if (!my) {
    card.append(chooser(b.o, bPicked[key0], i => { bPicked[key0] = i; render(); }),
      sendButton(bPicked[key0], `bonus_ans/${key0}/${me()}`, () => { delete bPicked[key0]; }),
      el("p", "qz-note", `Tek cevap hakkın var, doğru bilirsen ${worth} puan.`));
  } else if (typeof key !== "number") card.appendChild(el("p", "qz-note", "Cevap açılıyor…"));
  else {
    card.appendChild(el("div", "qz-result", my.a === key ? `🌟 Doğru! +${worth} puan` : "🙈 Bu sefer olmadı"));
    card.appendChild(results(b.o, key, picks));
  }
  return card;
}
// Write your own question / your question waiting in line / who's next
function askRow(today) {
  const box = el("div", "qz-ask"), future = Object.entries(ctx.slots).filter(([k]) => slotDay(k) > today).sort(([a], [b]) => a < b ? -1 : 1);
  const mine = future.find(([, s]) => s.by === me()), others = future.filter(([, s]) => s.by !== me());
  const used = asked?.[me()] && (asked[me()].round || 1) >= round;      // one question per person per round
  if (mine) {
    const back = el("button", "qz-link", "Geri çek"); back.type = "button";
    back.addEventListener("click", () => withdrawBonus(mine[0]));
    box.append(el("span", null, `✍️ Yazdığın soru hazır, ${dayText(mine[0])} yayında.`), back);
  } else if (used) {
    if (others.length) box.appendChild(el("span", "qz-asknote", "✍️ Sen bonus sorunu sordun, sıra diğerlerinde."));
  } else if (round && asked) {
    const b = el("button", "qz-askbtn", "✍️ Bonus soru yaz"); b.type = "button";
    b.addEventListener("click", () => openBonusForm());
    box.append(b, el("span", "qz-asknote", "Bir günün bonus sorusunu sen sor"));
  }
  if (others.length) {
    const q = el("div", "qz-queue"); q.appendChild(el("span", null, "Sırada:"));
    others.slice(0, 6).forEach(([k, s]) => q.append(badge(s.by, "qz-badge"), el("span", null, dayText(k))));
    box.appendChild(q);
  }
  box.hidden = !box.childNodes.length;
  return box;
}

/* ── scoreboard ──────────────────────────────────────────────────── */
function board(today, todayData) {
  const sb = el("div", "qz-board");
  sb.appendChild(el("div", "qz-board-title", `🏆 ${monthName(monthOf(today))} puan durumu`));
  if (!ready) { sb.appendChild(el("p", "qz-note", "Yükleniyor…")); return sb; }
  const pts = scoresFrom(ctx, today);
  const rows = ranking(pts).filter(([n]) => USERS.some(u => u.name === n));
  if (!rows.length) sb.appendChild(el("p", "qz-note", "Yeni ay, herkes sıfırdan başlıyor! İlk cevaplar gelince tablo burada oluşacak."));
  const medals = ["🥇", "🥈", "🥉"], hidden = !ctx.keys[today];
  rows.forEach(([n, p], i) => {
    const r = el("div", "qz-row"), done = todayData[n]?.[0] != null && todayData[n]?.[1] != null;
    r.append(el("span", "qz-rank", (p.ok > 0 && medals[i]) || `${i + 1}.`), badge(n, "qz-badge"));
    if (p.streak) r.appendChild(flames(p.streak));
    r.append(el("span", "qz-today", p.today ? `+${p.today} bugün` : hidden && done ? "✓ oynadı" : ""),
      el("span", "qz-pts", `${p.ok} puan`), el("span", "qz-played", `${p.played} soru`));
    sb.appendChild(r);
  });
  const bonusHidden = slotsOf(ctx.slots, today).some(k => typeof ctx.bonusKeys[k] !== "number" && Object.keys(ctx.bonusAns[k] || {}).length);
  if ((hidden && Object.keys(todayData).length) || bonusHidden) sb.appendChild(el("p", "qz-note", "Bugünün puanları, sen cevaplayınca tabloya eklenir."));
  if (today === lastDayOf(monthOf(today))) sb.appendChild(el("p", "qz-note", "⏳ Ayın son günü! Yeni sorularla birlikte tablo sıfırlanır, bu ayın sonucu “Geçen aylar”da kalır."));
  const past = monthsUntil(today);
  if (past.length) sb.appendChild(pastMonths(past));
  return sb;
}
const monthName = m => new Date(m + "-15T12:00:00Z").toLocaleDateString("tr-TR", { month: "long", timeZone: "UTC" }).replace(/^./, c => c.toLocaleUpperCase("tr"));
// Finished months: the champion, and the whole table when opened
let openMonth = null;
function pastMonths(list) {
  const box = el("div", "qz-past"); box.appendChild(el("div", "qz-past-title", "🏛️ Geçen aylar"));
  list.forEach(m => {
    const rows = ranking(scoresFrom(ctx, lastDayOf(m))).filter(([n]) => USERS.some(u => u.name === n)); if (!rows.length) return;
    const d = el("details", "qz-month"), s = el("summary"); d.open = openMonth === m;
    s.append(el("b", null, `${monthName(m)} ${m.slice(0, 4)}`), el("span", null, "👑"), badge(rows[0][0], "qz-badge"), el("span", "qz-pts", `${rows[0][1].ok} puan`));
    d.addEventListener("toggle", () => { if (d.open) openMonth = m; else if (openMonth === m) openMonth = null; });
    d.appendChild(s); const w = wrappedButton(m); if (w) d.appendChild(w);
    rows.forEach(([n, p], i) => { const r = el("div", "qz-row"); r.append(el("span", "qz-rank", (p.ok > 0 && ["🥇", "🥈", "🥉"][i]) || `${i + 1}.`), badge(n, "qz-badge"), el("span", "qz-today"), el("span", "qz-pts", `${p.ok} puan`), el("span", "qz-played", `${p.played} soru`)); d.appendChild(r); });
    box.appendChild(d);
  });
  return box;
}

/* ── render ──────────────────────────────────────────────────────── */
function render() {
  const box = $("quiz-body"); if (!box || !me()) return;
  const today = trDayKey(), todayData = {};
  Object.entries(ctx.trivia[today] || {}).forEach(([n, ans]) => {
    const kept = {}; [0, 1].forEach(i => { if (valid(ans?.[i], today)) kept[i] = ans[i]; });
    if (Object.keys(kept).length) todayData[n] = kept;
  });
  box.innerHTML = "";
  const slots = slotsOf(ctx.slots, today);
  box.appendChild(dailyCard(today, todayData));
  slots.forEach((k, i) => { const c = bonusCard(k, i + 1, slots.length); if (c) box.appendChild(c); });
  box.append(askRow(today), board(today, todayData));

  const mine = todayData[me()] || {}, left = days[today] ? [0, 1].filter(i => mine[i] == null).length : 0;
  const bonusLeft = slots.filter(k => bonus[k] && ctx.slots[k].by !== me() && !ctx.bonusAns[k]?.[me()]).length;
  const meta = $("quiz-meta"), keys = ctx.keys[today];
  meta.textContent = left === 2 ? `❗ 2 yeni soru${bonusLeft ? ` + ${bonusLeft} bonus` : ""} seni bekliyor` : left === 1 ? "❗ 1 soru kaldı"
    : bonusLeft ? `⭐ ${bonusLeft} bonus soru seni bekliyor` : keys && days[today] ? `✓ Bugün ${[0, 1].filter(i => mine[i]?.a === keys[i]).length}/2` : "";
  meta.classList.toggle("alert", !!(left || bonusLeft));
  updateCountdown();
  if (ready) watchers.forEach(f => f());
}
