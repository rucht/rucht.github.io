// Song of the day: which song is next, and links that open it in the listener's own app. No browser UI here.
import { addDays, dayStart } from "./quiz-core.js?v=29";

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
// A pasted Spotify / YouTube link → { spotify } or { ytm } with just the track id, or null.
export function parseSongLink(u) {
  let x; try { x = new URL(String(u).trim()); } catch { return null; }
  const h = x.hostname.replace(/^(www|m)\./, "");
  const sp = h === "open.spotify.com" && /\/track\/([A-Za-z0-9]{22})/.exec(x.pathname);
  if (sp) return { spotify: sp[1] };
  const v = h === "youtu.be" ? x.pathname.slice(1) : (h === "music.youtube.com" || h === "youtube.com") ? x.searchParams.get("v") : null;
  return v && /^[\w-]{11}$/.test(v) ? { ytm: v } : null;
}

// For each service: `app` opens the installed app, `web` the website. exact = the song itself, not a search for it.
export function openLinks(s, platform) {
  const q = encodeURIComponent(`${s.artist} ${s.title}`);
  const web = {
    spotify: s.spotify ? `https://open.spotify.com/track/${s.spotify}` : `https://open.spotify.com/search/${q}`,
    apple: s.appleAlbum && s.appleSong ? `https://geo.music.apple.com/album/${s.appleAlbum}?i=${s.appleSong}` : `https://music.apple.com/search?term=${q}`,
    ytm: s.ytm ? `https://music.youtube.com/watch?v=${s.ytm}` : `https://music.youtube.com/search?q=${q}`,
  };
  // Android: names the app; Chrome opens the website by itself when the app isn't installed
  const intent = (url, pkg, fallback = url) => `intent://${url.slice(8)}#Intent;scheme=https;package=${pkg};S.browser_fallback_url=${encodeURIComponent(fallback)};end`;
  const spotifyApp = s.spotify ? `spotify:track:${s.spotify}` : `spotify:search:${q}`;
  const appleUrl = web.apple.replace("https://geo.music.apple.com/album/", `https://music.apple.com/${s.cc || "tr"}/album/`);   // the app knows this address
  const appleApp = appleUrl.replace("https://", "music://");
  const app = platform === "android"
    ? { spotify: intent(web.spotify, "com.spotify.music"), apple: intent(appleUrl, "com.apple.android.music", web.apple), ytm: intent(web.ytm, "com.google.android.apps.youtube.music") }
    : platform === "ios" || platform === "mac" ? { spotify: spotifyApp, apple: appleApp, ytm: web.ytm }
      : { spotify: spotifyApp, apple: web.apple, ytm: web.ytm };     // there's no YouTube Music app for computers
  return { app, web, exact: { spotify: !!s.spotify, apple: !!s.appleSong, ytm: !!s.ytm } };
}
export { addDays, dayStart };
