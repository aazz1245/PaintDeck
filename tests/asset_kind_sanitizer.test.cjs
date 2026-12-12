// node --test tests/asset_kind_sanitizer.test.cjs
// 驗證重構後的「提示詞片段庫」：僅保留 snippet，徹底移除 9 個無用大類，資料夾即為一級分類
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function element(tag, attrs = {}, ...children) {
  return Object.assign({
    tag, value: '', checked: false, disabled: false, children: children.filter((c) => c != null), hidden: false,
    classList: { add() {}, toggle() {} }, focus() {}, remove() {}, removeAttribute() {},
    setAttribute() {},
    append(...kids) { this.children.push(...kids.filter((c) => c != null)); },
    replaceChildren(...kids) { this.children = kids.filter((c) => c != null); },
    addEventListener() {}, dispatchEvent() {}, querySelectorAll() { return []; },
  }, attrs);
}

function walk(root) {
  return (root.children || []).flatMap((c) => c && typeof c === 'object' ? [c, ...walk(c)] : []);
}

function moduleContext(file, globals, exposed) {
  const source = fs.readFileSync(path.join(__dirname, '../ui/js', file), 'utf8')
    .replace(/^import .*;\r?\n/gm, '').replace(/^export /gm, '');
  const context = vm.createContext({ structuredClone, console, Event, store: { get: (k, d) => d, set() {} }, ...globals });
  vm.runInContext(source + `\nglobalThis.subject = {${exposed}};`, context, { filename: file });
  return context.subject;
}

test('assets.js: 僅管理 snippet（提示詞片段），過濾掉其他為 0 的歷史類型', async () => {
  const nodes = new Map();
  const node = (id) => { if (!nodes.has(id)) nodes.set(id, element('input')); return nodes.get(id); };
  const mockRecords = [
    { id: 1, kind: 'snippet', name: '柔光', folder: '厚涂', tags: ['常用'], data: { text: 'soft lighting' } },
    { id: 2, kind: 'char', name: '舊角色', folder: '', tags: [], data: {} },
    { id: 3, kind: 'set', name: '整套設定', folder: '', tags: [], data: {} },
  ];
  const sub = moduleContext('assets.js', {
    api: async () => mockRecords, el: element, $: node, toast() {}, app: {},
    pickFile: async () => null, makeDrop() {}, pickFromGallery() {}, openModal() {}, closeModal() {},
    document: { getElementById: node, addEventListener() {}, dispatchEvent() {}, body: element('body') },
  }, 'KINDS, SNIPPET_FOLDERS, load, list, collect, newOne');

  assert.deepEqual([...sub.KINDS.map(([k]) => k)], ['snippet'], 'KINDS 僅應包含 snippet');
  await sub.load();
  const list = await sub.list();
  assert.equal(list.length, 1);
  assert.equal(list[0].name, '柔光');
  assert.equal(list[0].kind, 'snippet');

  sub.newOne();
  node('asName').value = '新片段';
  node('asText').value = '1girl, smile';
  assert.equal(sub.collect().kind, 'snippet');
});

test('assets.js: 資料夾直接顯示於一級分類列，不再出現角色/場景等無用主分類', async () => {
  const nodes = new Map();
  const node = (id) => { if (!nodes.has(id)) nodes.set(id, element('input')); return nodes.get(id); };
  const mockRecords = [
    { id: 1, kind: 'snippet', name: 'A', folder: '少女', tags: ['收藏'], data: { text: 'girl' } },
    { id: 2, kind: 'snippet', name: 'B', folder: '萝莉', tags: [], data: { text: 'loli' } },
  ];
  const sub = moduleContext('assets.js', {
    api: async () => mockRecords, el: element, $: node, toast() {}, app: {},
    pickFile: async () => null, makeDrop() {}, pickFromGallery() {}, openModal() {}, closeModal() {},
    document: { getElementById: node, addEventListener() {}, dispatchEvent() {}, body: element('body') },
  }, 'load');

  await sub.load();
  const folderRow = node('asKinds').children[0];
  const labels = walk(folderRow).filter((e) => e.tag === 'button').map((b) => b.children.join(''));
  assert.ok(labels.some((s) => s.startsWith('全部')));
  assert.ok(labels.some((s) => s.startsWith('少女')));
  assert.ok(labels.some((s) => s.startsWith('萝莉')));
  assert.equal(labels.some((s) => s.includes('角色') || s.includes('場景') || s.includes('道具')), false);
});

test('assets.js: 在某資料夾下點「＋ 新增片段」直接在右側直編並帶入該資料夾與已選標籤', async () => {
  const nodes = new Map();
  const node = (id) => { if (!nodes.has(id)) nodes.set(id, element('input')); return nodes.get(id); };
  const sub = moduleContext('assets.js', {
    api: async () => [], el: element, $: node, toast() {}, app: {},
    pickFile: async () => null, makeDrop() {}, pickFromGallery() {}, openModal() {}, closeModal() {},
    document: { getElementById: node, addEventListener() {}, dispatchEvent() {}, body: element('body') },
  }, 'addFolder, newOne, current: () => cur');

  sub.addFolder('少女');
  sub.newOne();
  assert.equal(sub.current().kind, 'snippet');
  assert.equal(sub.current().folder, '少女');
  assert.equal(node('asFolder').value, '少女');
  assert.equal(node('asForm').hidden, false);
});
