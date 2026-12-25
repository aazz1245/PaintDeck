const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function makeNode(tag = 'div') {
  const children = [];
  const listeners = new Map();
  const classSet = new Set();
  const node = {
    nodeType: 1,
    tagName: tag.toUpperCase(),
    children,
    style: { setProperty() {} },
    value: '',
    hidden: false,
    disabled: false,
    scrollTop: 0,
    textContent: '',
    dataset: {},
    replaceCount: 0,
    classList: {
      add: (...cs) => cs.forEach((c) => c && classSet.add(c)),
      remove: (...cs) => cs.forEach((c) => classSet.delete(c)),
      contains: (c) => classSet.has(c),
      toggle: (c, f) => (f === undefined ? (classSet.has(c) ? (classSet.delete(c), false) : (classSet.add(c), true)) : (f ? classSet.add(c) : classSet.delete(c), !!f)),
    },
    setAttribute(k, v) { if (k.startsWith('data-')) this.dataset[k.slice(5)] = String(v); },
    removeAttribute() {},
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    append(...items) { for (const x of items.flat()) if (x && x.nodeType === 1) children.push(x); },
    prepend(...items) { for (const x of items.flat().reverse()) if (x && x.nodeType === 1) children.unshift(x); },
    replaceChildren(...items) {
      this.replaceCount++;
      children.length = 0;
      for (const x of items.flat()) {
        if (!x) continue;
        if (x.isFrag) children.push(...x.children);
        else if (x.nodeType === 1) children.push(x);
      }
    },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    closest() { return { scrollTop: 0 }; },
    remove() {},
  };
  Object.defineProperty(node, 'innerHTML', {
    get: () => '',
    set: () => { children.length = 0; },
  });
  return node;
}

function makeGalleryHarness() {
  const byId = new Map();
  const get = (sel) => {
    const id = sel.startsWith('#') ? sel.slice(1) : sel;
    if (!byId.has(id)) {
      const n = makeNode('div');
      if (id === 'galPer') n.value = '50';
      if (id === 'galSort') n.value = 'new';
      if (id === 'galArchive') n.value = 'newest';
      if (id === 'lightbox') n.hidden = true;
      byId.set(id, n);
    }
    return byId.get(id);
  };
  const el = (tag, attrs = {}, ...kids) => {
    const n = makeNode(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === 'class') String(v).split(/\s+/).filter(Boolean).forEach((c) => n.classList.add(c));
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else if (v !== undefined && v !== null && v !== false) n.setAttribute(k, v === true ? '' : v);
    }
    n.append(...kids);
    return n;
  };

  let serverData = { total: 1, items: [{ id: 1, mode: 'txt2img', family: 'krea2', filename: 'a.png', fav: 0, missing: false }] };
  const apiCalls = [];
  const timers = [];
  let nextTid = 1;
  const app = { page: 'gallery', state: { models: { loras: [] } }, showPage() {} };
  const doc = {
    hidden: false,
    documentElement: { lang: 'zh-TW' },
    createDocumentFragment: () => ({ isFrag: true, children: [], append(x) { this.children.push(x); } }),
    addEventListener() {},
  };
  const context = vm.createContext({
    document: doc,
    window: { addEventListener() {} },
    URLSearchParams,
    $: get,
    $$: () => [],
    el,
    app,
    api: async (url) => {
      apiCalls.push(url);
      if (url === '/api/gallery/prune_missing') return { count: 0 };
      if (url === '/api/gallery/facets') return { models: [], loras: [], trash: 0 };
      if (url.startsWith('/api/gallery?')) return structuredClone(serverData);
      return {};
    },
    toast: () => {},
    debounce: (fn) => fn,
    openModal: () => {},
    closeModal: () => {},
    modeName: {},
    store: { get: (_, d) => d, set: () => {} },
    copyText: async () => {},
    typing: () => false,
    isVideo: () => false,
    IMAGE_ONLY_ACTS: [],
    VIDEO_ONLY_ACTS: [],
    fmtSecs: (s) => `${s}s`,
    setTimeout: (fn, ms) => {
      const id = nextTid++;
      timers.push({ id, fn, ms, cleared: false });
      return id;
    },
    clearTimeout: (id) => {
      const t = timers.find((x) => x.id === id);
      if (t) t.cleared = true;
    },
  });
  const raw = fs.readFileSync(path.join(__dirname, '../ui/js/gallery.js'), 'utf8');
  const source = raw.replace(/^import .*;\r?\n/gm, '').replace(/^export /gm, '');
  vm.runInContext(
    source +
      '\nglobalThis.subject = { show, onNewImage, onGalleryChange, onReconnect, gallerySnapshotKey, getItems: () => items, getTotal: () => total };',
    context,
  );
  return {
    app,
    get,
    apiCalls,
    setServerData(d) { serverData = d; },
    async flushTimers() {
      const pending = timers.splice(0).filter((t) => !t.cleared);
      for (const t of pending) {
        await t.fn();
        await new Promise((r) => setImmediate(r));
      }
    },
    ...context.subject,
  };
}

