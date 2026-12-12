// 提示詞片段庫（原「資產庫」重構版）：專注管理 kind="snippet" 提示詞片段。
// 資料沿用後端 /api/lib（prompt_lib 表），現有片段、資料夾、標籤與封面縮圖 100% 保留。
import { $, api, el, toast, store, pickFile, makeDrop, openModal, closeModal } from "./util.js";
import { pickFromGallery } from "./gallery.js";
import { app } from "./state.js";

const F = (id) => document.getElementById(id);

/** 常用片段分類顯示順序與別名 */
export const SNIPPET_FOLDERS = [
  ["少女", "少女"], ["萝莉", "萝莉"], ["假小子", "假小子"], ["肉感", "肉感"],
  ["厚涂", "厚涂"], ["强烈质感设计", "强烈质感"], ["后缀", "后缀"], ["anima", "Anima"],
];
export const TAG_PRIORITY = ["收藏", "SSS", "常用", "画师串"];
export const KINDS = [["snippet", "提示詞片段"]];
export const KIND_NAME = { snippet: "提示詞片段", ...Object.fromEntries(SNIPPET_FOLDERS) };
export const fileUrl = (f) => `/api/assets/file/${encodeURIComponent(f)}`;

let items = [];             // 僅 kind === "snippet"
let activeFolder = null;    // null＝全部，""＝未分類，其他＝指定資料夾
let activeTags = new Set(); // 標籤多選交集
let favOnly = false;        // 僅顯示置頂
let savedFolders = [];      // 允許保留空分類
let managing = false;
let cur = null;             // 編輯中的片段（新增時 id 為 null）
let pendingThumb = { imageId: null, clear: false }; // 本次尚未儲存的縮圖變更
let loaded = false;
let busy = false;
let selfSync = false;

function notifyLibChanged() {
  selfSync = true;
  try { document.dispatchEvent(new Event("lib-changed")); }
  finally { selfSync = false; }
}

