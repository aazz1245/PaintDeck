// 局部重繪的遮罩編輯器：在原圖上塗出要重畫的區域（支援手動筆刷、SAM 3.1 快速選區與 Qwen3-VL 4B 精準選區），完成後上傳成黑底白色遮罩 PNG
import { $, $$, api, toast, uploadFile, openModal, closeModal } from "./util.js";

let base, draw, guide, ctx, gctx, stage, cursor, img = null, onDone = null;
let tool = "brush", drawing = false, panning = false, spaceDown = false, last = null, panStart = null;
let undo = [], fitScale = 1, zoom = 1, scale = 1, panX = 0, panY = 0, autoBusy = false;
const ZOOM_MIN = 0.5, ZOOM_MAX = 8, ZOOM_STEP = 1.18;
let autoMode = (() => {
  try { return localStorage.getItem("pd_mask_auto_mode") === "vl" ? "vl" : "sam"; } catch { return "sam"; }
})();
let vlState = { installed: false, downloading: false, pct: 0 };
let vlPollTimer = null, guideTimer = null;
const keep = new Map(); // 同一張圖再次編輯時保留先前的筆觸

export function open(init, done) {
  onDone = done;
  stage = $("#maskStage"); base = $("#maskBase"); draw = $("#maskDraw"); guide = $("#maskGuide"); cursor = $("#maskCursor");
  ctx = draw.getContext("2d");
  gctx = guide ? guide.getContext("2d") : null;
  if ($("#maskAutoStatus")) $("#maskAutoStatus").textContent = "";
  zoom = 1; panX = 0; panY = 0; spaceDown = false; panning = false;
  openModal("#maskModal");
  updateStageCursor();
  applyAutoModeUI();
  refreshVlStatus();
  img = new Image();
  img.onload = () => {
    for (const c of [base, draw, guide].filter(Boolean)) { c.width = img.naturalWidth; c.height = img.naturalHeight; }
    base.getContext("2d").drawImage(img, 0, 0);
    ctx.clearRect(0, 0, draw.width, draw.height);
    if (gctx) gctx.clearRect(0, 0, guide.width, guide.height);
    if (keep.has(init.name)) ctx.putImageData(keep.get(init.name), 0, 0);
    undo = [];
    fit();
  };
  img.src = `/input/${encodeURIComponent(init.name)}`;
  img.dataset.name = init.name;
}

function clampPan() {
  if (!stage || !img) return;
  const r = stage.getBoundingClientRect();
  const maxX = Math.max(0, (img.naturalWidth * scale) / 2 + r.width / 2 - 80);
  const maxY = Math.max(0, (img.naturalHeight * scale) / 2 + r.height / 2 - 80);
  panX = Math.max(-maxX, Math.min(maxX, panX));
  panY = Math.max(-maxY, Math.min(maxY, panY));
}

function applyView() {
  if (!img) return;
  scale = fitScale * zoom;
  clampPan();
  const w = img.naturalWidth * scale + "px";
  const h = img.naturalHeight * scale + "px";
  const tf = panX || panY ? `translate(${panX}px, ${panY}px)` : "";
  for (const c of [base, draw, guide].filter(Boolean)) {
    c.style.width = w;
    c.style.height = h;
    c.style.transform = tf;
  }
  const zb = $("#maskZoomReset");
  if (zb) zb.textContent = `${Math.round(zoom * 100)}%`;
  sizeCursor();
}

function fit() {
  const r = stage.getBoundingClientRect();
  fitScale = Math.min((r.width - 20) / img.naturalWidth, (r.height - 20) / img.naturalHeight, 1.5);
  applyView();
}

function resetView() {
  zoom = 1; panX = 0; panY = 0;
  applyView();
}

