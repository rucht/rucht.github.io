// Quiz analysis: pure calculations (no browser code), from finished days only, so today's answers never leak.
import { START, PER_DAY, addDays, dayStart, valid } from "./quiz-core.js?v=36";

export const MIN_CAT = 3;                        // answers needed before a category says anything about a person
const MIN_PAIR = 8, MIN_VOTES = 4;               // shared questions for a "brain twin"; answers for wolf / trap questions
// [emoji, title when it's their best field, title when it's their weakest]
export const CATS = {
  "Coğrafya":     ["🌍", "Canlı Atlas", "Navigasyonsuz Kaybolan"],
  "Sinema & TV":  ["🎬", "Sinema Profesörü", "Fragmanda Uyuyan"],
  "Müzik":        ["🎧", "Canlı Shazam", "Nakaratı Mırıldanan"],
  "Bilim":        ["🔬", "Çılgın Bilim İnsanı", "Deney Kazası"],
  "Yemek":        ["🍽️", "Gurme", "Hazır Makarnacı"],
  "Sanat":        ["🎨", "Müze Küratörü", "Çöp Adam Ressamı"],
  "Edebiyat":     ["📚", "Kütüphane Faresi", "Özetini Okuyan"],
  "Spor":         ["⚽", "Gol Kralı", "Yedek Kulübesi"],
  "Genel Kültür": ["🧠", "Ayaklı Ansiklopedi", "Bir Bilene Soran"],
  "Tarih":        ["🏛️", "Zaman Yolcusu", "Dünü Unutan"],
};
export const emojiOf = c => CATS[c]?.[0] || "❓";
const rate = x => x.n ? x.ok / x.n : 0;
const sure = x => (x.ok + 1) / (x.n + 2);        // 9 of 10 says more than 3 of 3
const median = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length ? s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2 : null; };

// Every finished question with everybody's valid answers: { day, i, c, q, o, right, ans: { name: { a, t } } }
export function questionList({ questions, keys, trivia, today, names }) {
  const out = [];
  for (let k = START; k < today; k = addDays(k, 1)) {
    if (!questions?.[k] || !keys?.[k]) continue;
    for (let i = 0; i < PER_DAY; i++) {
      const x = questions[k][i]; if (!x || typeof keys[k][i] !== "number") continue;
      const ans = {};
      names.forEach(n => { const a = trivia?.[k]?.[n]?.[i]; if (valid(a, k)) ans[n] = a; });
      out.push({ day: k, i, c: x.c, q: x.q, o: Object.values(x.o), right: keys[k][i], ans });
    }
  }
  return out;
}