const splitList = (s) => String(s || "").split(/[,，、\n]/).map((t) => t.trim().replace(/^#+/, "").trim()).filter(Boolean);
const thumbUrl = (it) => (it?.has_thumb ? `/api/lib/${it.id}/thumb?v=${Math.round(it.updated || 0)}` : "");
const snippetText = (it) => String(it?.data?.text || "").trim();

async function editAction(action) {
  if (busy || !cur) return null;
  const initial = cur;
  busy = true;
  const form = F("asForm");
  const controls = [...(form?.querySelectorAll("input, select, textarea, button") || []), F("asNew")].filter(Boolean);
  const disabled = controls.map((e) => e.disabled);
  controls.forEach((e) => { e.disabled = true; });
  try {
    return await action();
  } catch (e) {
    toast(e.message, "err");
    return null;
  } finally {
    if (cur !== initial) fill();
    controls.forEach((e, i) => { e.disabled = disabled[i]; });
    busy = false;
  }
}

export async function load() {
  try {
    const raw = await api("/api/lib");
    items = (Array.isArray(raw) ? raw : []).filter((x) => x && x.kind === "snippet");
    loaded = true;
  } catch (e) {
    return toast("讀不到片段庫：" + e.message, "err");
  }
  if (cur?.id != null) {
    const fresh = items.find((x) => x.id === cur.id);
    if (!fresh) cur = null;
  }
  paint();
  document.dispatchEvent(new Event("assets-updated"));
}

/** 給片段抽屜與其他頁面呼叫：回傳全部提示詞片段 */
export async function list() {
  if (!loaded) await load();
  return items;
}

export function show() { load(); }

export const folderNames = () => [...new Set([...savedFolders, ...items.map((x) => x.folder)].filter(Boolean))];

export const folderLabel = (f) => {
  if (f === "") return folderNames().some((n) => n === "未分类" || n === "未分類") ? "未分類（無資料夾）" : "未分類";
  return SNIPPET_FOLDERS.find(([key]) => key === f)?.[1] || f;
};

/** 依預設偏好順序＋自訂分類順序列出所有可用資料夾（不含 null 與 ""） */
export function orderedFolders() {
  const known = SNIPPET_FOLDERS.map(([k]) => k);
  const found = new Set(folderNames());
  return [
    ...known.filter((f) => found.has(f)),
    ...[...found].filter((f) => !known.includes(f)).sort((a, b) => a.localeCompare(b, "zh-Hans")),
  ];
}

function keepFolders() {
  store.set("assetSnippetFolders", savedFolders);
  document.dispatchEvent(new Event("assets-updated"));
}

function folderNameCheck(value) {
  const name = String(value || "").trim();
  if (!name || [...name].length > 50 || /^[#]/.test(name) || /[,，、\n]/.test(name)) {
    throw new Error("分類名稱請填 1～50 個字，不含逗號、換行或開頭的 #");
  }
  return name;
}

export function addFolder(value) {
  const name = folderNameCheck(value);
  if (folderNames().includes(name)) throw new Error("已有同名分類");
  savedFolders.push(name);
  activeFolder = name;
  activeTags.clear();
  keepFolders();
  paint();
  return name;
}

/** 改名或移除資料夾（newName === null 表示移除分類，下屬片段移到未分類、內容保留） */
export async function changeFolder(oldName, newName) {
  if (managing || busy) return;
  if (!oldName) return;
  let target = null;
  if (newName !== null) {
    target = folderNameCheck(newName);
    if (target === oldName) return;
    if (folderNames().includes(target) && !confirm(`已有「${target}」，要將兩個分類合併嗎？`)) return;
  }
  managing = true;
  let moved = 0;
  try {
    const raw = await api("/api/lib");
    items = (Array.isArray(raw) ? raw : []).filter((x) => x && x.kind === "snippet");
    const affected = items.filter((x) => (x.folder || "") === oldName);
    if (target && !savedFolders.includes(target)) savedFolders.push(target);
    keepFolders();
    for (const it of affected) {
      const updated = await api("/api/lib", { json: { id: it.id, folder: target || "" } });
      const idx = items.findIndex((x) => x.id === it.id);
      if (idx >= 0) items[idx] = updated;
      if (cur?.id === it.id) {
        cur.folder = target || "";
        if (F("asFolder") && F("asFolder").value.trim() === oldName) F("asFolder").value = target || "";
      }
      moved++;
    }
    savedFolders = savedFolders.filter((f) => f !== oldName);
    if (activeFolder === oldName) activeFolder = target ?? "";
    keepFolders();
    toast(target === null ? "已移除分類，片段保留於未分類" : "分類已更新", "ok");
  } catch (e) {
    throw new Error(`${e.message}${moved ? `（已更新 ${moved} 筆，可重試剩餘項目）` : ""}`);
  } finally {
    managing = false;
    paint();
    notifyLibChanged();
  }
}

export function manageFolders() {
  if (busy || managing) return;
  const modal = el("div", { class: "modal", role: "dialog", "aria-modal": "true", "aria-label": "管理片段分類" });
  const rows = el("div", { style: "display: grid; gap: 8px;" });
  const nameIn = el("input", { type: "text", maxlength: 50, placeholder: "新分類名稱（例：光影、畫風）", "aria-label": "新分類名稱" });
  const close = el("button", { class: "akey sm", type: "button", onclick: () => { if (!managing) modal.remove(); } }, "關閉");
  const run = async (action) => {
    if (managing) return;
    const controls = [...modal.querySelectorAll("button, input")];
    controls.forEach((e) => { e.disabled = true; });
    try { await action(); render(); }
    catch (e) { toast(e.message, "err"); }
    finally { controls.forEach((e) => { e.disabled = false; }); }
  };
  const render = () => {
    const list = orderedFolders();
    rows.replaceChildren(...list.map((f) => {
      const cnt = items.filter((x) => (x.folder || "") === f).length;
      const label = folderLabel(f);
      return el("div", { class: "row gap" },
        el("span", { class: "grow" }, label, el("span", { class: "muted sm" }, `（${cnt}）`)),
        el("button", { class: "akey sm", type: "button", onclick: () => {
          const val = prompt(`「${label}」改名為：`, f);
          if (val !== null) run(() => changeFolder(f, val));
        } }, "改名"),
        el("button", { class: "akey sm warn", type: "button", onclick: () => {
          if (confirm(`移除分類「${label}」？\n裡面的片段會移到未分類，內容保留。`)) run(() => changeFolder(f, null));
        } }, "刪除"));
    }));
    if (!list.length) rows.append(el("span", { class: "muted sm" }, "尚無分類，可在下方新增"));
  };
  const add = () => run(() => {
    addFolder(nameIn.value);
    nameIn.value = "";
  });
  nameIn.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); add(); } });
  modal.append(el("div", { class: "dialog" },
    el("div", { class: "row between" }, el("b", {}, "管理片段分類"), close),
    el("p", { class: "muted sm" }, "分類即為片段的資料夾；新增、改名或刪除分類皆不會遺失片段內容，空分類也會記住。"),
    rows,
    el("div", { class: "row gap wrap" }, nameIn, el("button", { class: "akey sm go", type: "button", onclick: add }, "＋ 新增分類"))
  ));
  document.body.append(modal);
  render();
  nameIn.focus();
}

