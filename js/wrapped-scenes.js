// 🎬 The scenes of the monthly "Wrapped": drawn on a 1080×1920 canvas purely from the time, so the same code plays on
// the site (wrapped.js) and makes the video file. No photos, names or jokes live here: they come with the data.
//   D = { month, year, next, nextYear, nums: [[n, label], …], nightmare: { q, right, of, ok } | null, me: {…} | null,
//         awards: [{ name, color, light, rank, pts, art, title, text }], podium: [1st, 2nd, 3rd: { name, color, light, pts, line, img }],
//         finale: { intro, lead, title, note, img, who: [{ name, color, light, per }] } | null }
export const W = 1080, H = 1920;
const TAU = Math.PI * 2, F = (w, s) => `${w} ${s}px Poppins, sans-serif`;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const at = (t, from, len) => clamp((t - from) / len);
const out = x => 1 - (1 - x) ** 3, inOut = x => x < .5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2;
const back = x => x <= 0 ? 0 : x >= 1 ? 1 : 1 + 2.7 * (x - 1) ** 3 + 1.7 * (x - 1) ** 2;
const rnd = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const METAL = {
  gold:   ["#fff3b0", "#fbc531", "#c98a08", "#7a4d00"],
  silver: ["#ffffff", "#cfd8e3", "#8b98a8", "#4d5866"],
  bronze: ["#ffe0c2", "#e0935a", "#a85a28", "#5e2d0f"],
};
const CREAM = "#fff6e3", GOLD = "#ffcf4a", RED = "#c1121f", NIGHT = "#0c1230";

/* ── small drawing tools ─────────────────────────────────────────── */
function text(g, s, x, y, size, { w = 800, c = CREAM, align = "center", max = 0, a = 1, ls = 0 } = {}) {
  g.save(); g.globalAlpha *= a; g.font = F(w, size); g.textAlign = align; g.textBaseline = "alphabetic"; g.fillStyle = c;
  if ("letterSpacing" in g) g.letterSpacing = ls + "px";
  const m = g.measureText(s).width; if (max && m > max) { size *= max / m; g.font = F(w, size); }
  g.fillText(s, x, y); g.restore();
}
function lines(g, s, size, w, max) {
  g.font = F(w, size); const res = []; let cur = "";
  for (const word of String(s).split(" ")) { const n = cur ? cur + " " + word : word; if (g.measureText(n).width > max && cur) { res.push(cur); cur = word; } else cur = n; }
  if (cur) res.push(cur); return res;
}
function para(g, s, x, y, size, { w = 600, c = CREAM, max = 860, lh = 1.32, a = 1, maxLines = 6 } = {}) {
  let ls = lines(g, s, size, w, max); while (ls.length > maxLines && size > 30) { size -= 3; ls = lines(g, s, size, w, max); }
  ls.forEach((l, i) => text(g, l, x, y + i * size * lh, size, { w, c, a })); return ls.length * size * lh;
}
function pop(g, x, y, k, f, rot = 0) { if (k <= 0) return; g.save(); g.translate(x, y); g.scale(k, k); if (rot) g.rotate(rot); f(); g.restore(); }
const circle = (g, x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, TAU); };
function grad(g, x0, y0, x1, y1, cs) { const q = g.createLinearGradient(x0, y0, x1, y1); cs.forEach((c, i) => q.addColorStop(i / (cs.length - 1), c)); return q; }
function star(g, x, y, R, r = R * .45, n = 5, rot = -Math.PI / 2) {
  g.beginPath(); for (let i = 0; i < n * 2; i++) { const a = rot + i * Math.PI / n, q = i % 2 ? r : R; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } g.closePath();
}

/* ── backdrops ───────────────────────────────────────────────────── */
function back0(g, c1, c2) { const q = g.createRadialGradient(W / 2, H * .42, 80, W / 2, H * .5, 1250); q.addColorStop(0, c1); q.addColorStop(1, c2); g.fillStyle = q; g.fillRect(0, 0, W, H); }
function rays(g, x, y, t, c, a = .12, n = 14) {
  g.save(); g.translate(x, y); g.rotate(t * .12); g.globalAlpha = a; g.fillStyle = c; g.beginPath();
  for (let i = 0; i < n; i++) { const b = i * TAU / n; g.moveTo(0, 0); g.arc(0, 0, 1700, b, b + Math.PI / n); g.lineTo(0, 0); }
  g.fill(); g.restore();
}
function snow(g, t, n = 70, a = .8) {
  g.save(); g.fillStyle = "#fff";
  for (let i = 0; i < n; i++) {
    const s = 3 + rnd(i) * 7, v = 60 + s * 18, y = (rnd(i + 90) * (H + 60) + t * v) % (H + 60) - 30, x = rnd(i + 40) * W + Math.sin(t * .8 + i) * 34;
    g.globalAlpha = a * (.35 + rnd(i + 7) * .65); circle(g, x, y, s); g.fill();
  }
  g.restore();
}
const BULBS = ["#ff4d4d", "#ffd23f", "#3ddc84", "#4db8ff", "#ff8fd0"];
function garland(g, t) {
  g.save(); g.lineWidth = 5; g.strokeStyle = "#17352b";
  for (let k = 0; k < 3; k++) {
    const x0 = k * 360, sag = 70, y0 = 118; g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(x0 + 180, y0 + sag * 2, x0 + 360, y0); g.stroke();
    for (let i = 0; i < 6; i++) {
      const u = (i + .5) / 6, x = x0 + 360 * u, y = y0 + 4 * sag * u * (1 - u), n = k * 6 + i, on = .5 + .5 * Math.sin(t * 3.2 + n * 1.7), c = BULBS[n % 5];
      g.globalAlpha = .28 * on; g.fillStyle = c; circle(g, x, y + 22, 34); g.fill(); g.globalAlpha = 1;
      g.fillStyle = "#17352b"; g.fillRect(x - 7, y - 3, 14, 13); g.globalAlpha = .6 + .4 * on; g.fillStyle = c; g.beginPath(); g.ellipse(x, y + 24, 12, 17, 0, 0, TAU); g.fill(); g.globalAlpha = 1;
    }
  }
  g.restore();
}
function confetti(g, t, n = 130, seed = 0, from = 0) {
  t -= from; if (t <= 0) return; g.save();
  for (let i = 0; i < n; i++) {
    const s = i + seed * 500, side = i % 2 ? 1 : -1, v = 700 + rnd(s) * 1100, x0 = side < 0 ? -20 : W + 20, dir = -side, k = 1 - Math.exp(-t * 1.6);
    const x = x0 + dir * k * (rnd(s + 1) * 1050) + Math.sin(t * 3 + i) * 24, y = H * .72 - k * v + t * t * 95 + t * 70 * rnd(s + 2);
    if (y > H + 40) continue; g.save(); g.translate(x, y); g.rotate(t * (3 + rnd(s + 3) * 6)); g.scale(1, Math.cos(t * (4 + rnd(s + 4) * 5)));
    g.fillStyle = [...BULBS, "#fff", GOLD][i % 7]; i % 3 ? g.fillRect(-13, -7, 26, 14) : (circle(g, 0, 0, 10), g.fill()); g.restore();
  }
  g.restore();
}
export function burst(g, x, y, t, c, size = 1, seed = 1) {        // one firework, t seconds after it opened
  if (t < 0 || t > 1.7) return; const k = 1 - Math.exp(-t * 3.4), a = clamp(1.7 - t) ** 1.1; g.save(); g.lineCap = "round"; g.strokeStyle = c;
  for (let i = 0; i < 26; i++) {
    const b = i * TAU / 26 + seed, r = (150 + 130 * rnd(i + seed * 9)) * size, cx = x + Math.cos(b) * r * k, cy = y + Math.sin(b) * r * k + 70 * t * t * size;
    g.globalAlpha = a; g.lineWidth = 6 * size; g.beginPath(); g.moveTo(x + Math.cos(b) * r * k * .72, y + Math.sin(b) * r * k * .72 + 60 * t * t * size); g.lineTo(cx, cy); g.stroke();
  }
  g.restore();
}
function show(g, t, list) { list.forEach(([t0, x, y, c, s], i) => burst(g, x, y, t - t0, c, s, i + 1)); }

