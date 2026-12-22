// Gemini (Google's AI) through Firebase AI Logic. No API key lives in this code: Firebase routes the
// request through the project. Used for "Bu ne yemeği?" and
// "Tarifini ver" on photos, the mood-based film picker, and checking friends' bonus questions.
import { getAI, getGenerativeModel, GoogleAIBackend, Schema }
  from "https://www.gstatic.com/firebasejs/13.5.1/firebase-ai.js";
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import { initializeAppCheck, ReCaptchaEnterpriseProvider }
  from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app-check.js";
import { AI_FIREBASE_CONFIG, AI_APP_CHECK_SITE_KEY } from "./config.js?v=31";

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

/* ── "Tarifini ver" ──────────────────────────────────────────────── */
const RECIPE_SCHEMA = Schema.object({
  properties: {
    possible: Schema.boolean({ description: "Evde yapılabilen bir şeyse true; hazır/paketli ürünse (ör. şişe bira, gazoz) false" }),
    serves: Schema.string({ description: "Kaç kişilik, ör. '4 kişilik'" }),
    time: Schema.string({ description: "Toplam süre, ör. '45 dk'" }),
    ing: Schema.array({ items: Schema.string({ description: "Ölçüsüyle bir malzeme, ör. '500 g ıspanak'" }) }),
    steps: Schema.array({ items: Schema.string({ description: "Bir yapım adımı, 1-2 kısa cümle, numarasız" }) }),
    tip: Schema.string({ description: "Tek cümlelik püf noktası" }),
  },
  optionalProperties: ["tip"],
});
const RECIPE_SYSTEM = "Sen deneyimli bir ev aşçısısın ve Türk bir arkadaş grubuna tarif veriyorsun. Klasik, denenmiş bir ev tarifi ver; " +
  "ölçüler gram, ml, su bardağı ve kaşık olsun, fırın sıcaklığı °C. En fazla 14 malzeme, 4-9 adım. Malzeme listesindeki her şey adımlarda geçsin. " +
  "Et, tavuk, balık ve yumurtada güvenli pişirmeyi belirt. Kısa, doğal Türkçe.";

export async function dishRecipe(info, kind) {
  const r = await generateJson([{ text: `${kind === "drink" ? "İçecek" : "Yemek"}: ${info.name}${info.origin ? ` (${info.origin})` : ""}\n${info.about || ""}\n\nBunun tarifini ver.` }],
    RECIPE_SCHEMA, RECIPE_SYSTEM);
  const line = (x, n) => String(x || "").replace(/\s+/g, " ").trim().slice(0, n);
  const ing = (r.ing || []).map(x => line(x, 110)).filter(Boolean).slice(0, 16), steps = (r.steps || []).map(x => line(x, 340)).filter(Boolean).slice(0, 10);
  if (r.possible === false || !ing.length || !steps.length) return null;
  return { serves: line(r.serves, 30), time: line(r.time, 30), ing: ing.join("\n"), steps: steps.join("\n"), tip: line(r.tip, 300) };
}

/* ── a friend's bonus question: second pair of eyes ──────────────── */
const REVIEW_SCHEMA = Schema.object({
  properties: {
    ok: Schema.boolean({ description: "Soru olduğu gibi sorulabilirse true" }),
    issues: Schema.array({ items: Schema.string({ description: "Bir sorun, tek kısa cümle, Türkçe" }) }),
  },
});
const REVIEW_SYSTEM = "Dört şıklı bir bilgi yarışması sorusunu kontrol ediyorsun. Yalnızca gerçek sorunları yaz: işaretli cevap yanlışsa, birden fazla şık doğruysa, " +
  "hiçbir şık doğru değilse, soru belirsizse ya da cevabı zamanla değişiyorsa, ciddi yazım hatası varsa, biri için kırıcıysa. " +
  "Soru arkadaş grubunun kendisi hakkındaysa (kişisel anılar, gruptaki isimler) doğruluğunu bilemezsin; o zaman doğruluğu sorun olarak yazma. " +
  "Emin olmadığın bir bilgiyi yanlış diye yazma. Zorluk, üslup ya da küçük noktalama hakkında yorum yapma. Sorun yoksa ok=true ve issues boş.";

export async function reviewQuestion(q, opts, correct) {
  const r = await generateJson([{ text: `Soru: ${q}\n${opts.map((o, i) => `${"ABCD"[i]}) ${o}`).join("\n")}\nİşaretlenen doğru cevap: ${"ABCD"[correct]}) ${opts[correct]}` }], REVIEW_SCHEMA, REVIEW_SYSTEM);
  return { ok: r.ok !== false, issues: (r.issues || []).map(x => String(x).slice(0, 220)).filter(Boolean).slice(0, 3) };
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