// ---------------------------------------------------------------- 左邊：一級分類、標籤篩選與卡片
function syncFolderDatalist() {
  const dl = F("asFolderList");
  if (!dl) return;
  dl.replaceChildren(...orderedFolders().map((f) => el("option", { value: f }, folderLabel(f))));
}

function inFolder(it, folder = activeFolder) {
  return folder === null || (it.folder || "") === folder;
}

export function sortTags(tagCounts) {
  return [...tagCounts.entries()].sort(([a, ca], [b, cb]) => {
    const ia = TAG_PRIORITY.indexOf(a), ib = TAG_PRIORITY.indexOf(b);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return cb - ca || a.localeCompare(b, "zh-Hans");
  });
}

function paintKinds() {
  const box = F("asKinds");
  if (!box) return;
  syncFolderDatalist();

  const folders = orderedFolders();
  const countFolder = (f) => f === null ? items.length : items.filter((x) => (x.folder || "") === f).length;
  const unfiledCnt = countFolder("");
  if (activeFolder && !folders.includes(activeFolder)) activeFolder = null;
  if (activeFolder === "" && !unfiledCnt) activeFolder = null;

  const folderKeys = [null, ...(unfiledCnt ? [""] : []), ...folders];
  const folderRow = el("div", { class: "as-folder-bar" },
    ...folderKeys.map((f) => el("button", {
      class: "chip" + (activeFolder === f ? " on" : ""),
      type: "button",
      role: "tab",
      "aria-selected": String(activeFolder === f),
      onclick: () => { activeFolder = f; activeTags.clear(); paint(); },
    }, f === null ? "全部" : folderLabel(f), ` ${countFolder(f)}`)),
    el("button", { class: "akey sm", type: "button", onclick: manageFolders }, "管理分類")
  );

  // 第二排：當前資料夾下的標籤多選交集篩選列
  const scoped = items.filter((x) => inFolder(x) && (!favOnly || !!x.fav));
  const allTags = new Set();
  for (const it of scoped) for (const t of it.tags || []) allTags.add(t);
  for (const t of [...activeTags]) if (!allTags.has(t)) activeTags.delete(t);

  const tagCounts = new Map();
  for (const t of allTags) {
    let cnt = 0;
    for (const it of scoped) {
      const set = new Set(activeTags);
      set.add(t);
      if ([...set].every((req) => (it.tags || []).includes(req))) cnt++;
    }
    tagCounts.set(t, cnt);
  }
  const sorted = sortTags(tagCounts);

  const rows = [folderRow];
  if (sorted.length) {
    const tagRow = el("div", { class: "as-tag-bar" },
      el("span", { class: "muted sm adr-tag-lbl" }, "標籤："),
      el("button", {
        class: "chip sm" + (!activeTags.size ? " on" : ""),
        type: "button",
        onclick: () => { activeTags.clear(); paint(); },
      }, "全部"),
      ...sorted.map(([t, cnt]) => {
        const on = activeTags.has(t);
        return el("button", {
          class: "chip sm" + (on ? " on" : "") + (!on && cnt === 0 ? " dim" : ""),
          type: "button",
          title: on ? `點擊取消 #${t}` : cnt === 0 ? "無交集（0 筆）" : `點擊增加 #${t} 交集篩選`,
          onclick: () => { if (on) activeTags.delete(t); else activeTags.add(t); paint(); },
        }, `#${t} ${on ? "✓" : cnt}`);
      }),
      activeTags.size ? el("button", {
        class: "akey sm",
        type: "button",
        onclick: () => { activeTags.clear(); paint(); },
      }, `✕ 清除 (${activeTags.size})`) : null
    );
    rows.push(tagRow);
  }

  box.replaceChildren(...rows);
}