export function analyse(list, names) {
  const P = {}, cats = {}, wolves = [], traps = [], pairs = [];
  names.forEach(n => { P[n] = { name: n, n: 0, ok: 0, cats: {}, wolf: 0, delays: [], days: {}, best: null, worst: null, twin: null, record: 0 }; });
  for (const x of list) {
    const all = Object.entries(x.ans), right = all.filter(([, a]) => a.a === x.right);
    const group = (cats[x.c] ||= { n: 0, ok: 0, asked: 0 }); group.asked++;
    all.forEach(([n, a]) => {
      const p = P[n], ok = a.a === x.right, c = (p.cats[x.c] ||= { n: 0, ok: 0 }), d = (p.days[x.day] ||= { n: 0, ok: 0 });
      [p, c, d, group].forEach(y => { y.n++; if (ok) y.ok++; });
      p.delays.push(a.t - dayStart(x.day));
    });
    if (all.length >= MIN_VOTES) {
      if (right.length === 1) { P[right[0][0]].wolf++; wolves.push({ ...x, who: right[0][0], of: all.length }); }
      const votes = [0, 0, 0, 0]; all.forEach(([, a]) => votes[a.a]++);
      const missed = all.length - right.length, top = Math.max(...votes.filter((_, i) => i !== x.right));
      if (missed >= 2) traps.push({ ...x, missed, of: all.length, top, wrong: [0, 1, 2, 3].filter(i => i !== x.right && votes[i] === top) });
    }
  }
  // people
  const dayKeys = [...new Set(list.map(x => x.day))].sort(), last = dayKeys.at(-1);
  for (const p of Object.values(P)) {
    const open = Object.entries(p.cats).filter(([, x]) => x.n >= MIN_CAT).sort((a, b) => sure(b[1]) - sure(a[1]) || b[1].n - a[1].n);
    if (open.length && rate(open[0][1]) >= .5) p.best = { c: open[0][0], ...open[0][1] };
    const low = open.at(-1);
    if (low && rate(low[1]) < .5 && low[0] !== p.best?.c) p.worst = { c: low[0], ...low[1] };
    let run = 0, prev = null;
    dayKeys.forEach(k => { const d = p.days[k]; run = d?.ok === PER_DAY ? (prev && addDays(prev, 1) === k ? run : 0) + 1 : 0; prev = k; p.record = Math.max(p.record, run); });
    p.played = Object.keys(p.days).length; p.delay = median(p.delays);
    const sum = (from, to) => Object.entries(p.days).filter(([k]) => k > from && k <= to).reduce((s, [, d]) => ({ n: s.n + d.n, ok: s.ok + d.ok }), { n: 0, ok: 0 });
    if (last) { const w = addDays(last, -7), a = sum(w, last), b = sum(addDays(w, -7), w); if (a.n >= 6 && b.n >= 6) p.trend = { now: rate(a), before: rate(b) }; }
  }
  // pairs
  for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) {
    const a = names[i], b = names[j], both = list.filter(x => x.ans[a] && x.ans[b]); if (both.length < MIN_PAIR) continue;
    const same = both.filter(x => x.ans[a].a === x.ans[b].a);
    pairs.push({ a, b, n: both.length, same: same.length, wrong: same.filter(x => x.ans[a].a !== x.right).length, share: same.length / both.length });
  }
  pairs.sort((x, y) => y.share - x.share || y.wrong - x.wrong || y.n - x.n);
  names.forEach(n => { const t = pairs.find(x => x.a === n || x.b === n); if (t) P[n].twin = { ...t, who: t.a === n ? t.b : t.a }; });
  // fields
  const champs = {};
  Object.keys(cats).forEach(c => {
    const r = names.filter(n => P[n].cats[c]?.n >= MIN_CAT && P[n].cats[c].ok > 0).map(n => ({ name: n, ...P[n].cats[c] })).sort((a, b) => sure(b) - sure(a));
    if (r.length) champs[c] = r.filter(x => sure(x) === sure(r[0]));
  });
  const fields = Object.entries(cats).filter(([, x]) => x.asked >= 2 && x.n >= 6).map(([c, x]) => ({ c, ...x, rate: rate(x) })).sort((a, b) => b.rate - a.rate);
  return { people: P, cats, champs, wolves: wolves.reverse(), traps: traps.sort((a, b) => sure({ ok: b.missed, n: b.of }) - sure({ ok: a.missed, n: a.of }) || b.top - a.top || (a.day < b.day ? 1 : -1)), twins: pairs[0] || null, opposites: pairs.length > 1 ? pairs.at(-1) : null,
    fields, asked: list.length, answers: Object.values(P).reduce((s, p) => s + p.n, 0) };
}

export function titleOf(p) {
  if (p.best) return `${emojiOf(p.best.c)} ${CATS[p.best.c]?.[1] || p.best.c}`;
  return p.worst ? "🎲 Şansına Güvenen" : p.n ? "🐣 Yeni Yarışmacı" : "👻 Hayalet Oyuncu";
}
export function habitOf(ms) {                    // how long after the questions open they usually answer
  if (ms === null) return null;
  const h = ms / 3600e3;
  return h < 3 ? ["⚡", "Kapıda bekleyen", "Sorular açılır açılmaz çözüyor"] : h < 12 ? ["☕", "Sakin", "Acele etmeden, günün ilk yarısında çözüyor"]
    : h < 19 ? ["🕰️", "Keyfine göre", "Günün ikinci yarısını seviyor"] : ["🏃", "Son dakikacı", "Süre dolmak üzereyken geliyor"];
}
