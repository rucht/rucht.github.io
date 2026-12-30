// 🎄 New Year look, by itself every year from 31 December to 3 January (Turkey time): colours, lights, snow, a countdown
// under every city, and fireworks when a city reaches midnight.
import { $, el, toast, trDayKey } from "./core.js?v=39";
import { CITIES } from "./config.js?v=39";

const NAMES = { "12-31": 1, "01-01": 0, "01-02": 0, "01-03": 0 }, COLORS = ["#ffcf4a", "#ff5d6c", "#5fe0a8", "#7cc4ff", "#ff9ad5"];
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

function offset(tz, ms) {                        // how far a time zone is ahead of UTC at that moment
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(ms).map(x => [x.type, +x.value]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000;
}
export const newYearIn = (tz, year) => { const u = Date.UTC(year, 0, 1); return u - offset(tz, u - offset(tz, u)); };
export const left = ms => { const s = Math.ceil(ms / 1000), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), p = x => String(x).padStart(2, "0"); return h ? `${h} sa ${p(m)} dk ${p(s % 60)} sn` : `${p(m)}:${p(s % 60)}`; };
// Turkish ending for "to <year>": 2027'ye, 2030'a …
const toYear = y => y + "'" + (y % 10 ? ["", "e", "ye", "e", "e", "e", "ya", "ye", "e", "a"][y % 10] : ({ 10: "a", 20: "ye", 30: "a", 40: "a", 50: "ye", 60: "a", 70: "e", 80: "e", 90: "a" }[y % 100] || "e"));

export function initNewYear() {
  const day = trDayKey(), add = NAMES[day.slice(5)]; if (add === undefined) return;
  const year = +day.slice(0, 4) + add;
  document.body.classList.add("ny"); document.querySelector('meta[name="theme-color"]')?.setAttribute("content", "#7d0f1b");
  hero(year); garland(); const sky = canvasSky();
  const list = CITIES.map(c => { const box = el("div", "city-ny"); c.infoEl.querySelector(".sky-body").appendChild(box); return { c, box, at: newYearIn(c.tz, year), was: null }; });
  const tick = () => {
    const now = Date.now(), fresh = [];
    list.forEach(x => {
      const rest = x.at - now, over = rest <= 0;
      if (over !== x.was) {
        x.box.replaceChildren(el("span", "ny-l", over ? `🎉 ${toYear(year)} girdi!` : `🎆 ${toYear(year)} kalan`)); if (!over) x.box.appendChild(x.t = el("b"));
        x.box.classList.toggle("done", over); if (over && x.was === false) fresh.push(x.c.name); x.was = over;
      }
      if (!over) { x.t.textContent = left(rest); x.box.classList.toggle("near", rest < 3600e3); }
    });
    if (fresh.length) { toast(`🎆 ${fresh.join(" ve ")}: Mutlu yıllar ${year}!`, "ok", 9000); sky?.party(14); }
    const open = list.filter(x => !x.was).length, h = $("ny-sub");
    if (h) h.textContent = open === list.length ? `${toYear(year)} birlikte giriyoruz` : open ? `${list.length - open} şehir yeni yılda, ${open} şehir yolda` : "Hepimiz yeni yıldayız!";
  };
  tick(); setInterval(tick, 1000);
}