const hay = (it) => [it.name, it.folder, ...(it.tags || []), it.note, it.data?.text].join("\n").toLowerCase();

function paint() {
  paintKinds();
  const favBtn = F("asFavOnly");
  if (favBtn) {
    favBtn.classList.toggle("on", favOnly);
    favBtn.setAttribute("aria-pressed", String(favOnly));
  }
  const q = (F("asQ")?.value || "").trim().toLowerCase();
  const shown = items
    .filter((x) => inFolder(x))
    .filter((x) => !favOnly || !!x.fav)
    .filter((x) => !activeTags.size || [...activeTags].every((t) => (x.tags || []).includes(t)))
    .filter((x) => !q || hay(x).includes(q))
    .sort((a, b) => (Number(!!b.fav) - Number(!!a.fav)) || ((b.updated || 0) - (a.updated || 0)));

  if (F("asTotal")) F("asTotal").textContent = shown.length ? String(shown.length) : "0";
  const g = F("asGrid");
  if (!g) return;
  g.replaceChildren(...shown.map((it) => {
    const thumb = thumbUrl(it);
    const preview = snippetText(it);
    return el("div", {
      class: "card pick as-card" + (cur?.id === it.id ? " on" : ""),
      onclick: () => open(it),
    },
    thumb
      ? el("div", { class: "ph", style: `background-image:url("${thumb}")` })
      : el("div", { class: "ph as-txt-ph" }, el("div", { class: "as-pv" }, preview || "（空白片段）")),
    el("div", { class: "bd" },
      el("div", { class: "t" }, (it.fav ? "★ " : "") + it.name),
      el("div", { class: "row wrap as-tags" },
        it.folder ? el("span", { class: "badge-s" }, folderLabel(it.folder)) : el("span", { class: "badge-s muted" }, "未分類"),
        ...(it.tags || []).slice(0, 3).map((t) => el("span", { class: "muted sm" }, "#" + t)))));
  }));
  if (!shown.length) {
    g.append(el("div", { class: "muted sm pad" }, items.length ? "沒有符合條件的提示詞片段" : "還沒有提示詞片段：按右上「＋ 新增片段」"));
  }
  paintQuickTags();
}

// ---------------------------------------------------------------- 右邊：原生片段編輯器
function paintThumb() {
  const img = F("asThumbImg"), hint = F("asThumbHint"), clearBtn = F("asThumbClear");
  if (!img || !hint) return;
  let src = "";
  if (pendingThumb.clear) src = "";
  else if (pendingThumb.imageId != null) src = `/thumb/${pendingThumb.imageId}`;
  else if (cur?.has_thumb) src = thumbUrl(cur);
  img.hidden = !src;
  if (src) img.src = src; else img.removeAttribute("src");
  hint.hidden = !!src;
  if (clearBtn) clearBtn.hidden = !src;
}

