#!/usr/bin/env python3
"""
本机零代码可视化控制台（监听 http://127.0.0.1:18189）。
功能：
- 一键打开 Colab L4 笔记本页；
- 智能粘贴 Colab Cell 5 输出（整行命令或 URL+TOKEN 自动提取）一键连接；
- 一键直达 ComfyUI 原生可视化画布 (http://127.0.0.1:18188) 与 繪匣 PaintDeck (http://127.0.0.1:8190)；
- 实时展示 L4 显存、队列、20 分钟闲置关机倒计时、已热装/Drive 模型与 LoRA，支持点选按需预装；
- 一键释放 L4 显存、一键远程关机停扣（释放 L4 运行时并自动切回本机模式）。
"""
import argparse
import asyncio
import json
import re
import subprocess
from pathlib import Path
import aiohttp
from aiohttp import web

HERE = Path(__file__).resolve().parent
CONNECT_PS1 = HERE / "connect-colab-node.ps1"
BRIDGE_URL = "http://127.0.0.1:18188"
PAINTDECK_URL = "http://127.0.0.1:8190"
COLAB_NOTEBOOK_URL = "https://colab.research.google.com/drive/1jSovAAYHPV0sYqs8-StxbOjV5J-CuzQW"

URL_RE = re.compile(r"https://[a-zA-Z0-9-]+\.trycloudflare\.com")
TOKEN_RE = re.compile(r"pd_colab_[a-zA-Z0-9_-]{8,}|(?:-Token\s+['\"]?|TOKEN\s*[:=]\s*['\"]?)([^\s'\"`]+)")

