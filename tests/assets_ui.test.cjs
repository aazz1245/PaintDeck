// node --test tests/assets_ui.test.cjs
// 驗證提示詞片段編輯器併發鎖定、封面縮圖上傳防競態、圖庫存為片段與錯誤恢復
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
function element(tag, attrs = {}, ...children) {
  return Object.assign({
    tag, value: '', checked: false, disabled: false, children: children.filter((c) => c != null), hidden: false,
    classList: { add() {}, toggle() {} }, focus() {}, remove() {}, removeAttribute() {}, setAttribute() {},
    append(...kids) { this.children.push(...kids.filter((c) => c != null)); },
    replaceChildren(...kids) { this.children = kids.filter((c) => c != null); },
    addEventListener() {}, dispatchEvent() {}, querySelectorAll() { return []; },
  }, attrs);
}
function moduleContext(file, globals, exposed) {
  const source = fs.readFileSync(path.join(__dirname, '../ui/js', file), 'utf8')
    .replace(/^import .*;\r?\n/gm, '').replace(/^export /gm, '');
  const context = vm.createContext({
    structuredClone, console, Event, FormData,
    store: { get: (k, d) => d, set() {} },
    ...globals,
  });
  vm.runInContext(source + `\nglobalThis.subject = {${exposed}};`, context, { filename: file });
  return context.subject;
}
function editor(api, extras = {}) {
  const nodes = new Map();
  const node = (id) => {
    id = id.replace(/^#/, '');
    if (!nodes.has(id)) nodes.set(id, element('input'));
    return nodes.get(id);
  };
  node('asForm').querySelectorAll = () => [...nodes.values()].filter((e) => e !== node('asForm'));
  const messages = [];
  const subject = moduleContext('assets.js', {
    api, el: element, $: node, toast: (s) => messages.push(s), app: { showPage() {} },
    pickFile: async () => null, makeDrop() {}, pickFromGallery() {}, openModal() {}, closeModal() {},
    document: { getElementById: node, addEventListener() {}, dispatchEvent() {}, body: element('body') },
    ...extras,
  }, 'open, newOne, save, collect, init, saveFromGallery, current: () => cur, pendingThumb: () => pendingThumb');
  return { subject, node, messages };
}

const snip = (id, name, text = 'masterpiece, 1girl') => ({
  id, kind: 'snippet', name, folder: '少女', family: 'any', tags: [], fav: 0, note: '', has_thumb: false, data: { text },
});

test('儲存期間固定表單與對象，連按不重複新增', async () => {
  const reply = deferred(), calls = [];
  const e = editor((url, opts) => { calls.push([url, opts.json]); return reply.promise; });
  e.subject.newOne();
  e.node('asName').value = '柔光片段';
  e.node('asText').value = 'soft light, backlit';

  const saving = e.subject.save();
  assert.equal(e.node('asName').disabled, true);
  e.subject.open(snip(2, '另一個'));
  e.subject.newOne();
  await e.subject.save();
  assert.equal(calls.length, 1);
  assert.equal(e.node('asName').value, '柔光片段');

  reply.resolve(snip(1, '柔光片段', 'soft light, backlit'));
  await saving;
  assert.equal(e.subject.current().id, 1);
  assert.equal(e.node('asName').disabled, false);
});

test('儲存失敗保留輸入並解除停用', async () => {
  const e = editor(async () => { throw Error('DB failed'); });
  e.subject.open(snip(1, 'A', '1girl'));
  e.node('asName').value = 'edited';
  e.node('asText').value = '1girl, smile';
  assert.equal(await e.subject.save(), null);
  assert.equal(e.node('asName').value, 'edited');
  assert.equal(e.node('asName').disabled, false);
  assert.deepEqual(e.messages, ['DB failed']);
});

test('開檔視窗等待期間切換片段，不把舊選的縮圖套到新片段上', async () => {
  const picked = deferred(), calls = [];
  const e = editor(async (url) => { calls.push(url); return { id: 99 }; }, {
    pickFile: () => picked.promise,
  });
  e.subject.init();
  e.subject.open(snip(1, 'A'));
  const picking = e.node('asThumbUp').onclick();
  e.subject.open(snip(2, 'B'));
  picked.resolve(new Blob(['img']));
  await picking;
  assert.equal(e.subject.current().id, 2);
  assert.equal(calls.length, 0);
  assert.equal(e.subject.pendingThumb().imageId, null);
});

test('存檔時正確帶入待存封面 image_id 與清除縮圖標記', async () => {
  const calls = [];
  const e = editor(async (url, opts) => {
    calls.push([url, opts?.json]);
    return { ...snip(1, 'A'), has_thumb: !opts?.json?.thumb };
  });
  e.subject.init();
  e.subject.open(snip(1, 'A'));
  e.node('asThumbClear').onclick();
  assert.equal(e.subject.collect().thumb, null);
  await e.subject.save();
  assert.equal(calls[0][1].thumb, null);
  assert.equal(calls[0][1].kind, 'snippet');
});

test('圖庫「存為提示詞片段」自動帶入圖片提示詞並以該圖作為封面縮圖', async () => {
  const saved = [];
  const e = editor(async (url, opts) => {
    if (!opts) return [];
    saved.push([url, opts.json]);
    return snip(10, opts.json.name, opts.json.data.text);
  });
  await e.subject.saveFromGallery({ id: 42, name: 'sunset.png', prompt: 'sunset, beach, warm glow' });
  assert.equal(e.node('asSaveName').value, 'sunset');
  assert.equal(e.node('asSaveText').value, 'sunset, beach, warm glow');
  assert.equal(e.node('asSaveWithThumb').checked, true);

  e.node('asSaveFolder').value = '厚涂';
  e.node('asSaveTags').value = '收藏, 常用';
  await e.node('asSaveGo').onclick();
  assert.equal(saved[0][0], '/api/lib');
  assert.equal(saved[0][1].kind, 'snippet');
  assert.equal(saved[0][1].folder, '厚涂');
  assert.equal(saved[0][1].image_id, 42);
  assert.deepEqual([...saved[0][1].tags], ['收藏', '常用']);
});

test('assetdrawer.js 維持匯出 appendTo（供導演台、漫畫、H3、助手等頁面初始化使用）', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'ui', 'js', 'assetdrawer.js'), 'utf8');
  assert.match(src, /export function appendTo\(ta\)/);
  const start = src.indexOf('export function appendTo');
  const ctx = { Event: function (type, opts) { this.type = type; this.opts = opts; } };
  vm.runInNewContext(src.slice(start).replace('export ', ''), ctx);
  let fired = 0;
  const ta = { value: 'hello  ', dispatchEvent() { fired++; } };
  const fn = ctx.appendTo(ta);
  fn('world');
  assert.equal(ta.value, 'hello\nworld');
  assert.equal(fired, 1);
});
