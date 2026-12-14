// "Günün Soruları": two Kim Milyoner-style questions per day (Turkey time), one answer per question.
// As soon as someone has answered both, they see the correct answers, what everyone picked,
// and the scoreboard updates right away. Answers live in the database under trivia/<day>/<name>/<0|1>.
import { ref, onValue, set, serverTimestamp } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-database.js";
import { db, $, el, badge, toast, errMsg, state, trDayKey, USERS } from "./core.js?v=14";
import { QUESTIONS } from "./quiz-data.js?v=14";
import { QUESTIONS as QUESTIONS_V1 } from "./quiz-data-v1.js?v=14";

const START = "2026-12-13";            // first day of this question set
const PER_DAY = 2;
const LETTERS = ["A", "B", "C", "D"];
const TR_OFFSET = 3 * 3600e3;

// Seeded random generator so every device gets the same questions and option order.
function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function shuffled(arr, seed) { const a = arr.slice(), r = rng(seed); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

const dayNum = key => Math.round((Date.parse(key + "T00:00:00Z") - Date.parse(START + "T00:00:00Z")) / 864e5);
const dayEnd = key => Date.parse(key + "T00:00:00Z") + 864e5 - TR_OFFSET;   // midnight, Turkey time
// Question sets. Set 1 was played 13–15 Dec 2026 (kept unchanged so saved answers still match);
// set 2 (harder, Kim Milyoner 100–250k level) starts on NEW_SET_START.
const NEW_SET_START = "2026-12-15";
// 15 Dec was first played with set-1 questions and then switched to set 2 the same evening.
// Answers given before the switch are ignored (no points, and they don't block the new questions).
const RESETS = { "2026-12-15": Date.parse("2026-12-14T21:22:00Z") };
const afterReset = (a, key) => !(RESETS[key] && a && typeof a.t === "number" && a.t < RESETS[key]);

// Balanced order: the two questions of a day always come from different categories, and a category
// is not repeated on the next day (it waits at least 3 questions). Categories are picked at random,
// weighted by how many questions they have left.
function balancedOrder(bank, exclude, seed) {
  const byCat = new Map();
  shuffled(bank.map((_, i) => i), seed).forEach(i => {
    if (exclude.has(i)) return;
    const c = bank[i][0];
    if (!byCat.has(c)) byCat.set(c, []);
    byCat.get(c).push(i);
  });
  const order = [], recent = [], r = rng(4242);
  let left = [...byCat.values()].reduce((n, a) => n + a.length, 0);
  while (left > 0) {
    const all = [...byCat.entries()].filter(([, a]) => a.length).sort((a, b) => a[0].localeCompare(b[0]));
    const fresh = all.filter(([c]) => !recent.includes(c));
    const pool = fresh.length ? fresh : all;
    let x = r() * pool.reduce((n, [, a]) => n + a.length, 0), pick = pool[pool.length - 1];
    for (const e of pool) { x -= e[1].length; if (x < 0) { pick = e; break; } }
    order.push(pick[1].shift()); left--;
    recent.push(pick[0]); if (recent.length > 3) recent.shift();
  }
  return order;
}

// Set 1, exactly as it was played: 13–14 Dec in random order, 15 Dec from the balanced order.
const V1_RANDOM = shuffled(QUESTIONS_V1.map((_, i) => i), 20261213);
const V1_ORDER = [...V1_RANDOM.slice(0, 4), ...balancedOrder(QUESTIONS_V1, new Set(V1_RANDOM.slice(0, 4)), 777)];
// Set 2
const V2_ORDER = balancedOrder(QUESTIONS, new Set(), 2026121601);

function makeQuestion(bank, idx, slot) {
  const [cat, q, ...opts] = bank[idx];
  const perm = shuffled([0, 1, 2, 3], 7919 * (slot + 1));
  return { cat, q, options: perm.map(i => opts[i]), correct: perm.indexOf(0) };
}

export function questionsFor(key) {
  const n = dayNum(key);
  if (key < NEW_SET_START) {
    return Array.from({ length: PER_DAY }, (_, k) => { const slot = n * PER_DAY + k; return makeQuestion(QUESTIONS_V1, V1_ORDER[slot % V1_ORDER.length], slot); });
  }
  const m = dayNum(key) - dayNum(NEW_SET_START), N = V2_ORDER.length;
  return Array.from({ length: PER_DAY }, (_, k) => { const slot = m * PER_DAY + k; return makeQuestion(QUESTIONS, V2_ORDER[slot % N], slot + 100000); });
}

let data = {}, started = false, picked = null;
const valid = (a, key) => a && typeof a.a === "number" && typeof a.t === "number" && a.t < dayEnd(key) && afterReset(a, key);

export function initQuiz() {
  if (started) return; started = true;
  onValue(ref(db, "trivia"), s => { data = s.val() || {}; render(); },
    e => { $("quiz-body").textContent = "Sorular yüklenemedi: " + errMsg(e); });
  let lastKey = trDayKey();
  setInterval(() => { const k = trDayKey(); if (k !== lastKey) { lastKey = k; picked = null; render(); } else updateCountdown(); }, 30000);
}

function updateCountdown() {
  const c = $("quiz-countdown"); if (!c) return;
  const ms = dayEnd(trDayKey()) - Date.now(), h = Math.floor(ms / 3600e3), m = Math.floor(ms % 3600e3 / 60000);
  c.textContent = `Yeni sorular ${h ? h + " sa " : ""}${m} dk sonra`;
}

// Points: one per correct answer, counted as soon as it is given (only answers given on that day count).
function scores() {
  const pts = {};
  Object.entries(data).forEach(([key, byName]) => {
    if (key < START) return;
    const qs = questionsFor(key);
    Object.entries(byName || {}).forEach(([name, ans]) => {
      for (let i = 0; i < PER_DAY; i++) {
        const a = ans?.[i];
        if (!valid(a, key)) continue;
        if (!pts[name]) pts[name] = { ok: 0, played: 0, today: 0 };
        pts[name].played++;
        if (a.a === qs[i].correct) { pts[name].ok++; if (key === trDayKey()) pts[name].today++; }
      }
    });
  });
  return pts;
}

function optionButton(text, i, cls) {
  const b = el("button", "qz-opt " + (cls || "")); b.type = "button";
  b.append(el("span", "qz-letter", LETTERS[i]), el("span", "qz-otext", text));
  return b;
}

function render() {
  const box = $("quiz-body"); if (!box || !state.me) return;
  box.innerHTML = "";
  const today = trDayKey(), qs = questionsFor(today);
  // drop answers that were given before a reset of this day
  const todayData = {};
  Object.entries(data[today] || {}).forEach(([n, ans]) => {
    const kept = {};
    [0, 1].forEach(i => { if (ans?.[i] != null && afterReset(ans[i], today)) kept[i] = ans[i]; });
    if (Object.keys(kept).length) todayData[n] = kept;
  });
  const mine = todayData[state.me.name] || {};
  const next = [0, 1].find(i => mine[i] == null);          // index of the question still to answer
  const done = next === undefined;

  const card = el("div", "qz-card");
  const head = el("div", "qz-head");
  const count = el("span", "qz-count"); count.id = "quiz-countdown";
  head.append(el("span", "qz-tag", done ? "📅 Bugünün soruları" : `📅 Soru ${next + 1} / ${PER_DAY} · ${qs[next].cat}`), count);
  card.appendChild(head);

  if (!done) {
    const q = qs[next];
    card.appendChild(el("div", "qz-q", q.q));
    const opts = el("div", "qz-opts");
    q.options.forEach((o, i) => {
      const b = optionButton(o, i, picked === i ? "picked" : "");
      b.addEventListener("click", () => { picked = i; render(); });
      opts.appendChild(b);
    });
    card.appendChild(opts);
    const send = el("button", "qz-send", picked == null ? "Bir şık seç" : `${LETTERS[picked]} şıkkı, son kararım!`);
    send.type = "button"; send.disabled = picked == null;
    send.addEventListener("click", async () => {
      if (picked == null) return;
      const choice = picked;
      send.disabled = true; send.textContent = "⏳";
      try {
        await set(ref(db, `trivia/${today}/${state.me.name}/${next}`), { a: choice, t: serverTimestamp() });
        picked = null;
      } catch (e) { toast("Kaydedilemedi: " + errMsg(e), "err"); send.disabled = false; send.textContent = "Tekrar dene"; }
    });
    card.append(send, el("p", "qz-note", next === 0
      ? "Her sorunun tek cevap hakkı var. İki soruyu bitirince cevaplar ve puanlar hemen açılır."
      : "Son soru! Cevaplayınca sonuçları göreceksin."));

    const finished = Object.entries(todayData).filter(([, a]) => a?.[0] != null && a?.[1] != null).map(([n]) => n);
    if (finished.length) {
      const w = el("div", "qz-who"); w.appendChild(el("span", null, "Bugün bitirenler: "));
      finished.forEach(n => w.appendChild(badge(n, "qz-badge")));
      card.appendChild(w);
    }
  } else {
    // results: both questions with the right answer, my pick and everyone's picks
    const myRight = qs.filter((q, i) => mine[i]?.a === q.correct).length;
    card.appendChild(el("div", "qz-result", myRight === 2 ? "🎉 2/2 · Harikasın!" : myRight === 1 ? "👍 1/2 · Fena değil!" : "😅 0/2 · Yarın telafi edersin!"));
    qs.forEach((q, qi) => {
      const block = el("div", "qz-review");
      block.append(el("div", "qz-mini", `${qi + 1}. soru · ${q.cat}`), el("div", "qz-q small", q.q));
      const opts = el("div", "qz-opts");
      q.options.forEach((o, i) => {
        const cls = ["static"];
        if (i === q.correct) cls.push("correct");
        else if (mine[qi]?.a === i) cls.push("wrong");
        const row = optionButton(o, i, cls.join(" ")); row.disabled = true;
        if (i === q.correct) row.querySelector(".qz-letter").textContent = "✓";
        const who = el("span", "qz-pickers");
        Object.entries(todayData).forEach(([n, a]) => { if (a?.[qi]?.a === i) who.appendChild(badge(n, "qz-badge")); });
        row.appendChild(who);
        opts.appendChild(row);
      });
      block.appendChild(opts);
      card.appendChild(block);
    });
  }
  box.appendChild(card);

  // scoreboard (always visible, updates instantly)
  const pts = scores();
  const rows = Object.entries(pts).filter(([n]) => USERS.some(u => u.name === n))
    .sort((a, b) => b[1].ok - a[1].ok || a[1].played - b[1].played);
  const sb = el("div", "qz-board");
  sb.appendChild(el("div", "qz-board-title", "🏆 Puan durumu"));
  if (!rows.length) sb.appendChild(el("p", "qz-note", "İlk cevaplar gelince tablo burada oluşacak."));
  const medals = ["🥇", "🥈", "🥉"];
  rows.forEach(([n, p], i) => {
    const r = el("div", "qz-row");
    r.append(el("span", "qz-rank", (p.ok > 0 && medals[i]) || `${i + 1}.`), badge(n, "qz-badge"),
      el("span", "qz-today", p.today ? `+${p.today} bugün` : ""),
      el("span", "qz-pts", `${p.ok} puan`), el("span", "qz-played", `${p.played} soru`));
    sb.appendChild(r);
  });
  box.appendChild(sb);

  const meta = $("quiz-meta");
  meta.textContent = done ? `✓ Bugün ${qs.filter((q, i) => mine[i]?.a === q.correct).length}/2` : next === 0 ? "❗ 2 yeni soru seni bekliyor" : "❗ 1 soru kaldı";
  meta.classList.toggle("alert", !done);
  updateCountdown();
}
