// 生成頁獨立工具模式：反推（WD Tagger + 本地視覺模型段落）與去背模型狀態
import { $, el, api, toast, debounce, copyText, store } from "./util.js";

const RATING = { general: "safe", sensitive: "sensitive", questionable: "nsfw", explicit: "explicit" };

let hooks = {
  getInit: () => null,
  getFamily: () => "anima",
  getTriggers: () => [],
  apply: () => {},
  applyAndGo: () => {},
};

let res = null;
let off = new Set();
let capBusy = null;
let lastKey = "";
let bgModelInfo = null;

const F = (id) => $("#" + id);

function useProse() {
  const fmt = F("tgpFmt")?.value || "auto";
  if (fmt === "prose") return true;
  if (fmt === "tags") return false;
  const fam = hooks.getFamily?.() || "anima";
  return fam === "qwen21" || fam === "moss";
}

function syncFormatLabels() {
  const prose = useProse();
  const lbl = F("tgpCapUseLabel");
  if (lbl) lbl.textContent = prose ? "僅用段落" : "接在標籤後";
}

function resetOff() {
  const clean = !!F("tgpClean")?.checked;
  off = new Set(clean ? Object.keys(res?.notes || {}) : []);
}

function tagsInOrder() {
  if (!res) return [];
  const prob = Object.fromEntries([...(res.character || []), ...(res.general || [])]);
  const order = F("tgpClean")?.checked && res.order ? res.order : Object.keys(prob);
  return order.map((t) => [t, prob[t]]);
}

function activeCaption() {
  const ta = F("tgpCap");
  const c = ta?.value?.trim() || "";
  return c && F("tgpCapUse")?.checked && !ta.hidden && !F("tgpCapUseRow")?.hidden ? c : "";
}

export function buildText() {
  const cap = activeCaption();
  if (useProse() && cap) return cap;
  const tags = tagsInOrder().map(([t]) => t).filter((t) => !off.has(t));
  const trig = F("tgpClean")?.checked ? (hooks.getTriggers?.() || []).filter((w) => !tags.includes(w)) : [];
  const head = res ? ["masterpiece, best quality", RATING[res.rating] || "safe", ...trig, ...tags].join(", ") : "";
  return head && cap ? `${head}. ${cap}` : head || cap;
}

function buildTagsOnly() {
  return tagsInOrder().map(([t]) => t).filter((t) => !off.has(t)).join(", ");
}

function render() {
  const box = F("tgpResult");
  const badge = F("tgpRating");
  if (!box) return;
  box.innerHTML = "";
  if (!res) {
    if (badge) { badge.hidden = true; badge.textContent = ""; }
    return;
  }
  const ratingText = RATING[res.rating] || res.rating || "";
  if (badge) {
    badge.hidden = !ratingText;
    badge.textContent = ratingText;
  }
  const clean = !!F("tgpClean")?.checked;
  const zhOn = !!F("tgpZh")?.checked;
  const notes = res.notes || {};
  for (const [t, p] of tagsInOrder()) {
    const why = clean ? notes[t] : null;
    const zh = zhOn ? res.zh?.[t] : null;
    const c = el(
      "span",
      {
        class: "chip" + (off.has(t) ? " off" : "") + (why ? " auto" : ""),
        title: why || "",
        onclick: () => {
          off.has(t) ? off.delete(t) : off.add(t);
          render();
        },
      },
      t,
      zh ? el("span", { class: "zh" }, zh) : null,
      el("small", {}, Math.round((p || 0) * 100) + "%"),
    );
    box.append(c);
  }
}

function setCapStatus(msg, kind = "") {
  const s = F("tgpCapStatus");
  if (!s) return;
  s.textContent = msg || "";
  s.className = "pe-status" + (kind ? " " + kind : "");
}

export function cancelCaption() {
  if (!capBusy) return;
  fetch("/api/pe/cancel", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ rid: capBusy.rid }),
  }).catch(() => {});
  capBusy.ctrl.abort();
}

