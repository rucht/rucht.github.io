// Public holidays per city (national + the city's state/region), from the free Nager.Date API,
// shown as a 12-month calendar for one city at a time.
import { $, el, fetchWithTimeout, pad2 } from "./core.js?v=33";
import { CITIES } from "./config.js?v=33";

const TTL = 7 * 24 * 3600e3;
const memo = new Map();

async function fetchCountry(country, year) {
  const key = `hol:${country}:${year}`;
  if (memo.has(key)) return memo.get(key);
  try {
    const c = JSON.parse(localStorage.getItem(key) || "null");
    if (c && Date.now() - c.t < TTL) { memo.set(key, c.d); return c.d; }
  } catch {}
  const r = await fetchWithTimeout(`https://date.nager.at/api/v3/PublicHolidays/${year}/${country}`, 8000);
  if (!r.ok) throw new Error("holidays " + r.status);
  const d = await r.json();
  memo.set(key, d);
  try { localStorage.setItem(key, JSON.stringify({ t: Date.now(), d })); } catch {}
  return d;
}

const TENT = /\s*\(Tentative Date\)/i;
async function cityHolidays(city, year) {
  const all = await fetchCountry(city.country, year);
  const seen = new Set(), out = [];
  all.forEach(h => {
    if (!(h.global || (city.region && (h.counties || []).includes(city.region)))) return;
    const local = h.localName.replace(TENT, ""), en = h.name.replace(TENT, "");
    const id = h.date + "|" + en;
    if (seen.has(id)) return; seen.add(id);
    out.push({ date: h.date, name: local, en: en !== local && city.country !== "TR" ? en : null, tentative: TENT.test(h.localName) });
  });
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

const localDate = (tz, d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);

// cityKey -> today's holiday name in that city (if any)
export async function loadTodayHolidays() {
  const map = {};
  await Promise.all(CITIES.map(async c => {
    const today = localDate(c.tz);
    try {
      const list = await cityHolidays(c, +today.slice(0, 4));
      const h = list.find(x => x.date === today);
      if (h) map[c.key] = h.name;
    } catch {}
  }));
  return map;
}

/* ── PANEL ─────────────────────────────────────────────────────────── */
const MONTHS = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
const WD = ["Pt", "Sa", "Ça", "Pe", "Cu", "Ct", "Pz"];
let current = null, year = new Date().getFullYear(), started = false;

const fmtDate = iso => new Date(iso + "T12:00:00").toLocaleDateString("tr-TR", { day: "numeric", month: "long", weekday: "short" });
const holidayText = h => h.name + (h.tentative ? " (tahmini)" : "");

export function initHolidays() {
  if (started) return; started = true;
  const chips = $("hol-cities");
  try { current = CITIES.find(c => c.key === localStorage.getItem("hol:city")) || CITIES[0]; } catch { current = CITIES[0]; }
  CITIES.forEach(c => {
    const b = el("button", "chip", c.name); b.type = "button"; b.dataset.key = c.key;
    b.addEventListener("click", () => { current = c; try { localStorage.setItem("hol:city", c.key); } catch {} render(); });
    chips.appendChild(b);
  });
  $("hol-prev").addEventListener("click", () => { year--; render(); });
  $("hol-next").addEventListener("click", () => { year++; render(); });
  render();
}

async function render() {
  document.querySelectorAll("#hol-cities .chip").forEach(b => b.classList.toggle("on", b.dataset.key === current.key));
  $("hol-year").textContent = year;
  const grid = $("hol-grid"), list = $("hol-list"), next = $("hol-next-info"), pick = $("hol-pick");
  grid.innerHTML = ""; list.innerHTML = ""; pick.textContent = "";
  next.textContent = "Yükleniyor…";
  let hols;
  const want = current.key + year;
  try { hols = await cityHolidays(current, year); }
  catch { next.textContent = "Tatil bilgisi alınamadı. Sonra tekrar dene."; return; }
  if (current.key + year !== want) return;
  const byDate = new Map();
  hols.forEach(h => { if (!byDate.has(h.date)) byDate.set(h.date, []); byDate.get(h.date).push(h); });

  // next upcoming holiday (from the city's local today)
  const today = localDate(current.tz);
  let up = hols.find(h => h.date >= today);
  if (!up && year === +today.slice(0, 4)) {
    try { up = (await cityHolidays(current, year + 1))[0]; } catch {}
    if (current.key + year !== want) return;
  }
  if (up) {
    const days = Math.round((new Date(up.date + "T00:00:00Z") - new Date(today + "T00:00:00Z")) / 864e5);
    next.textContent = days === 0 ? `🎉 Bugün: ${holidayText(up)}` : `Sıradaki: ${holidayText(up)} · ${days} gün sonra`;
  } else next.textContent = `${current.name} için ${year} yılında kalan tatil yok.`;

  for (let m = 0; m < 12; m++) {
    const box = el("div", "hm");
    box.appendChild(el("div", "hm-title", MONTHS[m]));
    const g = el("div", "hm-grid");
    WD.forEach(w => g.appendChild(el("span", "hm-wd", w)));
    const first = new Date(year, m, 1).getDay(), lead = first === 0 ? 6 : first - 1, days = new Date(year, m + 1, 0).getDate();
    for (let i = 0; i < lead; i++) g.appendChild(el("span"));
    for (let d = 1; d <= days; d++) {
      const iso = `${year}-${pad2(m + 1)}-${pad2(d)}`, cell = el("span", "hm-d", d);
      const dow = new Date(year, m, d).getDay();
      if (dow === 0 || dow === 6) cell.classList.add("we");
      if (iso === today) cell.classList.add("today");
      const hs = byDate.get(iso);
      if (hs) {
        cell.classList.add("hol");
        cell.title = hs.map(holidayText).join(" · ");
        cell.tabIndex = 0;
        const show = () => { pick.textContent = `${fmtDate(iso)}: ${hs.map(holidayText).join(" · ")}`; };
        cell.addEventListener("click", show);
        cell.addEventListener("keydown", e => { if (e.key === "Enter") show(); });
      }
      g.appendChild(cell);
    }
    box.appendChild(g);
    grid.appendChild(box);
  }

  hols.forEach(h => {
    const row = el("div", "hol-row" + (h.date < today ? " past" : ""));
    row.append(el("span", "hol-date", fmtDate(h.date)));
    const n = el("span", "hol-name", holidayText(h));
    if (h.en) n.appendChild(el("small", null, " · " + h.en));
    row.appendChild(n);
    list.appendChild(row);
  });
  $("holidays-meta").textContent = `${current.name} · ${hols.length} tatil`;
}