/* ── cup, medallion figure, podium ───────────────────────────────── */
function cup(g, m, s = 1, n = "") {             // 0,0 = middle of the foot; about 250 high
  const [l, a, d, k] = METAL[m]; g.save(); g.scale(s, s); g.lineJoin = "round";
  g.lineWidth = 20; g.strokeStyle = d; [-1, 1].forEach(q => { g.beginPath(); g.moveTo(q * 78, -222); g.bezierCurveTo(q * 165, -232, q * 150, -118, q * 48, -112); g.stroke(); });
  g.lineWidth = 9; g.strokeStyle = a; [-1, 1].forEach(q => { g.beginPath(); g.moveTo(q * 78, -224); g.bezierCurveTo(q * 163, -232, q * 148, -122, q * 48, -114); g.stroke(); });
  g.fillStyle = grad(g, -90, 0, 90, 0, [d, l, a, a, d]);
  g.beginPath(); g.moveTo(-92, -250); g.lineTo(92, -250); g.bezierCurveTo(90, -140, 58, -96, 18, -84); g.lineTo(18, -52); g.lineTo(-18, -52); g.lineTo(-18, -84); g.bezierCurveTo(-58, -96, -90, -140, -92, -250); g.fill();
  g.beginPath(); g.moveTo(-48, -52); g.lineTo(48, -52); g.lineTo(58, -34); g.lineTo(-58, -34); g.fill();
  g.fillStyle = k; g.beginPath(); g.ellipse(0, -250, 92, 15, 0, 0, TAU); g.fill(); g.strokeStyle = l; g.lineWidth = 6; g.stroke();
  g.fillStyle = "#3b2418"; g.fillRect(-70, -36, 140, 38); g.fillStyle = a; g.fillRect(-34, -30, 68, 26);
  if (n) text(g, n, 0, -8, 25, { c: k }); g.globalAlpha = .55; g.fillStyle = "#fff"; g.beginPath(); g.ellipse(-52, -196, 9, 38, .14, 0, TAU); g.fill(); g.globalAlpha = 1;
  g.fillStyle = k; g.globalAlpha = .55; star(g, 8, -176, 32); g.fill(); g.restore();
}
// A person as a medallion with arms and legs, lifting a cup. 0,0 = between the feet; the disc's radius is 300.
const FOOT = 410;                                // from the feet to the middle of the disc
function figure(g, p, m, t, lift = 1, hop = 0) {
  const [l, a, d] = METAL[m], y = -FOOT, sway = Math.sin(t * 2.4) * .03, sleeve = p.color;
  g.save(); g.translate(0, -hop);
  g.lineCap = "round"; g.lineWidth = 44; g.strokeStyle = "#22304f"; [-1, 1].forEach(q => { g.beginPath(); g.moveTo(q * 85, y + 260); g.lineTo(q * 92, -30); g.stroke(); });
  g.fillStyle = "#fff"; [-1, 1].forEach(q => { g.beginPath(); g.ellipse(q * 106, -16, 58, 26, 0, 0, TAU); g.fill(); }); g.fillStyle = RED; [-1, 1].forEach(q => g.fillRect(q * 106 - 34, -14, 68, 8));
  g.rotate(sway);
  const hx = 128, hy = y - 625 * lift + 330 * (1 - lift);      // hands: up at the cup's handles, or down at the sides
  g.lineWidth = 60; g.strokeStyle = sleeve;
  [-1, 1].forEach(q => { g.beginPath(); g.moveTo(q * 262, y + 60); g.bezierCurveTo(q * 450, y - 40, q * (330 + 60 * (1 - lift)), hy + 210 * lift + 60, q * (hx + 150 * (1 - lift)), hy); g.stroke(); });
  // disc
  g.fillStyle = grad(g, -300, y - 300, 300, y + 300, [l, a, d]); circle(g, 0, y, 300); g.fill();
  g.save(); circle(g, 0, y, 268); g.clip(); g.fillStyle = grad(g, 0, y - 270, 0, y + 270, [d, a]); g.fillRect(-300, y - 300, 600, 600);
  g.globalAlpha = .25; g.fillStyle = l; g.beginPath(); for (let i = 0; i < 12; i++) { const b = i * TAU / 12 + t * .25; g.moveTo(0, y); g.arc(0, y, 300, b, b + .26); g.lineTo(0, y); } g.fill(); g.restore();
  // the person: inside the disc below, free above
  g.save(); g.beginPath(); g.rect(-300, y - 480, 600, 460); g.arc(0, y, 280, 0, TAU); g.clip();
  if (p.img) g.drawImage(p.img, -300, y - 460, 600, 760); else { g.fillStyle = p.color; circle(g, 0, y - 20, 190); g.fill(); text(g, p.name, 0, y + 25, 130, { c: p.light ? "#1c1917" : "#fff", max: 320 }); }
  g.restore();
  g.lineWidth = 20; g.strokeStyle = grad(g, -300, y - 300, 300, y + 300, [l, a, d, a]); g.beginPath(); g.arc(0, y, 291, -.05, Math.PI + .05); g.stroke();
  // name ribbon
  const ry = y + 196; g.fillStyle = "rgba(0,0,0,.28)"; [-1, 1].forEach(q => { g.beginPath(); g.moveTo(q * 200, ry + 26); g.lineTo(q * 330, ry + 26); g.lineTo(q * 298, ry + 76); g.lineTo(q * 330, ry + 126); g.lineTo(q * 200, ry + 126); g.fill(); });
  g.fillStyle = p.color; [-1, 1].forEach(q => { g.beginPath(); g.moveTo(q * 200, ry + 20); g.lineTo(q * 326, ry + 20); g.lineTo(q * 294, ry + 68); g.lineTo(q * 326, ry + 116); g.lineTo(q * 200, ry + 116); g.fill(); });
  g.fillStyle = "rgba(0,0,0,.25)"; [-1, 1].forEach(q => { g.beginPath(); g.moveTo(q * 200, ry + 20); g.lineTo(q * 326, ry + 20); g.lineTo(q * 294, ry + 68); g.lineTo(q * 326, ry + 116); g.lineTo(q * 200, ry + 116); g.fill(); });
  g.fillStyle = p.color; g.beginPath(); g.roundRect(-240, ry, 480, 104, 14); g.fill();
  text(g, p.name, 0, ry + 80, 80, { c: p.light ? "#1c1917" : "#fff", max: 420, ls: 4 });
  // cup and gloves
  if (lift > .02) { g.save(); g.translate(0, hy + 188); g.globalAlpha = clamp(lift * 3); cup(g, m, 1.12, { gold: "1", silver: "2", bronze: "3" }[m]); g.restore(); }
  g.fillStyle = "#fff"; g.strokeStyle = "#cbd5e1"; g.lineWidth = 4; [-1, 1].forEach(q => { circle(g, q * (hx + 150 * (1 - lift)), hy, 44); g.fill(); g.stroke(); });
  g.restore();
}
function block(g, x, w, top, m, n, grow) {
  const h = (1640 - top) * grow, y = 1640 - h, [l, a, d] = METAL[m]; if (h < 4) return;
  g.fillStyle = grad(g, x - w / 2, 0, x + w / 2, 0, ["#7d0f1b", "#c1121f", "#7d0f1b"]); g.fillRect(x - w / 2, y, w, h);
  g.fillStyle = grad(g, x - w / 2, 0, x + w / 2, 0, [d, l, a, d]); g.fillRect(x - w / 2 - 8, y - 6, w + 16, 34);
  if (grow > .95 && h > 170) { g.fillStyle = grad(g, x - 60, y + 60, x + 60, y + 200, [l, a, d]); circle(g, x, y + 128, 72); g.fill(); text(g, n, x, y + 162, 96, { c: "#4a0a10" }); }
}

