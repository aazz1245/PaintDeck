// 提示詞片段抽屜：生成、導演分鏡、H3 影片台、漫畫、助手共用。
// 展開即一級直顯全部片段分類（資料夾）＋標籤多選交集篩選，點擊卡片即時加入／移出提示詞。
import { el, toast, store } from "./util.js";
import * as assets from "./assets.js";

const drawers = [];
const isOpen = () => store.get("assetDrawer", false);

export function mount(box, ctx) {
  if (!box) return { refresh: () => {}, paint: () => {} };
  const d = { box, ctx, folder: null, tags: new Set(), q: "", items: [] };
  drawers.push(d);
  document.addEventListener("assets-updated", () => paint(d));
  box.classList.add("adr");
  paint(d);
  return {
    refresh: () => refreshCards(d),
    paint: () => paint(d),
  };
}

function refreshCards(d) {
  const cardsEl = d.box.querySelector(".adr-cards");
  if (!cardsEl) return;
  const top = cardsEl.scrollTop;
  paintCards(d, cardsEl, d.items || []);
  cardsEl.scrollTop = top;
}

function toggle() {
  store.set("assetDrawer", !isOpen());
  for (const d of drawers) paint(d);
}

const inView = (it, d) => d.folder === null || (it.folder || "") === d.folder;

async function paint(d) {
  const open = isOpen();
  const head = el("div", { class: "row adr-head" },
    el("button", { class: "akey sm", type: "button", "aria-expanded": String(open), onclick: toggle }, open ? "▾ " : "▸ ", "片段庫"),
    el("span", { class: "muted sm adr-hint" }, "點擊卡片即可加入／移出提示詞"));
  if (!open) return d.box.replaceChildren(head);

  let items = [];
  try { items = await assets.list(); } catch { /* list() 自己會報錯 */ }
  items = (Array.isArray(items) ? items : []).filter((x) => x && x.kind === "snippet");
  d.items = items;

  if (!d.tags) d.tags = new Set();
  const folders = assets.orderedFolders();
  const countFolder = (f) => f === null ? items.length : items.filter((x) => (x.folder || "") === f).length;
  const unfiledCnt = countFolder("");
  if (d.folder && !folders.includes(d.folder)) { d.folder = null; d.tags.clear(); }
  if (d.folder === "" && !unfiledCnt) { d.folder = null; d.tags.clear(); }

  const folderKeys = [null, ...(unfiledCnt ? [""] : []), ...folders];
  const search = el("input", { type: "search", class: "adr-q", placeholder: "搜尋片段…", value: d.q, "aria-label": "搜尋提示詞片段" });
  search.oninput = () => { d.q = search.value; paintCards(d, cards, items); };

  const kindsBox = el("div", { class: "row wrap adr-kinds" },
    ...folderKeys.map((f) => el("button", {
      class: "chip" + (d.folder === f ? " on" : ""),
      type: "button",
      onclick: () => { d.folder = f; d.tags.clear(); return paint(d); },
    }, (f === null ? "全部" : assets.folderLabel(f)) + ` ${countFolder(f)}`)),
    search,
    el("button", { class: "akey sm", type: "button", title: "重新讀片段庫", onclick: async () => { await assets.load(); paint(d); } }, "↻")
  );

  // 標籤多選交集篩選列
  const inCat = items.filter((x) => inView(x, d));
  const allCatTags = new Set();
  for (const it of inCat) for (const t of it.tags || []) allCatTags.add(t);
  for (const t of [...d.tags]) if (!allCatTags.has(t)) d.tags.delete(t);

  const tagCounts = new Map();
  for (const t of allCatTags) {
    let cnt = 0;
    for (const it of inCat) {
      const itTags = it.tags || [];
      const testSet = new Set(d.tags);
      testSet.add(t);
      if ([...testSet].every((req) => itTags.includes(req))) cnt++;
    }
    tagCounts.set(t, cnt);
  }
  const sortedTags = assets.sortTags(tagCounts);

  const tagRow = el("div", { class: "row wrap adr-tags" });
  if (sortedTags.length) {
    tagRow.append(el("span", { class: "muted sm adr-tag-lbl" }, "標籤:"));
    tagRow.append(el("button", {
      class: "chip sm" + (!d.tags.size ? " on" : ""),
      type: "button",
      onclick: () => { d.tags.clear(); paint(d); },
    }, "全部"));
    for (const [t, cnt] of sortedTags) {
      const on = d.tags.has(t);
      tagRow.append(el("button", {
        class: "chip sm" + (on ? " on" : "") + (!on && cnt === 0 ? " dim" : ""),
        type: "button",
        title: on ? `點擊取消 #${t}` : cnt === 0 ? "無交集（0 筆）" : `點擊增加 #${t} 進行交集篩選`,
        onclick: () => {
          if (on) d.tags.delete(t);
          else d.tags.add(t);
          paint(d);
        },
      }, `#${t} ${on ? "✓" : cnt}`));
    }
    if (d.tags.size > 0) {
      tagRow.append(el("button", {
        class: "akey sm",
        type: "button",
        title: "清除全部選中的標籤",
        onclick: () => { d.tags.clear(); paint(d); },
      }, `✕ 清除 (${d.tags.size})`));
    }
  }

  const cards = el("div", { class: "adr-cards" });
  d.box.replaceChildren(
    head,
    kindsBox,
    sortedTags.length ? tagRow : "",
    cards
  );
  paintCards(d, cards, items);
}

