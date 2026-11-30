const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function element(tag = 'input', attrs = {}, ...children) {
  return Object.assign({ tagName: tag.toUpperCase(), type: 'text', value: '', checked: false, hidden: false,
    children, options: [], classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    append(...items) { this.children.push(...items); this.options.push(...items.filter(x => x.tagName === 'OPTION')); },
    replaceChildren(...items) { this.children = []; this.options = []; this.value = ''; this.append(...items); },
    setAttribute() {}, removeAttribute() {}, querySelector() { return null; },
  }, attrs);
}

function controls() {
  const nodes = new Map(), saved = {};
  const node = (id) => {
    if (!nodes.has(id)) nodes.set(id, element());
    return nodes.get(id);
  };
  for (const id of ['ctrlType', 'ctrlPre', 'ctrlModel', 'ctrlPreModel', 'model']) node(id).tagName = 'SELECT';
  const html = fs.readFileSync(path.join(__dirname, '../ui/index.html'), 'utf8');
  for (const id of ['ctrlType', 'ctrlPre']) {
    const select = html.match(new RegExp(`<select[^>]*id="${id}"[^>]*>([\\s\\S]*?)</select>`))[1];
    for (const match of select.matchAll(/<option value="([^"]+)"/g)) node(id).append(element('option', { value: match[1] }));
  }
  for (const id of ['ctrlOn', 'ctrlInvert']) node(id).type = 'checkbox';
  node('ctrlType').value = 'any'; node('ctrlPre').value = 'canny';
  node('model').value = 'janima29b.safetensors'; node('ctrlStr').value = '1'; node('ctrlEnd').value = '0.45';
  const app = { state: { models: {
    control_patches: ['anima-lllite-any-test-like-v2.safetensors', 'anima-lllite-lineart-1.safetensors', 'line-v2.safetensors', 'anima-lllite-depth-1.safetensors'],
    control_remap: ['Anima-LLLite\\anima-lllite-depth-1.safetensors', 'Anima-LLLite\\depth-v2.safetensors'],
    control_depth: ['depth_anything_3_mono_large.safetensors', 'other-da3.safetensors'],
    control_depth_anything: ['depth_anything_vitl14.pth', 'depth_anything_vitb14.pth'],
    control_pose: ['sdpose_wholebody_fp16.safetensors'],
  } } };
  const source = fs.readFileSync(path.join(__dirname, '../ui/js/gen.js'), 'utf8')
    .replace(/^import .*;\r?\n/gm, '').replace(/^export /gm, '');
  const context = vm.createContext({ console, structuredClone, app, $: id => node(id.replace(/^#/, '')), $$: () => [], el: element,
    store: { get: (key, fallback) => saved[key] || fallback, set: (key, value) => { saved[key] = structuredClone(value); } },
    promptx: {}, promptsec: { forModel: (v) => v || '' }, refs: { get: () => [], set() {} }, pe: { paramsFor: () => ({}) },
  });
  vm.runInContext(source + `
    renderLoras = () => {}; modelHint = () => {}; renderLocked = () => {}; layCount = () => {};
    lay = { get: () => [], set() {} };
    globalThis.subject = { S, fillControlModels, rememberControlModels, controlTypeChanged, collectParams, collectForm, applyModeForm, paramsToForm };
  `, context, { filename: 'gen.js' });
  return { subject: context.subject, node, app, saved };
}

test('2.9B depth selects Auto Remap weights and Depth Anything with full control range', () => {
  const { subject: s, node } = controls();
  node('ctrlType').value = 'depth_remap';
  s.controlTypeChanged();
  assert.equal(node('ctrlPre').value, 'depth_anything');
  assert.equal(node('ctrlModel').value, 'Anima-LLLite\\anima-lllite-depth-1.safetensors');
  assert.equal(node('ctrlPreModel').value, 'depth_anything_vitl14.pth');
  assert.equal(node('ctrlInvert').checked, false);
  assert.equal(node('ctrlEnd').value, 1);
  assert.equal(node('ctrlSizeHint').hidden, false);
});

test('switching schemes retains each selected weight without mixing loader folders', () => {
  const { subject: s, node } = controls();
  node('ctrlType').value = 'lineart'; s.controlTypeChanged();
  node('ctrlModel').value = 'line-v2.safetensors'; s.rememberControlModels();
  node('ctrlType').value = 'depth_remap'; s.controlTypeChanged();
  node('ctrlModel').value = 'Anima-LLLite\\depth-v2.safetensors'; s.rememberControlModels();
  node('ctrlType').value = 'lineart'; s.controlTypeChanged();
  assert.equal(node('ctrlModel').value, 'line-v2.safetensors');
  node('ctrlType').value = 'depth_remap'; s.controlTypeChanged();
  assert.equal(node('ctrlModel').value, 'Anima-LLLite\\depth-v2.safetensors');
});

test('generation submits actual selected control and preprocessing models', () => {
  const { subject: s, node } = controls();
  node('ctrlType').value = 'depth_remap'; s.controlTypeChanged();
  node('ctrlOn').checked = true;
  node('ctrlModel').value = 'Anima-LLLite\\depth-v2.safetensors';
  node('ctrlPreModel').value = 'depth_anything_vitb14.pth';
  s.S.ctrl = { name: 'reference.png' };
  const p = s.collectParams();
  assert.equal(p.control.model, 'Anima-LLLite\\depth-v2.safetensors');
  assert.equal(p.control.preprocess_model, 'depth_anything_vitb14.pth');
  assert.equal(p.control.image, 'reference.png');
  assert.equal(p.control.start, 0);
  assert.equal(p.control.end, 1);
});

test('ready-made depth and Canny hide preprocessing weights and omit the parameter', () => {
  const { subject: s, node } = controls();
  for (const pre of ['none', 'canny']) {
    node('ctrlPre').value = pre; s.fillControlModels();
    assert.equal(node('ctrlPreModelRow').hidden, true);
    assert.equal('preprocess_model' in s.collectParams().control, false);
  }
});

test('mode form and library snapshots restore model selections', () => {
  const { subject: s, node } = controls();
  node('ctrlType').value = 'depth_remap'; s.controlTypeChanged();
  node('ctrlModel').value = 'Anima-LLLite\\depth-v2.safetensors';
  node('ctrlPreModel').value = 'depth_anything_vitb14.pth';
  const form = s.collectForm();
  s.applyModeForm({ ctrlType: 'lineart', ctrlPre: 'none', controlModels: { lineart: 'line-v2.safetensors' } });
  assert.equal(node('ctrlModel').value, 'line-v2.safetensors');
  s.applyModeForm(form);
  assert.equal(node('ctrlModel').value, 'Anima-LLLite\\depth-v2.safetensors');
  assert.equal(node('ctrlPreModel').value, 'depth_anything_vitb14.pth');
  assert.equal(form.controlModels.lineart, undefined);
});

test('image parameters saved to the library include the selected control scheme and weights', () => {
  const { subject: s } = controls();
  const form = s.paramsToForm({ control: { enabled: true, type: 'depth_remap', preprocess: 'depth_anything', model: 'chosen.safetensors', preprocess_model: 'depth_anything_vitb14.pth', strength: 0.8, end: 1 } });
  assert.equal(form.ctrlType, 'depth_remap');
  assert.equal(form.controlModels.depth_remap, 'chosen.safetensors');
  assert.equal(form.controlPreModels.depth_anything, 'depth_anything_vitb14.pth');
  assert.equal(form.ctrlStr, 0.8);
});

test('reconnecting resolves a default basename and preserves an unavailable custom selection', () => {
  const { subject: s, node } = controls();
  node('ctrlType').value = 'depth_remap'; node('ctrlPre').value = 'none';
  s.S.controlModels.depth_remap = 'anima-lllite-depth-1.safetensors';
  s.fillControlModels();
  assert.equal(node('ctrlModel').value, 'Anima-LLLite\\anima-lllite-depth-1.safetensors');
  s.S.controlModels.depth_remap = 'my-missing-model.safetensors';
  s.fillControlModels();
  assert.equal(node('ctrlModel').value, 'my-missing-model.safetensors');
  assert.match(node('ctrlModel').options.at(-1).children[0], /不在目前清單/);
});
