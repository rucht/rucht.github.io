// "Kim ne zaman buradaydı": each member's last visit, with a green dot while they have the page open.
import { ref, onValue, update, onDisconnect, serverTimestamp }
  from "https://www.gstatic.com/firebasejs/11.6.0/firebase-database.js";
import { db, $, el, badge, state, timeAgo, USERS } from "./core.js?v=16";

let presence = {}, claimed = {}, started = false;
const ONLINE_WINDOW = 5 * 60 * 1000;   // counts as "here now" only if the page checked in recently

export function initPresence() {
  if (started || !state.me) return; started = true;
  const mine = ref(db, `presence/${state.me.name}`);

  onValue(ref(db, ".info/connected"), snap => {
    if (snap.val() !== true) return;
    onDisconnect(mine).update({ online: false, lastSeen: serverTimestamp() })
      .then(() => update(mine, { online: true, lastSeen: serverTimestamp() }))
      .catch(() => {});
  });
  // heartbeat while the tab is visible, so "last seen" stays accurate
  const beat = () => { if (document.visibilityState === "visible") update(mine, { online: true, lastSeen: serverTimestamp() }).catch(() => {}); };
  setInterval(beat, 2 * 60 * 1000);
  document.addEventListener("visibilitychange", beat);

  onValue(ref(db, "presence"), s => { presence = s.val() || {}; renderPresence(); });
  onValue(ref(db, "names"), s => { claimed = s.val() || {}; renderPresence(); });
  setInterval(renderPresence, 60 * 1000);
}

export function renderPresence() {
  const strip = $("presence-strip");
  if (!strip) return;
  strip.innerHTML = "";
  const now = Date.now();
  const rows = USERS.map(u => {
    const p = presence[u.name];
    const here = p?.online && now - (p.lastSeen || 0) < ONLINE_WINDOW;
    return { u, p, here, joined: !!claimed[u.name] || !!p };
  }).sort((a, b) => (b.here - a.here) || ((b.p?.lastSeen || 0) - (a.p?.lastSeen || 0)) || (b.joined - a.joined));

  let hereCount = 0;
  rows.forEach(({ u, p, here, joined }) => {
    const chip = el("div", "pres-chip" + (here ? " here" : "") + (joined ? "" : " away"));
    chip.appendChild(badge(u.name, "pres-badge"));
    const isMe = state.me && u.name === state.me.name;
    let txt;
    if (here) { txt = isMe ? "sen · şu an" : "şu an burada"; hereCount++; }
    else if (p?.lastSeen) txt = timeAgo(p.lastSeen);
    else if (joined) txt = "henüz görünmedi";
    else txt = "katılmadı";
    chip.appendChild(el("span", "pres-txt", txt));
    if (here) chip.appendChild(el("span", "pres-dot"));
    chip.title = p?.lastSeen ? new Date(p.lastSeen).toLocaleString("tr-TR", { dateStyle: "medium", timeStyle: "short" }) : txt;
    strip.appendChild(chip);
  });
  const meta = $("presence-meta");
  if (meta) meta.textContent = hereCount > 1 ? `🟢 ${hereCount} kişi şu an burada` : "";
}