function paintCards(d, box, items, shown) {
  const q = d.q.trim().toLowerCase();
  const matchQ = (x) => !q || [x.name, x.folder, ...(x.tags || []), x.note, x.data?.text].join("\n").toLowerCase().includes(q);
  const matchTags = (x) => !d.tags?.size || [...d.tags].every((t) => (x.tags || []).includes(t));

  shown = shown || items
    .filter((x) => inView(x, d) && matchQ(x) && matchTags(x))
    .sort((a, b) => (Number(!!b.fav) - Number(!!a.fav)) || ((b.updated || 0) - (a.updated || 0)));

  box.replaceChildren(...shown.map((it) => {
    const pText = (it.data?.text || "").trim();
    const active = !!(pText && d.ctx.has && d.ctx.has(pText));
    return el("button", {
      class: "adr-card" + (active ? " on" : ""),
      type: "button",
      title: (active ? "【已加入提示詞，點擊取消】\n" : "【點擊加入提示詞】\n") + (pText || it.name || ""),
      onclick: () => use(d, it),
    },
    it.has_thumb
      ? el("img", { src: `/api/lib/${it.id}/thumb?v=${Math.round(it.updated || 0)}`, alt: "", loading: "lazy" })
      : el("span", { class: "adr-ph adr-txt-ph" }, pText.slice(0, 60) || it.name),
    el("span", { class: "adr-name", title: it.name }, (it.fav ? "★ " : "") + it.name));
  }));
  if (!shown.length) box.append(el("span", { class: "muted sm" }, "沒有符合條件的提示詞片段"));
}

function use(d, it) {
  const text = (it.data?.text || "").trim();
  if (!text) return toast(`片段「${it.name}」沒有提示詞內容`, "err");
  if (d.ctx.toggle) {
    const added = d.ctx.toggle(text);
    toast(added ? `已加入「${it.name}」` : `已從提示詞移除「${it.name}」`, "ok");
  } else if (d.ctx.insert) {
    d.ctx.insert(text);
    toast(`已加入「${it.name}」`, "ok");
  }
  refreshCards(d);
}

/** 一般文字框：接在最後（換一行），並觸發 input 讓各頁照常存檔 */
export function appendTo(ta) {
  return (text) => {
    if (!ta) return;
    const cur = String(ta.value || "").replace(/\s+$/, "");
    ta.value = cur ? `${cur}\n${text}` : text;
    ta.dispatchEvent(new Event("input", { bubbles: true }));
  };
}
