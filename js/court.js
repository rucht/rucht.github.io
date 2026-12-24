// ⚖️ A ruling of the group about the quiz, shown only to the person concerned. The points are in
// quiz-core.js (PENALTIES); this is the notice asking them to swap their leaked bonus question.
// It goes away by itself once a new question has been sent (new ones carry a time, "t"), or when the time is up.
import { $, el } from "./core.js?v=36";

const RULING = { name: "KBE", until: Date.parse("2026-12-25T21:00:00Z") };   // midnight in Turkey, 25 → 26 Dec

// slot = [day, { by, start }] of this person's waiting question (or undefined); pending = their bonus_pending record
export function renderRuling(me, slot, pending, { withdraw, write }) {
  const box = $("court-note"), waiting = slot && slot[1].start > Date.now();
  const show = me === RULING.name && (waiting ? !pending?.t : !pending && Date.now() < RULING.until);
  box.hidden = !show; if (!show) return;
  const until = new Date(waiting ? slot[1].start : RULING.until).toLocaleString("tr-TR", { weekday: "long", hour: "2-digit", minute: "2-digit" });
  const b = el("button", "court-btn", waiting ? "Soruyu geri çek ve değiştir" : "Yeni soruyu yaz"); b.type = "button";
  b.addEventListener("click", () => waiting ? withdraw(slot[0]) : write());
  const what = el("p"); what.append("Yazdığın bonus sorunun konusunu gruba söylediğin için ", el("b", null, "soruyu değiştirmen gerekiyor"),
    waiting ? ". Geri çek, başka bir konudan yeni soru yaz ve konusunu kimseye söyleme. 🤐" : ". Eskisini geri çektin, şimdi başka bir konudan yenisini yaz ve konusunu kimseye söyleme. 🤐");
  box.replaceChildren(el("div", "court-title", "⚖️ Fortunately Yüksek Mahkemesi"), what,
    el("p", null, `⏳ Son süre: ${until} (bulunduğun yerin saatiyle)`), b,
    el("p", "court-small", "Ayrıca yardım alarak çözdüğün bonus sorunun 2 puanı silindi. Bu yazıyı sadece sen görüyorsun."));
}