/* ── pictures of the special awards ──────────────────────────────── */
const ART = {
  star(g, t) {                                   // a star on the walk of fame, with a clapperboard
    g.fillStyle = "#3a3f58"; g.beginPath(); g.roundRect(-250, -250, 500, 500, 40); g.fill(); g.strokeStyle = GOLD; g.lineWidth = 12; g.stroke();
    g.fillStyle = "#e85d75"; star(g, 0, 20, 225); g.fill(); g.strokeStyle = GOLD; g.lineWidth = 12; g.stroke();
    g.save(); g.translate(0, 38); g.fillStyle = "#15182a"; g.fillRect(-82, -34, 164, 104); g.save(); g.translate(-82, -38); g.rotate(-.42 * Math.abs(Math.sin(t * 2.6))); g.fillRect(0, -34, 164, 32);
    g.fillStyle = "#fff"; for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(14 + i * 40, -34); g.lineTo(34 + i * 40, -34); g.lineTo(22 + i * 40, -2); g.lineTo(2 + i * 40, -2); g.fill(); } g.restore();
    text(g, "SON", 0, 34, 46, { c: GOLD }); g.restore();
  },
  court(g, t) {                                  // scales of justice and a gavel
    const sw = Math.sin(t * 1.8) * .13; g.strokeStyle = GOLD; g.fillStyle = GOLD; g.lineCap = "round"; g.lineWidth = 20; g.beginPath(); g.moveTo(0, -215); g.lineTo(0, 170); g.stroke();
    g.beginPath(); g.roundRect(-120, 160, 240, 38, 14); g.fill(); circle(g, 0, -225, 24); g.fill();
    g.save(); g.translate(0, -185); g.rotate(sw); g.lineWidth = 16; g.beginPath(); g.moveTo(-200, 0); g.lineTo(200, 0); g.stroke();
    [-1, 1].forEach(q => { g.save(); g.translate(q * 200, 0); g.rotate(-sw); g.lineWidth = 6; g.beginPath(); g.moveTo(0, 0); g.lineTo(-78, 175); g.moveTo(0, 0); g.lineTo(78, 175); g.stroke(); g.beginPath(); g.arc(0, 170, 88, 0, Math.PI); g.fill();
      text(g, q < 0 ? "−2" : "45", 0, 162, 62, { c: "#fff" }); g.restore(); }); g.restore();
    const k = Math.abs(Math.sin(t * 2.2)) ** 3; g.save(); g.translate(205, 235); g.fillStyle = "#6b3a1e"; g.beginPath(); g.roundRect(-95, 0, 150, 30, 8); g.fill(); g.rotate(-.75 * k); g.fillStyle = "#8a4b26"; g.fillRect(20, -56, 170, 22); g.beginPath(); g.roundRect(-66, -92, 92, 92, 12); g.fill(); g.fillStyle = GOLD; g.fillRect(-66, -76, 92, 10); g.fillRect(-66, -26, 92, 10); g.restore();
  },
  battery(g, t) {                                // eco mode: nearly empty, still shining
    g.fillStyle = "#e8f5ee"; g.beginPath(); g.roundRect(-235, -125, 440, 250, 44); g.fill(); g.beginPath(); g.roundRect(212, -52, 40, 104, 14); g.fill();
    g.fillStyle = "#123f33"; g.beginPath(); g.roundRect(-211, -101, 392, 202, 28); g.fill(); g.globalAlpha = .65 + .35 * Math.sin(t * 5); g.fillStyle = "#37d67a"; g.beginPath(); g.roundRect(-196, -86, 96, 172, 18); g.fill(); g.globalAlpha = 1;
    g.save(); g.translate(48, 0); g.scale(1.25, 1.25); g.fillStyle = GOLD; g.beginPath(); g.moveTo(22, -72); g.lineTo(-44, 12); g.lineTo(-4, 12); g.lineTo(-22, 72); g.lineTo(46, -16); g.lineTo(6, -16); g.closePath(); g.fill(); g.restore();
    for (let i = 0; i < 6; i++) { const b = i * TAU / 6 + t * .6; g.globalAlpha = .5 + .5 * Math.sin(t * 4 + i); g.fillStyle = "#fff"; star(g, Math.cos(b) * 290, Math.sin(b) * 215, 26, 8, 4, b); g.fill(); } g.globalAlpha = 1;
  },
  chimney(g, t) {                                // thrown out of the door, back down the chimney
    const u = (t * .3) % 1, y = -168 + 290 * inOut(clamp((u - .7) * 3.4)) + 330 * (1 - out(clamp(u * 5)));
    g.save(); g.beginPath(); g.rect(-300, -420, 600, 415); g.clip(); g.translate(0, y); g.rotate(Math.sin(t * 5) * .1);
    g.fillStyle = "#101426"; g.beginPath(); g.roundRect(-62, -125, 124, 230, 24); g.fill(); g.fillStyle = "#9b59b6"; g.beginPath(); g.roundRect(-52, -112, 104, 204, 16); g.fill();
    g.fillStyle = "#fff"; circle(g, -20, -26, 8); g.fill(); circle(g, 20, -26, 8); g.fill(); g.strokeStyle = "#fff"; g.lineWidth = 7; g.lineCap = "round"; g.beginPath(); g.arc(0, 2, 24, .2, Math.PI - .2); g.stroke();
    g.fillStyle = RED; g.beginPath(); g.moveTo(-66, -112); g.quadraticCurveTo(0, -235, 84, -178); g.lineTo(66, -112); g.fill(); g.fillStyle = "#fff"; g.beginPath(); g.roundRect(-74, -128, 148, 32, 16); g.fill(); circle(g, 88, -176, 20); g.fill(); g.restore();
    g.fillStyle = "#8c3b2a"; g.fillRect(-125, 0, 250, 250); g.strokeStyle = "#6d2a1d"; g.lineWidth = 5; for (let r = 0; r < 5; r++) { g.beginPath(); g.moveTo(-125, r * 50); g.lineTo(125, r * 50); for (let c = 0; c < 3; c++) { const x = -125 + c * 84 + (r % 2 ? 42 : 0); g.moveTo(x, r * 50); g.lineTo(x, r * 50 + 50); } g.stroke(); }
    g.fillStyle = "#6d2a1d"; g.fillRect(-150, -8, 300, 44); g.fillStyle = "#fff"; g.beginPath(); g.moveTo(-160, -4); g.quadraticCurveTo(-150, -34, -90, -26); g.quadraticCurveTo(0, -44, 80, -26); g.quadraticCurveTo(150, -36, 160, -4); g.quadraticCurveTo(140, 22, 100, 8); g.quadraticCurveTo(40, 34, 0, 10); g.quadraticCurveTo(-60, 30, -100, 6); g.quadraticCurveTo(-140, 20, -160, -4); g.fill();
  },
  rosette(g, t) {
    g.fillStyle = "#1f6f54"; [-1, 1].forEach(q => { g.beginPath(); g.moveTo(q * 20, 80); g.lineTo(q * 150, 60); g.lineTo(q * 170, 270); g.lineTo(q * 105, 225); g.lineTo(q * 50, 280); g.fill(); });
    g.fillStyle = GOLD; star(g, 0, 0, 215, 180, 16, t * .3); g.fill(); g.fillStyle = "#fff6e3"; circle(g, 0, 0, 150); g.fill(); g.fillStyle = RED; star(g, 0, 6, 100); g.fill();
  },
};

