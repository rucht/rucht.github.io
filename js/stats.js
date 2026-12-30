// "📊 Quiz Analizi": the group's and each person's quiz analysis. Everything is worked out on this device from the
// answers the quiz already loads; only the texts of finished questions are fetched (once, then remembered).
import { ref, get } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-database.js";
import { db, $, el, badge, state, trDayKey, USERS } from "./core.js?v=40";
import { START, addDays, monthOf } from "./quiz-core.js?v=40";
import { quizCtx, onQuiz } from "./quiz.js?v=40";
import { analyse, questionList, titleOf, habitOf, emojiOf, CATS, MIN_CAT } from "./stats-core.js?v=40";

const LS = "quiz:q", ALL = "*";
let questions = {}, view = ALL, opened = false, loading = false;
try { questions = JSON.parse(localStorage.getItem(LS) || "{}") || {}; } catch {}
const pct = x => `%${Math.round(100 * x)}`;
const dayText = k => `${Number(k.slice(8))}.${k.slice(5, 7)}`;

export function initStats() {
  if (opened) return; opened = true;
  onQuiz(() => { render(); load(); }); render(); load();
}
let loadJob = null;
const load = () => loadJob ||= loadNow().finally(() => { loadJob = null; });
// Analysis of one month (its finished days), for the Wrapped
export async function monthFacts(m) {
  await load();
  const names = USERS.map(u => u.name), list = questionList({ questions, keys: quizCtx.keys, trivia: quizCtx.trivia, today: trDayKey(), names }).filter(x => monthOf(x.day) === m);
  return list.length ? analyse(list, names) : null;
}
async function loadNow() {
  if (loading) return;
  const need = [], today = trDayKey();
  for (let k = START; k < today; k = addDays(k, 1)) if (questions[k] === undefined) need.push(k);
  if (!need.length) return;
  loading = true;
  await Promise.all(need.map(k => get(ref(db, `quiz_days/${k}/q`)).then(s => { questions[k] = s.val() ? Object.values(s.val()) : null; }).catch(() => {})));
  try { localStorage.setItem(LS, JSON.stringify(questions)); } catch {}
  loading = false; render();
}

/* ── pieces ──────────────────────────────────────────────────────── */
const box = (title, ...kids) => { const b = el("div", "st-box"); b.append(el("div", "st-h", title), ...kids.filter(Boolean)); return b; };
const note = t => el("p", "st-note", t);
const who = (...names) => { const s = el("span", "st-who"); names.forEach(n => s.appendChild(badge(n, "qz-badge"))); return s; };
function line(...kids) { const r = el("div", "st-line"); r.append(...kids); return r; }
function bar(label, x, locked) {
  const r = el("div", "st-bar" + (locked ? " locked" : "")), track = el("div", "st-track"), fill = el("i");
  fill.style.width = locked ? "0" : 100 * x.ok / x.n + "%"; track.appendChild(fill);
  r.append(el("span", "st-label", label), track, el("span", "st-val", locked ? `🔒 ${MIN_CAT - x.n} cevap daha` : `${x.ok}/${x.n}`));
  return r;
}
function question(x, ...foot) {
  const b = el("div", "st-q"); b.append(el("div", "st-qh", `${emojiOf(x.c)} ${x.c} · ${dayText(x.day)}`), el("div", "st-qt", x.q), ...foot); return b;
}

/* ── group ───────────────────────────────────────────────────────── */
function groupView(A) {
  const out = [];
  const champs = Object.entries(A.champs), closed = Object.keys(CATS).filter(c => !A.champs[c]);
  const c = box("👑 Alanların şampiyonları");
  champs.sort((a, b) => b[1][0].ok / b[1][0].n - a[1][0].ok / a[1][0].n).forEach(([cat, r]) =>
    c.appendChild(line(el("span", "st-label", `${emojiOf(cat)} ${cat}`), who(...r.map(x => x.name)), el("span", "st-val", `${r[0].ok}/${r[0].n}`))));
  if (closed.length) c.appendChild(note(`🔒 Henüz az soru: ${closed.join(", ")}`));
  out.push(c);

  if (A.twins) {
    const t = A.twins, o = A.opposites, b = box("🧠 Beyin ikizleri", line(who(t.a, t.b), el("b", "st-big", pct(t.share))),
      note(`${t.n} ortak sorunun ${t.same} tanesinde aynı şıkkı seçtiler${t.wrong ? `, ${t.wrong} kez de birlikte yanıldılar 😅` : "."}`));
    if (o && o.share < t.share) b.append(line(el("span", "st-label", "🧲 Zıt kutuplar"), who(o.a, o.b), el("span", "st-val", pct(o.share))));
    out.push(b);
  }
  if (A.wolves.length) {
    const b = box("🐺 Yalnız kurt"); b.appendChild(note("Herkes yanılırken doğruyu tek başına bilenler"));
    A.wolves.slice(0, 3).forEach(x => b.appendChild(question(x, line(who(x.who), el("span", "st-ok", `✓ ${x.o[x.right]}`), el("span", "st-val", `${x.of} kişide 1`)))));
    out.push(b);
  }
  if (A.traps.length) {
    const b = box("🪤 En çok yanıltan sorular"); b.appendChild(note("En çok kişinin yanlış cevapladıkları"));
    A.traps.slice(0, 3).forEach(x => b.appendChild(question(x,
      el("div", "st-bad", x.missed === x.of ? `✗ Kimse bilemedi (${x.of} kişi)` : `✗ ${x.of} kişiden ${x.missed} kişi yanıldı`),
      el("div", "st-ok", `✓ ${x.o[x.right]}`),
      note(x.top > 1 ? `En çok düşülen şık: ${x.wrong.map(i => x.o[i]).join(", ")} (${x.top} kişi)` : "Herkes başka bir yanlışa gitti."))));
    out.push(b);
  }
  if (A.fields.length > 1) {
    const f = A.fields, b = box("📈 Grup hangi alanda nasıl?"); f.forEach(x => b.appendChild(bar(`${emojiOf(x.c)} ${x.c}`, x)));
    out.push(b);
  }
  return out;
}