function zoomAt(targetZoom, clientX, clientY) {
  if (!img || !stage) return;
  const prev = zoom;
  const raw = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, targetZoom));
  const next = Math.abs(raw - 1) < 0.03 ? 1 : raw;
  if (next === prev) return;
  const r = stage.getBoundingClientRect();
  const cx = clientX != null ? clientX : r.left + r.width / 2;
  const cy = clientY != null ? clientY : r.top + r.height / 2;
  const dx = cx - (r.left + r.width / 2) - panX;
  const dy = cy - (r.top + r.height / 2) - panY;
  const ratio = next / prev;
  zoom = next;
  panX -= dx * (ratio - 1);
  panY -= dy * (ratio - 1);
  if (next === 1 && clientX == null) { panX = 0; panY = 0; }
  applyView();
}

function setTool(next) {
  tool = next;
  $$("#maskTool button").forEach((x) => x.classList.toggle("on", x.dataset.t === tool));
  updateStageCursor();
}

function updateStageCursor() {
  const st = $("#maskStage");
  if (!st) return;
  st.classList.toggle("panning", panning);
  st.classList.toggle("pan-ready", !panning && (spaceDown || tool === "pan"));
}

const size = () => +$("#maskSize").value;
function sizeCursor() { cursor.style.width = cursor.style.height = size() + "px"; }

function pos(e) {
  const r = draw.getBoundingClientRect();
  return { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale };
}

function stroke(a, b) {
  ctx.globalCompositeOperation = tool === "erase" ? "destination-out" : "source-over";
  ctx.strokeStyle = ctx.fillStyle = "#ff3b3b";
  ctx.lineWidth = size() / scale;
  ctx.lineCap = ctx.lineJoin = "round";
  ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  ctx.beginPath(); ctx.arc(b.x, b.y, ctx.lineWidth / 2, 0, Math.PI * 2); ctx.fill();
}

function snapshot() {
  undo.push(ctx.getImageData(0, 0, draw.width, draw.height));
  if (undo.length > 12) undo.shift();
}

async function applyAutoMaskDataUrl(dataUrl, additive) {
  const mImg = await new Promise((resolve, reject) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = () => reject(new Error("讀不到回傳的遮罩圖"));
    im.src = dataUrl;
  });
  snapshot();
  const tmp = document.createElement("canvas");
  tmp.width = draw.width; tmp.height = draw.height;
  const tc = tmp.getContext("2d");
  tc.drawImage(mImg, 0, 0, draw.width, draw.height);
  const src = tc.getImageData(0, 0, draw.width, draw.height);
  const dst = additive ? ctx.getImageData(0, 0, draw.width, draw.height) : ctx.createImageData(draw.width, draw.height);
  const sd = src.data, dd = dst.data;
  for (let i = 0; i < sd.length; i += 4) {
    if (sd[i] >= 128) {
      dd[i] = 255; dd[i + 1] = 59; dd[i + 2] = 59; dd[i + 3] = 255;
    }
  }
  ctx.putImageData(dst, 0, 0);
}

function applyAutoModeUI() {
  const bar = $("#maskAutoBar"), inp = $("#maskAutoPrompt");
  $$("#maskAutoMode button").forEach((b) => b.classList.toggle("on", b.dataset.m === autoMode));
  bar?.classList.toggle("vl-mode", autoMode === "vl");
  if (inp) {
    inp.placeholder = autoMode === "vl"
      ? "中／英文長句描述（如：只選兩條腿上的黑絲，不要裙子和靴子）"
      : "英文部位詞（如 legs, stockings）";
  }
  renderVlInstallBar();
}

function renderVlInstallBar() {
  const wrap = $("#maskVlInstallWrap"), btn = $("#maskVlInstall"), badge = $("#maskVlBadge");
  if (!wrap) return;
  if (autoMode !== "vl") {
    wrap.hidden = true;
    return;
  }
  wrap.hidden = false;
  if (vlState.installed) {
    if (btn) btn.hidden = true;
    if (badge) { badge.className = "muted sm ok"; badge.textContent = "4B INT8 就緒（自動釋放顯存）"; }
  } else if (vlState.downloading) {
    if (btn) { btn.hidden = false; btn.disabled = true; btn.textContent = `下載中 ${vlState.pct || 0}%`; }
    if (badge) { badge.className = "muted sm"; badge.textContent = "背景下載中…"; }
  } else {
    if (btn) { btn.hidden = false; btn.disabled = false; btn.textContent = "一鍵安裝 4B INT8 (~5.1 GB)"; }
    if (badge) { badge.className = "muted sm"; badge.textContent = vlState.download_error ? `失敗：${vlState.download_error}` : "未安裝"; }
  }
}