function paintTextStats() {
  const out = F("asTextStats");
  if (!out) return;
  const txt = (F("asText")?.value || "").trim();
  if (!txt) { out.textContent = ""; return; }
  const tags = txt.split(/[,，\n]/).map((s) => s.trim()).filter(Boolean).length;
  out.textContent = `（${tags} 個詞 · ${txt.length} 字）`;
}

function paintQuickTags() {
  const box = F("asQuickTags");
  if (!box || !cur) return;
  const counts = new Map();
  for (const it of items) for (const t of it.tags || []) counts.set(t, (counts.get(t) || 0) + 1);
  for (const t of TAG_PRIORITY) if (!counts.has(t)) counts.set(t, 0);
  const selected = new Set(splitList(F("asLabels")?.value || ""));
  const top = sortTags(counts).slice(0, 14);
  box.replaceChildren(
    el("span", { class: "muted sm" }, "快速標籤："),
    ...top.map(([t]) => {
      const on = selected.has(t);
      return el("button", {
        class: "chip sm" + (on ? " on" : ""),
        type: "button",
        onclick: () => {
          const list = splitList(F("asLabels").value);
          const next = on ? list.filter((x) => x !== t) : [...list, t];
          F("asLabels").value = next.join(", ");
          paintQuickTags();
        },
      }, `#${t}`);
    })
  );
}

export function open(it) {
  if (busy || !it) return;
  cur = structuredClone(it);
  pendingThumb = { imageId: null, clear: false };
  fill();
}

export function newOne() {
  if (busy || managing) return;
  cur = {
    id: null,
    kind: "snippet",
    name: "",
    folder: activeFolder || "",
    family: "any",
    tags: [...activeTags],
    fav: 0,
    note: "",
    has_thumb: false,
    data: { text: "" },
  };
  pendingThumb = { imageId: null, clear: false };
  fill();
  F("asName")?.focus();
}

function duplicateCurrent() {
  if (busy || !cur) return;
  const src = collect();
  cur = {
    id: null,
    kind: "snippet",
    name: src.name ? `${src.name}（複本）` : "",
    folder: src.folder,
    family: src.family,
    tags: [...src.tags],
    fav: 0,
    note: src.note,
    has_thumb: false,
    data: { text: src.data.text },
  };
  pendingThumb = { imageId: null, clear: false };
  fill();
  F("asName")?.focus();
  toast("已建立複本，修改後按「儲存」", "ok");
}

function fill() {
  if (F("asEmpty")) F("asEmpty").hidden = !!cur;
  if (F("asForm")) F("asForm").hidden = !cur;
  if (!cur) return paint();
  if (F("asName")) F("asName").value = cur.name || "";
  if (F("asFolder")) F("asFolder").value = cur.folder || "";
  if (F("asFamily")) F("asFamily").value = cur.family || "any";
  if (F("asLabels")) F("asLabels").value = (cur.tags || []).join(", ");
  if (F("asFav")) F("asFav").checked = !!cur.fav;
  if (F("asText")) F("asText").value = cur.data?.text || "";
  if (F("asNote")) F("asNote").value = cur.note || "";
  if (F("asDel")) F("asDel").hidden = !cur.id;
  if (F("asDup")) F("asDup").hidden = !cur.id;
  paintThumb();
  paintTextStats();
  paint();
}

export function collect() {
  const folder = (F("asFolder")?.value || "").trim();
  const body = {
    id: cur?.id || undefined,
    kind: "snippet",
    name: (F("asName")?.value || "").trim(),
    folder,
    family: F("asFamily")?.value || "any",
    tags: splitList(F("asLabels")?.value || ""),
    fav: !!F("asFav")?.checked,
    note: (F("asNote")?.value || "").trim(),
    data: { text: (F("asText")?.value || "").trim() },
  };
  if (pendingThumb.clear) body.thumb = null;
  else if (pendingThumb.imageId != null) body.image_id = pendingThumb.imageId;
  return body;
}

