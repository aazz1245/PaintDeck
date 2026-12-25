const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function makeNode(tag, attrs = {}) {
  const listeners = new Map();
  const children = [];
  const classSet = new Set();
  const attrMap = new Map();
  const node = {
    nodeType: 1,
    tagName: String(tag || 'DIV').toUpperCase(),
    parentNode: null,
    children,
    style: {},
    value: '',
    checked: false,
    hidden: false,
    disabled: false,
    title: '',
    textContent: '',
    options: [],
    dataset: {},
    classList: {
      add: (...cs) => cs.forEach((c) => c && classSet.add(c)),
      remove: (...cs) => cs.forEach((c) => classSet.delete(c)),
      contains: (c) => classSet.has(c),
      toggle: (c, force) => {
        if (force === undefined) return classSet.has(c) ? (classSet.delete(c), false) : (classSet.add(c), true);
        if (force) classSet.add(c); else classSet.delete(c);
        return !!force;
      },
    },
    get className() { return [...classSet].join(' '); },
    set className(v) { classSet.clear(); String(v || '').split(/\s+/).filter(Boolean).forEach((c) => classSet.add(c)); },
    setAttribute(k, v) {
      attrMap.set(k, String(v));
      if (k === 'type') this.type = String(v);
      if (k === 'value') this.value = String(v);
      if (k === 'checked') this.checked = true;
      if (k === 'title') this.title = String(v);
      if (k.startsWith('data-')) this.dataset[k.slice(5)] = String(v);
    },
    getAttribute(k) { return attrMap.has(k) ? attrMap.get(k) : null; },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const list = listeners.get(type);
      if (!list) return;
      const idx = list.indexOf(fn);
      if (idx >= 0) list.splice(idx, 1);
    },
    remove() {
      if (!this.parentNode) return;
      const idx = this.parentNode.children.indexOf(this);
      if (idx >= 0) this.parentNode.children.splice(idx, 1);
      this.parentNode = null;
    },
    dispatch(type, event = {}) {
      let stopped = false;
      let prevented = false;
      const ev = {
        type,
        button: event.button ?? 0,
        key: event.key || '',
        target: event.target || this,
        currentTarget: this,
        clientX: event.clientX ?? 0,
        clientY: event.clientY ?? 0,
        preventDefault() { prevented = true; },
        stopPropagation() { stopped = true; },
        get defaultPrevented() { return prevented; },
        get propagationStopped() { return stopped; },
      };
      for (const fn of [...(listeners.get(type) || [])]) fn(ev);
      if (!stopped && this.parentNode && typeof this.parentNode.dispatch === 'function') {
        this.parentNode.dispatch(type, { ...event, target: ev.target });
      }
      return ev;
    },
    append(...items) {
      for (const item of items.flat()) {
        if (item == null) continue;
        if (typeof item === 'object' && item.nodeType === 1) {
          item.parentNode = this;
          children.push(item);
        } else {
          this.textContent += String(item);
        }
      }
    },
    matches(selector) {
      const parts = selector.split(',').map((s) => s.trim()).filter(Boolean);
      return parts.some((p) => {
        if (p.startsWith('.')) {
          return p.split('.').filter(Boolean).every((c) => classSet.has(c));
        }
        const m = p.match(/^([a-z]+)(\[type=([^\]]+)\])?$/i);
        if (m) {
          if (this.tagName !== m[1].toUpperCase()) return false;
          if (m[3] && this.type !== m[3].replace(/^["']|["']$/g, '')) return false;
          return true;
        }
        return false;
      });
    },
    closest(selector) {
      let cur = this;
      while (cur) {
        if (typeof cur.matches === 'function' && cur.matches(selector)) return cur;
        cur = cur.parentNode;
      }
      return null;
    },
    querySelectorAll(selector) {
      const out = [];
      const walk = (n) => {
        for (const c of n.children) {
          if (c.matches(selector)) out.push(c);
          walk(c);
        }
      };
      walk(this);
      return out;
    },
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; },
    getBoundingClientRect() {
      const idx = this.parentNode ? this.parentNode.children.indexOf(this) : 0;
      const top = Math.max(0, idx) * 40;
      return { top, bottom: top + 34, height: 34, left: 0, right: 300, width: 300 };
    },
  };
  Object.defineProperty(node, 'innerHTML', {
    get: () => '',
    set: () => { children.length = 0; node.textContent = ''; },
  });
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') node.className = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null && v !== false) node.setAttribute(k, v === true ? '' : v);
  }
  return node;
}

