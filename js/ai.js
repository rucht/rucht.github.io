// Gemini (Google's AI) through Firebase AI Logic. No API key lives in this code: Firebase routes the
// request through the project. Used for "Bu ne yemeği?" on photos and the mood-based film picker.
import { getAI, getGenerativeModel, GoogleAIBackend, AgentPlatformBackend, Schema }
  from "https://www.gstatic.com/firebasejs/13.5.1/firebase-ai.js";
import { initializeAppCheck, ReCaptchaEnterpriseProvider }
  from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app-check.js";
import { app } from "./core.js?v=23";
import { APP_CHECK_SITE_KEY } from "./config.js?v=23";

// Stable model that also works on the free tier (no billing needed) after the project goes back to Spark.
const MODELS = ["gemini-3.8-flash", "gemini-3.6-flash"];
// Two ways to reach Gemini through Firebase:
//  • Agent Platform (Vertex AI): billed through Google Cloud → uses the Blaze free-trial credit (until mid-March)
//  • Gemini Developer API: free tier when the project is on Spark (after March); on Blaze it needs a prepaid balance
// We try them in this order and remember which one worked on this device.
const BACKENDS = [["agent", () => new AgentPlatformBackend("global")], ["dev", () => new GoogleAIBackend()]];
const ais = {};
let appCheckReady = false, preferred = null;
try { preferred = localStorage.getItem("ai:backend"); } catch {}

