// Click-to-open sections. Each <details class="panel" data-panel="key"> remembers whether it was
// open on this device, and heavy content (galleries, map, holidays) loads only the first time
// someone opens it, which also keeps database downloads low.
const waiting = new Map();   // key -> [callbacks not yet run]
const opened = new Set();    // keys that have been opened at least once

function runOnce(key) {
  opened.add(key);
  const fns = waiting.get(key) || [];
  waiting.delete(key);
  fns.forEach(fn => { try { fn(); } catch (e) { console.error(e); } });
}

export function initPanels() {
  document.querySelectorAll("details.panel[data-panel]").forEach(d => {
    const key = d.dataset.panel;
    let saved = null;
    try { saved = localStorage.getItem("panel:" + key); } catch {}
    d.open = saved === null ? d.hasAttribute("data-default-open") : saved === "1";
    if (d.open) runOnce(key);
    d.addEventListener("toggle", () => {
      try { localStorage.setItem("panel:" + key, d.open ? "1" : "0"); } catch {}
      if (d.open) runOnce(key);
    });
  });
}

// Run fn the first time the panel is open (right away if it already is).
export function onPanelOpen(key, fn) {
  const d = document.querySelector(`details.panel[data-panel="${key}"]`);
  if (!d || d.open) { fn(); return; }
  if (!waiting.has(key)) waiting.set(key, []);
  waiting.get(key).push(fn);
}

export function openPanel(key) {
  const d = document.querySelector(`details.panel[data-panel="${key}"]`);
  if (d && !d.open) d.open = true;
  d?.scrollIntoView({ behavior: "smooth", block: "start" });
}
