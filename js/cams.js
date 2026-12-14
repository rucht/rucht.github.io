// Live city cameras. YouTube live streams play in a pop-up (nothing loads until someone taps);
// cameras that can't be embedded open their own website in a new tab.
import { el } from "./core.js?v=16";

let modal = null, frame = null, titleEl = null, subEl = null, ytLink = null;

function build() {
  modal = el("div", "cam-modal"); modal.setAttribute("role", "dialog"); modal.setAttribute("aria-modal", "true");
  const box = el("div", "cam-box");
  const head = el("div", "cam-head");
  const titles = el("div");
  titleEl = el("div", "cam-title"); subEl = el("div", "cam-sub");
  titles.append(titleEl, subEl);
  const close = el("button", "cam-close", "×"); close.setAttribute("aria-label", "Kapat");
  head.append(titles, close);
  const ratio = el("div", "cam-ratio");
  frame = el("iframe"); frame.title = "Canlı kamera";
  frame.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen"; frame.allowFullscreen = true;
  frame.referrerPolicy = "strict-origin-when-cross-origin";
  ratio.appendChild(frame);
  const foot = el("div", "cam-foot");
  foot.appendChild(el("span", null, "Ses kapalı başlar · yayın sahibi bazen kısa bir reklam gösterir"));
  ytLink = el("a", "cam-yt", "YouTube'da aç ↗"); ytLink.target = "_blank"; ytLink.rel = "noopener noreferrer";
  foot.appendChild(ytLink);
  box.append(head, ratio, foot);
  modal.appendChild(box);
  document.body.appendChild(modal);
  const hide = () => { modal.classList.remove("on"); frame.src = "about:blank"; };   // stop the stream on close
  close.addEventListener("click", hide);
  modal.addEventListener("click", e => { if (e.target === modal) hide(); });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && modal.classList.contains("on")) hide(); });
}

export function openCam(city) {
  const cam = city.cam;
  if (!cam) return;
  if (cam.type === "link") { window.open(cam.url, "_blank", "noopener"); return; }
  if (!modal) build();
  const id = encodeURIComponent(cam.id);
  titleEl.textContent = `📹 ${city.name} · canlı`;
  subEl.textContent = cam.label || "";
  ytLink.href = `https://www.youtube.com/watch?v=${id}`;
  frame.src = `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&mute=1&playsinline=1&rel=0`;
  modal.classList.add("on");
}