/* ── sound: everything is made here, nothing is downloaded ───────── */
const hz = n => 440 * 2 ** ((n - 69) / 12);
function tone(ac, o, t, f, len, vol, type = "sine", to = 0) {
  const s = ac.createOscillator(), e = ac.createGain(); s.type = type; s.frequency.setValueAtTime(f, t); if (to) s.frequency.exponentialRampToValueAtTime(to, t + len);
  e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(vol, t + .008); e.gain.exponentialRampToValueAtTime(.0001, t + len); s.connect(e).connect(o); s.start(t); s.stop(t + len + .02);
}
let noiseBuf = null, noiseAc = null;
function noise(ac, o, t, len, vol, freq = 6000, type = "highpass", rise = 0) {
  if (noiseAc !== ac) { noiseAc = ac; noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = rnd(i * .37) * 2 - 1; }
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), e = ac.createGain(); s.buffer = noiseBuf; s.loop = true; f.type = type; f.frequency.value = freq;
  if (rise) { e.gain.setValueAtTime(.0001, t); e.gain.exponentialRampToValueAtTime(vol, t + len); } else { e.gain.setValueAtTime(vol, t); e.gain.exponentialRampToValueAtTime(.0001, t + len); }
  s.connect(f).connect(e).connect(o); s.start(t, rnd(t) * 1.5); s.stop(t + len + .02);
}
const bell = (ac, o, t, n, vol = .16, len = 1.3) => { tone(ac, o, t, hz(n), len, vol); tone(ac, o, t, hz(n) * 2.76, len * .4, vol * .3); tone(ac, o, t, hz(n) * 5.4, len * .15, vol * .14); };
const CHORDS = [[48, 64, 67, 72], [45, 60, 64, 69], [41, 60, 65, 69], [43, 59, 62, 67]];
function bed(ac, o, t0, dur, bar0 = 0) {         // 120 bpm; every scene is a whole number of 2 s bars
  for (let b = 0; b < dur / 2; b++) {
    const c = CHORDS[(b + bar0) % 4], t = t0 + b * 2;
    [0, .75, 1, 1.75].forEach(x => tone(ac, o, t + x, hz(c[0] - 12), .34, .2, "triangle"));
    for (let i = 0; i < 8; i++) { noise(ac, o, t + i * .25, .06, i % 2 ? .05 : .028, 8500); bell(ac, o, t + i * .25, c[1 + [0, 1, 2, 1, 2, 0, 1, 2][i]] + (i > 5 ? 12 : 0), .05, .5); }
    [0, 1].forEach(x => tone(ac, o, t + x, 130, .2, .42, "sine", 42)); [.5, 1.5].forEach(x => noise(ac, o, t + x, .13, .12, 1800, "bandpass"));
  }
}
function roll(ac, o, t, len) { for (let x = 0; x < len; x += .045) { const v = .05 + .2 * (x / len) ** 2; noise(ac, o, t + x, .06, v, 900, "bandpass"); tone(ac, o, t + x, 95, .05, v * .5); } }
function crash(ac, o, t, v = .3) { noise(ac, o, t, 1.9, v, 4200); tone(ac, o, t, 90, .5, .5, "sine", 35); }
const fanfare = (ac, o, t, ns, v = .1) => ns.forEach(([n, x, l]) => { tone(ac, o, t + x, hz(n), l, v, "sawtooth"); tone(ac, o, t + x, hz(n - 5), l, v * .55, "sawtooth"); tone(ac, o, t + x, hz(n), l, v * .8, "square"); });
// Auld Lang Syne (traditional): [midi, beats]
const SYNE = [[60, 1], [65, 1.5], [65, .5], [65, 1], [69, 1], [67, 1.5], [65, .5], [67, 1], [69, 1], [65, 1.5], [65, .5], [69, 1], [72, 1], [74, 3], [74, 1], [72, 1.5], [69, .5], [69, 1], [65, 1], [67, 1.5], [65, .5], [67, 1], [69, 1], [65, 1.5], [62, .5], [62, 1], [60, 1], [65, 3]];
const SYNE_BASS = [[1, 41], [5, 48], [9, 41], [13, 46], [17, 41], [21, 48], [25, 46], [27, 48], [29, 41]];
function syne(ac, o, t0, from, to) {
  let b = 0; for (const [n, l] of SYNE) { if (b >= from && b < to) { bell(ac, o, t0 + (b - from) * .5, n + 12, .15, 1.6); tone(ac, o, t0 + (b - from) * .5, hz(n), l * .5, .07, "triangle"); } b += l; }
  SYNE_BASS.forEach(([x, n]) => { if (x >= from && x < to) [0, 7, 12, 16].forEach((q, i) => tone(ac, o, t0 + (x - from) * .5 + i * .03, hz(n + q), 1.9, .055, "triangle")); });
  for (let x = Math.ceil(from); x < Math.min(to, 33); x++) noise(ac, o, t0 + (x - from) * .5, .07, .04, 8500);
}
const whoosh = (ac, o, t) => noise(ac, o, t, .35, .1, 1400, "bandpass", 1);