HTML_PAGE = r"""<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Colab L4 云生图可视化控制台</title>
<style>
  :root {
    --bg: #f3f7fc;
    --card: #ffffff;
    --ink: #12263f;
    --muted: #5a708a;
    --accent: #1289f5;
    --accent-dark: #0b6ec7;
    --ok: #12a150;
    --warn: #d97706;
    --danger: #dc2626;
    --border: #d9e6f5;
    --soft: #ebf4ff;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0; padding: 24px;
    font-family: "Segoe UI", "Microsoft YaHei", system-ui, sans-serif;
    background: linear-gradient(145deg, #eef5ff 0%, #f8fbff 100%);
    color: var(--ink);
    min-height: 100vh;
  }
  .wrap { max-width: 960px; margin: 0 auto; }
  .header {
    display: flex; align-items: center; justify-content: space-between;
    gap: 16px; margin-bottom: 18px; flex-wrap: wrap;
  }
  .title { font-size: 22px; font-weight: 800; letter-spacing: .3px; display: flex; align-items: center; gap: 10px; }
  .badge {
    display: inline-flex; align-items: center; gap: 7px;
    padding: 6px 14px; border-radius: 999px; font-size: 13px; font-weight: 700;
    background: #e5edf6; color: var(--muted);
  }
  .badge.online { background: #dcfce7; color: #166534; }
  .dot { width: 9px; height: 9px; border-radius: 50%; background: currentColor; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 16px; }
  .card {
    background: var(--card); border: 1px solid var(--border); border-radius: 14px;
    padding: 18px 20px; box-shadow: 0 4px 16px rgba(18, 38, 63, .05);
  }
  .card.full { grid-column: 1 / -1; }
  .card h2 {
    margin: 0 0 12px; font-size: 15px; font-weight: 800; color: var(--ink);
    display: flex; align-items: center; justify-content: space-between;
  }
  .muted { color: var(--muted); font-size: 13px; line-height: 1.55; }
  textarea, select, input[type=text] {
    width: 100%; border: 1px solid var(--border); border-radius: 10px;
    padding: 10px 12px; font-size: 13px; font-family: Consolas, monospace;
    background: #fbfdff; color: var(--ink); outline: none;
  }
  textarea:focus, select:focus, input[type=text]:focus { border-color: var(--accent); box-shadow: 0 0 0 3px rgba(18,137,245,.12); }
  .row { display: flex; gap: 10px; flex-wrap: wrap; align-items: center; margin-top: 12px; }
  .btn {
    display: inline-flex; align-items: center; justify-content: center; gap: 6px;
    padding: 10px 16px; border-radius: 10px; border: 1px solid transparent;
    font-size: 14px; font-weight: 700; cursor: pointer; text-decoration: none;
    transition: all .15s ease;
  }
  .btn:disabled { opacity: .45; cursor: not-allowed; pointer-events: none; }
  .btn-primary { background: var(--accent); color: #fff; }
  .btn-primary:hover { background: var(--accent-dark); }
  .btn-ok { background: var(--ok); color: #fff; }
  .btn-ok:hover { filter: brightness(.92); }
  .btn-soft { background: var(--soft); color: var(--accent-dark); border-color: #c5defa; }
  .btn-soft:hover { background: #dcecff; }
  .btn-warn { background: #fff7ed; color: var(--warn); border-color: #fed7aa; }
  .btn-warn:hover { background: #ffedd5; }
  .btn-danger { background: #fff; color: var(--danger); border: 1.5px solid var(--danger); }
  .btn-danger:hover { background: #fef2f2; }
  .btn-lg { padding: 14px 20px; font-size: 15px; flex: 1; min-width: 220px; }
  .metrics { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 10px; margin-bottom: 12px; }
  .metric { background: #f7faff; border: 1px solid var(--border); border-radius: 10px; padding: 10px 12px; }
  .metric .k { font-size: 12px; color: var(--muted); }
  .metric .v { font-size: 16px; font-weight: 800; margin-top: 3px; }
  .bar { height: 8px; background: #e2ecf7; border-radius: 99px; overflow: hidden; margin-top: 6px; }
  .bar > i { display: block; height: 100%; background: linear-gradient(90deg, #1289f5, #38bdf8); width: 0%; transition: width .3s; }
  .tags { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; max-height: 120px; overflow-y: auto; }
  .tag { background: #eef6ff; border: 1px solid #cce3ff; color: #164e87; padding: 3px 9px; border-radius: 999px; font-size: 12px; }
  .tag.lora { background: #f0fdf4; border-color: #bbf7d0; color: #166534; }
  .log {
    margin-top: 10px; padding: 10px 12px; border-radius: 10px;
    background: #0f172a; color: #e2e8f0; font-family: Consolas, monospace;
    font-size: 12px; white-space: pre-wrap; max-height: 140px; overflow-y: auto; display: none;
  }
  .log.show { display: block; }
  .split { display: grid; grid-template-columns: 1fr auto; gap: 8px; margin-top: 8px; }
  .seg {
    display: inline-flex; background: #e6eff9; padding: 4px; border-radius: 12px; gap: 4px;
    border: 1px solid var(--border);
  }
  .seg button {
    border: none; background: transparent; color: var(--muted); font-weight: 800;
    font-size: 14px; padding: 10px 18px; border-radius: 9px; cursor: pointer;
    transition: all .15s ease; display: inline-flex; align-items: center; gap: 6px;
  }
  .seg button.active-local { background: #1e293b; color: #fff; box-shadow: 0 2px 8px rgba(30,41,59,.25); }
  .seg button.active-colab { background: var(--accent); color: #fff; box-shadow: 0 2px 8px rgba(18,137,245,.28); }
  .seg button:disabled { opacity: .45; cursor: not-allowed; }
</style>
</head>
<body>
<div class="wrap">
  <div class="header">
    <div class="title">⚡ Colab L4 云生图可视化控制台</div>
    <div id="statusBadge" class="badge"><span class="dot"></span><span id="statusText">检测中...</span></div>
  </div>

  <div class="grid">
    <!-- 1. 开机与连接 -->
    <div class="card full">
      <h2>
        <span>1. 开机与一键接入（零敲代码）</span>
        <a class="btn btn-soft" href="COLAB_NOTEBOOK_URL_PLACEHOLDER" target="_blank">🚀 打开 Colab L4 笔记本</a>
      </h2>
      <div class="muted">
        在 Colab 打开笔记本 → Cell 4 选好预设（默认 <b>m+k: MossTard + Krea2 Turbo</b>）→ 按 <b>Ctrl + F9</b> → 复制 Cell 5 输出的整行命令或 URL/Token 粘贴到下方：
      </div>
      <div style="margin-top:10px;">
        <textarea id="pasteBox" rows="2" placeholder='直接粘贴整行 pwsh ... -Url "https://xxx.trycloudflare.com" -Token "pd_colab_xxx"，或分别粘贴 URL 与 TOKEN'></textarea>
      </div>
      <div class="row">
        <button id="btnConnect" class="btn btn-primary" onclick="doConnect()">🔌 一键连接 Colab L4</button>
        <button class="btn btn-soft" onclick="refreshStatus(true)">🔄 刷新状态</button>
        <span id="pdHint" class="muted" style="margin-left:auto;">PaintDeck 检测中...</span>
      </div>
      <div id="actionLog" class="log"></div>
    </div>

    <!-- 2. 可视化工作台直达 & 本机 4070 / 云端 L4 一键热切换 -->
    <div class="card full">
      <h2>
        <span>2. 繪匣算力切换（本机 RTX 4070 ↔ 云端 Colab L4）</span>
        <span id="routeBadge" class="badge">当前：本机 RTX 4070</span>
      </h2>
      <div class="row" style="margin-top:0; justify-content:space-between;">
        <div class="seg">
          <button id="btnRouteLocal" onclick="doRoute('local')">🖥️ 使用本机 RTX 4070</button>
          <button id="btnRouteColab" disabled onclick="doRoute('colab')">☁️ 使用云端 Colab L4</button>
        </div>
        <span class="muted">不关机秒切换繪匣与全部 Skill 的默认算力；同时在繪匣生成页「送到」下拉也可单张临时指定。</span>
      </div>
      <div class="row" style="margin-top:14px;">
        <a id="btnComfy" class="btn btn-ok btn-lg" href="http://127.0.0.1:18188" target="_blank" style="opacity:.45;pointer-events:none;">
          🎨 打开 ComfyUI 原生可视化画布（预置 4 套工作流）
        </a>
        <a id="btnPaintDeck" class="btn btn-primary btn-lg" href="http://127.0.0.1:8190" target="_blank">
          🖥️ 打开 繪匣 PaintDeck（BA 界面 & 内置 Skill）
        </a>
      </div>
      <div class="muted" style="margin-top:10px;">
        提示：打开 <b>ComfyUI 原生画布</b> 后，点左侧「工作流」图标即可直接载入 4 套预置工作流（MOSS 画师版 / Krea2 Turbo / Krea2 Hybrid / m+k 双模型二采）；所有 Drive 底模与 LoRA 下拉即选、点运行自动按需热装，成图自动存入你的 5 TB Google Drive。
      </div>
    </div>

    <!-- 3. 实时 L4 监控与开关机控制 -->
    <div class="card full">
      <h2>
        <span>3. L4 实时显存与省点控制</span>
        <div class="row" style="margin:0;">
          <button id="btnFree" class="btn btn-warn" disabled onclick="doFree()">🧹 释放 L4 显存</button>
          <button id="btnShutdown" class="btn btn-danger" disabled onclick="doShutdown()">🛑 一键远程关机停扣</button>
        </div>
      </h2>
      <div class="metrics">
        <div class="metric">
          <div class="k">显卡与显存</div>
          <div class="v" id="mVram">-- / -- GB</div>
          <div class="bar"><i id="vramBar"></i></div>
        </div>
        <div class="metric">
          <div class="k">GPU 利用率 / 队列</div>
          <div class="v" id="mQueue">--% · 队列 0</div>
        </div>
        <div class="metric">
          <div class="k">闲置自动关机倒计时</div>
          <div class="v" id="mIdle">--</div>
        </div>
      </div>

      <div class="grid" style="margin-top:10px;">
        <div>
          <div class="k muted"><b>已热装到本地 SSD 的底模</b>（未列出的在生图时自动热装）</div>
          <div id="stagedUnets" class="tags"><span class="muted">未连接</span></div>
          <div class="split">
            <select id="selUnet"><option value="">选择 Drive 底模提前预装...</option></select>
            <button id="btnStageUnet" class="btn btn-soft" disabled onclick="doStage('diffusion_models','selUnet')">⚡ 预装底模</button>
          </div>
        </div>
        <div>
          <div class="k muted"><b>已热装到本地 SSD 的 LoRA</b>（开机 0 拷贝，生图自动按需秒装）</div>
          <div id="stagedLoras" class="tags"><span class="muted">未连接</span></div>
          <div class="split">
            <select id="selLora"><option value="">选择 Drive LoRA 提前预装...</option></select>
            <button id="btnStageLora" class="btn btn-soft" disabled onclick="doStage('loras','selLora')">⚡ 预装 LoRA</button>
          </div>
        </div>
      </div>
    </div>
  </div>
</div>

<script>
const $ = id => document.getElementById(id);
function showLog(txt) {
  const el = $('actionLog');
  el.textContent = txt;
  el.classList.add('show');
}
async function api(path, opts) {
  const r = await fetch(path, opts);
  return await r.json();
}
function fillSelect(selId, items, placeholder) {
  const sel = $(selId);
  const cur = sel.value;
  sel.innerHTML = `<option value="">${placeholder}</option>` +
    (items || []).map(x => `<option value="${x.replace(/"/g,'&quot;')}">${x}</option>`).join('');
  if (cur && (items || []).includes(cur)) sel.value = cur;
}
async function refreshStatus(manual=false) {
  try {
    const d = await api('/api/status');
    const online = !!d.online;
    const badge = $('statusBadge');
    badge.className = 'badge' + (online ? ' online' : '');
    $('statusText').textContent = online
      ? `L4 在线 (${d.colab.gpu_name || 'NVIDIA L4'})`
      : '默认关机（0 扣点）';
    $('pdHint').textContent = d.paintdeck_online
      ? (d.paintdeck_bound ? '🟢 PaintDeck 在线（MOSS/Krea2 → 云端 Colab L4）' : '🟢 PaintDeck 在线（默认 → 本机 RTX 4070）')
      : '⚪ 本机 PaintDeck 未启动';

    const usingColab = online && d.paintdeck_bound;
    $('btnRouteLocal').className = usingColab ? '' : 'active-local';
    $('btnRouteColab').className = usingColab ? 'active-colab' : '';
    $('btnRouteColab').disabled = !online || !d.paintdeck_online;
    $('btnRouteLocal').disabled = !d.paintdeck_online;
    const rb = $('routeBadge');
    rb.className = 'badge' + (usingColab ? ' online' : '');
    rb.textContent = usingColab ? '当前默认：☁️ 云端 Colab L4' : '当前默认：🖥️ 本机 RTX 4070';

    const btnC = $('btnComfy');
    btnC.style.opacity = online ? '1' : '.45';
    btnC.style.pointerEvents = online ? 'auto' : 'none';
    $('btnFree').disabled = !online;
    $('btnShutdown').disabled = !online;
    $('btnStageUnet').disabled = !online;
    $('btnStageLora').disabled = !online;

    if (online && d.colab) {
      const c = d.colab;
      const usedG = ((c.vram_used_mb || 0) / 1024).toFixed(1);
      const totG = ((c.vram_total_mb || 23034) / 1024).toFixed(1);
      const pct = c.vram_total_mb ? Math.min(100, Math.round(c.vram_used_mb / c.vram_total_mb * 100)) : 0;
      $('mVram').textContent = `${usedG} / ${totG} GB (${pct}%)`;
      $('vramBar').style.width = pct + '%';
      $('mQueue').textContent = `${c.gpu_util ?? 0}% · 运行 ${c.queue_running||0} / 排队 ${c.queue_pending||0}`;
      const lim = (c.idle_limit_minutes || 20) * 60;
      const rem = Math.max(0, lim - (c.idle_seconds || 0));
      $('mIdle').textContent = c.idle_limit_minutes > 0
        ? `剩余 ${Math.floor(rem/60)}分${rem%60}秒`
        : '已关闭';

      const su = c.staged_unets || [];
      $('stagedUnets').innerHTML = su.length
        ? su.map(x => `<span class="tag">${x}</span>`).join('')
        : '<span class="muted">暂无</span>';
      const sl = c.staged_loras || [];
      $('stagedLoras').innerHTML = sl.length
        ? sl.map(x => `<span class="tag lora">${x}</span>`).join('')
        : '<span class="muted">0 支（生图提交时自动按需热装）</span>';

      fillSelect('selUnet', (c.drive_unets || []).filter(x => !su.includes(x)), '选择 Drive 底模提前预装...');
      fillSelect('selLora', (c.drive_loras || []).filter(x => !sl.includes(x)), '选择 Drive LoRA 提前预装...');
    } else {
      $('mVram').textContent = '-- / -- GB';
      $('vramBar').style.width = '0%';
      $('mQueue').textContent = '已关机';
      $('mIdle').textContent = '0 扣点';
      $('stagedUnets').innerHTML = '<span class="muted">未连接</span>';
      $('stagedLoras').innerHTML = '<span class="muted">未连接</span>';
    }
    if (manual) showLog('状态已刷新：' + (online ? 'Colab L4 在线' : 'Colab L4 未连接/已关机'));
  } catch (e) {
    if (manual) showLog('刷新失败: ' + e);
  }
}
async function doConnect() {
  const raw = $('pasteBox').value.trim();
  if (!raw) { showLog('请先粘贴 Colab Cell 5 输出的连接命令或 URL + TOKEN'); return; }
  $('btnConnect').disabled = true;
  showLog('正在启动本地代理桥并连接 Colab L4，请稍候...');
  try {
    const res = await api('/api/connect', {
      method: 'POST', headers: {'Content-Type':'application/json'},
      body: JSON.stringify({ text: raw })
    });
    showLog(res.output || res.error || JSON.stringify(res));
    await refreshStatus();
  } finally {
    $('btnConnect').disabled = false;
  }
}
async function doFree() {
  showLog('正在释放 Colab L4 显存...');
  const res = await api('/api/free', { method: 'POST' });
  showLog(res.ok ? '✅ 已释放 Colab L4 显存！' : ('❌ 释放失败: ' + res.error));
  await refreshStatus();
}
async function doStage(cat, selId) {
  const val = $(selId).value;
  if (!val) { showLog('请先从下拉框选择一个要预装的模型或 LoRA'); return; }
  showLog(`正在将 ${val} 从 5TB Google Drive 热装到 Colab 本地 SSD...`);
  const res = await api('/api/stage', {
    method: 'POST', headers: {'Content-Type':'application/json'},
    body: JSON.stringify({ category: cat, rel_path: val })
  });
  showLog(res.ok ? ('✅ 热装完成：' + JSON.stringify(res.results)) : ('❌ 热装失败：' + res.error));
  await refreshStatus();
}
async function doRoute(target) {
  showLog(target === 'colab' ? '正在将繪匣 MOSS/Krea2 算力切换至【☁️ 云端 Colab L4】...' : '正在将繪匣算力切换至【🖥️ 本机 RTX 4070】...');
  const res = await api('/api/route', {
    method: 'POST', headers: {'Content-Type':'application/json'},
    body: JSON.stringify({ target })
  });
  showLog(res.output || res.error || JSON.stringify(res));
  await refreshStatus();
}
async function doShutdown() {
  if (!confirm('确认立即远程释放 Colab L4 运行时并停止扣算力点？')) return;
  $('btnShutdown').disabled = true;
  showLog('正在发送远程关机指令并切回本机模式...');
  const res = await api('/api/shutdown', { method: 'POST' });
  showLog(res.output || res.error || JSON.stringify(res));
  await refreshStatus();
}
refreshStatus();
setInterval(() => refreshStatus(false), 4000);
</script>
</body>
</html>
""".replace("COLAB_NOTEBOOK_URL_PLACEHOLDER", COLAB_NOTEBOOK_URL)