export async function runTagger(force = false) {
  const init = hooks.getInit?.();
  const box = F("tgpResult");
  if (!init?.name) {
    res = null;
    off = new Set();
    lastKey = "";
    render();
    return;
  }
  const thr = +(F("tgpThr")?.value || 0.35);
  const styleLora = (hooks.getTriggers?.() || []).length > 0;
  const key = `${init.name}|${thr}|${styleLora ? 1 : 0}`;
  if (!force && key === lastKey && res) return;
  lastKey = key;
  if (box) box.textContent = "…";
  try {
    res = await api("/api/tagger", { json: { name: init.name, general: thr, style_lora: styleLora } });
    resetOff();
    render();
  } catch (e) {
    res = null;
    lastKey = "";
    if (box) box.textContent = e.message;
  }
}

async function runCaption() {
  if (capBusy) return;
  const init = hooks.getInit?.();
  if (!init?.name) return toast("請先放入一張圖片", "err");
  const ta = F("tgpCap");
  const ctrl = new AbortController();
  const rid = Math.random().toString(36).slice(2);
  capBusy = { ctrl, rid };
  if (F("tgpCapGo")) F("tgpCapGo").hidden = true;
  if (F("tgpCapCancel")) F("tgpCapCancel").hidden = false;
  if (ta) { ta.hidden = false; ta.readOnly = true; ta.value = ""; }
  if (F("tgpCapUseRow")) F("tgpCapUseRow").hidden = true;
  if (F("tgpCapZhText")) { F("tgpCapZhText").hidden = true; F("tgpCapZhText").textContent = ""; }
  setCapStatus("…", "run");
  const t0 = performance.now();
  let result = null;
  let failed = null;
  try {
    const r = await fetch("/api/pe/rewrite", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: ctrl.signal,
      body: JSON.stringify({
        task: useProse() ? "caption_qwen" : "caption",
        images: [init.name],
        temperature: 0.6,
        seed: 1,
        think: false,
        zh: !!F("tgpCapZh")?.checked,
        tags: tagsInOrder().map(([t]) => t).filter((t) => !off.has(t)),
        rid,
      }),
    });
    if (!r.ok || !r.body) throw new Error(`HTTP ${r.status}`);
    const rd = r.body.getReader();
    const dec = new TextDecoder();
    let buf = "";
    for (;;) {
      const { value, done } = await rd.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let k;
      while ((k = buf.indexOf("\n\n")) >= 0) {
        const block = buf.slice(0, k);
        buf = buf.slice(k + 2);
        const ev = /^event: (.*)$/m.exec(block)?.[1];
        const data = JSON.parse(/^data: (.*)$/m.exec(block)?.[1] || "{}");
        if (ev === "status") setCapStatus(data.msg || "…", "run");
        else if (ev === "content" && ta) { ta.value += data.text; ta.scrollTop = ta.scrollHeight; }
        else if (ev === "reset" && ta) ta.value = "";
        else if (ev === "result") result = data;
        else if (ev === "error") failed = data.message;
        else if (ev === "cancelled") failed = "已取消";
      }
    }
  } catch (e) {
    failed = e.name === "AbortError" ? "已取消" : e.message;
  } finally {
    capBusy = null;
    if (F("tgpCapGo")) F("tgpCapGo").hidden = false;
    if (F("tgpCapCancel")) F("tgpCapCancel").hidden = true;
    if (ta) ta.readOnly = false;
  }
  if (!result || result.fallback) {
    setCapStatus(failed || result?.note || "失敗", failed === "已取消" ? "" : "err");
    return;
  }
  if (ta) ta.value = result.prompt || "";
  if (F("tgpCapUseRow")) F("tgpCapUseRow").hidden = false;
  if (F("tgpCapZhText")) {
    F("tgpCapZhText").textContent = result.zh || "";
    F("tgpCapZhText").hidden = !result.zh;
  }
  const secs = ((performance.now() - t0) / 1000).toFixed(1);
  setCapStatus(result.cached ? "快取" : `${secs}s`, "ok");
}

export async function refreshRembgStatus(force = false) {
  const nameEl = F("rembgModelName");
  const stEl = F("rembgModelState");
  if (!nameEl || !stEl) return bgModelInfo;
  if (!bgModelInfo || force) {
    try {
      bgModelInfo = await api("/api/play/models");
    } catch {
      bgModelInfo = null;
    }
  }
  const m = bgModelInfo;
  nameEl.textContent = m?.bg_name || "birefnet.safetensors";
  stEl.textContent = m?.bg ? "就緒" : "未安裝";
  stEl.className = "tgp-state " + (m?.bg ? "ok" : "err");
  return m;
}