/* ── the scenes ──────────────────────────────────────────────────── */
export function buildScenes(D) {
  const S = [], add = (id, dur, draw, sound) => S.push({ id, dur, draw, sound });
  const M = D.month.toLocaleUpperCase("tr");

  add("intro", 6, (g, t) => {
    back0(g, "#24367f", NIGHT); rays(g, W / 2, 900, t, "#6f8cff", .1); snow(g, t); garland(g, t);
    const k1 = back(at(t, .25, .7)), k2 = back(at(t, .7, .7)), k3 = back(at(t, 1.2, .8)), z = 1 + .015 * Math.sin(t * 3);
    text(g, "FORTUNATELY", W / 2, 560, 44, { w: 600, c: GOLD, ls: 18, a: at(t, 0, .5) });
    pop(g, W / 2, 790, k1 * z, () => { g.fillStyle = RED; g.beginPath(); g.roundRect(-430, -150, 860, 210, 26); g.fill(); text(g, M, 0, 18, 190, { max: 790 }); }, -.035);
    pop(g, W / 2, 1030, k2 * z, () => text(g, String(D.year), 0, 30, 270, { c: GOLD }));
    pop(g, W / 2, 1230, k3 * z, () => { g.fillStyle = "#1f8a5b"; g.beginPath(); g.roundRect(-430, -140, 860, 200, 26); g.fill(); text(g, "WRAPPED", 0, 18, 168, { max: 790 }); }, .03);
    text(g, "Bir ay, bir quiz, tek şampiyon", W / 2, 1480, 50, { w: 600, a: at(t, 2.2, .7) });
    show(g, t, [[1.3, 230, 420, GOLD, .9], [1.8, 860, 470, "#ff7b8a", 1], [2.9, 540, 330, "#7ee0b5", .9], [4, 220, 1640, "#8fc7ff", .8], [4.4, 850, 1600, GOLD, .9]]);
  }, (ac, o, t) => { bed(ac, o, t, 6, 0); [.25, .7, 1.2].forEach((x, i) => { whoosh(ac, o, t + x - .2); tone(ac, o, t + x + .1, 110 - i * 12, .35, .5, "sine", 40); }); crash(ac, o, t + 1.3, .16); });

  add("numbers", 6, (g, t) => {
    back0(g, "#d6293a", "#6d0713"); rays(g, W / 2, 960, t, "#fff", .06, 10); garland(g, t);
    text(g, `${D.month} ayında neler oldu?`, W / 2, 420, 74, { a: at(t, .1, .4), max: 900 });
    D.nums.forEach(([n, label], i) => {
      const t0 = .5 + i * 1.1, k = back(at(t, t0, .6)), y = 740 + i * 380, v = Math.round(n * out(at(t, t0, 1)));
      pop(g, W / 2, y, k, () => { g.fillStyle = "rgba(0,0,0,.18)"; g.beginPath(); g.roundRect(-420, -170, 840, 300, 40); g.fill(); text(g, String(v), 0, 32, 200, { c: GOLD }); text(g, label, 0, 98, 50, { w: 600 }); }, (i - 1) * .025);
    });
  }, (ac, o, t) => { bed(ac, o, t, 6, 3); D.nums.forEach((_, i) => { for (let k = 0; k < 12; k++) tone(ac, o, t + .5 + i * 1.1 + k * .07, 700 + k * 60, .05, .05, "square"); bell(ac, o, t + 1.5 + i * 1.1, 84, .16); }); });

  if (D.nightmare) add("nightmare", 8, (g, t) => {
    const q = D.nightmare, zero = q.ok === 0, r = at(t, 4.2, .25); back0(g, "#3d2373", "#130a2b"); rays(g, W / 2, 1300, -t, "#b28dff", .07); garland(g, t);
    text(g, "AYIN KÂBUS SORUSU", W / 2, 420, 68, { c: "#ff9db0", a: at(t, .1, .4), max: 920 });
    pop(g, W / 2, 700, back(at(t, .4, .6)), () => { g.fillStyle = CREAM; g.beginPath(); g.roundRect(-450, -200, 900, 400, 44); g.fill(); const ls = lines(g, q.q, 58, 800, 800).length, s = ls > 4 ? 46 : 58, n = lines(g, q.q, s, 800, 800).length; para(g, q.q, 0, 18 - (n - 1) * s * .64, s, { w: 800, c: "#2a1552", max: 800, lh: 1.28 }); }, -.015);
    text(g, `${q.of} kişi cevapladı. Kaçı bildi?`, W / 2, 1060, 54, { w: 600, a: at(t, 2, .5) });
    if (!r) { for (let i = 0; i < 3; i++) pop(g, W / 2 - 110 + i * 110, 1290, t > 2.6 ? .8 + .3 * Math.max(0, Math.sin(t * 7 - i * .9)) : 0, () => { g.fillStyle = GOLD; circle(g, 0, 0, 26); g.fill(); }); return; }
    const sh = (1 - at(t, 4.2, .6)) * 22; pop(g, W / 2 + Math.sin(t * 70) * sh, 1370, 1 + .9 * (1 - out(at(t, 4.2, .35))), () => text(g, zero ? "SIFIR" : String(q.ok), 0, 60, zero ? 250 : 330, { c: "#ff4d5e", max: 900 }));
    pop(g, W / 2, 1600, back(at(t, 5.3, .5)), () => { g.fillStyle = "#1f8a5b"; g.beginPath(); g.roundRect(-450, -90, 900, 180, 34); g.fill(); text(g, "Doğru cevap", 0, -22, 38, { w: 600 }); text(g, q.right, 0, 52, 66, { max: 820 }); });
  }, (ac, o, t) => { [0, 1, 2, 3].forEach(i => { tone(ac, o, t + i, hz(40), .9, .18, "triangle"); tone(ac, o, t + i, hz(46), .9, .07, "sawtooth"); }); for (let x = 2.6; x < 4.1; x += .25) tone(ac, o, t + x, 1000, .04, .09, "square"); [[58, 4.2], [57, 4.5], [56, 4.8], [55, 5.1]].forEach(([n, x], i) => tone(ac, o, t + x, hz(n), i === 3 ? 1.3 : .3, .16, "sawtooth", i === 3 ? hz(51) : 0)); tone(ac, o, t + 4.2, 90, .5, .6, "sine", 32); bell(ac, o, t + 5.4, 79, .15); bell(ac, o, t + 5.55, 84, .15); bed(ac, o, t + 6, 2, 3); });

  if (D.me) add("me", 6, (g, t) => {
    const p = D.me; back0(g, "#1a8f6b", "#06352a"); rays(g, W / 2, 800, t, "#fff", .06); snow(g, t, 40, .5); garland(g, t);
    text(g, `Senin ${D.month} ayın`, W / 2, 430, 74, { a: at(t, .1, .4), max: 900 });
    pop(g, W / 2, 690, back(at(t, .4, .6)), () => { g.fillStyle = p.color; g.beginPath(); g.roundRect(-230, -125, 460, 230, 60); g.fill(); text(g, p.name, 0, 48, 160, { c: p.light ? "#1c1917" : "#fff", max: 400 }); });
    if (p.played) {
      pop(g, W / 2, 1010, back(at(t, 1.1, .6)), () => { text(g, `${p.rank}. sıra`, 0, 40, 170, { c: GOLD, max: 900 }); });
      text(g, `${p.pts} puan · ${p.played} soru`, W / 2, 1180, 66, { a: at(t, 1.8, .5), max: 900 });
      if (p.title) pop(g, W / 2, 1420, back(at(t, 2.6, .6)), () => { g.fillStyle = "rgba(0,0,0,.24)"; g.beginPath(); g.roundRect(-450, -130, 900, 240, 40); g.fill(); text(g, "Unvanın", 0, -58, 42, { w: 600 }); text(g, p.title, 0, 46, 74, { c: GOLD, max: 830 }); });
    } else para(g, `Bu ay seni göremedik. ${D.next} ayında bekliyoruz!`, W / 2, 1060, 72, { w: 800, a: at(t, 1.1, .5) });
  }, (ac, o, t) => { bed(ac, o, t, 6, 1); bell(ac, o, t + .5, 76); bell(ac, o, t + 1.2, 79); bell(ac, o, t + 2.7, 84, .2); });

  const AB = [["#c23b6b", "#3d0a25"], ["#2b4ea8", "#0a1638"], ["#168a69", "#052e25"], ["#b5542a", "#3a1408"]];
  D.awards.forEach((p, i) => add("award" + i, 6, (g, t) => {
    const [a, b] = AB[i % 4]; back0(g, a, b); rays(g, W / 2, 800, t * (i % 2 ? -1 : 1), "#fff", .07, 12); garland(g, t);
    text(g, i ? "ÖZEL ÖDÜL" : "SIRA ÖZEL ÖDÜLLERDE", W / 2, 370, 46, { w: 600, c: GOLD, ls: 8, a: at(t, 0, .4) });
    pop(g, W / 2, 770, back(at(t, .3, .7)), () => (ART[p.art] || ART.rosette)(g, t));
    pop(g, W / 2, 1165, back(at(t, 1, .5)), () => { g.font = F(800, 72); const w = Math.max(190, g.measureText(p.name).width + 80); g.fillStyle = p.color; g.beginPath(); g.roundRect(-w / 2, -62, w, 112, 32); g.fill(); text(g, p.name, 0, 20, 72, { c: p.light ? "#1c1917" : "#fff" }); });
    const tl = lines(g, p.title, 84, 800, 940), y = 1320, s = tl.length > 2 ? 68 : 84;
    const h = at(t, 1.4, .5) > 0 ? para(g, p.title, W / 2, y + (1 - out(at(t, 1.4, .5))) * 60, s, { w: 800, c: GOLD, max: 940, lh: 1.14, a: at(t, 1.4, .4), maxLines: 2 }) : 0;
    if (h) para(g, p.text, W / 2, y + h + 6, 48, { max: 880, a: at(t, 1.9, .5), maxLines: 5 });
    text(g, `${p.rank}. sıra · ${p.pts} puan`, W / 2, 1800, 46, { w: 600, a: .85 * at(t, 2.2, .5) });
  }, (ac, o, t) => { bed(ac, o, t, 6, i * 3 + 1); whoosh(ac, o, t + .1); bell(ac, o, t + 1, 72 + i * 2, .2); bell(ac, o, t + 1.4, 76 + i * 2, .2); bell(ac, o, t + 1.55, 79 + i * 2, .2); }));

  const n3 = D.podium.length;
  if (n3) add("drum", 4, (g, t) => {
    back0(g, "#26306b", "#05060f"); const x1 = W / 2 + Math.sin(t * 1.7) * 330, x2 = W / 2 - Math.sin(t * 1.7) * 330;
    [x1, x2].forEach(x => { const q = g.createLinearGradient(0, 0, 0, H); q.addColorStop(0, "rgba(255,240,190,.5)"); q.addColorStop(1, "rgba(255,240,190,0)"); g.fillStyle = q; g.beginPath(); g.moveTo(W - x - 30, -20); g.lineTo(W - x + 30, -20); g.lineTo(x + 300, H); g.lineTo(x - 300, H); g.fill(); });
    pop(g, W / 2, 860, back(at(t, .2, .6)) * (1 + .03 * Math.sin(t * 20) * at(t, 1.5, 2.5)), () => { text(g, "Ve şimdi", 0, -60, 90, { w: 600 }); text(g, "KÜRSÜ", 0, 150, 230, { c: GOLD, max: 940 }); });
    g.globalAlpha = at(t, 3.75, .25); g.fillStyle = "#fff"; g.fillRect(0, 0, W, H); g.globalAlpha = 1;
  }, (ac, o, t) => roll(ac, o, t + .2, 3.75));

  const place = [["gold", "Birinci", "ŞAMPİYON", "#7a5200", "#1d1002"], ["silver", "İkinci", "", "#4b5f86", "#0d1424"], ["bronze", "Üçüncü", "", "#95502a", "#260e04"]];
  for (let r = n3 - 1; r >= 0; r--) {
    const p = D.podium[r], [m, name, label, c1, c2] = place[r], win = r === 0, d0 = win ? 2.4 : 1.2;
    add("place" + (r + 1), win ? 10 : 6, (g, t) => {
      back0(g, c1, c2); rays(g, W / 2, 1000, t, METAL[m][0], win && t > d0 ? .2 : .1); if (!win || t > d0) garland(g, t);
      const k = at(t, d0, .7);
      if (!k) {                                  // before the reveal: a dark figure
        const s = 1 + .04 * Math.sin(t * 9); pop(g, W / 2, 1010, s, () => { g.fillStyle = "rgba(0,0,0,.55)"; circle(g, 0, 0, 300); g.fill(); text(g, "?", 0, 130, 380, { c: METAL[m][1] }); });
        text(g, `${r + 1}.`, W / 2, 470, 230, { c: METAL[m][0], a: at(t, 0, .3) }); return;
      }
      const f = 1 - at(t, d0, .5), lift = out(at(t, d0 + .5, .7)), hop = Math.abs(Math.sin((t - d0 - 1.2) * 5)) * 46 * (t > d0 + 1.2 ? Math.exp(-(t - d0 - 1.2) * (win ? .35 : 1.1)) : 0);
      if (win) show(g, t - d0, [[.1, 200, 520, GOLD, 1.1], [.4, 880, 460, "#ff7b8a", 1.1], [1.2, 160, 900, "#7ee0b5", 1], [1.7, 930, 860, "#8fc7ff", 1], [2.7, 240, 480, "#ff8fd0", 1.1], [3.2, 850, 500, GOLD, 1.1], [4.3, 170, 760, "#8fc7ff", 1], [4.9, 900, 720, "#7ee0b5", 1.1], [5.8, 260, 500, GOLD, 1]]);
      text(g, win ? label : name.toLocaleUpperCase("tr"), W / 2, 345, win ? 124 : 110, { c: METAL[m][0], a: at(t, d0 + .2, .4), max: 940, ls: win ? 6 : 0 });
      g.fillStyle = "rgba(0,0,0,.3)"; g.beginPath(); g.ellipse(W / 2, 1520, 290 - hop, 34, 0, 0, TAU); g.fill();
      pop(g, W / 2, 1515, (win ? .92 : .88) * back(k), () => figure(g, p, m, t, lift, hop));
      text(g, `${p.pts} puan`, W / 2, 1670, 104, { a: at(t, d0 + 1, .4) }); para(g, p.line, W / 2, 1750, 46, { max: 900, a: at(t, d0 + 1.5, .5), maxLines: 2 });
      confetti(g, t, win ? 170 : 60, r, d0 + .05); if (win) confetti(g, t, 150, 7, d0 + 3.2);
      if (f > 0) { g.globalAlpha = f; g.fillStyle = "#fff"; g.fillRect(0, 0, W, H); g.globalAlpha = 1; }
    }, (ac, o, t) => {
      roll(ac, o, t, d0 - .05); crash(ac, o, t + d0, win ? .34 : .22);
      if (win) { fanfare(ac, o, t + d0 + .1, [[67, 0, .16], [67, .18, .16], [67, .36, .16], [72, .54, .5], [68, 1.05, .45], [70, 1.55, .45], [72, 2.05, .3], [70, 2.4, .16], [72, 2.6, 1.4]], .085); bed(ac, o, t + 6, 4, 0); [.1, .4, 1.2, 1.7, 2.7, 3.2, 4.3, 4.9].forEach(x => noise(ac, o, t + d0 + x, .5, .07, 700, "lowpass")); }
      else { fanfare(ac, o, t + d0 + .1, r === 2 ? [[60, 0, .15], [64, .18, .15], [67, .36, .8]] : [[62, 0, .15], [65, .18, .15], [69, .36, .15], [74, .54, .9]], .08); bed(ac, o, t + 2, 4, r); }
    });
  }

  if (n3) add("podium", 12, (g, t) => {
    back0(g, "#2b3f92", "#080c22"); rays(g, W / 2, 900, t, "#ffe9a8", .09);
    show(g, t, [[1.6, 200, 380, GOLD, .9], [2.1, 880, 420, "#ff7b8a", .9], [3.4, 540, 300, "#7ee0b5", 1], [4.6, 170, 460, "#8fc7ff", .9], [5.3, 910, 380, GOLD, 1], [6.6, 330, 320, "#ff8fd0", .9], [7.6, 760, 330, "#7ee0b5", .9], [8.7, 180, 420, GOLD, 1], [9.4, 890, 430, "#8fc7ff", 1], [10.4, 540, 300, "#ff7b8a", 1]]);
    snow(g, t, 50, .6); garland(g, t); text(g, `${M} ${D.year}`, W / 2, 372, 92, { c: GOLD, a: at(t, .1, .5), max: 940 });
    g.fillStyle = "#e8eefc"; g.beginPath(); g.ellipse(W / 2, 1800, 900, 190, 0, 0, TAU); g.fill();
    const P = [[1, 190, 1290, 2.0, .55], [0, 540, 1130, 2.8, .6], [2, 890, 1370, 1.2, .55]].filter(([i]) => D.podium[i]);   // 2 – 1 – 3
    P.forEach(([i, x, y]) => block(g, x, 344, y, place[i][0], String(i + 1), out(at(t, .2 + (2 - i) * .15, .6))));
    [...P].sort((a, b) => b[0] - a[0]).forEach(([i, x, y, t0, s]) => { const k = at(t, t0, .55); if (!k) return; const fall = (1 - out(k)) * -700, hop = t > t0 + 1 ? Math.abs(Math.sin(t * 3.4 + i)) * 24 : 0;
      g.save(); g.translate(x, y + fall - 4); g.scale(s, s); figure(g, D.podium[i], place[i][0], t + i, out(at(t, t0 + .4, .6)), hop); g.restore(); });
    P.forEach(([i, x]) => text(g, `${D.podium[i].pts} puan`, x, 1712, 56, { c: "#1a2550", a: at(t, 3.6, .5), max: 330 }));
    confetti(g, t, 170, 3, 3.4); confetti(g, t, 150, 4, 7.4);
  }, (ac, o, t) => { [1.75, 2.55, 3.35].forEach((x, i) => tone(ac, o, t + x - .2, 130 - i * 15, .4, .5, "sine", 38)); crash(ac, o, t + 3.4, .14); syne(ac, o, t, 0, 24); });

  if (D.finale?.img && D.finale.who.length) add("finale", 10, (g, t) => {     // the group's own joke award
    const p = D.finale, h = 2.3, k = at(t, h, .45); back0(g, "#4a2a86", "#140a2e"); rays(g, W / 2, 900, t, "#fff", k ? .08 : .04); garland(g, t);
    if (!k) { const a = 1 + .02 * Math.sin(t * 16) * at(t, .8, 1.4);
      pop(g, W / 2, 860, back(at(t, .15, .5)) * a, () => text(g, p.intro, 0, 0, 230, { c: GOLD, max: 860 })); pop(g, W / 2, 1090, back(at(t, .8, .5)) * a, () => text(g, p.lead, 0, 0, 110, { max: 940 })); return; }
    pop(g, W / 2, 390, back(at(t, h + .1, .5)), () => text(g, p.title.toLocaleUpperCase("tr"), 0, 0, 130, { c: GOLD, max: 960 }));
    const ih = 800, iw = Math.min(780, ih * p.img.width / p.img.height), q = t - h - .45, hit = q > 0 ? Math.sin(q * 40) * 12 * Math.exp(-q * 6) : 0;
    g.save(); g.translate(W / 2 + hit, 900); g.rotate(-.03 + (1 - out(k)) * .5); const z = 2.6 - 1.6 * out(k); g.scale(z, z); g.globalAlpha = clamp(k * 3);
    g.shadowColor = "rgba(0,0,0,.55)"; g.shadowBlur = 60; g.shadowOffsetY = 22; g.fillStyle = "#fffdf7"; g.fillRect(-iw / 2 - 30, -ih / 2 - 30, iw + 60, ih + 60); g.shadowColor = "transparent";
    g.imageSmoothingQuality = "high"; g.drawImage(p.img, -iw / 2, -ih / 2, iw, ih); g.restore();
    p.who.forEach((u, i) => pop(g, W / 2 + (i - (p.who.length - 1) / 2) * 450, 1480, back(at(t, h + 1.1 + i * .35, .5)), () => {
      g.fillStyle = "rgba(0,0,0,.3)"; g.beginPath(); g.roundRect(-205, -95, 410, 215, 36); g.fill(); g.fillStyle = u.color; g.beginPath(); g.roundRect(-150, -72, 300, 104, 30); g.fill();
      text(g, u.name, 0, 8, 78, { c: u.light ? "#1c1917" : "#fff", max: 270 }); text(g, `${u.per} puan / soru`, 0, 92, 44, { w: 600, max: 380 }); }));
    para(g, "* " + p.note, W / 2, 1690, 36, { max: 880, lh: 1.35, a: .9 * at(t, h + 2.1, .5) });
  }, (ac, o, t) => { whoosh(ac, o, t + .05); bell(ac, o, t + .85, 76, .15); roll(ac, o, t + .4, 1.95); tone(ac, o, t + 2.7, 120, .5, .7, "sine", 34); noise(ac, o, t + 2.7, .5, .25, 900, "lowpass"); [[58, 3.05, .28], [57, 3.35, .28], [56, 3.65, .28], [55, 3.95, 1.1]].forEach(([n, x, l], i) => tone(ac, o, t + x, hz(n), l, .15, "sawtooth", i === 3 ? hz(51) : 0)); bed(ac, o, t + 4, 6, 1); });

  add("outro", 6, (g, t) => {
    back0(g, "#c1121f", "#4a0510"); rays(g, W / 2, 900, t, "#fff", .06); snow(g, t); garland(g, t);
    pop(g, W / 2, 640, back(at(t, .2, .6)), () => { text(g, `${D.next} ayında`, 0, -40, 84, { w: 600, max: 900 }); text(g, "herkes 0 puan", 0, 80, 124, { max: 940 }); });
    if (D.nextYear !== D.year) { pop(g, W / 2, 1080, back(at(t, 1.3, .7)), () => { text(g, "Mutlu yıllar", 0, -20, 130, { c: GOLD, max: 940 }); text(g, String(D.nextYear), 0, 260, 320, { c: GOLD }); }); }
    else pop(g, W / 2, 1100, back(at(t, 1.3, .7)), () => { text(g, "Yeni ay,", 0, 0, 130, { c: GOLD }); text(g, "yeni şampiyon?", 0, 150, 130, { c: GOLD, max: 940 }); });
    text(g, "rucht.github.io", W / 2, 1600, 48, { w: 600, a: at(t, 2.4, .6) });
    show(g, t, [[1.5, 220, 420, GOLD, .9], [2, 870, 400, "#7ee0b5", .9], [3.1, 180, 1500, "#8fc7ff", 1], [3.6, 900, 1480, GOLD, 1], [4.4, 540, 380, "#ff8fd0", 1]]);
    g.globalAlpha = at(t, 5.6, .4); g.fillStyle = "#000"; g.fillRect(0, 0, W, H); g.globalAlpha = 1;
  }, (ac, o, t) => { syne(ac, o, t, 24, 40); crash(ac, o, t + 1.4, .1); });
  return S;
}
