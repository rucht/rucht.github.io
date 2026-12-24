// AUTO-COPIED from js/quiz-core.js by sync-quiz.cjs; edit the original.
// Shared quiz rules (no browser code, no questions, no answers), used by the site and by the
// nightly notifications (functions/quiz/ holds a copy).
//   • Daily questions: quiz_days/<day> = { start, q: [{ c, q, o: [4] }, …] }, readable once the day has begun.
//   • Their answers:   quiz_keys/<day> = [n, n], readable after you've answered both (or the day is over).
//   • Bonus question written by a friend: bonus_slots/<day> = { by, start }, bonus/<day> = { q, o },
//     bonus_keys/<day> = n, bonus_ans/<day>/<name> = { a, t }.
export const START = "2026-12-13";            // first quiz day
export const PER_DAY = 2;
export const BONUS_POINTS = 2;                // a correct bonus answer counts double
// Points taken away by a decision of the group. "day" = the day of the decision.
export const PENALTIES = [{ name: "KBE", points: 2, day: "2026-12-24" }];   // got help with a bonus question
const TR_OFFSET = 3 * 3600e3, DAY = 864e5;

export const dayStart = key => Date.parse(key + "T00:00:00Z") - TR_OFFSET;   // midnight, Turkey time
export const dayEnd = key => dayStart(key) + DAY;
export const addDays = (key, n) => new Date(Date.parse(key + "T00:00:00Z") + n * DAY).toISOString().slice(0, 10);
// Turkey date key for a timestamp (UTC+3, no DST).
export const trKeyFor = ms => new Date(ms + TR_OFFSET).toISOString().slice(0, 10);

// 15 Dec 2026 was first played with other questions and switched the same evening; answers from before don't count.
const RESETS = { "2026-12-15": Date.parse("2026-12-14T21:22:00Z") };
export const afterReset = (a, key) => !(RESETS[key] && a && typeof a.t === "number" && a.t < RESETS[key]);
// Only answers given before the day ended count.
export const valid = (a, key) => !!a && typeof a.a === "number" && typeof a.t === "number" && a.t < dayEnd(key) && afterReset(a, key);

// Correct daily answers of one person on one day, or null when they didn't answer both / the answers are still hidden.
export function dayResult(ctx, key, name) {
  const keys = ctx.keys?.[key], ans = ctx.trivia?.[key]?.[name];
  if (!keys) return null;
  let right = 0;
  for (let i = 0; i < PER_DAY; i++) {
    if (!valid(ans?.[i], key)) return null;
    if (ans[i].a === keys[i]) right++;
  }
  return right;
}

// 🔥 streak: days in a row with both daily questions right. A day that is still running (not finished
// yet, or its answers still hidden from this viewer) neither adds to the streak nor breaks it.
export function streakOf(ctx, name, todayKey) {
  let n = 0;
  for (let k = START; k <= todayKey; k = addDays(k, 1)) {
    if (!ctx.keys?.[k]) continue;
    const r = dayResult(ctx, k, name);
    if (k === todayKey && r === null) break;
    n = r === PER_DAY ? n + 1 : 0;
  }
  return n;
}

// Points: 1 per correct daily answer, BONUS_POINTS per correct bonus answer.
// ctx = { trivia, keys, slots, bonusAns, bonusKeys }; days whose answers aren't readable yet are left out.
// Returns { name: { ok: points, played: questions answered, today: points today, streak } }.
export function scoresFrom(ctx, todayKey) {
  const pts = {};
  const add = (name, key, right, worth) => {
    const p = (pts[name] ||= { ok: 0, played: 0, today: 0, streak: 0 });
    p.played++;
    if (right) { p.ok += worth; if (key === todayKey) p.today += worth; }
  };
  for (const [key, byName] of Object.entries(ctx.trivia || {})) {
    const keys = ctx.keys?.[key];
    if (key < START || !keys) continue;
    for (const [name, ans] of Object.entries(byName || {}))
      for (let i = 0; i < PER_DAY; i++) if (valid(ans?.[i], key)) add(name, key, ans[i].a === keys[i], 1);
  }
  for (const [key, byName] of Object.entries(ctx.bonusAns || {})) {
    const right = ctx.bonusKeys?.[key], by = ctx.slots?.[key]?.by;
    if (typeof right !== "number" || !by) continue;
    for (const [name, a] of Object.entries(byName || {})) if (name !== by && valid(a, key)) add(name, key, a.a === right, BONUS_POINTS);
  }
  for (const x of PENALTIES) if (pts[x.name] && x.day <= todayKey) pts[x.name].ok = Math.max(0, pts[x.name].ok - x.points);
  for (const name in pts) pts[name].streak = streakOf(ctx, name, todayKey);
  return pts;
}

// First free day for a new bonus question: from tomorrow on, one per day, and never the same person two days running.
export function nextFreeDay(slots, me, todayKey, skip = new Set()) {
  for (let i = 1; i <= 60; i++) {
    const k = addDays(todayKey, i);
    if (slots?.[k] || skip.has(k)) continue;
    if (slots?.[addDays(k, -1)]?.by === me || slots?.[addDays(k, 1)]?.by === me) continue;
    return k;
  }
  return null;
}

// Checks a friend's question before it can be sent. Returns a list of { ok, text } (all must be ok).
const norm = s => String(s || "").toLocaleLowerCase("tr").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
export function checkQuestion(q, opts, correct) {
  const text = String(q || "").trim(), o = [0, 1, 2, 3].map(i => String(opts?.[i] || "").trim()), n = o.map(x => norm(x) || x);
  const filled = o.every(Boolean), right = o[correct];
  const leak = right && norm(right).length >= 4 && ` ${norm(text)} `.includes(` ${norm(right)} `);
  return [
    { ok: text.length >= 12 && text.length <= 200 && text.split(/\s+/).length >= 3, text: "Soru 12–200 karakter ve en az 3 kelime" },
    { ok: filled && o.every(x => x.length <= 80), text: "4 şıkkın hepsi dolu (en fazla 80 karakter)" },
    { ok: filled && new Set(n).size === 4, text: "Şıkların hepsi birbirinden farklı" },
    { ok: Number.isInteger(correct) && correct >= 0 && correct <= 3 && !!right, text: "Doğru şık işaretli" },
    { ok: filled && !o.some(x => /^(hepsi|hiçbiri|yukarıdakiler(in)?.*|[a-d]\s*(ve|ya da|veya)\s*[a-d])[.!]?$/iu.test(x)), text: "“Hepsi / Hiçbiri / A ve B” yok (şıklar karıştırılıyor)" },
    { ok: !!right && !leak, text: "Doğru cevap sorunun içinde geçmiyor" },
  ];
}
