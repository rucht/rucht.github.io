// Gemini (Google's AI) through Firebase AI Logic. No API key lives in this code: Firebase routes the
// request through the project. Used for "Bu ne yemeği?" on photos and the mood-based film picker.
import { getAI, getGenerativeModel, GoogleAIBackend, Schema }
  from "https://www.gstatic.com/firebasejs/13.5.1/firebase-ai.js";
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import { initializeAppCheck, ReCaptchaEnterpriseProvider }
  from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app-check.js";
import { AI_FIREBASE_CONFIG, AI_APP_CHECK_SITE_KEY } from "./config.js?v=27";

// The AI runs in a separate, billing-free Firebase project ("fortunately-ai") on Google's free
// Gemini tier, so it can never cost money. Free-tier limits only pause requests for a while.
const MODELS = ["gemini-3.5-flash-lite", "gemini-3.8-flash"];   // lite answers in ~2 s on the free tier; flash is slower
let ai = null;

// Google only accepts AI requests that prove (via App Check + invisible reCAPTCHA) they come from this
// site. Each AI request gets a fresh one-time token, so a copied token can't be reused elsewhere.
function getAi() {
  if (ai) return ai;
  if (!AI_APP_CHECK_SITE_KEY) throw new Error("App Check site key missing");
  const aiApp = initializeApp(AI_FIREBASE_CONFIG, "ai");
  initializeAppCheck(aiApp, { provider: new ReCaptchaEnterpriseProvider(AI_APP_CHECK_SITE_KEY), isTokenAutoRefreshEnabled: false });
  return (ai = getAI(aiApp, { backend: new GoogleAIBackend(), useLimitedUseAppCheckTokens: true }));
}

async function generateJson(parts, schema, system) {
  let lastErr;
  for (const model of MODELS) {
    try {
      const m = getGenerativeModel(getAi(), {
        model,
        systemInstruction: system,
        generationConfig: { responseMimeType: "application/json", responseSchema: schema, temperature: 0.4 },
      });
      const res = await m.generateContent(parts);
      return JSON.parse(res.response.text());
    } catch (e) {
      lastErr = e;
      // only try the next model if this one is unavailable or out of free quota; other errors are real
      if (!/not.?found|404|unsupported model|quota|429|RESOURCE_EXHAUSTED/i.test(String(e?.message || e))) break;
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
  "Emin değilsen bunu dürüstçe belirt (confidence) ve en olası tahmini ver; uydurma bilgi verme. " +
  "'fact' alanına yalnızca doğruluğundan emin olduğun bir bilgi yaz; yaygın şehir efsanelerini (ör. ıspanağın demir oranı hikâyesi) gerçekmiş gibi anlatma.";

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
          n: Schema.integer({ description: "Listedeki film ya da dizinin numarası" }),
          reason: Schema.string({ description: "Bu ruh haline neden uyduğu, tek kısa cümle, Türkçe" }),
        },
      }),
    }),
    note: Schema.string({ description: "Hiçbiri uymuyorsa kısa açıklama" }),
  },
  optionalProperties: ["note"],
});
const PICK_SYSTEM = "Sen arkadaş grubunun film ve dizi danışmanısın. SADECE verilen listeden seçim yaparsın, listede " +
  "olmayan bir şey önermezsin. Adlarından tanıyıp türünü, süresini (dizilerde bölüm uzunluğu ve sezon sayısı) ve havasını " +
  "göz önüne alırsın. İstek dizi ya da film diyorsa ona uy. Kısa, samimi Türkçe.";

export async function pickFilms(mood, films) {
  const list = films.slice(0, 120).map((f, i) =>
    `${i + 1}. ${f.kind === "series" ? "[DİZİ] " : "[FİLM] "}${f.title}${f.year ? ` (${f.year})` : ""} — ${f.uploader || "?"} önerdi${Number(f.rating) >= 1 ? `, puanı ${f.rating}/5` : ""}`).join("\n");
  const r = await generateJson([{ text:
    `Ruh hali / istek: "${mood}"\n\nListe:\n${list}\n\nBu isteğe en uygun en fazla 3 tanesini, en iyisi önce olacak şekilde seç.` }],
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
  if (/app.?check|site key missing|api.?key|not been used|disabled|PERMISSION|40[13]|firebasevertexai|generativelanguage|aiplatform/i.test(s))
    return "Yapay zekâ henüz açılmamış (Firebase'de AI Logic kurulumu gerekiyor).";
  if (/quota|429|RESOURCE_EXHAUSTED/i.test(s)) return "Yapay zekânın ücretsiz kotası doldu, biraz sonra (ya da yarın) tekrar dene.";
  if (/network|fetch|Failed to fetch/i.test(s)) return "Bağlantı hatası, tekrar dene.";
  return "Yapay zekâ cevap veremedi, tekrar dene.";
}
