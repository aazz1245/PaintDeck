// 左側導覽列「畫風」（ComfyUI-RefStyleLoRA）頁面管理與繪匣生成頁雙向橋接
import { $, api, toast } from "./util.js";
import { app } from "./state.js";
import * as gen from "./gen.js";

let mounted = false;
let inited = false;
let busy = false;

function postSnapshot() {
  const frame = $("#refstyleFrame");
  if (!frame?.contentWindow) return;
  try {
    frame.contentWindow.postMessage({
      type: "PAINTDECK_REFSTYLE_INIT_STATE",
      snapshot: gen.getRefStyleSnapshot?.() || {},
    }, "*");
  } catch { /* ignore */ }
}

function setStatus(text, isErr = false) {
  const el = $("#refstyleStatus");
  if (!el) return;
  el.textContent = text;
  el.classList.toggle("err", !!isErr);
}

function mountFrame(forceReload = false) {
  const frame = $("#refstyleFrame"), empty = $("#refstyleEmpty");
  if (!frame) return;
  if (empty) empty.hidden = true;
  frame.hidden = false;
  if (!mounted || forceReload) {
    mounted = true;
    frame.src = `/plugin-host/refstyle.html?t=${Date.now()}`;
  } else {
    postSnapshot();
  }
}

function showEmpty(msg) {
  const frame = $("#refstyleFrame"), empty = $("#refstyleEmpty"), txt = $("#refstyleEmptyMsg");
  if (frame) frame.hidden = true;
  if (empty) empty.hidden = false;
  if (txt) txt.textContent = msg;
}

export async function refresh(forceReload = false) {
  if (busy) return;
  busy = true;
  setStatus("正在檢查 ComfyUI-RefStyleLoRA 連線狀態…");
  try {
    const st = await api("/api/refstyle/status");
    if (!st.installed) {
      setStatus("未安裝 ComfyUI-RefStyleLoRA", true);
      showEmpty("尚未偵測到 ComfyUI\\custom_nodes\\ComfyUI-RefStyleLoRA，請確認外掛已安裝。");
      return;
    }
    if (!st.online) {
      setStatus("ComfyUI 未連線", true);
      showEmpty("本機 ComfyUI 尚未啟動或未連線，請先啟動 ComfyUI 後點擊「重試連線」。");
      return;
    }
    if (!st.loaded) {
      setStatus("尚未載入外掛（需重啟 ComfyUI）", true);
      showEmpty("已安裝 ComfyUI-RefStyleLoRA，但目前執行中的 ComfyUI 尚未載入 /refstyle 路由。請重新啟動 ComfyUI 後點擊「重試連線」。");
      return;
    }
    setStatus("已連線・在下方點「寫入畫布」將自動同步至繪匣生成頁");
    mountFrame(forceReload);
  } catch (e) {
    setStatus("檢查失敗：" + e.message, true);
    showEmpty("無法取得外掛狀態：" + e.message);
  } finally {
    busy = false;
  }
}

export function show() {
  init();
  refresh(false);
}

function init() {
  if (inited) return;
  inited = true;
  $("#refstyleRetry")?.addEventListener("click", () => refresh(false));
  $("#refstyleReload")?.addEventListener("click", () => refresh(true));
  $("#refstyleGoGen")?.addEventListener("click", () => app.showPage?.("gen"));

  window.addEventListener("message", (e) => {
    const frame = $("#refstyleFrame");
    if (!frame || e.source !== frame.contentWindow) return;
    const msg = e.data;
    if (!msg || typeof msg !== "object") return;
    if (msg.type === "PAINTDECK_REFSTYLE_READY") {
      postSnapshot();
    } else if (msg.type === "PAINTDECK_REFSTYLE_ERROR") {
      setStatus("載入失敗：" + (msg.error || "未知錯誤"), true);
    } else if (msg.type === "PAINTDECK_REFSTYLE_SYNC") {
      const summary = gen.applyFromRefStyle?.(msg);
      if (summary) toast(summary, "ok");
    }
  });
}