test('main.js 將 WebSocket gallery 事件與重連路由至 gallery 模組', () => {
  const mainJs = fs.readFileSync(path.join(__dirname, '../ui/js/main.js'), 'utf8');
  assert.match(mainJs, /case "gallery":\s*gallery\.onGalleryChange\(m\);/);
  assert.match(mainJs, /gallery\.onReconnect\(\)/);
});

test('gallerySnapshotKey 能區分總數、ID、收藏、遺失與檔名變化', () => {
  const h = makeGalleryHarness();
  const base = [{ id: 10, fav: 0, missing: false, trashed: null, filename: 'a.png' }];
  const k0 = h.gallerySnapshotKey(1, base);
  assert.equal(k0, h.gallerySnapshotKey(1, [{ ...base[0] }]));
  assert.notEqual(k0, h.gallerySnapshotKey(2, base));
  assert.notEqual(k0, h.gallerySnapshotKey(1, [{ ...base[0], fav: 1 }]));
  assert.notEqual(k0, h.gallerySnapshotKey(1, [{ ...base[0], missing: true }]));
  assert.notEqual(k0, h.gallerySnapshotKey(1, [{ ...base[0], filename: 'b.png' }]));
});

test('圖庫即時刷新：去重直插、有篩選不丟事件、無變動零重建、背景變動切回自動同步', async () => {
  const h = makeGalleryHarness();
  await h.show();
  const grid = h.get('galGrid');
  assert.equal(grid.replaceCount, 1);
  assert.deepEqual(Array.from(h.getItems(), (x) => x.id), [1]);

  // 1) 再次切回圖庫頁但資料無變動：靜默差量同步，不重建 DOM（零閃爍）
  await h.show();
  assert.equal(grid.replaceCount, 1);

  // 2) 預設首頁收到新圖：即時直插並去重
  const img2 = { id: 2, mode: 'txt2img', family: 'krea2', filename: 'b.png', fav: 0, missing: false, created: Date.now() / 1000 };
  h.onNewImage(img2);
  h.onNewImage(img2); // 重複推送應忽略
  assert.deepEqual(Array.from(h.getItems(), (x) => x.id), [2, 1]);
  assert.equal(h.getTotal(), 2);

  // 3) 有搜尋／篩選條件時收到新圖：不再直接丟棄，防抖後靜默同步最新結果
  h.get('galQ').value = 'maid';
  const img3 = { id: 3, mode: 'txt2img', family: 'krea2', filename: 'c.png', fav: 0, missing: false };
  h.setServerData({ total: 1, items: [img3] });
  h.onNewImage(img3);
  await h.flushTimers();
  assert.deepEqual(Array.from(h.getItems(), (x) => x.id), [3]);
  assert.equal(grid.replaceCount, 2);

  // 4) 收到後端 gallery 變更事件（前景停留圖庫頁）：防抖後自動同步
  h.setServerData({ total: 2, items: [{ ...img3, fav: 1 }, img2] });
  h.onGalleryChange({ type: 'gallery', op: 'fav' });
  await h.flushTimers();
  assert.deepEqual(Array.from(h.getItems(), (x) => [x.id, x.fav]), [[3, 1], [2, 0]]);
  assert.equal(grid.replaceCount, 3);

  // 5) 在生成頁收到變更事件：不浪費背景請求，切回圖庫頁 show() 時立刻刷新
  h.app.page = 'gen';
  const beforeCalls = h.apiCalls.filter((u) => u.startsWith('/api/gallery?')).length;
  h.setServerData({ total: 1, items: [img2] });
  h.onGalleryChange({ type: 'gallery', op: 'trash' });
  await h.flushTimers();
  assert.equal(h.apiCalls.filter((u) => u.startsWith('/api/gallery?')).length, beforeCalls);

  h.app.page = 'gallery';
  await h.show();
  assert.deepEqual(Array.from(h.getItems(), (x) => x.id), [2]);
  assert.equal(grid.replaceCount, 4);
});
