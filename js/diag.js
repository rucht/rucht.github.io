// "Sorun mu var?" diagnostics: shows what this device stores and allows (login storage, Home
// Screen mode, notifications), so a friend can send a screenshot when something doesn't work.
// Reads only; changes nothing.
import { auth, state, $ } from "./core.js?v=32";

const SITE_VERSION = 32;
const yes = b => (b ? "✅ evet" : "❌ hayır");

async function idbCount(dbName, store) {
  return new Promise(res => {
    try {
      const req = indexedDB.open(dbName);
      req.onerror = () => res("açılamadı");
      req.onsuccess = () => {
        const d = req.result;
        if (!d.objectStoreNames.contains(store)) { d.close(); res(0); return; }
        const c = d.transaction(store, "readonly").objectStore(store).count();
        c.onsuccess = () => { d.close(); res(c.result); };
        c.onerror = () => { d.close(); res("okunamadı"); };
      };
      setTimeout(() => res("zaman aşımı"), 3000);
    } catch (e) { res("hata: " + e.message); }
  });
}

export async function runDiag() {
  const L = [];
  const ua = navigator.userAgent;
  const ios = /OS (\d+)_(\d+)/.exec(ua);
  L.push(`Cihaz: ${/iPhone|iPad/.test(ua) ? "iPhone/iPad" : /Android/.test(ua) ? "Android" : /Mac/.test(ua) ? "Mac" : "diğer"}${ios ? ` · iOS ${ios[1]}.${ios[2]}` : ""}`);
  L.push(`Ana ekrandan açık: ${yes(navigator.standalone === true || matchMedia("(display-mode: standalone)").matches)}`);
  L.push(`Çerezlere izin: ${yes(navigator.cookieEnabled)}`);
  let ls = false;
  try { localStorage.setItem("diag", "1"); ls = localStorage.getItem("diag") === "1"; localStorage.removeItem("diag"); } catch {}
  L.push(`Yerel depolama çalışıyor: ${yes(ls)}`);
  L.push(`Kayıtlı giriş bilgisi: ${await idbCount("firebaseLocalStorageDb", "firebaseLocalStorage")}`);
  try {
    const persisted = await navigator.storage?.persisted?.();
    L.push(`Kalıcı depolama: ${persisted === undefined ? "bilinmiyor" : yes(persisted)}`);
    const est = await navigator.storage?.estimate?.();
    if (est?.quota) L.push(`Depolama: ${(est.usage / 1048576).toFixed(1)} MB kullanılıyor / ${(est.quota / 1048576).toFixed(0)} MB izin`);
  } catch {}
  const u = auth.currentUser;
  L.push(`Google girişi: ${u ? "✅ girişli" : "❌ girişsiz"}${u?.email ? ` (${u.email.replace(/^(.{2}).*(@.*)$/, "$1…$2")})` : ""}`);
  L.push(`Site ismi: ${state.me?.name || "—"}`);
  L.push(`Bildirim izni: ${"Notification" in window ? Notification.permission : "desteklenmiyor"}`);
  try {
    const regs = (await navigator.serviceWorker?.getRegistrations?.()) || [];
    L.push(`Arka plan servisi: ${regs.length ? "✅ kayıtlı" : "❌ yok"}`);
    let sub = null;
    for (const r of regs) { try { sub = sub || await r.pushManager.getSubscription(); } catch {} }
    L.push(`Bildirim aboneliği: ${yes(!!sub)}`);
  } catch { L.push("Arka plan servisi: desteklenmiyor"); }
  let key = null; try { key = localStorage.getItem("push:key"); } catch {}
  L.push(`Bu cihazın bildirim kaydı: ${key ? "✅ " + key.slice(0, 6) : "❌ yok"}`);
  L.push(`Sürüm: ${SITE_VERSION} · ${new Date().toLocaleString("tr-TR")}`);
  return L.join("\n");
}

export function initDiag() {
  const modal = $("diag-modal");
  const open = async () => {
    $("diag-out").textContent = "Kontrol ediliyor…";
    modal.classList.add("on");
    $("diag-out").textContent = await runDiag();
  };
  document.querySelectorAll("[data-diag]").forEach(b => b.addEventListener("click", open));
  $("diag-close").addEventListener("click", () => modal.classList.remove("on"));
  $("diag-copy").addEventListener("click", async () => {
    try { await navigator.clipboard.writeText($("diag-out").textContent); $("diag-copy").textContent = "Kopyalandı ✓"; }
    catch { $("diag-copy").textContent = "Ekran görüntüsü al"; }
  });
}
