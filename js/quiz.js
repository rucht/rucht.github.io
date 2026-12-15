// "Günün Soruları": two Kim Milyoner-style questions per day (Turkey time), one answer per question.
// As soon as someone has answered both, they see the correct answers, what everyone picked,
// and the scoreboard updates right away. Answers live in the database under trivia/<day>/<name>/<0|1>.
import { ref, onValue, set, serverTimestamp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-database.js";
import { db, $, el, badge, toast, errMsg, state, trDayKey, USERS } from "./core.js?v=22";
import { START, PER_DAY, dayEnd, afterReset, questionsFor, scoresFrom } from "./quiz-core.js?v=22";

const LETTERS = ["A", "B", "C", "D"];

let data = {}, started = false, picked = null;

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

function scores() { return scoresFrom(data, trDayKey()); }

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
