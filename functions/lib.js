// Pure helpers for index.js (no Firebase calls), so they can be tested on their own.
const SITE = "https://rucht.github.io/";
const DAILY_CAP = 150;               // notifications per day, for everyone together
const GROUP_MIN = 20;                // photos by the same person within this many minutes are merged
const KEEP_DAYS = 90;                // older activity records are cleaned up
const PANEL = { food: "food", drink: "drink", film: "films", event: "calendar", test: "" };
const MONTHS = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];

const trDay = ms => new Date(ms + 3 * 3600e3).toISOString().slice(0, 10);   // Turkey date
function fmtDay(day) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day || "");
  return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]}` : "";
}
const listNames = a => a.length <= 1 ? (a[0] || "") : a.slice(0, -1).join(", ") + " ve " + a[a.length - 1];

function notificationText(a, n) {
  switch (a.type) {
    case "food":  return n > 1 ? `🍽️ ${a.by} ${n} yeni yemek fotoğrafı paylaştı` : `🍽️ ${a.by} yeni bir yemek fotoğrafı paylaştı`;
    case "drink": return n > 1 ? `🍹 ${a.by} ${n} yeni içecek fotoğrafı paylaştı` : `🍹 ${a.by} yeni bir içecek fotoğrafı paylaştı`;
    case "film":  return /^📺\s*/.test(a.text || "")
      ? `📺 ${a.by} listeye dizi ekledi: ${a.text.replace(/^📺\s*/, "")}`
      : `🎬 ${a.by} listeye film ekledi: ${a.text || "yeni bir film"}`;
    case "event": { const d = fmtDay(a.day); return `📅 ${a.by} takvime ekledi${d ? ` (${d})` : ""}: ${a.text || "yeni etkinlik"}`; }
    case "test":  return "🔔 Bildirimler çalışıyor! Arkadaşların yeni bir şey eklediğinde böyle haber gelecek.";
    default:      return null;
  }
}

// Every device token of the given people: [{ name, key, token }]
function tokensOf(tokensByName, names) {
  const out = [];
  for (const name of names) {
    for (const [key, v] of Object.entries((tokensByName || {})[name] || {})) {
      if (v && typeof v.token === "string") out.push({ name, key, token: v.token });
    }
  }
  return out;
}

// One multicast message (same text for everyone in targets).
function webpushMessage(targets, body, { tag, renotify = true, link = SITE } = {}) {
  return {
    tokens: targets.map(t => t.token),
    webpush: {
      headers: { TTL: "86400", Urgency: "high" },
      notification: { title: "Fortunately", body, icon: SITE + "icon-192.png", badge: SITE + "icon-192.png", tag, renotify },
      fcmOptions: { link },
    },
  };
}

// New content (activity record) → who gets what.
function buildSend(a, id, tokensByName, recentActivity) {
  if (!a || typeof a.by !== "string" || !Object.prototype.hasOwnProperty.call(PANEL, a.type)) return null;
  let n = 1;
  if (a.type === "food" || a.type === "drink") {
    n = Object.values(recentActivity || {}).filter(x => x && x.by === a.by && x.type === a.type).length || 1;
  }
  const names = Object.keys(tokensByName || {}).filter(name => (a.type === "test" ? name === a.by : name !== a.by));
  const targets = tokensOf(tokensByName, names);
  if (!targets.length) return { targets, message: null };
  const grouped = a.type === "food" || a.type === "drink";
  return {
    targets,
    message: webpushMessage(targets, notificationText(a, n), {
      tag: grouped ? `${a.type}-${a.by}` : `${a.type}-${id}`,
      renotify: !grouped || n === 1,                 // a merged update replaces the earlier one quietly
      link: SITE + (PANEL[a.type] ? "#" + PANEL[a.type] : ""),
    }),
  };
}

// New comment → photo owner + everyone who commented on the same photo before (never the author).
function buildCommentSends(c, cid, photo, allComments, tokensByName) {
  if (!c || typeof c.by !== "string" || typeof c.text !== "string" || !photo) return [];
  const text = c.text.length > 90 ? c.text.slice(0, 88) + "…" : c.text;
  const song = photo.type === "song", film = photo.type === "film" || song, title = String(photo.title || "film").slice(0, 60);
  const kind = photo.type === "drink" ? "içecek" : "yemek";
  const link = `${SITE}#${photo.type === "film" ? "films" : photo.type}/${photo.id}`;
  const tag = `comment-${photo.id}`;
  const sends = [];
  const owner = photo.uploader;
  if (owner && owner !== c.by) {
    const t = tokensOf(tokensByName, [owner]);
    if (t.length) sends.push({ targets: t, message: webpushMessage(t, film ? `💬 ${c.by}, ${song ? "önerdiğin" : "eklediğin"} ${title} için yazdı: “${text}”` : `💬 ${c.by} ${kind} fotoğrafına yorum yaptı: “${text}”`, { tag, link }) });
  }
  const others = [...new Set(Object.entries(allComments || {}).filter(([k]) => k !== cid).map(([, x]) => x && x.by))]
    .filter(n => n && n !== c.by && n !== owner);
  const t2 = tokensOf(tokensByName, others);
  if (t2.length) {
    sends.push({ targets: t2, message: webpushMessage(t2, film ? `💬 ${title} yorumlarına ${c.by} yazdı: “${text}”` : `💬 Yorum yaptığın ${kind} fotoğrafına ${c.by} yazdı: “${text}”`, { tag, link }) });
  }
  return sends;
}

