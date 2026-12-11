// 繪匣 PaintDeck — 蔚藍檔案（BA）風格輔助初始化
// 負責：1. 綁定設定頁「BA 背景呼吸」開關（預設開啟，遵循 prefers-reduced-motion）
//       2. 在左側導航欄底部留白處克制注入一組 △ × ＋ ○ 低對比點睛小圖案
import { store } from "./util.js";

const KEY_BREATHE = "baBgBreathe";

function applyBreathe(on) {
  document.body.classList.toggle("ba-motion-paused", !on);
}

function mountRailMotifs() {
  const rail = document.getElementById("tabs");
  if (!rail || rail.querySelector(".ba-rail-motifs")) return;
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", "ba-rail-motifs");
  svg.setAttribute("viewBox", "0 0 72 16");
  svg.setAttribute("aria-hidden", "true");
  svg.innerHTML =
    '<g fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' +
    '<polygon points="9,3 14.5,13 3.5,13"/>' +
    '<path d="M23,4 L31,12 M31,4 L23,12"/>' +
    '<path d="M44,3.5 L44,12.5 M39.5,8 L48.5,8"/>' +
    '<circle cx="62" cy="8" r="4.5"/>' +
    "</g>";
  rail.appendChild(svg);
}

export function initBaTheme() {
  const breatheOn = store.get(KEY_BREATHE, true);
  applyBreathe(breatheOn);

  const brInput = document.getElementById("setBaBreathe");
  if (brInput) {
    brInput.checked = breatheOn;
    brInput.addEventListener("change", (e) => {
      const v = !!e.target.checked;
      store.set(KEY_BREATHE, v);
      applyBreathe(v);
    });
  }

  mountRailMotifs();
}

initBaTheme();
