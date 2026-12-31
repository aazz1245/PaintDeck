// 繪匣內建 Colab L4 雲端算力控制台 & 本機 RTX 4070 ↔ 雲端 Colab L4 一鍵熱切換模組
import { $, api, toast } from "./util.js";
import { refreshGenNode } from "./nodes.js";

const URL_RE = /https:\/\/[a-zA-Z0-9-]+\.trycloudflare\.com/;
const TOKEN_RE = /pd_colab_[a-zA-Z0-9_-]{8,}|(?:-Token\s+['"]?|TOKEN\s*[:=]\s*['"]?)([^\s'"`]+)/i;

/** 純函式：從整行 pwsh 命令或 URL/TOKEN 文字中提取 trycloudflare 網址與 Token（供單元測試直接呼叫） */
export function parseColabInput(raw = "") {
  const s = String(raw || "");
  const mUrl = s.match(URL_RE);
  const mTok = s.match(TOKEN_RE);
  const url = mUrl ? mUrl[0].replace(/\/+$/, "") : "";
  const token = mTok ? (mTok[1] || mTok[0]) : "";
  return { url, token };
}

/** 純函式：整理 Colab 狀態給頂欄與彈窗顯示（供單元測試直接呼叫） */
export function formatColabSummary(d) {
  const online = !!d?.online;
  const route = online && d?.route === "colab" ? "colab" : "local";
  const c = d?.colab || {};
  const usedGb = ((c.vram_used_mb || 0) / 1024).toFixed(1);
  const totGb = ((c.vram_total_mb || 23034) / 1024).toFixed(1);
  const pct = c.vram_total_mb ? Math.min(100, Math.round((c.vram_used_mb / c.vram_total_mb) * 100)) : 0;
  const limMin = Number(c.idle_limit_minutes || 0);
  const remSec = limMin > 0 ? Math.max(0, limMin * 60 - Number(c.idle_seconds || 0)) : 0;
  const idleText = !online
    ? "0 扣點"
    : limMin > 0
      ? `剩餘 ${Math.floor(remSec / 60)}分${remSec % 60}秒`
      : "已關閉";
  const staging = Array.isArray(c.staging) ? c.staging : [];
  const stageErrors = c.stage_errors && typeof c.stage_errors === "object" ? c.stage_errors : {};
  const curJob = c.current_job && typeof c.current_job === "object" ? c.current_job : null;
  const jobSuffix = curJob?.started_at ? ` · 始於 ${curJob.started_at}` : "";
  return {
    online,
    route,
    chipState: online ? `L4 ${usedGb}/${totGb}G` : "已關機",
    vramText: online ? `${usedGb} / ${totGb} GB (${pct}%)` : "-- / -- GB",
    vramPct: online ? pct : 0,
    queueText: online ? `${c.gpu_util ?? 0}% · 執行 ${c.queue_running || 0} / 排隊 ${c.queue_pending || 0}${jobSuffix}` : "已關機",
    idleText,
    stagedUnets: Array.isArray(c.staged_unets) ? c.staged_unets : [],
    stagedLoras: Array.isArray(c.staged_loras) ? c.staged_loras : [],
    staging,
    stageErrors,
    currentJob: curJob,
    driveUnets: Array.isArray(c.drive_unets) ? c.drive_unets : [],
    driveLoras: Array.isArray(c.drive_loras) ? c.drive_loras : [],
  };
}

let lastStatus = null;
let pollTimer = null;

function setLog(txt) {
  const el = $("#colabLog");
  if (!el) return;
  el.textContent = txt || "";
  el.hidden = !txt;
}

function fillSelect(sel, items, placeholder) {
  if (!sel) return;
  const cur = sel.value;
  sel.replaceChildren();
  const opt0 = document.createElement("option");
  opt0.value = "";
  opt0.textContent = placeholder;
  sel.appendChild(opt0);
  for (const x of items) {
    const o = document.createElement("option");
    o.value = x;
    o.textContent = x;
    sel.appendChild(o);
  }
  if (cur && items.includes(cur)) sel.value = cur;
}

function renderTags(box, items, emptyText, cls = "") {
  if (!box) return;
  box.replaceChildren();
  if (!items.length) {
    const sp = document.createElement("span");
    sp.className = "muted sm";
    sp.textContent = emptyText;
    box.appendChild(sp);
    return;
  }
  for (const name of items) {
    const sp = document.createElement("span");
    sp.className = `colab-tag${cls ? " " + cls : ""}`;
    sp.textContent = name;
    box.appendChild(sp);
  }
}

function applyUi(d) {
  lastStatus = d;
  const s = formatColabSummary(d);

  // 1. 頂欄 Colab LED 與狀態字
  const colabBtn = $("#colabBtn");
  const colabState = $("#colabState");
  if (colabBtn) colabBtn.classList.toggle("on", s.online);
  if (colabState) colabState.textContent = s.chipState;

  // 2. 頂欄 [ 4070 | L4 ] 快速切換膠囊 + 彈窗內雙切換按鈕
  const isColab = s.route === "colab";
  for (const [locId, colId] of [["gpuRouteLocal", "gpuRouteColab"], ["colabRouteLocal", "colabRouteColab"]]) {
    const bLoc = $("#" + locId);
    const bCol = $("#" + colId);
    if (bLoc) {
      bLoc.classList.toggle("on", !isColab);
      bLoc.setAttribute("aria-pressed", String(!isColab));
    }
    if (bCol) {
      bCol.classList.toggle("on", isColab);
      bCol.classList.toggle("ready", s.online);
      bCol.setAttribute("aria-pressed", String(isColab));
    }
  }

  // 3. 彈窗內部狀態與按鈕
  const badge = $("#colabDlgStatus");
  if (badge) {
    badge.textContent = s.online
      ? (isColab ? "🟢 L4 在線 · 目前預設走雲端 L4" : "🟢 L4 在線 · 目前預設走本機 4070")
      : "⚪ 預設關機（0 扣點）· 使用本機 RTX 4070";
    badge.classList.toggle("on", s.online);
  }
  const mVram = $("#colabVram");
  const vBar = $("#colabVramBar");
  const mQueue = $("#colabQueue");
  const mIdle = $("#colabIdle");
  if (mVram) mVram.textContent = s.vramText;
  if (vBar) vBar.style.width = `${s.vramPct}%`;
  if (mQueue) mQueue.textContent = s.queueText;
  if (mIdle) mIdle.textContent = s.idleText;

  for (const id of ["colabOpenComfy", "colabFreeBtn", "colabShutdownBtn", "colabStageUnetBtn", "colabStageLoraBtn"]) {
    const el = $("#" + id);
    if (el) el.disabled = !s.online;
  }

  const stBox = $("#colabStaging");
  if (stBox) {
    if (s.online && s.staging.length) {
      const names = s.staging.map((k) => k.replace(/^(diffusion_models|loras)\//, ""));
      stBox.textContent = `⏳ 正在後台非同步熱裝（共 ${names.length} 項，拷完自動移入已熱裝）：${names.join("、")}`;
      stBox.hidden = false;
    } else {
      stBox.textContent = "";
      stBox.hidden = true;
    }
  }

  const stagingUnets = new Set(s.staging.filter((k) => k.startsWith("diffusion_models/")).map((k) => k.slice("diffusion_models/".length)));
  const stagingLoras = new Set(s.staging.filter((k) => k.startsWith("loras/")).map((k) => k.slice("loras/".length)));
  renderTags($("#colabStagedUnets"), s.stagedUnets, s.online ? "尚無熱裝底模" : "未連線");
  renderTags($("#colabStagedLoras"), s.stagedLoras, s.online ? "0 支（生圖時自動按需熱裝）" : "未連線", "lora");
  fillSelect($("#colabSelUnet"), s.driveUnets.filter((x) => !s.stagedUnets.includes(x) && !stagingUnets.has(x)), "選擇 Drive 底模提前預裝…");
  fillSelect($("#colabSelLora"), s.driveLoras.filter((x) => !s.stagedLoras.includes(x) && !stagingLoras.has(x)), "選擇 Drive LoRA 提前預裝…");
}

export async function refresh(silent = true) {
  try {
    const d = await api("/api/colab/status");
    applyUi(d);
    if (!silent) setLog(d.online ? "✅ 狀態已刷新：Colab L4 在線" : "⚪ 狀態已刷新：Colab L4 目前已關機");
    return d;
  } catch (e) {
    if (!silent) setLog("刷新失敗：" + e.message);
    return null;
  }
}

export function openDialog() {
  const dlg = $("#colabDlg");
  if (!dlg) return;
  dlg.hidden = false;
  refresh(true);
}

function closeDialog() {
  const dlg = $("#colabDlg");
  if (dlg) dlg.hidden = true;
}

async function switchRoute(target) {
  if (target === "colab" && !lastStatus?.online) {
    openDialog();
    toast("Colab L4 目前未連線，請先在控制台貼上連結連線後即可切換", "warn");
    return;
  }
  try {
    setLog(target === "colab" ? "正在切換至【☁️ 雲端 Colab L4】…" : "正在切換至【🖥️ 本機 RTX 4070】…");
    const r = await api("/api/colab/route", { method: "POST", json: { target } });
    toast(r.output || "算力切換完成", "ok");
    setLog("✅ " + (r.output || "算力切換完成"));
    await refresh(true);
    await refreshGenNode();
  } catch (e) {
    toast(e.message, "err");
    setLog("❌ 切換失敗：" + e.message);
  }
}

async function doConnect() {
  const input = $("#colabPaste");
  const raw = (input?.value || "").trim();
  if (!raw) {
    toast("請先貼上 Colab Cell 5 輸出的連線命令或 URL + TOKEN", "warn");
    return;
  }
  const parsed = parseColabInput(raw);
  if (!parsed.url || !parsed.token) {
    setLog("❌ 未辨識到完整的 trycloudflare.com 網址與 TOKEN，請直接複製 Cell 5 整行命令貼上。");
    return;
  }
  const btn = $("#colabConnectBtn");
  if (btn) btn.disabled = true;
  setLog("🔄 正在啟動透明代理橋並連線 Colab L4，請稍候…");
  try {
    const r = await api("/api/colab/connect", { method: "POST", json: { text: raw } });
    setLog(r.output || "✅ Colab L4 連線成功");
    toast("Colab L4 已連線並切換完成！", "ok");
    await refresh(true);
    await refreshGenNode();
  } catch (e) {
    setLog("❌ 連線失敗：" + e.message);
    toast("連線失敗：" + e.message, "err");
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function doFree() {
  const btn = $("#colabFreeBtn");
  if (btn) btn.disabled = true;
  setLog("🧹 正在釋放雲端 Colab L4 顯存…");
  try {
    const r = await api("/api/colab/free", { method: "POST", json: {} });
    setLog("✅ " + (r.output || "已釋放 Colab L4 顯存"));
    toast("已釋放雲端 Colab L4 顯存", "ok");
    await refresh(true);
  } catch (e) {
    setLog("❌ 釋放失敗：" + e.message);
    toast(e.message, "err");
  } finally {
    if (btn) btn.disabled = !lastStatus?.online;
  }
}

async function doStage(category, selId) {
  const sel = $("#" + selId);
  const val = sel?.value || "";
  if (!val) {
    toast("請先從下拉選單選擇要預裝的模型或 LoRA", "warn");
    return;
  }
  setLog(`⚡ 正在提交後台熱裝任務：${val}…`);
  try {
    const r = await api("/api/colab/stage", { method: "POST", json: { category, rel_path: val } });
    if (r.async) {
      if ((r.already_staged || []).length) {
        setLog(`✅ ${val} 已在 Colab SSD 中就緒`);
        toast(`${val} 已就緒`, "ok");
      } else {
        setLog(`⏳ 已加入 Colab 後台非同步熱裝佇列（不阻塞、不超時）：${val}，完成後自動移入已熱裝列表`);
        toast(`已開始後台熱裝 ${val}`, "ok");
      }
    } else {
      setLog("✅ 熱裝完成：" + JSON.stringify(r.results || r));
      toast(`已熱裝 ${val}`, "ok");
    }
    await refresh(true);
  } catch (e) {
    setLog("❌ 熱裝失敗：" + e.message);
    toast(e.message, "err");
  }
}

async function doShutdown() {
  if (!window.confirm("確定要立刻遠端釋放 Colab L4 並停止扣除計算單元嗎？（繪匣會自動切回本機 RTX 4070）")) return;
  const btn = $("#colabShutdownBtn");
  if (btn) btn.disabled = true;
  setLog("🛑 正在發送遠端關機指令並切回本機 RTX 4070…");
  try {
    const r = await api("/api/colab/shutdown", { method: "POST", json: {} });
    setLog(r.output || "✅ Colab L4 已遠端關機停扣並切回本機 4070");
    toast("Colab L4 已遠端關機停扣，已切回本機 4070", "ok");
    await refresh(true);
    await refreshGenNode();
  } catch (e) {
    setLog("❌ 關機失敗：" + e.message);
    toast(e.message, "err");
  }
}

async function openExternal(which, fallbackUrl) {
  try {
    await api("/api/colab/open", { method: "POST", json: { which } });
  } catch {
    window.open(fallbackUrl, "_blank", "noopener");
  }
}

export function init() {
  if (!$("#colabBtn") && !$("#colabDlg")) return;

  $("#colabBtn")?.addEventListener("click", openDialog);
  $("#gpuRouteLocal")?.addEventListener("click", () => switchRoute("local"));
  $("#gpuRouteColab")?.addEventListener("click", () => switchRoute("colab"));
  $("#colabRouteLocal")?.addEventListener("click", () => switchRoute("local"));
  $("#colabRouteColab")?.addEventListener("click", () => switchRoute("colab"));

  $("#colabOpenNotebook")?.addEventListener("click", () =>
    openExternal("colab", lastStatus?.notebook_url || "https://colab.research.google.com/drive/1jSovAAYHPV0sYqs8-StxbOjV5J-CuzQW")
  );
  $("#colabOpenComfy")?.addEventListener("click", () =>
    openExternal("comfy", lastStatus?.comfy_ui_url || "http://127.0.0.1:18188")
  );
  $("#colabConnectBtn")?.addEventListener("click", doConnect);
  $("#colabRefreshBtn")?.addEventListener("click", () => refresh(false));
  $("#colabFreeBtn")?.addEventListener("click", doFree);
  $("#colabShutdownBtn")?.addEventListener("click", doShutdown);
  $("#colabStageUnetBtn")?.addEventListener("click", () => doStage("diffusion_models", "colabSelUnet"));
  $("#colabStageLoraBtn")?.addEventListener("click", () => doStage("loras", "colabSelLora"));

  // 點遮罩或關閉鈕關閉彈窗
  const dlg = $("#colabDlg");
  dlg?.addEventListener("click", (e) => {
    if (e.target === dlg || e.target.closest("[data-close]")) closeDialog();
  });

  refresh(true);
  if (pollTimer) clearInterval(pollTimer);
  pollTimer = setInterval(() => {
    // 視窗前景時才輪詢：彈窗開啟每 4 秒，平時每 12 秒
    if (document.hidden) return;
    if (!dlg?.hidden) refresh(true);
  }, 4000);
  setInterval(() => {
    if (!document.hidden && dlg?.hidden) refresh(true);
  }, 12000);
}
