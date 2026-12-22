// City cards: photo, local time, weather and a "living sky" that follows the real time of day
// in each city (dawn, day, golden hour, dusk, night) with stars, rain, snow and storms.
import { ref, onValue, update } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-database.js";
import { db, $, el, safeImg, toast, errMsg, resizeToDataUrl, fetchWithTimeout, state } from "./core.js?v=29";
import { CITIES } from "./config.js?v=29";
import { openCam } from "./cams.js?v=29";

const WX = { 0: "☀️ Açık", 1: "🌤 Az bulutlu", 2: "⛅ Parçalı bulutlu", 3: "☁️ Kapalı", 45: "🌫 Sis", 48: "🌫 Kırağılı sis",
  51: "🌦 Çisenti", 53: "🌦 Çisenti", 55: "🌦 Yoğun çisenti", 56: "🌧 Donan çisenti", 57: "🌧 Donan çisenti",
  61: "🌦 Hafif yağmur", 63: "🌧 Yağmur", 65: "🌧 Sağanak", 66: "🌧 Donan yağmur", 67: "🌧 Donan yağmur",
  71: "🌨 Hafif kar", 73: "🌨 Kar", 75: "❄️ Yoğun kar", 77: "🌨 Kar taneleri", 80: "🌦 Sağanak", 81: "🌧 Sağanak", 82: "⛈ Şiddetli sağanak",
  85: "🌨 Kar sağanağı", 86: "🌨 Yoğun kar sağanağı", 95: "⛈ Fırtına", 96: "⛈ Dolulu fırtına", 99: "⛈ Dolulu fırtına" };

