// "Bonus soru yaz": a friend writes a bonus question for the quiz. Everybody writes one
// question per round; a new round starts when the database's bonus_round number goes up. The question takes the first free place from tomorrow
// on (two per day). The database rules keep the question and its answer hidden from everybody else until then.
import { ref, get, update, serverTimestamp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-database.js";
import { db, $, el, toast, confirm2, errMsg, state, trDayKey } from "./core.js?v=39";
import { checkQuestion, nextFreeDay, dayStart, slotDay } from "./quiz-core.js?v=39";
import { reviewQuestion } from "./ai.js?v=39";

const DRAFT = "bq:draft", LETTERS = ["A", "B", "C", "D"];
let getSlots = () => ({}), getRound = () => 1, correct = null, busy = false, reviewedFor = "";
const inputs = () => [0, 1, 2, 3].map(i => $("bq-o" + i));
const values = () => ({ q: $("bq-q").value.trim().replace(/\s+/g, " "), o: inputs().map(x => x.value.trim().replace(/\s+/g, " ")), c: correct });

function saveDraft() { try { localStorage.setItem(DRAFT, JSON.stringify(values())); } catch {} }
function fill(d) {
  $("bq-q").value = d?.q || ""; inputs().forEach((x, i) => { x.value = d?.o?.[i] || ""; });
  correct = Number.isInteger(d?.c) ? d.c : null; refresh();
}
function refresh() {
  const v = values(), checks = checkQuestion(v.q, v.o, v.c), list = $("bq-checks"), touched = v.q || v.o.some(Boolean);
  list.innerHTML = "";
  checks.forEach(c => list.appendChild(el("li", c.ok ? "ok" : "", (c.ok ? "✓ " : "○ ") + c.text)));
  list.hidden = !touched;
  [0, 1, 2, 3].forEach(i => { const b = $("bq-r" + i); b.classList.toggle("on", correct === i); b.setAttribute("aria-checked", String(correct === i)); b.textContent = correct === i ? "✓" : LETTERS[i]; });
  $("bq-count").textContent = `${v.q.length}/200`;
  const same = reviewedFor === JSON.stringify(v);
  if (!same) { $("bq-ai").hidden = true; }
  $("bq-send").disabled = busy || !checks.every(c => c.ok);
  $("bq-send").textContent = busy ? "Kontrol ediliyor…" : same ? "Yine de gönder" : "Sorumu gönder";
}

export function openBonusForm() { $("bq-modal").classList.add("on"); refresh(); }

async function submit() {
  const v = values();
  if (busy || !state.me || !checkQuestion(v.q, v.o, v.c).every(c => c.ok)) return;
  busy = true; refresh();
  try {
    // Second pair of eyes: the AI looks for a wrong or second correct answer. Only advice; the author decides.
    if (reviewedFor !== JSON.stringify(v)) {
      const r = await Promise.race([reviewQuestion(v.q, v.o, v.c), new Promise(res => setTimeout(() => res(null), 15000))]).catch(() => null);
      if (r && !r.ok && r.issues.length) {
        const box = $("bq-ai"); box.innerHTML = ""; box.hidden = false;
        box.appendChild(el("b", null, "🤖 Göndermeden önce bir bak:"));
        r.issues.forEach(t => box.appendChild(el("p", null, "• " + t)));
        reviewedFor = JSON.stringify(v);
        return;
      }
    }
    const day = await save(v);
    try { localStorage.removeItem(DRAFT); } catch {}
    reviewedFor = ""; fill(null); $("bq-modal").classList.remove("on");
    toast(`Soru sıraya girdi: ${Number(day.slice(8, 10))}.${day.slice(5, 7)} günü yayında ⭐`, "ok", 5000);
  } catch (e) { toast("Gönderilemedi: " + errMsg(e), "err", 5000); }
  finally { busy = false; refresh(); }
}

async function save(v) {
  const me = state.me.name, skip = new Set();
  const order = [0, 1, 2, 3].map(i => [Math.random(), i]).sort((a, b) => a[0] - b[0]).map(x => x[1]);   // mix the options
  const q = /[?!.…:]$/.test(v.q) ? v.q : v.q + "?";
  for (let i = 0; ; i++) {
    const day = nextFreeDay(getSlots(), me, trDayKey(), skip);
    if (!day) throw new Error("Boş gün bulunamadı");
    const start = dayStart(slotDay(day));
    try {
      await update(ref(db), {
        [`bonus_slots/${day}`]: { by: me, start }, [`bonus/${day}`]: { q, o: order.map(k => v.o[k]) },
        [`bonus_keys/${day}`]: order.indexOf(v.c), [`bonus_pending/${me}`]: { day, start, round: getRound(), t: serverTimestamp() },
      });
      return day;
    } catch (e) { if (i >= 2) throw e; skip.add(day); }      // someone took that day a moment ago: next one
  }
}

// Take back a question that hasn't been played yet; its text goes back into the form.
export async function withdrawBonus(day) {
  if (!await confirm2("Yazdığın soru sıradan çıkarılsın mı? Metni formda kalır, düzeltip tekrar gönderebilirsin.", "Geri çek")) return;
  try {
    const [b, k] = await Promise.all([get(ref(db, `bonus/${day}`)), get(ref(db, `bonus_keys/${day}`))]);
    await update(ref(db), { [`bonus_slots/${day}`]: null, [`bonus/${day}`]: null, [`bonus_keys/${day}`]: null, [`bonus_pending/${state.me.name}`]: null });
    reviewedFor = "";
    if (b.val()) { fill({ q: b.val().q, o: Object.values(b.val().o), c: k.val() }); saveDraft(); }
    openBonusForm();
  } catch (e) { toast("Geri çekilemedi: " + errMsg(e), "err"); }
}

export function initBonusForm({ slots, round }) {
  getSlots = slots; getRound = round;
  const rows = $("bq-opts");
  [0, 1, 2, 3].forEach(i => {
    const row = el("div", "bq-row"), r = el("button", "bq-r", LETTERS[i]), inp = el("input");
    r.type = "button"; r.id = "bq-r" + i; r.setAttribute("role", "radio"); r.setAttribute("aria-label", `${LETTERS[i]} şıkkı doğru cevap`);
    r.addEventListener("click", () => { correct = i; refresh(); saveDraft(); });
    inp.type = "text"; inp.id = "bq-o" + i; inp.maxLength = 80; inp.placeholder = `${LETTERS[i]} şıkkı`; inp.autocomplete = "off";
    inp.addEventListener("input", () => { refresh(); saveDraft(); });
    row.append(r, inp); rows.appendChild(row);
  });
  $("bq-q").addEventListener("input", () => { refresh(); saveDraft(); });
  $("bq-close").addEventListener("click", () => $("bq-modal").classList.remove("on"));
  $("bq-form").addEventListener("submit", e => { e.preventDefault(); submit(); });
  let d = null; try { d = JSON.parse(localStorage.getItem(DRAFT) || "null"); } catch {}
  fill(d);
}