export function onInitChanged(active) {
  if (capBusy) cancelCaption();
  res = null;
  off = new Set();
  lastKey = "";
  if (F("tgpCap")) { F("tgpCap").value = ""; F("tgpCap").hidden = true; }
  if (F("tgpCapUseRow")) F("tgpCapUseRow").hidden = true;
  if (F("tgpCapZhText")) { F("tgpCapZhText").textContent = ""; F("tgpCapZhText").hidden = true; }
  setCapStatus("");
  render();
  if (active && hooks.getInit?.()?.name) runTagger(true);
}

export function onTaggerActive() {
  syncFormatLabels();
  if (hooks.getInit?.()?.name) runTagger(false);
}

export function init(opts) {
  hooks = { ...hooks, ...opts };
  if (F("tgpClean")) F("tgpClean").checked = store.get("tg_clean", true);
  if (F("tgpZh")) F("tgpZh").checked = store.get("tg_zh", true);
  if (F("tgpCapZh")) F("tgpCapZh").checked = store.get("tg_cap_zh", true);
  if (F("tgpFmt")) F("tgpFmt").value = store.get("tgp_fmt", "auto");
  if (F("tgpThr")) {
    const v = store.get("tgp_thr", 0.35);
    F("tgpThr").value = String(v);
    if (F("tgpThrOut")) F("tgpThrOut").textContent = String(v);
  }
  syncFormatLabels();

  const debRun = debounce(() => runTagger(false), 350);
  if (F("tgpThr")) {
    F("tgpThr").oninput = () => {
      if (F("tgpThrOut")) F("tgpThrOut").textContent = F("tgpThr").value;
      store.set("tgp_thr", +F("tgpThr").value);
      debRun();
    };
  }
  if (F("tgpFmt")) {
    F("tgpFmt").onchange = () => {
      store.set("tgp_fmt", F("tgpFmt").value);
      syncFormatLabels();
    };
  }
  if (F("tgpClean")) {
    F("tgpClean").onchange = () => {
      store.set("tg_clean", F("tgpClean").checked);
      if (res) { resetOff(); render(); }
    };
  }
  if (F("tgpZh")) {
    F("tgpZh").onchange = () => {
      store.set("tg_zh", F("tgpZh").checked);
      if (res) render();
    };
  }
  if (F("tgpCapZh")) {
    F("tgpCapZh").onchange = () => store.set("tg_cap_zh", F("tgpCapZh").checked);
  }
  if (F("tgpSelAll")) F("tgpSelAll").onclick = () => { if (!res) return; off = new Set(); render(); };
  if (F("tgpResetClean")) F("tgpResetClean").onclick = () => { if (!res) return; resetOff(); render(); };
  if (F("tgpCopyTags")) {
    F("tgpCopyTags").onclick = async () => {
      const t = buildTagsOnly();
      if (t) { await copyText(t); toast("已複製", "ok"); }
    };
  }
  if (F("tgpCapGo")) F("tgpCapGo").onclick = runCaption;
  if (F("tgpCapCancel")) F("tgpCapCancel").onclick = cancelCaption;
  if (F("tgpApplyGo")) {
    F("tgpApplyGo").onclick = () => {
      const t = buildText();
      if (t) hooks.applyAndGo?.(t);
    };
  }
  if (F("tgpReplace")) {
    F("tgpReplace").onclick = () => {
      const t = buildText();
      if (t) { hooks.apply?.(t, true); toast("已套用", "ok"); }
    };
  }
  if (F("tgpAppend")) {
    F("tgpAppend").onclick = () => {
      const t = buildText();
      if (t) { hooks.apply?.(t.replace(/^masterpiece, best quality, \w+, /, ""), false); toast("已追加", "ok"); }
    };
  }
  if (F("tgpCopy")) {
    F("tgpCopy").onclick = async () => {
      const t = buildText();
      if (t) { await copyText(t); toast("已複製", "ok"); }
    };
  }
}
