// 繪匣 PaintDeck — 蔚藍檔案（BA）風格輔助初始化
// 負責：1. 綁定設定頁「BA 點擊光效」、光效強度（預設柔和 35%）與「BA 背景呼吸」開關
//       2. 透過上游引擎原生的 updateConfig({ opacity, scale }) 調柔點擊光效，不更動 vendor 原始碼
//       3. 在左側導航欄底部留白處克制注入一組 △ × ＋ ○ 低對比點睛小圖案
import { store } from "./util.js";

const KEY_FX = "baClickFx";
const KEY_FX_STRENGTH = "baClickFxStrength";
const KEY_BREATHE = "baBgBreathe";
const DEFAULT_FX_STRENGTH = 35;

export function calcBaFxParams(strengthPct) {
  const pct = Math.max(10, Math.min(100, Number(strengthPct) || DEFAULT_FX_STRENGTH));
  const opacity = Number((pct / 100).toFixed(2));
  // 強度較低時同步適度縮小擴散半徑（35% → scale 0.71），讓點擊回饋更輕巧不擋字
  const scale = Number((0.55 + (pct / 100) * 0.45).toFixed(2));
  return { pct, opacity, scale };
}

function applyBreathe(on) {
  document.body.classList.toggle("ba-motion-paused", !on);
}

function applyFxConfig(strengthPct) {
  const fx = window.baEffects;
  if (!fx?.ready) return;
  const { opacity, scale } = calcBaFxParams(strengthPct);
  fx.ready().then((engine) => {
    if (engine?.updateConfig) engine.updateConfig({ opacity, scale });
  }).catch(() => {});
}

function applyFx(on, strengthPct) {
  if (window.baEffects?.setEnabled) {
    window.baEffects.setEnabled(!!on);
  }
  if (on) applyFxConfig(strengthPct);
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
  const fxOn = store.get(KEY_FX, true);
  const fxStrength = calcBaFxParams(store.get(KEY_FX_STRENGTH, DEFAULT_FX_STRENGTH)).pct;
  const breatheOn = store.get(KEY_BREATHE, true);

  applyBreathe(breatheOn);
  applyFx(fxOn, fxStrength);
  window.addEventListener("load", () => {
    const on = store.get(KEY_FX, true);
    const st = calcBaFxParams(store.get(KEY_FX_STRENGTH, DEFAULT_FX_STRENGTH)).pct;
    applyFx(on, st);
  }, { once: true });

  const fxInput = document.getElementById("setBaFx");
  const strInput = document.getElementById("setBaFxStrength");
  const strVal = document.getElementById("setBaFxStrengthVal");

  const syncStrengthUi = (pct, enabled) => {
    if (strInput) {
      strInput.value = String(pct);
      strInput.disabled = !enabled;
    }
    if (strVal) strVal.textContent = `${pct}%`;
  };
  syncStrengthUi(fxStrength, fxOn);

  if (fxInput) {
    fxInput.checked = fxOn;
    fxInput.addEventListener("change", (e) => {
      const v = !!e.target.checked;
      const curStr = calcBaFxParams(store.get(KEY_FX_STRENGTH, DEFAULT_FX_STRENGTH)).pct;
      store.set(KEY_FX, v);
      syncStrengthUi(curStr, v);
      applyFx(v, curStr);
    });
  }

  if (strInput) {
    strInput.addEventListener("input", (e) => {
      const { pct } = calcBaFxParams(e.target.value);
      store.set(KEY_FX_STRENGTH, pct);
      if (strVal) strVal.textContent = `${pct}%`;
      if (store.get(KEY_FX, true)) applyFxConfig(pct);
    });
  }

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