async function refreshVlStatus() {
  try {
    const st = await api("/api/mask/vl/status");
    vlState = st || { installed: false, downloading: false, pct: 0 };
    renderVlInstallBar();
    clearTimeout(vlPollTimer);
    if (vlState.downloading && !$("#maskModal")?.hidden) {
      vlPollTimer = setTimeout(refreshVlStatus, 1500);
    }
  } catch { /* ignore */ }
}

async function startVlDownload() {
  const btn = $("#maskVlInstall");
  if (btn) { btn.disabled = true; btn.textContent = "啟動下載…"; }
  try {
    const r = await api("/api/mask/vl/download", { json: {} });
    if (r.have) {
      toast("Qwen3-VL 4B (INT8 + F16) 已安裝就緒", "ok");
    } else {
      toast("開始下載 Qwen3-VL 4B (Q8_0 + F16 mmproj)，完成後可直接使用", "ok");
    }
    await refreshVlStatus();
  } catch (e) {
    toast("啟動下載失敗：" + e.message, "err");
    renderVlInstallBar();
  }
}

function flashGuideBoxes(boxes) {
  if (!guide || !gctx || !Array.isArray(boxes) || !boxes.length) return;
  clearTimeout(guideTimer);
  guide.classList.remove("fade");
  gctx.clearRect(0, 0, guide.width, guide.height);
  gctx.save();
  gctx.strokeStyle = "#38bdf8";
  gctx.lineWidth = Math.max(2, Math.round(3 / Math.max(0.25, scale)));
  gctx.setLineDash([10, 6]);
  for (const b of boxes) {
    if (!Array.isArray(b) || b.length < 4) continue;
    gctx.strokeRect(b[0], b[1], b[2], b[3]);
  }
  gctx.restore();
  guideTimer = setTimeout(() => {
    guide?.classList.add("fade");
    setTimeout(() => { if (gctx && guide) gctx.clearRect(0, 0, guide.width, guide.height); }, 400);
  }, 1800);
}

async function runAutoMask(overridePrompt) {
  if (!img || autoBusy) return;
  const inp = $("#maskAutoPrompt"), btn = $("#maskAutoGo"), st = $("#maskAutoStatus");
  if (overridePrompt !== undefined && inp) inp.value = overridePrompt;
  const prompt = (inp?.value || "").trim();
  if (!prompt) {
    return toast(
      autoMode === "vl"
        ? "請先點選預設部位或輸入中文／英文描述（如：兩條腿上的黑絲，不要裙子和靴子）"
        : "請先點選預設部位或輸入英文部位詞（例如 legs）",
      "err"
    );
  }
  if (autoMode === "vl" && !vlState.installed) {
    await refreshVlStatus();
    if (!vlState.installed) {
      return toast(vlState.downloading ? `Qwen3-VL 4B 正在下載中（${vlState.pct || 0}%）` : "尚未安裝 Qwen3-VL 4B (INT8)，請先點左側「一鍵安裝」", "err");
    }
  }
  const th = Math.max(0.05, Math.min(0.95, parseFloat($("#maskAutoTh")?.value || "0.35") || 0.35));
  const additive = !!$("#maskAutoAdd")?.checked;
  autoBusy = true;
  if (btn) { btn.disabled = true; btn.textContent = autoMode === "vl" ? "定位＋精摳中…" : "偵測中…"; }
  if (st) {
    st.textContent = autoMode === "vl"
      ? `Qwen3-VL 4B 定位「${prompt}」→ SAM 3.1 精摳中…`
      : `SAM 3.1 正在偵測「${prompt}」…`;
  }
  try {
    const r = await api("/api/mask/auto", { json: { image: img.dataset.name, prompt, threshold: th, mode: autoMode } });
    await applyAutoMaskDataUrl(r.data_url, additive);
    if (r.boxes?.length) flashGuideBoxes(r.boxes);
    const prefix = r.mode === "vl" ? "Qwen3-VL＋SAM 3.1 " : "";
    const msg = `${prefix}已選取 ${r.found} 處（覆蓋 ${r.coverage}%），可用筆刷／橡皮擦微調`;
    if (st) st.textContent = msg;
    toast(msg, "ok");
  } catch (e) {
    if (st) st.textContent = e.message;
    toast(e.message, "err");
  } finally {
    autoBusy = false;
    if (btn) { btn.disabled = false; btn.textContent = "自動生成遮罩"; }
  }
}