function hero(year) {
  const h = el("div"); h.id = "ny-hero"; let trees = "", s = 7; const r = () => (s = s * 16807 % 2147483647) / 2147483647;
  const tree = (x, y, k, lit) => { let o = `<g transform="translate(${x} ${y}) scale(${k})"><rect x="-6" y="-14" width="12" height="16" fill="#5b3a21"/>`; [[46, -12, 44], [37, -40, 40], [27, -66, 36]].forEach(([w, b, t]) => { o += `<path d="M${-w} ${b}L0 ${b - t}L${w} ${b}Q0 ${b + 9} ${-w} ${b}Z" fill="${lit ? "#1f7a55" : "#17553d"}"/><path d="M${-w * .42} ${b - t * .56}L0 ${b - t}L${w * .42} ${b - t * .56}Q0 ${b - t * .36} ${-w * .42} ${b - t * .56}Z" fill="#fff" opacity=".85"/>`; });
    if (lit) { [[-26, -16], [8, -22], [27, -14], [-14, -44], [17, -48], [-6, -70], [9, -78]].forEach(([a, b], i) => { o += `<circle class="ny-b" style="animation-delay:${-i * .37}s" cx="${a}" cy="${b}" r="4" fill="${COLORS[i % 5]}"/>`; }); o += `<path d="M0-116l4 9 10 1-8 7 3 10-9-5-9 5 3-10-8-7 10-1z" fill="#ffcf4a"/>`; } return o + "</g>"; };
  for (let i = 0; i < 9; i++) trees += tree(30 + i * 118 + r() * 50, 164 + r() * 10, .42 + r() * .3, false);
  let stars = ""; for (let i = 0; i < 40; i++) stars += `<circle cx="${r() * 1000}" cy="${r() * 110}" r="${.7 + r() * 1.3}" fill="#fff" opacity="${.35 + r() * .6}"/>`;
  h.innerHTML = `<svg viewBox="0 0 1000 200" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><defs><linearGradient id="nyg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0d1a45"/><stop offset="1" stop-color="#3a3f86"/></linearGradient></defs><rect width="1000" height="200" fill="url(#nyg)"/>${stars}<circle cx="905" cy="48" r="24" fill="#fff3cf"/><circle cx="896" cy="42" r="22" fill="#18255a"/><path d="M0 150Q160 105 330 146T660 140T1000 132V200H0Z" fill="#a9bde8"/>${trees}<path d="M0 172Q210 140 430 170T800 164T1000 170V200H0Z" fill="#fff"/>${tree(700, 190, 1, true)}${tree(306, 192, .92, true)}</svg>`;
  const t = el("div", "ny-text"); const sub = el("span"); sub.id = "ny-sub"; t.append(el("b", null, `Mutlu Yıllar ${year}`), sub); h.appendChild(t);
  $("presence-strip").before(h);
}
function garland() {
  const g = el("div"); g.id = "ny-lights"; g.setAttribute("aria-hidden", "true");
  for (let i = 0; i < 40; i++) { const b = el("i"); b.style.cssText = `background:${COLORS[i % 5]};color:${COLORS[i % 5]};animation-delay:${-(i % 7) * .4}s;margin-top:${[2, 8, 11, 8][i % 4]}px`; g.appendChild(b); }
  $("topbar").appendChild(g);
}
// One canvas for falling snow and fireworks; it draws only while the page is visible.
function canvasSky() {
  if (calm) return null;
  const c = el("canvas"); c.id = "ny-sky"; c.setAttribute("aria-hidden", "true"); document.body.appendChild(c); const g = c.getContext("2d");
  let w, h, flakes = [], rockets = [], until = 0, last = 0;
  const size = () => { w = c.width = innerWidth; h = c.height = innerHeight; const n = Math.min(70, Math.round(w / 14)); flakes = Array.from({ length: n }, () => ({ x: Math.random() * w, y: Math.random() * h, r: 1.2 + Math.random() * 2.6, v: 18 + Math.random() * 34, p: Math.random() * 6 })); };
  size(); addEventListener("resize", () => { if (innerWidth !== w || Math.abs(innerHeight - h) > 120) size(); });
  const pop = () => { const n = 34, col = COLORS[Math.floor(Math.random() * 5)], x = w * (.12 + Math.random() * .76), y = h * (.12 + Math.random() * .4), s = 90 + Math.random() * 110; for (let i = 0; i < n; i++) { const a = i * Math.PI * 2 / n, v = s * (.7 + Math.random() * .5); rockets.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, l: 1.5, col }); } };
  const draw = now => {
    requestAnimationFrame(draw); if (document.hidden || document.body.classList.contains("wr-open") || now - last < 30) return; const dt = Math.min(.08, (now - last) / 1000); last = now;
    g.clearRect(0, 0, w, h); g.fillStyle = "#fff"; g.strokeStyle = "rgba(90,120,170,.35)"; g.lineWidth = .7;
    for (const f of flakes) { f.y += f.v * dt; f.p += dt; if (f.y > h + 5) { f.y = -5; f.x = Math.random() * w; } g.globalAlpha = .85; g.beginPath(); g.arc(f.x + Math.sin(f.p) * 12, f.y, f.r, 0, 7); g.fill(); g.stroke(); }
    if (now < until && Math.random() < dt * 2.4) pop();
    rockets = rockets.filter(r => (r.l -= dt) > 0);
    for (const r of rockets) { r.x += r.vx * dt; r.y += r.vy * dt; r.vx *= 1 - 1.3 * dt; r.vy = r.vy * (1 - 1.3 * dt) + 60 * dt; g.globalAlpha = Math.min(1, r.l); g.strokeStyle = r.col; g.lineWidth = 3; g.beginPath(); g.moveTo(r.x, r.y); g.lineTo(r.x - r.vx * .09, r.y - r.vy * .09); g.stroke(); }
    g.globalAlpha = 1;
  };
  requestAnimationFrame(draw);
  return { party(sec) { until = performance.now() + sec * 1000; pop(); pop(); } };
}