function weatherKind(code) {
  if ([95, 96, 99].includes(code)) return "storm";
  if ([71, 73, 75, 77, 85, 86].includes(code)) return "snow";
  if ([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return "rain";
  if ([3, 45, 48].includes(code)) return "cloud";
  return "clear";
}

// Minutes since local midnight in a time zone.
function localMinutes(tz, date = new Date()) {
  const p = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(date);
  return +p.find(x => x.type === "hour").value * 60 + +p.find(x => x.type === "minute").value;
}
const isoMinutes = iso => { const t = iso.split("T")[1]; return +t.slice(0, 2) * 60 + +t.slice(3, 5); };

const PHASES = {
  night:  { label: "🌙 Gece" },
  dawn:   { label: "🌅 Gün doğuyor" },
  day:    { label: "☀️ Gündüz" },
  golden: { label: "🌇 Akşamüstü" },
  dusk:   { label: "🌆 Gün batıyor" }
};
function phaseOf(now, rise, set) {
  if (rise == null || set == null) return now >= 7 * 60 && now < 18 * 60 ? "day" : "night";
  if (now >= rise - 45 && now < rise + 40) return "dawn";
  if (now >= set - 75 && now < set - 10) return "golden";
  if (now >= set - 10 && now < set + 45) return "dusk";
  if (now >= rise + 40 && now < set - 75) return "day";
  return "night";
}
const hhmm = m => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

function buildParticles(layer, kind) {
  layer.innerHTML = "";
  layer.className = "sky-fx " + kind;
  if (kind === "rain" || kind === "storm" || kind === "snow") {
    const n = kind === "snow" ? 26 : 34;
    for (let i = 0; i < n; i++) {
      const p = el("i");
      p.style.left = (Math.random() * 100).toFixed(1) + "%";
      p.style.animationDelay = (-Math.random() * 3).toFixed(2) + "s";
      p.style.animationDuration = (kind === "snow" ? 3.5 + Math.random() * 3 : 0.55 + Math.random() * 0.35).toFixed(2) + "s";
      if (kind === "snow") { const s = (2 + Math.random() * 3).toFixed(1) + "px"; p.style.width = p.style.height = s; }
      layer.appendChild(p);
    }
  }
}

export function initCities() {
  const grid = $("cities");
  CITIES.forEach(city => {
    const card = el("div", "city-card"), wrap = el("div", "city-img-wrap skeleton");
    const img = el("img", "loading"); img.alt = city.name;
    const setImg = url => {
      const tmp = new Image();
      tmp.onload = () => { img.src = url; img.classList.remove("loading"); wrap.classList.remove("skeleton"); };
      tmp.onerror = () => { if (url !== city.img) setImg(city.img); };
      tmp.src = url;
    };
    city.setImg = setImg;
    const prog = el("div", "up-overlay"); prog.append(el("div", "spinner"), el("span", "up-txt", "Yükleniyor…"));
    const lbl = el("label", "photo-btn", "📷"); lbl.title = "Şehir fotoğrafını değiştir";
    const fileIn = el("input"); fileIn.type = "file"; fileIn.accept = "image/*"; fileIn.hidden = true; lbl.appendChild(fileIn);
    city.holidayEl = el("div", "city-holiday"); city.holidayEl.hidden = true;
    wrap.append(img, prog, lbl, city.holidayEl);

    const info = el("div", "city-info sky-night");
    city.fxEl = el("div", "sky-fx"); city.starsEl = el("div", "sky-stars");
    const body = el("div", "sky-body");
    city.timeEl = el("p", "city-time", "--:--");
    city.phaseEl = el("p", "city-phase", "");
    city.tempEl = el("p", "city-temp", "-- °C");
    city.condEl = el("p", "city-cond", "--");
    city.sunEl = el("p", "city-sun", "");
    body.append(el("h3", null, city.name), city.timeEl, city.phaseEl, city.tempEl, city.condEl, city.sunEl);
    if (city.cam) {
      const camBtn = el("button", "cam-btn", city.cam.type === "link" ? "📹 Canlı ↗" : "📹 Canlı");
      camBtn.type = "button";
      camBtn.title = city.cam.type === "link" ? `${city.cam.label} · yeni sekmede açılır` : city.cam.label;
      camBtn.addEventListener("click", () => openCam(city));
      body.appendChild(camBtn);
    }
    info.append(city.starsEl, city.fxEl, body);
    city.infoEl = info;
    card.append(wrap, info); grid.appendChild(card);
    setImg(city.img);

    fileIn.addEventListener("change", async () => {
      const file = fileIn.files[0]; if (!file || !state.me) return; prog.classList.add("on");
      try { await update(ref(db, `cities/${city.key}`), { img: await resizeToDataUrl(file, 800, .72) }); toast(`${city.name} güncellendi ✅`, "ok"); }
      catch (e) { toast("Yükleme başarısız: " + errMsg(e), "err"); }
      finally { prog.classList.remove("on"); fileIn.value = ""; }
    });
  });

  function paintSky(city) {
    const now = localMinutes(city.tz);
    const phase = phaseOf(now, city.rise, city.set);
    const kind = city.kind || "clear";
    if (city.lastPhase !== phase || city.lastKind !== kind) {
      city.infoEl.className = `city-info sky-${phase} wx-${kind}`;
      if (city.lastKind !== kind) buildParticles(city.fxEl, kind);
      city.lastPhase = phase; city.lastKind = kind;
    }
    const sleepy = now < 7 * 60 ? " · 😴 uyku saati" : "";
    city.phaseEl.textContent = PHASES[phase].label + sleepy;
  }

  async function updateWeather() {
    await Promise.all(CITIES.map(async city => {
      try {
        const r = await fetchWithTimeout(`https://api.open-meteo.com/v1/forecast?latitude=${city.lat}&longitude=${city.lon}&current=temperature_2m,weather_code&daily=sunrise,sunset&timezone=auto&forecast_days=1`);
        const d = await r.json();
        const code = d.current.weather_code;
        city.tempEl.textContent = `${Math.round(d.current.temperature_2m)} °C`;
        city.condEl.textContent = WX[code] || "—";
        city.kind = weatherKind(code);
        city.rise = isoMinutes(d.daily.sunrise[0]); city.set = isoMinutes(d.daily.sunset[0]);
        city.sunEl.textContent = `🌅 ${hhmm(city.rise)} · 🌇 ${hhmm(city.set)}`;
        paintSky(city);
      } catch {}
    }));
  }

  function updateTime() {
    const now = new Date();
    CITIES.forEach(c => { c.timeEl.textContent = now.toLocaleTimeString("tr-TR", { timeZone: c.tz, hour: "2-digit", minute: "2-digit" }); });
  }

  updateTime(); setInterval(updateTime, 1000);
  CITIES.forEach(paintSky); setInterval(() => CITIES.forEach(paintSky), 60 * 1000);
  updateWeather(); setInterval(updateWeather, 10 * 60 * 1000);

  return {
    subscribePhotos() {
      CITIES.forEach(city => onValue(ref(db, `cities/${city.key}/img`), s => { const u = safeImg(s.val()); if (u) city.setImg(u); }));
    },
    // map: cityKey -> holiday name (today, local date of that city)
    setHolidays(map) {
      CITIES.forEach(c => {
        const h = map[c.key];
        c.holidayEl.hidden = !h;
        c.holidayEl.textContent = h ? `🎉 Bugün tatil: ${h}` : "";
      });
    }
  };
}
