// node --test tests/assets_categories.test.cjs
// 驗證提示詞片段庫的資料夾分類管理（新增空分類、改名/合併遷移、刪除歸未分類）與片段抽屜同步
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function element(tag, attrs = {}, ...children) {
  return Object.assign({
    tag, children: children.filter((c) => c != null), value: '', checked: false, disabled: false, hidden: false,
    style: {}, classList: { add() {}, toggle() {} }, focus() {}, select() {}, remove() { this.removed = true; },
    removeAttribute() {}, setAttribute() {},
    append(...kids) { this.children.push(...kids.filter((c) => c != null)); },
    replaceChildren(...kids) { this.children = kids.filter((c) => c != null); },
    addEventListener() {},
    querySelector(sel) { const cls = sel.replace(/^\./, ''); return walk(this).find((e) => String(e.class || '').split(/\s+/).includes(cls)) || null; },
    querySelectorAll() { return walk(this).filter((e) => ['button', 'input', 'select', 'textarea'].includes(e.tag)); },
  }, attrs);
}
function walk(root) {
  return (root.children || []).flatMap((c) => c && typeof c === 'object' ? [c, ...walk(c)] : []);
}

function harness(initial = [], settings = new Map(), intercept = () => {}) {
  let records = structuredClone(initial);
  const nodes = new Map(), calls = [], messages = [], events = [], listeners = new Map();
  const node = (id) => {
    id = id.replace(/^#/, '');
    if (!nodes.has(id)) nodes.set(id, element('input'));
    return nodes.get(id);
  };
  const body = element('body');
  const globals = {
    structuredClone, Event,
    store: { get: (k, d) => structuredClone(settings.has(k) ? settings.get(k) : d), set: (k, v) => settings.set(k, structuredClone(v)) },
    el: element, $: node, toast: (m) => messages.push(m), confirm: () => true, prompt: () => null,
    pickFile: async () => null, makeDrop() {}, pickFromGallery() {}, openModal() {}, closeModal() {}, app: {},
    document: {
      getElementById: node, body,
      addEventListener(type, fn) { if (!listeners.has(type)) listeners.set(type, []); listeners.get(type).push(fn); },
      dispatchEvent(e) { events.push(e.type); for (const fn of listeners.get(e.type) || []) fn(e); },
      documentElement: { lang: 'zh-Hans' },
    },
    api: async (url, options) => {
      calls.push([url, options?.json]);
      await intercept(url, options);
      if (!options) return structuredClone(records);
      assert.equal(url, '/api/lib');
      const patch = structuredClone(options.json);
      const old = records.find((it) => it.id === patch.id);
      const updated = { ...old, ...patch, id: patch.id || records.length + 1 };
      if (old) records[records.indexOf(old)] = updated;
      else records.push(updated);
      return structuredClone(updated);
    },
  };
  function loadModule(file, exposed, extras = {}) {
    const source = fs.readFileSync(path.join(__dirname, '../ui/js', file), 'utf8')
      .replace(/^import .*;\r?\n/gm, '').replace(/^export /gm, '');
    const context = vm.createContext({ ...globals, ...extras });
    vm.runInContext(source + `\nglobalThis.subject = {${exposed}};`, context, { filename: file });
    return context.subject;
  }
  const subject = loadModule('assets.js', `init, load, list, open, newOne, collect, addFolder, changeFolder, manageFolders,
    folderNames, folderLabel, orderedFolders, sortTags, SNIPPET_FOLDERS, KIND_NAME,
    selection: () => activeFolder, setFolder: (f) => { activeFolder = f; }`);
  subject.init();
  return { subject, loadModule, node, body, settings, calls, messages, events, records: () => records };
}

const snippet = (id, folder = '', tags = [], text = '1girl') => ({
  id, kind: 'snippet', name: '片段' + id, folder, tags, data: { text },
});
const button = (root, text) => walk(root).find((e) => e.tag === 'button' && e.children.join('') === text);

test('新增空分類並持久保存，重新載入仍存在且新增片段自動套用', async () => {
  const h = harness();
  h.subject.manageFolders();
  const modal = h.body.children.at(-1);
  walk(modal).find((e) => e.tag === 'input').value = '新畫風';
  await button(modal, '＋ 新增分類').onclick();
  assert.ok(h.subject.folderNames().includes('新畫風'));

  const reloaded = harness([], h.settings);
  await reloaded.subject.load();
  assert.ok(reloaded.subject.folderNames().includes('新畫風'));
  reloaded.subject.setFolder('新畫風');
  reloaded.subject.newOne();
  assert.equal(reloaded.node('asFolder').value, '新畫風');
});

test('分類改名與刪除：改名批次遷移下屬片段，刪除將片段移至未分類並保留內容', async () => {
  const h = harness([snippet(1, '舊分類', ['收藏']), snippet(2, '其他')]);
  await h.subject.load();
  h.subject.open(h.records()[0]);

  await h.subject.changeFolder('舊分類', '新分類');
  assert.equal(h.records()[0].folder, '新分類');
  assert.equal(h.records()[1].folder, '其他');
  assert.equal(h.node('asFolder').value, '新分類');

  await h.subject.changeFolder('新分類', null);
  assert.equal(h.records()[0].folder, '');
  assert.equal(h.records()[0].data.text, '1girl');
  assert.equal(h.subject.folderNames().includes('新分類'), false);
});

test('分類名稱拒絕空白、逗號、換行或開頭 # 與重複名', async () => {
  const h = harness([snippet(1, '厚涂')]);
  await h.subject.load();
  for (const bad of ['', '   ', 'a,b', 'a\nb', '#tag', '厚涂']) {
    assert.throws(() => h.subject.addFolder(bad));
  }
});

test('未分類與名為「未分類」的自訂資料夾可明確區分', async () => {
  const h = harness([snippet(1, ''), snippet(2, '未分類')]);
  await h.subject.load();
  assert.equal(h.subject.folderLabel(''), '未分類（無資料夾）');
  assert.equal(h.subject.folderLabel('未分類'), '未分類');
});

test('片段抽屜展開即一級顯示資料夾與標籤篩選，並隨片段庫即時同步', async () => {
  const settings = new Map([['assetDrawer', true]]);
  const h = harness([
    snippet(1, '少女', ['收藏', '常用'], 'cute girl'),
    snippet(2, '厚涂', ['画师串'], 'impasto'),
  ], settings);
  await h.subject.load();

  const toggled = [];
  const box = element('div');
  const drawer = h.loadModule('assetdrawer.js', 'mount', { assets: h.subject });
  drawer.mount(box, {
    family: () => 'anima',
    has: (t) => toggled.includes(t),
    toggle: (t) => {
      const i = toggled.indexOf(t);
      if (i >= 0) { toggled.splice(i, 1); return false; }
      toggled.push(t);
      return true;
    },
  });
  await new Promise(setImmediate);

  const chipTexts = walk(box).filter((e) => e.tag === 'button' && String(e.class || '').includes('chip')).map((b) => b.children.join(''));
  assert.ok(chipTexts.some((t) => t.startsWith('全部 2')));
  assert.ok(chipTexts.some((t) => t.startsWith('少女 1')));
  assert.ok(chipTexts.some((t) => t.startsWith('厚涂 1')));
  assert.ok(chipTexts.some((t) => t.startsWith('#收藏')));
  assert.equal(chipTexts.some((t) => t.includes('角色') || t.includes('場景')), false);

  // 點擊片段卡片可切換加入／移出提示詞
  const card = walk(box).find((e) => e.tag === 'button' && String(e.class || '').includes('adr-card'));
  assert.ok(card, '應渲染出片段卡片');
  card.onclick();
  assert.equal(toggled.length, 1);
  card.onclick();
  assert.equal(toggled.length, 0);

  // 片段庫新增空分類時，抽屜自動同步出現
  h.subject.addFolder('光影');
  await new Promise(setImmediate);
  const updatedChips = walk(box).filter((e) => e.tag === 'button' && String(e.class || '').includes('chip')).map((b) => b.children.join(''));
  assert.ok(updatedChips.some((t) => t.startsWith('光影 0')));
});
