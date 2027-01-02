// 多圖參考卡片托盤（拖曳排序、新增／刪除、MOSS 編輯 LoRA 模式插入 <imageN> 標記）
import { $, el, api, toast, uploadFile } from "./util.js";
import { pickFromGallery } from "./gallery.js";

export const MAX = 10;

let refs = [], ctx = null, dragFrom = -1;
let uiOpts = { showTags: true, max: MAX };
const tag = (i) => `<image${i + 1}>`;
const curMax = () => Math.max(1, Math.min(MAX, uiOpts.max || MAX));

export function init(c) {
  ctx = c; // { prompt: textarea, save(), onChange() }
  $("#refPick").onclick = pickMany;
  $("#refFromGallery").onclick = () => pickFromGallery(async (rec) => add(await api("/api/to_input", { json: { id: rec.id } })));
  render();
}

export function setOptions(opts = {}) {
  const next = {
    showTags: opts.showTags !== undefined ? !!opts.showTags : uiOpts.showTags,
    max: opts.max !== undefined ? Math.max(1, Math.min(MAX, +opts.max || MAX)) : uiOpts.max,
  };
  if (next.showTags === uiOpts.showTags && next.max === uiOpts.max) return;
  uiOpts = next;
  render();
}

export const get = () => refs;
export function set(list) { refs = (list || []).slice(0, MAX); render(); }

export async function addFiles(files) {
  const imgs = [...files].filter((f) => f.type.startsWith("image/"));
  const limit = curMax();
  for (const f of imgs) {
    if (refs.length >= limit) { toast(`參考圖最多 ${limit} 張`, "err"); break; }
    try { add(await uploadFile(f), false); } catch (e) { toast(e.message, "err"); }
  }
  render(); ctx.save();
}

export function add(r, rerender = true) {
  const limit = curMax();
  if (refs.length >= limit) { toast(`參考圖最多 ${limit} 張`, "err"); return null; }
  refs.push({ name: r.name, width: r.width, height: r.height });
  if (rerender) { render(); ctx.save(); }
  return refs.length;
}

function pickMany() {
  const inp = el("input", { type: "file", accept: "image/*", multiple: true });
  inp.onchange = () => addFiles(inp.files);
  inp.click();
}

// 把 <imageN> 的編號照 map（舊索引 → 新索引，null＝被刪掉）改掉
function remapPrompt(map) {
  if (!uiOpts.showTags) return;
  const tas = [ctx?.promptPrefix, ctx?.prompt, ctx?.promptSuffix].filter(Boolean);
  const targets = tas.length ? tas : (ctx?.prompt ? [ctx.prompt] : []);
  let lost = false;
  for (const t of targets) {
    t.value = t.value.replace(/<image(\d+)>/g, (m, n) => {
      const to = map[+n - 1];
      if (to === undefined) return m;
      if (to === null) { lost = true; return "<image?>"; }
      return tag(to);
    });
  }
  if (lost) toast("提示詞裡提到被移除的那張圖（已標成 <image?>），記得改一下", "err");
}

function move(from, to) {
  if (from === to) return;
  const order = refs.map((_, i) => i);
  const [it] = refs.splice(from, 1); refs.splice(to, 0, it);
  const [o] = order.splice(from, 1); order.splice(to, 0, o);
  const map = []; order.forEach((old, now) => (map[old] = now));
  remapPrompt(map);
  render(); ctx.save();
}

function remove(i) {
  refs.splice(i, 1);
  const map = []; for (let k = 0; k <= refs.length; k++) map[k] = k < i ? k : k === i ? null : k - 1;
  remapPrompt(map);
  render(); ctx.save();
}

function insertTag(i) {
  const t = ctx.getActive ? ctx.getActive() : ctx.prompt;
  const s = t.selectionStart ?? t.value.length, e = t.selectionEnd ?? s;
  const ins = (s > 0 && !/\s$/.test(t.value.slice(0, s)) ? " " : "") + tag(i) + " ";
  t.value = t.value.slice(0, s) + ins + t.value.slice(e);
  t.focus(); t.selectionStart = t.selectionEnd = s + ins.length;
  ctx.save();
}

export function render() {
  const tray = $("#refTray");
  tray.innerHTML = "";
  const limit = curMax();
  refs.forEach((r, i) => {
    const kids = [
      el("img", { src: `/input/${encodeURIComponent(r.name)}`, alt: "", draggable: "false" }),
      el("button", { class: "icon ref-del", title: "移除這張", onclick: () => remove(i) }, "✕"),
    ];
    if (uiOpts.showTags) {
      kids.splice(1, 0, el("button", { class: "ref-num", title: `插入 ${tag(i)}`, onclick: () => insertTag(i) }, tag(i)));
    }
    const card = el("div", { class: "ref-card", draggable: "true",
      ondragstart: (e) => { dragFrom = i; e.dataTransfer.effectAllowed = "move"; card.classList.add("dragging"); },
      ondragend: () => { dragFrom = -1; card.classList.remove("dragging"); },
      ondragover: (e) => { if (dragFrom >= 0) { e.preventDefault(); card.classList.add("over"); } },
      ondragleave: () => card.classList.remove("over"),
      ondrop: (e) => { if (dragFrom >= 0) { e.preventDefault(); e.stopPropagation(); const f = dragFrom; dragFrom = -1; move(f, i); } } },
      ...kids);
    tray.append(card);
  });
  if (refs.length < limit) {
    const zone = el("div", { class: "ref-add", title: "拖曳、Ctrl+V 貼上或點此加入參考圖", onclick: pickMany },
      el("div", {}, "＋"));
    zone.addEventListener("dragover", (e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); zone.classList.add("over"); } });
    zone.addEventListener("dragleave", () => zone.classList.remove("over"));
    zone.addEventListener("drop", (e) => { e.preventDefault(); zone.classList.remove("over"); addFiles(e.dataTransfer.files); });
    tray.append(zone);
  }
  $("#refCount").textContent = `${refs.length} / ${limit}`;
  ctx?.onChange?.();
}

// 送出前檢查（僅用於 MOSS 編輯 LoRA 模式）：張數、提示詞裡的 <imageN> / image N / Picture N / 圖N 標記
export function check(prompt) {
  if (!refs.length) return "請先加入至少一張參考圖";
  const usedTags = [...prompt.matchAll(/<image(\d+)>/g)].map((m) => +m[1]);
  const bad = usedTags.filter((k) => k < 1 || k > refs.length);
  if (bad.length) return `提示詞裡的 <image${bad[0]}> 沒有對應的參考圖（目前只有 ${refs.length} 張）`;
  if (prompt.includes("<image?>")) return "提示詞裡還有 <image?>（被移除的圖），請先改掉";
  const usedNatural = [...prompt.matchAll(/(?:\b(?:image|picture)\s*|[圖图]\s*)(\d+)(?!\d)/gi)].map((m) => +m[1]);
  const badNat = usedNatural.filter((k) => k >= 1 && k > refs.length);
  if (badNat.length) return `提示詞裡提到的第 ${badNat[0]} 張圖沒有對應的參考圖（目前只有 ${refs.length} 張）`;
  if (refs.length >= 2 && !usedTags.length && !usedNatural.length) toast("提示詞裡沒有用 <image1> 或 image 1 這類標記指名圖片");
  return null;
}
