// "Günün Sorusu": one 4-option question per day (Turkey time), one answer per person.
// The next day the answer is revealed with who picked what, and a small scoreboard counts correct answers.
import { ref, onValue, set, serverTimestamp } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-database.js";
import { db, $, el, badge, toast, errMsg, state, trDayKey, USERS } from "./core.js?v=7";
import { QUESTIONS } from "./quiz-data.js?v=7";

const START = "2026-12-13";            // first quiz day
const LETTERS = ["A", "B", "C", "D"];
const TR_OFFSET = 3 * 3600e3;

// Small seeded random generator so every device picks the same question and option order.
function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function shuffled(arr, seed) { const a = arr.slice(), r = rng(seed); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

const dayNum = key => Math.round((Date.parse(key + "T00:00:00Z") - Date.parse(START + "T00:00:00Z")) / 864e5);
const keyFromNum = n => new Date(Date.parse(START + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const dayEnd = key => Date.parse(key + "T00:00:00Z") + 864e5 - TR_OFFSET;   // midnight Turkey time
const ORDER = shuffled(QUESTIONS.map((_, i) => i), 20261213);

export function quizFor(key) {
  const n = dayNum(key), N = QUESTIONS.length;
  const [cat, q, ...opts] = QUESTIONS[ORDER[((n % N) + N) % N]];
  const perm = shuffled([0, 1, 2, 3], 7919 * (n + 1));
  return { key, cat, q, options: perm.map(i => opts[i]), correct: perm.indexOf(0) };
}

let answers = {}, started = false, picked = null;

export function initQuiz() {
  if (started) return; started = true;
  onValue(ref(db, "quiz"), s => { answers = s.val() || {}; render(); },
    e => { $("quiz-body").textContent = "Soru yüklenemedi: " + errMsg(e); });
  // roll over to the new question at midnight Turkey time
  let lastKey = trDayKey();
  setInterval(() => { const k = trDayKey(); if (k !== lastKey) { lastKey = k; picked = null; render(); } else updateCountdown(); }, 30000);
}

function updateCountdown() {
  const c = $("quiz-countdown"); if (!c) return;
  const ms = dayEnd(trDayKey()) - Date.now(), h = Math.floor(ms / 3600e3), m = Math.floor(ms % 3600e3 / 60000);
  c.textContent = `Yeni soru ${h ? h + " sa " : ""}${m} dk sonra`;
}

function scores() {
  const pts = {};
  const today = trDayKey();
  Object.entries(answers).forEach(([key, byName]) => {
    if (key >= today || key < START) return;
    const { correct } = quizFor(key), end = dayEnd(key);
    Object.entries(byName || {}).forEach(([name, a]) => {
      if (!pts[name]) pts[name] = { ok: 0, played: 0 };
      if (typeof a?.t === "number" && a.t < end) { pts[name].played++; if (a.a === correct) pts[name].ok++; }
    });
  });
  return pts;
}

function render() {
  const box = $("quiz-body"); if (!box || !state.me) return;
  box.innerHTML = "";
  const today = trDayKey(), qz = quizFor(today), mineToday = answers[today]?.[state.me.name];

  // ── today
  const card = el("div", "qz-card");
  const head = el("div", "qz-head");
  head.append(el("span", "qz-tag", `📅 Bugün · ${qz.cat}`), el("span", "qz-count", "")); head.lastChild.id = "quiz-countdown";
  card.append(head, el("div", "qz-q", qz.q));
  const opts = el("div", "qz-opts");
  qz.options.forEach((o, i) => {
    const b = el("button", "qz-opt"); b.type = "button";
    b.append(el("span", "qz-letter", LETTERS[i]), el("span", null, o));
    if (mineToday) { b.disabled = true; if (mineToday.a === i) b.classList.add("mine"); }
    else {
      if (picked === i) b.classList.add("picked");
      b.addEventListener("click", () => { picked = i; render(); });
    }
    opts.appendChild(b);
  });
  card.appendChild(opts);

  const whoToday = Object.keys(answers[today] || {});
  if (mineToday) {
    card.appendChild(el("p", "qz-note ok", "✓ Cevabın kaydedildi. Doğru cevap yarın açıklanacak."));
  } else {
    const send = el("button", "qz-send", picked == null ? "Bir şık seç" : `${LETTERS[picked]} şıkkını gönder`);
    send.type = "button"; send.disabled = picked == null;
    send.addEventListener("click", async () => {
      if (picked == null) return;
      send.disabled = true; send.textContent = "⏳";
      try {
        await set(ref(db, `quiz/${today}/${state.me.name}`), { a: picked, t: serverTimestamp() });
        toast("Cevabın kaydedildi 🎯", "ok");
      } catch (e) { toast("Kaydedilemedi: " + errMsg(e), "err"); send.disabled = false; send.textContent = "Tekrar dene"; }
    });
    card.append(send, el("p", "qz-note", "Her gün tek cevap hakkın var. Gönderdikten sonra değiştiremezsin."));
  }
  if (whoToday.length) {
    const w = el("div", "qz-who"); w.appendChild(el("span", null, "Cevaplayanlar: "));
    whoToday.forEach(n => w.appendChild(badge(n, "qz-badge")));
    card.appendChild(w);
  }
  box.appendChild(card);

  // ── yesterday
  const yNum = dayNum(today) - 1;
  if (yNum >= 0) {
    const yKey = keyFromNum(yNum), yq = quizFor(yKey), yAns = answers[yKey] || {}, end = dayEnd(yKey);
    const valid = Object.entries(yAns).filter(([, a]) => typeof a?.t === "number" && a.t < end);
    const yc = el("div", "qz-card yesterday");
    yc.append(el("div", "qz-head", ""), el("div", "qz-q", yq.q));
    yc.firstChild.appendChild(el("span", "qz-tag", `🕘 Dünün sorusu · ${yq.cat}`));
    const yo = el("div", "qz-opts");
    yq.options.forEach((o, i) => {
      const row = el("div", "qz-opt static" + (i === yq.correct ? " correct" : ""));
      row.append(el("span", "qz-letter", i === yq.correct ? "✓" : LETTERS[i]), el("span", "qz-otext", o));
      const who = el("span", "qz-pickers");
      valid.filter(([, a]) => a.a === i).forEach(([n]) => who.appendChild(badge(n, "qz-badge")));
      row.appendChild(who);
      yo.appendChild(row);
    });
    yc.appendChild(yo);
    const right = valid.filter(([, a]) => a.a === yq.correct).length;
    yc.appendChild(el("p", "qz-note", valid.length ? `${valid.length} kişiden ${right} kişi doğru bildi.` : "Dün kimse cevaplamadı."));
    box.appendChild(yc);
  }

  // ── scoreboard
  const pts = scores();
  const rows = Object.entries(pts).filter(([n]) => USERS.some(u => u.name === n)).sort((a, b) => b[1].ok - a[1].ok || a[1].played - b[1].played);
  const sb = el("div", "qz-board");
  sb.appendChild(el("div", "qz-board-title", "🏆 Puan durumu"));
  if (!rows.length) sb.appendChild(el("p", "qz-note", "Puanlar ilk sorunun cevabı açıklanınca başlar."));
  const medals = ["🥇", "🥈", "🥉"];
  rows.forEach(([n, p], i) => {
    const r = el("div", "qz-row");
    r.append(el("span", "qz-rank", (p.ok > 0 && medals[i]) || `${i + 1}.`), badge(n, "qz-badge"), el("span", "qz-pts", `${p.ok} puan`), el("span", "qz-played", `${p.played} soru`));
    sb.appendChild(r);
  });
  box.appendChild(sb);

  $("quiz-meta").textContent = mineToday ? "✓ Bugün cevapladın" : "❗ Yeni soru seni bekliyor";
  $("quiz-meta").classList.toggle("alert", !mineToday);
  updateCountdown();
}
