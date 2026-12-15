// AUTO-COPIED from js/quiz-core.js by sync-quiz.cjs; edit the original.
// Shared quiz logic (no browser code), used by the site and by the nightly results notification
// (functions/quiz/ holds a copy). Questions per day (Turkey time), option order, validity and points.
import { QUESTIONS } from "./quiz-data.mjs";
import { QUESTIONS as QUESTIONS_V1 } from "./quiz-data-v1.mjs";

export const START = "2026-12-13";            // first day of this question set
export const PER_DAY = 2;
const TR_OFFSET = 3 * 3600e3;

// Seeded random generator so every device gets the same questions and option order.
function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function shuffled(arr, seed) { const a = arr.slice(), r = rng(seed); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

const dayNum = key => Math.round((Date.parse(key + "T00:00:00Z") - Date.parse(START + "T00:00:00Z")) / 864e5);
export const dayEnd = key => Date.parse(key + "T00:00:00Z") + 864e5 - TR_OFFSET;   // midnight, Turkey time
// Question sets. Set 1 was played 13–15 Dec 2026 (kept unchanged so saved answers still match);
// set 2 (harder, Kim Milyoner 100–250k level) starts on NEW_SET_START.
const NEW_SET_START = "2026-12-15";
// 15 Dec was first played with set-1 questions and then switched to set 2 the same evening.
// Answers given before the switch are ignored (no points, and they don't block the new questions).
const RESETS = { "2026-12-15": Date.parse("2026-12-14T21:22:00Z") };
export const afterReset = (a, key) => !(RESETS[key] && a && typeof a.t === "number" && a.t < RESETS[key]);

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


export const valid = (a, key) => a && typeof a.a === "number" && typeof a.t === "number" && a.t < dayEnd(key) && afterReset(a, key);

// Points: one per correct answer, counted as soon as it is given (only answers given on that day count).
// Returns { name: { ok, played, today } }; "today" = correct answers on todayKey.
export function scoresFrom(data, todayKey) {
  const pts = {};
  Object.entries(data || {}).forEach(([key, byName]) => {
    if (key < START) return;
    const qs = questionsFor(key);
    Object.entries(byName || {}).forEach(([name, ans]) => {
      for (let i = 0; i < PER_DAY; i++) {
        const a = ans?.[i];
        if (!valid(a, key)) continue;
        if (!pts[name]) pts[name] = { ok: 0, played: 0, today: 0 };
        pts[name].played++;
        if (a.a === qs[i].correct) { pts[name].ok++; if (key === todayKey) pts[name].today++; }
      }
    });
  });
  return pts;
}

// Turkey date key for a timestamp (UTC+3, no DST).
export const trKeyFor = ms => new Date(ms + TR_OFFSET).toISOString().slice(0, 10);