// Google only accepts AI requests that prove (via App Check + invisible reCAPTCHA) they come from this
// site. Each AI request gets a fresh one-time token, so a copied token can't be reused elsewhere.
function getAi(kind) {
  if (!APP_CHECK_SITE_KEY) throw new Error("App Check site key missing");
  if (!appCheckReady) {
    initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(APP_CHECK_SITE_KEY), isTokenAutoRefreshEnabled: false });
    appCheckReady = true;
  }
  return (ais[kind] ||= getAI(app, { backend: BACKENDS.find(b => b[0] === kind)[1](), useLimitedUseAppCheckTokens: true }));
}
// errors that mean "this route isn't available here" (try the other one), not a real failure
const routeError = e => /prepay|credits are depleted|billing|requires the Firebase AI API|aiplatform|not been used|is disabled|not enabled|PERMISSION_DENIED|\[40[34]|not.?found|unsupported model/i.test(String(e?.message || e));

async function generateJson(parts, schema, system) {
  const order = BACKENDS.map(b => b[0]).sort((a, b) => (a === preferred ? -1 : b === preferred ? 1 : 0));
  let lastErr;
  for (const kind of order) {
    for (const model of MODELS) {
      try {
        const m = getGenerativeModel(getAi(kind), {
          model,
          systemInstruction: system,
          generationConfig: { responseMimeType: "application/json", responseSchema: schema, temperature: 0.4 },
        });
        const res = await m.generateContent(parts);
        if (preferred !== kind) { preferred = kind; try { localStorage.setItem("ai:backend", kind); } catch {} }
        return JSON.parse(res.response.text());
      } catch (e) {
        lastErr = e;
        if (!routeError(e)) throw e;            // real error (bad input, quota…): stop here
        if (!/not.?found|unsupported model/i.test(String(e?.message || e))) break;   // route unavailable: next route
      }
    }
  }
  throw lastErr;
}

/* ── "Bu ne yemeği?" ─────────────────────────────────────────────── */
const DISH_SCHEMA = Schema.object({
  properties: {
    isFood: Schema.boolean({ description: "true if the photo shows a food or a drink" }),
    name: Schema.string({ description: "Yemeğin/içeceğin adı, Türkçe; yerel adı farklıysa parantez içinde yerel adı" }),
    origin: Schema.string({ description: "Hangi ülke/bölge mutfağından, kısa" }),
    about: Schema.string({ description: "1-2 cümle: neyden yapılır, nasıl yenir/içilir" }),
    fact: Schema.string({ description: "Tek cümlelik ilginç bir bilgi" }),
    confidence: Schema.enumString({ enum: ["yüksek", "orta", "düşük"] }),
  },
  optionalProperties: ["origin", "about", "fact"],
});
const DISH_SYSTEM = "Sen yemek ve içecekleri fotoğraftan tanıyan, sıcak ve esprili bir gurmesin. " +
  "Dünyanın farklı yerlerinde yaşayan Türk bir arkadaş grubu için yazıyorsun. Kısa, doğal Türkçe kullan. " +
  "Emin değilsen bunu dürüstçe belirt (confidence) ve en olası tahmini ver; uydurma bilgi verme.";

export async function identifyDish(dataUrl, kind) {
  const m = /^data:(image\/[a-z+]+);base64,(.+)$/.exec(dataUrl || "");
  if (!m) throw new Error("Bu fotoğraf analiz edilemiyor");
  const r = await generateJson([
    { text: `Bu fotoğraftaki ${kind === "drink" ? "içecek" : "yemek"} ne?` },
    { inlineData: { mimeType: m[1], data: m[2] } },
  ], DISH_SCHEMA, DISH_SYSTEM);
  const cut = (s, n) => (typeof s === "string" ? s.trim().slice(0, n) : "");
  return {
    isFood: r.isFood !== false, name: cut(r.name, 80), origin: cut(r.origin, 80),
    about: cut(r.about, 300), fact: cut(r.fact, 220), confidence: cut(r.confidence, 10),
  };
}

/* ── mood-based film picker ──────────────────────────────────────── */
const PICK_SCHEMA = Schema.object({
  properties: {
    picks: Schema.array({
      items: Schema.object({
        properties: {
          n: Schema.integer({ description: "Listedeki filmin numarası" }),
          reason: Schema.string({ description: "Bu ruh haline neden uyduğu, tek kısa cümle, Türkçe" }),
        },
      }),
    }),
    note: Schema.string({ description: "Hiçbiri uymuyorsa kısa açıklama" }),
  },
  optionalProperties: ["note"],
});
const PICK_SYSTEM = "Sen arkadaş grubunun film danışmanısın. SADECE verilen listeden seçim yaparsın, listede " +
  "olmayan film önermezsin. Filmleri adlarından tanıyıp türünü, süresini ve havasını göz önüne alırsın. Kısa, samimi Türkçe.";

export async function pickFilms(mood, films) {
  const list = films.slice(0, 120).map((f, i) =>
    `${i + 1}. ${f.title}${f.year ? ` (${f.year})` : ""} — ${f.uploader || "?"} önerdi${Number(f.rating) >= 1 ? `, puanı ${f.rating}/5` : ""}`).join("\n");
  const r = await generateJson([{ text:
    `Ruh hali / istek: "${mood}"\n\nFilm listesi:\n${list}\n\nBu isteğe en uygun en fazla 3 filmi, en iyisi önce olacak şekilde seç.` }],
    PICK_SCHEMA, PICK_SYSTEM);
  const picks = (r.picks || []).map(p => ({ film: films[Number(p.n) - 1], reason: String(p.reason || "").slice(0, 200) }))
    .filter(p => p.film).filter((p, i, a) => a.findIndex(x => x.film === p.film) === i).slice(0, 3);
  return { picks, note: String(r.note || "").slice(0, 200) };
}

export function aiErrorText(e) {
  const s = String(e?.message || e);
  const detail = " [" + s.replace(/^.*?(\[\d{3}[^\]]*\])/, "$1").slice(0, 160) + "]";
  return aiErrorTextBase(s) + detail;
}
function aiErrorTextBase(s) {
  if (/prepay|credits are depleted/i.test(s)) return "Yapay zekâ için kullanılabilir kredi yok (yönetici ayarı gerekiyor).";
  if (/app.?check|site key missing|api.?key|not been used|disabled|PERMISSION|40[13]|firebasevertexai|generativelanguage|aiplatform/i.test(s))
    return "Yapay zekâ henüz açılmamış (Firebase'de AI Logic kurulumu gerekiyor).";
  if (/quota|429|RESOURCE_EXHAUSTED/i.test(s)) return "Yapay zekâ şu an çok yoğun, biraz sonra tekrar dene.";
  if (/network|fetch|Failed to fetch/i.test(s)) return "Bağlantı hatası, tekrar dene.";
  return "Yapay zekâ cevap veremedi, tekrar dene.";
}