function init() {
  const st = $("#maskStage");
  st.addEventListener("contextmenu", (e) => e.preventDefault());
  st.addEventListener("pointerdown", (e) => {
    if (!img) return;
    st.setPointerCapture(e.pointerId);
    const wantPan = spaceDown || tool === "pan" || e.button === 1 || e.button === 2;
    if (wantPan) {
      e.preventDefault();
      panning = true;
      panStart = { x: e.clientX, y: e.clientY, px: panX, py: panY };
      updateStageCursor();
      return;
    }
    if (e.button !== 0) return;
    snapshot();
    drawing = true; last = pos(e); stroke(last, last);
  });
  st.addEventListener("pointermove", (e) => {
    const r = st.getBoundingClientRect();
    cursor.style.left = e.clientX - r.left + "px"; cursor.style.top = e.clientY - r.top + "px";
    if (panning && panStart) {
      panX = panStart.px + (e.clientX - panStart.x);
      panY = panStart.py + (e.clientY - panStart.y);
      applyView();
      return;
    }
    if (!drawing) return;
    const p = pos(e); stroke(last, p); last = p;
  });
  const end = () => {
    drawing = false;
    if (panning) {
      panning = false;
      panStart = null;
      updateStageCursor();
    }
  };
  st.addEventListener("pointerup", end);
  st.addEventListener("pointercancel", end);
  st.addEventListener("wheel", (e) => {
    e.preventDefault();
    if (!img) return;
    if (e.shiftKey) {
      const s = $("#maskSize");
      s.value = Math.max(4, Math.min(300, +s.value * (e.deltaY < 0 ? 1.15 : 0.87)));
      sizeCursor();
      return;
    }
    const factor = e.deltaY < 0 ? ZOOM_STEP : 1 / ZOOM_STEP;
    zoomAt(zoom * factor, e.clientX, e.clientY);
  }, { passive: false });
  $("#maskSize").oninput = sizeCursor;
  $("#maskTool").onclick = (e) => {
    const b = e.target.closest("button[data-t]"); if (!b) return;
    setTool(b.dataset.t);
  };
  $("#maskZoomIn")?.addEventListener("click", () => zoomAt(zoom * 1.25));
  $("#maskZoomOut")?.addEventListener("click", () => zoomAt(zoom / 1.25));
  $("#maskZoomReset")?.addEventListener("click", resetView);
  $("#maskUndo").onclick = () => { if (undo.length) ctx.putImageData(undo.pop(), 0, 0); };
  $("#maskClear").onclick = () => { snapshot(); ctx.clearRect(0, 0, draw.width, draw.height); };
  $("#maskInvert").onclick = () => {
    snapshot();
    const t = document.createElement("canvas"); t.width = draw.width; t.height = draw.height;
    const c = t.getContext("2d");
    c.fillStyle = "#ff3b3b"; c.fillRect(0, 0, t.width, t.height);
    c.globalCompositeOperation = "destination-out"; c.drawImage(draw, 0, 0);
    ctx.globalCompositeOperation = "copy"; ctx.drawImage(t, 0, 0); ctx.globalCompositeOperation = "source-over";
  };
  $("#maskAutoMode")?.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-m]"); if (!b) return;
    autoMode = b.dataset.m === "vl" ? "vl" : "sam";
    try { localStorage.setItem("pd_mask_auto_mode", autoMode); } catch { /* ignore */ }
    applyAutoModeUI();
    if (autoMode === "vl") refreshVlStatus();
  });
  $("#maskVlInstall")?.addEventListener("click", startVlDownload);
  $("#maskAutoPresets")?.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-p]"); if (!b) return;
    const text = autoMode === "vl" && b.dataset.vl ? b.dataset.vl : b.dataset.p;
    runAutoMask(text);
  });
  $("#maskAutoGo")?.addEventListener("click", () => runAutoMask());
  $("#maskAutoPrompt")?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); runAutoMask(); }
  });
  document.addEventListener("keydown", (e) => {
    if ($("#maskModal").hidden) return;
    if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA")) return;
    if (e.code === "Space") {
      e.preventDefault();
      if (!spaceDown) { spaceDown = true; updateStageCursor(); }
      return;
    }
    if (e.key === "z" && e.ctrlKey) { e.preventDefault(); $("#maskUndo").click(); }
    else if (e.key === "[") { $("#maskSize").value = Math.max(4, +$("#maskSize").value - 10); sizeCursor(); }
    else if (e.key === "]") { $("#maskSize").value = Math.min(300, +$("#maskSize").value + 10); sizeCursor(); }
    else if (e.key === "0" && !e.ctrlKey && !e.altKey) { e.preventDefault(); resetView(); }
    else if ((e.key === "=" || e.key === "+") && !e.ctrlKey) { e.preventDefault(); zoomAt(zoom * 1.25); }
    else if (e.key === "-" && !e.ctrlKey) { e.preventDefault(); zoomAt(zoom / 1.25); }
    else if ((e.key === "b" || e.key === "B") && !e.ctrlKey) setTool("brush");
    else if ((e.key === "e" || e.key === "E") && !e.ctrlKey) setTool("erase");
    else if ((e.key === "h" || e.key === "H") && !e.ctrlKey) setTool("pan");
  });
  document.addEventListener("keyup", (e) => {
    if (e.code === "Space" && spaceDown) {
      spaceDown = false;
      updateStageCursor();
    }
  });
  window.addEventListener("blur", () => {
    if (spaceDown || panning) { spaceDown = false; panning = false; panStart = null; updateStageCursor(); }
  });
  window.addEventListener("resize", () => { if (!$("#maskModal").hidden && img) fit(); });
  $("#maskDone").onclick = finish;
}

async function finish() {
  const data = ctx.getImageData(0, 0, draw.width, draw.height);
  let any = false;
  for (let i = 3; i < data.data.length; i += 4) if (data.data[i] > 0) { any = true; break; }  // 每個像素都看：小筆刷點一下也算
  if (!any) return toast("還沒有塗任何區域", "err");
  keep.set(img.dataset.name, data);
  const out = document.createElement("canvas"); out.width = draw.width; out.height = draw.height;
  const c = out.getContext("2d");
  c.fillStyle = "#fff"; c.fillRect(0, 0, out.width, out.height);
  c.globalCompositeOperation = "destination-in"; c.drawImage(draw, 0, 0);
  c.globalCompositeOperation = "destination-over"; c.fillStyle = "#000"; c.fillRect(0, 0, out.width, out.height);
  const blob = await new Promise((r) => out.toBlob(r, "image/png"));
  try {
    const m = await uploadFile(new File([blob], "mask.png", { type: "image/png" }), "mask");
    closeModal("#maskModal");
    onDone && onDone(m);
  } catch (e) {
    toast("遮罩上傳失敗：" + e.message, "err");
  }
}

init();