export async function save(quiet = false) {
  return editAction(() => saveCurrent(quiet));
}

async function saveCurrent(quiet = false) {
  const body = collect();
  if (!body.name) {
    if (quiet) {
      body.name = "未命名片段";
      if (F("asName")) F("asName").value = body.name;
    } else {
      F("asName")?.focus();
      toast("請輸入片段名稱", "err");
      return null;
    }
  }
  if (!body.data.text) {
    F("asText")?.focus();
    toast("請輸入提示詞內容", "err");
    return null;
  }
  try {
    const r = await api("/api/lib", { json: body });
    cur = r;
    pendingThumb = { imageId: null, clear: false };
    const idx = items.findIndex((x) => x.id === r.id);
    if (idx >= 0) items[idx] = r; else items.unshift(r);
    if (r.folder && !savedFolders.includes(r.folder)) {
      savedFolders.push(r.folder);
      store.set("assetSnippetFolders", savedFolders);
    }
    if (F("asDel")) F("asDel").hidden = false;
    if (F("asDup")) F("asDup").hidden = false;
    paintThumb();
    paint();
    document.dispatchEvent(new Event("assets-updated"));
    notifyLibChanged();
    if (!quiet) toast(`已儲存片段：${r.name}`, "ok");
    return r;
  } catch (e) {
    toast(e.message, "err");
    return null;
  }
}

async function uploadThumbFile(file, target = cur) {
  if (!file || busy || !cur || cur !== target) return;
  await editAction(async () => {
    const fd = new FormData();
    fd.append("image", file, file.name || "thumb.png");
    fd.append("meta", JSON.stringify({ prompt: (F("asName")?.value || "").trim() || "片段縮圖" }));
    const img = await api("/api/play/save_grid", { method: "POST", body: fd });
    if (cur !== target) return;
    if (img?.id) {
      pendingThumb = { imageId: img.id, clear: false };
      if (F("asName") && !F("asName").value.trim()) {
        const autoName = (file.name || "").replace(/\.[^/.]+$/, "").trim();
        if (autoName) F("asName").value = autoName;
      }
      paintThumb();
      toast("已載入封面圖，按「儲存」即套用", "ok");
    }
  });
}

async function del() {
  if (busy || !cur?.id) return;
  if (!confirm(`把片段「${cur.name}」移到待刪除？`)) return;
  return editAction(async () => {
    await api(`/api/lib/${cur.id}`, { method: "DELETE" });
    items = items.filter((x) => x.id !== cur.id);
    cur = null;
    pendingThumb = { imageId: null, clear: false };
    toast("已移到待刪除", "ok");
    document.dispatchEvent(new Event("assets-updated"));
    notifyLibChanged();
  });
}

async function copyText() {
  const txt = (F("asText")?.value || "").trim();
  if (!txt) return toast("提示詞內容是空的", "err");
  try {
    await navigator.clipboard.writeText(txt);
    toast("已複製提示詞", "ok");
  } catch {
    toast("瀏覽器不允許寫入剪貼簿", "err");
  }
}

function sendToGen() {
  const txt = (F("asText")?.value || "").trim();
  if (!txt) return toast("提示詞內容是空的", "err");
  const target = document.getElementById("prompt");
  if (target) {
    const curVal = target.value.trim();
    const sep = curVal && !/[,，\s]$/.test(curVal) ? ", " : curVal ? " " : "";
    target.value = curVal ? `${curVal}${sep}${txt}` : txt;
    target.dispatchEvent(new Event("input", { bubbles: true }));
  }
  app?.showPage?.("gen");
  toast("已送到生成頁提示詞", "ok");
}

