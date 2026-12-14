// World map of everyone's cities. Faint dotted great-circle lines connect every pair;
// clicking a line shows the distance, an approximate flight time and the time difference.
import { $, el } from "./core.js?v=14";
import { CITIES } from "./config.js?v=14";

let started = false, map = null, tiles = null;

function loadLeaflet() {
  if (window.L) return Promise.resolve(window.L);
  return new Promise((res, rej) => {
    const css = document.createElement("link");
    css.rel = "stylesheet"; css.href = "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css";
    document.head.appendChild(css);
    const s = document.createElement("script");
    s.src = "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js";
    s.onload = () => res(window.L); s.onerror = rej;
    document.head.appendChild(s);
  });
}

const R = 6371, rad = d => d * Math.PI / 180, deg = r => r * 180 / Math.PI;
function distanceKm(a, b) {
  const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
// Points along the great circle between a and b, so lines curve like real flight paths.
function greatCircle(a, b, n = 64) {
  const φ1 = rad(a.lat), λ1 = rad(a.lon), φ2 = rad(b.lat), λ2 = rad(b.lon);
  const d = distanceKm(a, b) / R;
  if (d < 1e-6) return [[a.lat, a.lon], [b.lat, b.lon]];
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const f = i / n, A = Math.sin((1 - f) * d) / Math.sin(d), B = Math.sin(f * d) / Math.sin(d);
    const x = A * Math.cos(φ1) * Math.cos(λ1) + B * Math.cos(φ2) * Math.cos(λ2);
    const y = A * Math.cos(φ1) * Math.sin(λ1) + B * Math.cos(φ2) * Math.sin(λ2);
    const z = A * Math.sin(φ1) + B * Math.sin(φ2);
    pts.push([deg(Math.atan2(z, Math.hypot(x, y))), deg(Math.atan2(y, x))]);
  }
  return pts;
}
function utcOffsetMin(tz, d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
    .formatToParts(d).map(x => [x.type, x.value]));
  return Math.round((Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - d.getTime()) / 60000);
}
const fmtKm = km => Math.round(km).toLocaleString("tr-TR") + " km";
function fmtDur(h) { const H = Math.floor(h), M = Math.round((h - H) * 60 / 5) * 5; return M ? `${H} sa ${M} dk` : `${H} sa`; }
const localTime = tz => new Date().toLocaleTimeString("tr-TR", { timeZone: tz, hour: "2-digit", minute: "2-digit" });

// OpenStreetMap tiles (free, attribution required). Dark mode darkens them with a CSS filter.
const TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
// Label side per city, so neighbours (Münih/Leipzig, İstanbul/Ankara, Tucson/San Diego) don't overlap.
const LABEL_DIR = { Istanbul: "bottom", Ankara: "right", Munich: "left", Leipzig: "top", Boston: "top", Tucson: "right", "San Diego": "left" };
const LABEL_OFF = { top: [0, -8], bottom: [0, 8], left: [-8, 0], right: [8, 0] };

export async function initMap() {
  if (started) { map?.invalidateSize(); return; }
  started = true;
  const box = $("world-map");
  let L;
  try { L = await loadLeaflet(); }
  catch { box.textContent = "Harita yüklenemedi. İnternet bağlantını kontrol et."; started = false; return; }

  map = L.map(box, { worldCopyJump: false, zoomSnap: 0.25, scrollWheelZoom: false, attributionControl: true });
  tiles = L.tileLayer(TILE_URL, { maxZoom: 12,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(map);

  const accent = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#f59e0b";
  const lineStyle = { color: accent, weight: 1.6, opacity: 0.45, dashArray: "1 7", lineCap: "round", interactive: false };
  const activeStyle = { color: accent, weight: 3, opacity: 1, dashArray: "2 7" };
  let active = null;

  for (let i = 0; i < CITIES.length; i++) for (let j = i + 1; j < CITIES.length; j++) {
    const a = CITIES[i], b = CITIES[j], pts = greatCircle(a, b);
    const line = L.polyline(pts, lineStyle).addTo(map);
    const hit = L.polyline(pts, { weight: 16, opacity: 0, className: "map-hit" }).addTo(map);
    hit.on("mouseover", () => { if (line !== active) line.setStyle({ opacity: 0.8 }); });
    hit.on("mouseout", () => { if (line !== active) line.setStyle({ opacity: lineStyle.opacity }); });
    hit.on("click", e => {
      if (active) active.setStyle(lineStyle);
      active = line; line.setStyle(activeStyle); line.bringToFront();
      const km = distanceKm(a, b);
      const diffH = Math.abs(utcOffsetMin(a.tz) - utcOffsetMin(b.tz)) / 60;
      const c = el("div", "map-pop");
      c.append(el("b", null, `${a.name} ↔ ${b.name}`), el("div", "mp-km", fmtKm(km)),
        el("div", null, `✈️ Uçakla ~${fmtDur(km / 820 + 0.6)}`),
        el("div", null, diffH ? `🕐 Saat farkı: ${diffH % 1 ? diffH.toFixed(1) : diffH} saat` : "🕐 Aynı saat dilimi"));
      L.popup({ closeButton: true, autoPan: true }).setLatLng(e.latlng).setContent(c).openOn(map);
    });
  }
  map.on("popupclose", () => { if (active) { active.setStyle(lineStyle); active = null; } });

  const markers = CITIES.map(c => {
    const m = L.circleMarker([c.lat, c.lon], { radius: 7, color: "#fff", weight: 2, fillColor: accent, fillOpacity: 1 }).addTo(map);
    const dir = LABEL_DIR[c.key] || "top";
    m.bindTooltip(`${c.name} · ${localTime(c.tz)}`, { permanent: true, direction: dir, offset: LABEL_OFF[dir], className: "map-label" });
    return [m, c];
  });
  setInterval(() => markers.forEach(([m, c]) => m.setTooltipContent(`${c.name} · ${localTime(c.tz)}`)), 30000);

  map.fitBounds(L.latLngBounds(CITIES.map(c => [c.lat, c.lon])).pad(0.25));
  setTimeout(() => map.invalidateSize(), 50);
}