/* ── one person ──────────────────────────────────────────────────── */
function personView(A, name) {
  const p = A.people[name], out = [], hero = el("div", "st-hero");
  hero.append(badge(name, "st-name"), el("div", "st-title", titleOf(p)));
  if (!p.n) { hero.appendChild(note("Henüz biten bir günde cevabı yok.")); return [hero]; }
  const nums = el("div", "st-nums");
  [[pct(p.ok / p.n), "doğru oranı"], [`${p.ok}/${p.n}`, "doğru cevap"], [`🔥 ${p.record}`, "en uzun seri"], [`🐺 ${p.wolf}`, "tek başına bildi"]]
    .forEach(([v, t]) => { const d = el("div"); d.append(el("b", null, v), el("span", null, t)); nums.appendChild(d); });
  hero.appendChild(nums); out.push(hero);

  const b = box("🎯 Alan karnesi");
  if (p.best) b.appendChild(line(el("span", "st-label", "💪 En güçlü"), el("b", null, `${emojiOf(p.best.c)} ${p.best.c}`)));
  if (p.worst) b.appendChild(line(el("span", "st-label", "🙈 Zayıf nokta"), el("b", null, `${emojiOf(p.worst.c)} ${p.worst.c}`), el("span", "st-note", `“${CATS[p.worst.c]?.[2] || ""}”`)));
  Object.keys(CATS).map(c => [c, p.cats[c] || { n: 0, ok: 0 }]).sort((x, y) => (y[1].n >= MIN_CAT) - (x[1].n >= MIN_CAT) || (x[1].n >= MIN_CAT ? y[1].ok / y[1].n - x[1].ok / x[1].n : y[1].n - x[1].n))
    .forEach(([c, x]) => b.appendChild(bar(`${emojiOf(c)} ${c}`, x, x.n < MIN_CAT)));
  out.push(b);

  const h = habitOf(p.delay), s = box("🔎 Alışkanlıklar");
  if (h) s.append(line(el("b", null, `${h[0]} ${h[1]}`)), note(`${h[2]}.`));
  if (p.twin) s.appendChild(line(el("span", "st-label", "🧠 Beyin ikizi"), who(p.twin.who), el("span", "st-val", `${pct(p.twin.share)} aynı cevap`)));
  if (p.trend) { const d = Math.round(100 * (p.trend.now - p.trend.before)); s.appendChild(line(el("span", "st-label", d > 4 ? "🚀 Yükselişte" : d < -4 ? "📉 Düşüşte" : "➡️ Aynı çizgide"), el("span", "st-val", `son 7 gün ${pct(p.trend.now)}, önceki ${pct(p.trend.before)}`))); }
  out.push(s);
  return out;
}

function render() {
  const root = $("stats-body"); if (!root || !opened) return;
  const ctx = quizCtx, today = trDayKey(), names = USERS.map(u => u.name);
  const list = questionList({ questions, keys: ctx.keys, trivia: ctx.trivia, today, names });
  if (!list.length) { root.replaceChildren(el("p", "qz-note", "Yükleniyor…")); return; }
  const A = analyse(list, names), tabs = el("div", "st-tabs");
  const me = state.me?.name, order = [ALL, ...names.filter(n => n === me), ...names.filter(n => n !== me && A.people[n].n).sort((a, b) => A.people[b].ok - A.people[a].ok)];
  if (!order.includes(view)) view = ALL;
  order.forEach(n => {
    const t = el("button", "st-tab" + (n === view ? " on" : "")); t.type = "button"; t.setAttribute("aria-pressed", String(n === view));
    t.append(n === ALL ? "👥 Grup" : badge(n, "qz-badge")); if (n === me) t.append(" ben"); if (n !== ALL) t.setAttribute("aria-label", n + " analizi");
    t.addEventListener("click", () => { const left = tabs.scrollLeft; view = n; render(); root.querySelector(".st-tabs").scrollLeft = left; });
    tabs.appendChild(t);
  });
  const old = root.querySelector(".st-tabs")?.scrollLeft || 0, grid = el("div", "st-grid" + (view === ALL ? " group" : ""));
  grid.append(...(view === ALL ? groupView(A) : personView(A, view)));
  root.replaceChildren(tabs, grid, note(`${A.asked} günlük soru ve ${A.answers} cevap üzerinden. Bugünün soruları yarın eklenir, bonus sorular dahil değil.`));
  root.querySelector(".st-tabs").scrollLeft = old;
}
