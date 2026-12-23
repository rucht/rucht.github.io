// ❤️ on songs and films: likes/<film id or song day>/<name> = true. Small, so it's read whole and kept live.
// Until the database rules know this node, the buttons stay hidden.
import { ref, onValue, set, remove } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-database.js";
import { db, el, toast, errMsg, state } from "./core.js?v=32";

let likes = null;
const listeners = [];
export const likesReady = () => likes !== null;
export const likersOf = id => Object.keys(likes?.[id] || {}).sort((a, b) => a.localeCompare(b, "tr"));
export const onLikes = fn => listeners.push(fn);

export function initLikes() {
  onValue(ref(db, "likes"), s => { likes = s.val() || {}; listeners.forEach(f => f()); }, () => {});
}
export function likedText(id) {
  const names = likersOf(id);
  return names.length ? `❤️ ${names.join(", ")} beğendi` : "";
}
// A heart button for one item. Tap = like, tap again = take it back.
export function likeButton(id, title, label = "") {
  const names = likersOf(id), mine = names.includes(state.me?.name);
  const b = el("button", "like-btn" + (mine ? " on" : ""), (mine ? "❤️" : "🤍") + (names.length ? ` ${names.length}` : label && ` ${label}`));
  b.type = "button"; b.title = likedText(id);
  b.setAttribute("aria-pressed", String(mine)); b.setAttribute("aria-label", `${title}: ${mine ? "beğeniyi geri al" : "beğen"} (${names.length} beğeni)`);
  b.addEventListener("click", async e => {
    e.stopPropagation();
    if (!state.me) return;
    const r = ref(db, `likes/${id}/${state.me.name}`);
    try { await (mine ? remove(r) : set(r, true)); } catch (err) { toast("Beğenilemedi: " + errMsg(err), "err"); }
  });
  return b;
}