function makeHarness() {
  const doc = makeNode('document');
  doc.body = makeNode('body');
  doc.append(doc.body);
  const byId = new Map();
  const saved = new Map();
  const get = (sel) => {
    const id = sel.startsWith('#') ? sel.slice(1) : sel;
    if (!byId.has(id)) {
      const n = makeNode('div');
      if (id === 'width') n.value = '1024';
      if (id === 'height') n.value = '1024';
      if (id === 'steps') n.value = '8';
      if (id === 'cfg') n.value = '1';
      if (id === 'sampler') n.value = 'euler';
      if (id === 'scheduler') n.value = 'simple';
      if (id === 'model') n.value = 'krea2_anime_tuned_turbo_fp8_scaled.safetensors';
      byId.set(id, n);
    }
    return byId.get(id);
  };
  const el = (tag, attrs = {}, ...kids) => {
    const n = makeNode(tag, attrs);
    n.append(...kids);
    return n;
  };
  let saveCalls = 0;
  const context = vm.createContext({
    document: doc,
    $: get,
    $$: () => [],
    el,
    debounce: (fn) => (...a) => fn(...a),
    refs: { get: () => [] },
    promptx: {},
    promptsec: { forModel: (s) => s || '' },
    library: { fillPickers() {} },
    loras: { getLoraInfo: () => null },
    pe: { paramsFor: () => ({}), refreshTask() {} },
    toast: () => {},
    store: {
      get: (k, d) => structuredClone(saved.has(k) ? saved.get(k) : d),
      set: (k, v) => {
        if (k === 'form') saveCalls++;
        saved.set(k, structuredClone(v));
      },
    },
    app: {
      state: {
        settings: {},
        models: {
          loras: [
            { name: 'krea2\\a.safetensors', family: 'krea2', triggers: ['trig_a'] },
            { name: 'krea2\\b.safetensors', family: 'krea2', triggers: ['trig_b'] },
            { name: 'krea2\\c.safetensors', family: 'krea2', triggers: ['trig_c'] },
            { name: 'krea2\\d.safetensors', family: 'krea2', triggers: ['trig_d'] },
          ],
          unet_family: {
            'krea2_anime_tuned_turbo_fp8_scaled.safetensors': 'krea2',
          },
        },
      },
    },
  });
  const raw = fs.readFileSync(path.join(__dirname, '../ui/js/gen.js'), 'utf8');
  const source = raw.replace(/^import .*;\r?\n/gm, '').replace(/^export \{.*\};\r?\n/gm, '').replace(/^export /gm, '');
  vm.runInContext(
    source +
      '\nrenderTrig = () => {};\n' +
      'globalThis.subject = { S, moveLora, renderLoras, collectParams, triggerWords };',
    context,
  );
  return {
    doc,
    get,
    saved,
    get saveCalls() { return saveCalls; },
    resetSaveCalls() { saveCalls = 0; },
    ...context.subject,
  };
}

test('moveLora 正確處理前移、後移、插在目標前後與邊界條件，並同步提交與觸發詞順序', () => {
  const h = makeHarness();
  h.S.loras = [
    { name: 'krea2\\a.safetensors', title: 'A', strength: 0.6, enabled: true },
    { name: 'krea2\\b.safetensors', title: 'B', strength: 0.4, enabled: true },
    { name: 'krea2\\c.safetensors', title: 'C', strength: 0.25, enabled: true },
    { name: 'krea2\\d.safetensors', title: 'D', strength: 0.3, enabled: true },
  ];
  h.renderLoras();
  h.resetSaveCalls();

  // 把 A(0) 拖到 C(2) 之前 -> [B, A, C, D]
  assert.equal(h.moveLora(0, 2, false), true);
  assert.deepEqual(Array.from(h.S.loras, (x) => x.title), ['B', 'A', 'C', 'D']);
  assert.equal(h.saveCalls, 1);

  // 把 B(0) 拖到 C(2) 之後 -> [A, C, B, D]
  assert.equal(h.moveLora(0, 2, true), true);
  assert.deepEqual(Array.from(h.S.loras, (x) => x.title), ['A', 'C', 'B', 'D']);
  assert.equal(h.saveCalls, 2);

  // 把 D(3) 拖到 A(0) 之前 -> [D, A, C, B]
  assert.equal(h.moveLora(3, 0, false), true);
  assert.deepEqual(Array.from(h.S.loras, (x) => x.title), ['D', 'A', 'C', 'B']);
  assert.equal(h.saveCalls, 3);

  // 原地未變不重繪也不存檔
  assert.equal(h.moveLora(0, 1, false), false);
  assert.equal(h.moveLora(1, 0, true), false);
  assert.equal(h.moveLora(-1, 2, false), false);
  assert.equal(h.moveLora(0, 99, true), false);
  assert.equal(h.saveCalls, 3);

  // 提交參數、持久化與觸發詞順序同步跟隨新順序
  assert.deepEqual(Array.from(h.saved.get('form').loras, (x) => x.title), ['D', 'A', 'C', 'B']);
  assert.deepEqual(
    Array.from(h.collectParams().loras, (x) => x.name),
    ['krea2\\d.safetensors', 'krea2\\a.safetensors', 'krea2\\c.safetensors', 'krea2\\b.safetensors'],
  );
  assert.deepEqual(Array.from(h.triggerWords()), ['trig_d', 'trig_a', 'trig_c', 'trig_b']);
});