export function init() {
  savedFolders = store.get("assetSnippetFolders", []);
  if (!Array.isArray(savedFolders)) savedFolders = [];
  savedFolders = savedFolders.filter((f) => typeof f === "string" && f);

  if (F("asQ")) F("asQ").oninput = paint;
  if (F("asFavOnly")) F("asFavOnly").onclick = () => { favOnly = !favOnly; paint(); };
  if (F("asNew")) F("asNew").onclick = newOne;
  if (F("asSave")) F("asSave").onclick = () => save();
  if (F("asDup")) F("asDup").onclick = duplicateCurrent;
  if (F("asDel")) F("asDel").onclick = del;
  if (F("asCopy")) F("asCopy").onclick = copyText;
  if (F("asSendGen")) F("asSendGen").onclick = sendToGen;
  if (F("asText")) F("asText").oninput = paintTextStats;
  if (F("asLabels")) F("asLabels").oninput = paintQuickTags;

  if (F("asThumbUp")) {
    F("asThumbUp").onclick = async () => {
      if (busy || !cur) return;
      const target = cur;
      const f = await pickFile("image/*");
      if (f && cur === target) await uploadThumbFile(f, target);
    };
  }
  if (F("asThumbGal")) {
    F("asThumbGal").onclick = () => {
      if (busy || !cur) return;
      const target = cur;
      pickFromGallery((rec) => {
        if (cur !== target || !rec?.id) return;
        pendingThumb = { imageId: rec.id, clear: false };
        paintThumb();
        toast("已選取封面圖，按「儲存」即套用", "ok");
      });
    };
  }
  if (F("asThumbClear")) {
    F("asThumbClear").onclick = () => {
      if (busy || !cur) return;
      pendingThumb = { imageId: null, clear: true };
      paintThumb();
    };
  }
  if (F("asThumbBox") && typeof makeDrop === "function") {
    makeDrop(F("asThumbBox"), (f) => uploadThumbFile(f, cur));
  }

  if (F("asForm")) {
    F("asForm").addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        save();
      }
    });
  }

  for (const ev of ["lib-updated", "lib-changed"]) {
    document.addEventListener(ev, () => { if (loaded && !selfSync) load(); });
  }
}

/** 圖庫／燈箱／生成結果的「存為提示詞片段」：自動帶入該圖提示詞與封面縮圖 */
export async function saveFromGallery(rec) {
  await list();
  syncFolderDatalist();
  let promptText = rec?.prompt || rec?.params?.prompt || "";
  if (!promptText && rec?.id) {
    try {
      const detail = await api(`/api/image/${rec.id}`);
      promptText = detail?.prompt || detail?.params?.prompt || "";
    } catch { /* 讀不到就留空給使用者填 */ }
  }
  if (F("asSaveName")) F("asSaveName").value = (rec?.name || "").replace(/\.[^/.]+$/, "").trim();
  if (F("asSaveFolder")) F("asSaveFolder").value = activeFolder || "";
  if (F("asSaveTags")) F("asSaveTags").value = "";
  if (F("asSaveText")) F("asSaveText").value = promptText;
  if (F("asSaveWithThumb")) F("asSaveWithThumb").checked = true;
  openModal("#asSaveModal");
  F("asSaveName")?.focus();
  F("asSaveGo").onclick = async () => {
    const name = (F("asSaveName")?.value || "").trim();
    const text = (F("asSaveText")?.value || "").trim();
    if (!name) { F("asSaveName")?.focus(); return toast("請輸入片段名稱", "err"); }
    if (!text) { F("asSaveText")?.focus(); return toast("請輸入提示詞內容", "err"); }
    F("asSaveGo").disabled = true;
    try {
      const folder = (F("asSaveFolder")?.value || "").trim();
      const tags = splitList(F("asSaveTags")?.value || "");
      const body = { kind: "snippet", name, folder, family: "any", tags, data: { text } };
      if (F("asSaveWithThumb")?.checked && rec?.id) body.image_id = rec.id;
      const r = await api("/api/lib", { json: body });
      closeModal("#asSaveModal");
      await load();
      notifyLibChanged();
      toast(`已存進片段庫：「${r.name}」`, "ok");
    } catch (e) {
      toast(e.message, "err");
    } finally {
      F("asSaveGo").disabled = false;
    }
  };
}