def parse_url_token(text: str) -> tuple[str | None, str | None]:
    m_url = URL_RE.search(text)
    url = m_url.group(0) if m_url else None
    token = None
    m_tok = TOKEN_RE.search(text)
    if m_tok:
        token = m_tok.group(1) if m_tok.group(1) else m_tok.group(0)
    return url, token


async def run_ps1(args: list[str]) -> tuple[int, str]:
    cmd = ["pwsh", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", str(CONNECT_PS1)] + args
    proc = await asyncio.create_subprocess_exec(
        *cmd, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.STDOUT
    )
    out, _ = await proc.communicate()
    return proc.returncode, out.decode("utf-8", errors="replace").strip()


async def handle_index(_request: web.Request):
    return web.Response(text=HTML_PAGE, content_type="text/html", charset="utf-8")


async def handle_status(request: web.Request):
    session: aiohttp.ClientSession = request.app["client"]
    online = False
    colab = None
    try:
        async with session.get(f"{BRIDGE_URL}/_colab/status", timeout=aiohttp.ClientTimeout(total=4)) as r:
            if r.status == 200:
                colab = await r.json()
                online = bool(colab.get("ok"))
    except Exception:
        pass

    pd_online, pd_bound = False, False
    try:
        async with session.get(f"{PAINTDECK_URL}/api/nodes", timeout=aiohttp.ClientTimeout(total=2)) as r:
            if r.status == 200:
                pd_online = True
                data = await r.json()
                bind = data.get("bind") or {}
                pd_bound = bool(bind.get("moss") or bind.get("krea2"))
    except Exception:
        pass

    return web.json_response({
        "online": online,
        "colab": colab,
        "paintdeck_online": pd_online,
        "paintdeck_bound": pd_bound,
    })


async def handle_connect(request: web.Request):
    body = await request.json()
    text = (body.get("text") or "").strip()
    url, token = parse_url_token(text)
    if not url or not token:
        return web.json_response({
            "ok": False,
            "error": f"未能从粘贴内容中识别出完整的 trycloudflare URL 和 TOKEN（url={url}, token={'已找到' if token else '缺失'}）"
        }, status=400)
    rc, out = await run_ps1(["-Url", url, "-Token", token])
    return web.json_response({"ok": rc == 0, "url": url, "output": out})


async def handle_route(request: web.Request):
    body = await request.json()
    target = (body.get("target") or "").strip().lower()
    if target not in ("local", "colab"):
        return web.json_response({"ok": False, "error": "target 只能是 local 或 colab"}, status=400)
    rc, out = await run_ps1(["-Route", target])
    return web.json_response({"ok": rc == 0, "target": target, "output": out})


async def handle_shutdown(_request: web.Request):
    rc, out = await run_ps1(["-Shutdown"])
    return web.json_response({"ok": rc == 0, "output": out})


async def handle_free(request: web.Request):
    session: aiohttp.ClientSession = request.app["client"]
    try:
        async with session.post(
            f"{BRIDGE_URL}/free",
            json={"unload_models": True, "free_memory": True},
            timeout=aiohttp.ClientTimeout(total=15),
        ) as r:
            return web.json_response({"ok": r.status < 400, "status": r.status})
    except Exception as e:
        return web.json_response({"ok": False, "error": str(e)}, status=502)


async def handle_stage(request: web.Request):
    body = await request.json()
    cat = body.get("category")
    rel = body.get("rel_path")
    if cat not in ("diffusion_models", "loras") or not rel:
        return web.json_response({"ok": False, "error": "参数无效"}, status=400)
    session: aiohttp.ClientSession = request.app["client"]
    try:
        async with session.post(
            f"{BRIDGE_URL}/_colab/stage",
            json={cat: [rel]},
            timeout=aiohttp.ClientTimeout(total=300),
        ) as r:
            data = await r.json()
            return web.json_response(data, status=r.status)
    except Exception as e:
        return web.json_response({"ok": False, "error": str(e)}, status=502)


async def main_async(port: int):
    app = web.Application()
    app["client"] = aiohttp.ClientSession()
    app.router.add_get("/", handle_index)
    app.router.add_get("/api/status", handle_status)
    app.router.add_post("/api/connect", handle_connect)
    app.router.add_post("/api/route", handle_route)
    app.router.add_post("/api/shutdown", handle_shutdown)
    app.router.add_post("/api/free", handle_free)
    app.router.add_post("/api/stage", handle_stage)
    runner = web.AppRunner(app)
    await runner.setup()
    site = web.TCPSite(runner, "127.0.0.1", port)
    await site.start()
    print(f"Colab L4 Dashboard running at http://127.0.0.1:{port}", flush=True)
    try:
        while True:
            await asyncio.sleep(3600)
    finally:
        await app["client"].close()
        await runner.cleanup()


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--port", type=int, default=18189)
    args = p.parse_args()
    asyncio.run(main_async(args.port))


if __name__ == "__main__":
    main()
