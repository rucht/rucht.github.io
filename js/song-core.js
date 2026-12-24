// Song of the day: which song is next, and links that open it in the listener's own app. No browser UI here.
import { addDays, dayStart } from "./quiz-core.js?v=36";

const norm = s => String(s || "").toLocaleLowerCase("tr").replace(/\((feat|with|ft)\.?[^)]*\)|\[[^\]]*\]/g, "").replace(/[^\p{L}\p{N}]+/gu, "");
export const songKey = s => norm(s.title) + "|" + norm(s.artist);
function hash(str) { let h = 2166136261; for (const c of str) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } h ^= h >>> 15; h = Math.imul(h, 2246822507); return (h ^ (h >>> 13)) >>> 0; }

// songs = { id: {by, …} }, days = { "2026-12-22": {id, by} } already played. Returns the id for `today`.
//   1. Songs that haven't played yet come first; when all have played, the ones played longest ago return.
//   2. Not the same person as the day before, as long as somebody else has a new song.
//   3. Of the remaining people, the one whose turn is longest ago (or who never had one). How many songs
//      someone added doesn't matter. Which of their songs it is, is random.
export function pickSong(songs, days, today) {
  const ids = Object.keys(songs || {}).filter(id => songs[id]?.by);
  if (!ids.length) return null;
  const lastPlayed = {}, lastTurn = {}; let prev = null;
  Object.keys(days || {}).filter(k => k < today).sort().forEach(k => { const d = days[k]; lastPlayed[d.id] = k; lastTurn[d.by] = k; prev = d.by; });
  const fresh = ids.filter(id => !lastPlayed[id]);
  let pool = fresh.length ? fresh : ids;
  const others = pool.filter(id => songs[id].by !== prev);
  if (others.length) pool = others;
  const people = [...new Set(pool.map(id => songs[id].by))]
    .sort((a, b) => (lastTurn[a] || "").localeCompare(lastTurn[b] || "") || hash(today + a) - hash(today + b));
  return pool.filter(id => songs[id].by === people[0])
    .sort((a, b) => (lastPlayed[a] || "").localeCompare(lastPlayed[b] || "") || hash(today + a) - hash(today + b))[0];
}

/* ── links ───────────────────────────────────────────────────────── */
// For each service: `app` opens the installed app, `web` the website. Apple Music gets the exact song, the other
// two a search for "artist title" (their exact links aren't available for free).
export function openLinks(s, platform) {
  const q = encodeURIComponent(`${s.artist} ${s.title}`);
  const web = {
    spotify: s.spotify ? `https://open.spotify.com/track/${s.spotify}` : `https://open.spotify.com/search/${q}`,
    apple: s.appleAlbum && s.appleSong ? `https://geo.music.apple.com/album/${s.appleAlbum}?i=${s.appleSong}` : `https://music.apple.com/search?term=${q}`,
    ytm: s.ytm ? `https://music.youtube.com/watch?v=${s.ytm}` : `https://music.youtube.com/search?q=${q}`,
  };
  // Android: names the app; Chrome opens the website by itself when the app isn't installed
  const intent = (url, pkg, fallback = url) => `intent://${url.slice(8)}#Intent;scheme=https;package=${pkg};S.browser_fallback_url=${encodeURIComponent(fallback)};end`;
  const appleUrl = web.apple.replace("https://geo.music.apple.com/album/", `https://music.apple.com/${s.cc || "tr"}/album/`);   // the app knows this address
  const appleApp = s.appleSong ? appleUrl.replace("https://", "music://") : web.apple;
  // iPhone: Spotify's and YouTube Music's normal addresses open the app when it's installed, else the website.
  // Computers: Spotify opens on the web, with the desktop app as the extra link; YouTube Music has no desktop app.
  const app = platform === "android"
    ? { spotify: intent(web.spotify, "com.spotify.music"), apple: intent(appleUrl, "com.apple.android.music", web.apple), ytm: intent(web.ytm, "com.google.android.apps.youtube.music") }
    : { spotify: web.spotify, apple: platform === "other" ? web.apple : appleApp, ytm: web.ytm };
  const desktop = platform === "mac" || platform === "other" ? { spotify: s.spotify ? `spotify:track:${s.spotify}` : `spotify:search:${q}` } : {};
  return { app, web, desktop };
}
export { addDays, dayStart };
