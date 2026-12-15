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

function notificationText(a, n) {
  switch (a.type) {
    case "food":  return n > 1 ? `🍽️ ${a.by} ${n} yeni yemek fotoğrafı paylaştı` : `🍽️ ${a.by} yeni bir yemek fotoğrafı paylaştı`;
    case "drink": return n > 1 ? `🍹 ${a.by} ${n} yeni içecek fotoğrafı paylaştı` : `🍹 ${a.by} yeni bir içecek fotoğrafı paylaştı`;
    case "film":  return `🎬 ${a.by} listeye film ekledi: ${a.text || "yeni bir film"}`;
    case "event": { const d = fmtDay(a.day); return `📅 ${a.by} takvime ekledi${d ? ` (${d})` : ""}: ${a.text || "yeni etkinlik"}`; }
    case "test":  return "🔔 Bildirimler çalışıyor! Arkadaşların yeni bir şey eklediğinde böyle haber gelecek.";
    default:      return null;
  }
}

// Pure part, easy to test: which tokens get which message.
function buildSend(a, id, tokensByName, recentActivity) {
  if (!a || typeof a.by !== "string" || !Object.prototype.hasOwnProperty.call(PANEL, a.type)) return null;
  let n = 1;
  if (a.type === "food" || a.type === "drink") {
    n = Object.values(recentActivity || {}).filter(x => x && x.by === a.by && x.type === a.type).length || 1;
  }
  const targets = [];
  for (const [name, toks] of Object.entries(tokensByName || {})) {
    if (a.type === "test" ? name !== a.by : name === a.by) continue;   // tests go only to yourself
    for (const [key, v] of Object.entries(toks || {})) {
      if (v && typeof v.token === "string") targets.push({ name, key, token: v.token });
    }
  }
  if (!targets.length) return { targets, message: null };
  const grouped = a.type === "food" || a.type === "drink";
  const tag = grouped ? `${a.type}-${a.by}` : `${a.type}-${id}`;
  return {
    targets,
    message: {
      tokens: targets.map(t => t.token),
      webpush: {
        headers: { TTL: "86400", Urgency: "normal" },
        notification: {
          title: "Fortunately",
          body: notificationText(a, n),
          icon: SITE + "icon-192.png",
          badge: SITE + "icon-192.png",
          tag,
          renotify: !grouped || n === 1,     // a merged update replaces the earlier one quietly
        },
        fcmOptions: { link: SITE + (PANEL[a.type] ? "#" + PANEL[a.type] : "") },
      },
    },
  };
}

module.exports = { SITE, DAILY_CAP, GROUP_MIN, KEEP_DAYS, PANEL, trDay, fmtDay, notificationText, buildSend };