test('Pointer Events 拖曳：不干擾滑塊與按鈕、按手柄或名稱拖動可排序、Esc 可取消', () => {
  const h = makeHarness();
  h.S.loras = [
    { name: 'krea2\\a.safetensors', title: 'A', strength: 0.6, enabled: true },
    { name: 'krea2\\b.safetensors', title: 'B', strength: 0.4, enabled: false },
    { name: 'krea2\\c.safetensors', title: 'C', strength: 0.3, enabled: true },
  ];
  h.renderLoras();
  const stack = h.get('loraStack');
  const rows = stack.querySelectorAll('.lora-item');
  assert.equal(rows.length, 3);

  for (const r of rows) {
    assert.ok(r.querySelector('.lora-grip'), '應包含 .lora-grip 拖曳手柄');
    assert.equal(r.classList.contains('can-drag'), true);
  }

  // 在滑塊、數值框、核取方塊、按鈕上按下不啟動拖曳
  for (const sel of ['input[type=range]', 'input[type=number]', 'input[type=checkbox]', 'button']) {
    const ctrl = rows[0].querySelector(sel);
    assert.ok(ctrl, `應存在 ${sel}`);
    const pd = rows[0].dispatch('pointerdown', { target: ctrl, clientX: 50, clientY: 10 });
    assert.equal(pd.defaultPrevented, false, `按下 ${sel} 不應攔截事件`);
    h.doc.dispatch('pointermove', { clientX: 50, clientY: 110 });
    assert.equal(rows[0].classList.contains('dragging'), false, `在 ${sel} 拖曳不應進入排序態`);
    assert.equal(h.doc.body.querySelector('.lora-drag-ghost'), null);
    h.doc.dispatch('pointerup', { clientX: 50, clientY: 110 });
  }

  // 按住第 3 張(C) 手柄並向上拖到第 1 張(A) 上半區 -> [C, A, B]
  const grip2 = rows[2].querySelector('.lora-grip');
  const pd2 = rows[2].dispatch('pointerdown', { target: grip2, clientX: 12, clientY: 96 });
  assert.equal(pd2.defaultPrevented, true);
  h.doc.dispatch('pointermove', { clientX: 12, clientY: 5 });
  assert.equal(rows[2].classList.contains('dragging'), true);
  assert.equal(h.doc.body.classList.contains('lora-dragging'), true);
  assert.ok(h.doc.body.querySelector('.lora-drag-ghost'), '拖動時應產生跟手浮影');
  assert.equal(rows[0].classList.contains('before'), true);
  assert.equal(rows[0].classList.contains('after'), false);

  h.doc.dispatch('pointerup', { clientX: 12, clientY: 5 });
  assert.equal(h.doc.body.classList.contains('lora-dragging'), false);
  assert.equal(h.doc.body.querySelector('.lora-drag-ghost'), null);
  assert.deepEqual(Array.from(h.S.loras, (x) => x.title), ['C', 'A', 'B']);

  // 按住第 1 張(C) 名稱拖到第 3 張(B) 下半區 -> [A, B, C]
  const rows2 = stack.querySelectorAll('.lora-item');
  const nm0 = rows2[0].querySelector('.nm');
  rows2[0].dispatch('pointerdown', { target: nm0, clientX: 80, clientY: 16 });
  h.doc.dispatch('pointermove', { clientX: 80, clientY: 110 });
  assert.equal(rows2[2].classList.contains('after'), true);
  h.doc.dispatch('pointerup', { clientX: 80, clientY: 110 });
  assert.deepEqual(Array.from(h.S.loras, (x) => x.title), ['A', 'B', 'C']);

  // 拖動中按 Esc 取消，順序保持不變
  const rows3 = stack.querySelectorAll('.lora-item');
  rows3[0].dispatch('pointerdown', { target: rows3[0].querySelector('.lora-grip'), clientX: 12, clientY: 16 });
  h.doc.dispatch('pointermove', { clientX: 12, clientY: 110 });
  assert.equal(rows3[0].classList.contains('dragging'), true);
  h.doc.dispatch('keydown', { key: 'Escape' });
  assert.equal(rows3[0].classList.contains('dragging'), false);
  assert.equal(h.doc.body.querySelector('.lora-drag-ghost'), null);
  h.doc.dispatch('pointerup', { clientX: 12, clientY: 110 });
  assert.deepEqual(Array.from(h.S.loras, (x) => x.title), ['A', 'B', 'C']);

  // 提交參數略過停用的 B，順序為 A -> C
  assert.deepEqual(
    Array.from(h.collectParams().loras, (x) => x.name),
    ['krea2\\a.safetensors', 'krea2\\c.safetensors'],
  );
});