// Midnight (Turkey): new questions + yesterday's results, the leader, and today's bonus question.
// ctx = { trivia, keys, slots, bonusAns, bonusKeys } (see quiz/quiz-core.mjs)
function quizDailyText(ctx, yesterdayKey, quiz) {
  const byScore = { 2: [], 1: [], 0: [] };
  for (const name of Object.keys((ctx.trivia || {})[yesterdayKey] || {})) {
    const right = quiz.dayResult(ctx, yesterdayKey, name);      // null: didn't finish both
    if (right !== null) byScore[right].push(name);
  }
  const parts = [];
  if (byScore[2].length) parts.push(`${listNames(byScore[2])} 2/2 🎯`);
  if (byScore[1].length) parts.push(`${listNames(byScore[1])} 1/2`);
  if (byScore[0].length) parts.push(`${listNames(byScore[0])} 0/2`);
  const pts = quiz.ranking(quiz.scoresFrom(ctx, yesterdayKey)), today = quiz.addDays(yesterdayKey, 1);
  let leader = "";
  if (pts.length && pts[0][1].ok > 0) {
    const top = pts.filter(([, p]) => p.ok === pts[0][1].ok).map(([n]) => n);
    leader = ` · Lider: ${listNames(top)} (${pts[0][1].ok})`;
  }
  const askers = quiz.slotsOf(ctx.slots, today).map(k => ctx.slots[k].by);
  const bonus = askers.length ? ` · ⭐ Bonus: ${listNames(askers)} soruyor` : "";
  if (today.endsWith("-01") && pts.length && pts[0][1].ok > 0) {        // a new month: say who won the last one
    const name = k => new Date(k + "T12:00:00Z").toLocaleDateString("tr-TR", { month: "long", timeZone: "UTC" });
    return `🏆 ${name(yesterdayKey)} şampiyonu: ${pts[0][0]} (${pts[0][1].ok} puan)!${pts[1] ? ` 🥈 ${pts[1][0]}` : ""}${pts[2] ? ` 🥉 ${pts[2][0]}` : ""} · ${name(today)} sıfırdan başladı, yeni sorular hazır!${bonus}`;
  }
  return (parts.length
    ? `🧠 Yeni sorular hazır! Dün: ${parts.join(", ")}${leader}`
    : `🧠 Yeni sorular hazır! Bugünün 2 sorusu seni bekliyor${leader}`) + bonus;
}

// 19:00 Turkey: who still has to answer today (among people with notifications on).
function quizPendingNames(trivia, todayKey, names, quiz) {
  const day = (trivia || {})[todayKey] || {};
  return names.filter(n => [0, 1].some(i => !quiz.valid(day[n] && day[n][i], todayKey)));
}

module.exports = {
  SITE, DAILY_CAP, GROUP_MIN, KEEP_DAYS, PANEL, trDay, fmtDay, notificationText, tokensOf, webpushMessage,
  buildSend, buildCommentSends, quizDailyText, quizPendingNames,
};
