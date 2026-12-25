const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function makeEditor() {
  const nodes = new Map();
  const saved = new Map();
  const get = (id) => {
    if (!nodes.has(id)) {
      nodes.set(id, {
        value: '',
        checked: false,
        hidden: false,
        disabled: false,
        title: '',
        textContent: '',
        options: ['euler', 'euler_ancestral', 'normal', 'sgm_uniform', 'simple'].map((value) => ({ value })),
      });
    }
    return nodes.get(id);
  };
  const context = vm.createContext({
    $: get,
    $$: () => [],
    refs: { get: () => [] },
    promptx: {},
    library: { fillPickers() {} },
    loras: { getLoraInfo: () => null },
    pe: { refreshTask() {} },
    store: {
      get: (k, d) => structuredClone(saved.has(k) ? saved.get(k) : d),
      set: (k, v) => saved.set(k, structuredClone(v)),
    },
    app: {
      state: {
        settings: { negative: 'old default' },
        models: {
          loras: [
            { name: 'moss\\moss_base_turbo_v1.1_comfy_fused_qkv.safetensors', family: 'moss' },
          ],
          unet_family: {
            'moss_base_turbo_v1.1_int8_convrot.safetensors': 'moss',
            'moss_base_turbo_v1_bf16_stochastic.safetensors': 'moss',
            'OneObsession_BASE_v2-INT8.safetensors': 'moss',
            'moss_image_sft_int8_convrot.safetensors': 'moss',
            'anima-turbo-v1.2.safetensors': 'anima',
          },
        },
      },
    },
  });
  const raw = fs.readFileSync(path.join(__dirname, '../ui/js/gen.js'), 'utf8');
  const source = raw.replace(/^import .*;\r?\n/gm, '').replace(/^export \{.*\};\r?\n/gm, '').replace(/^export /gm, '');
  const binding = raw.match(/F\("model"\)\.onchange = [^\r\n]+/)[0];
  vm.runInContext(
    source +
      '\nrenderLoras = () => {}; swapCart = () => {}; syncSize = () => {}; familyUI = () => {}; syncWf = () => {};\n' +
      binding +
      '\nglobalThis.subject = { S, isMossTurbo, modelDefaults, modelHint, MODEL_PROMPTS };',
    context,
  );
  const choose = (model) => {
    get('#model').value = model;
    get('#model').onchange();
  };
  return {
    choose,
    get: (id) => get('#' + id),
    S: context.subject.S,
    isMossTurbo: context.subject.isMossTurbo,
    modelHint: context.subject.modelHint,
    defaults: context.subject.MODEL_PROMPTS,
  };
}

test('非 Turbo MOSS 的「MOSS 快速」與「MOSS 去色帶」UI 與邏輯已徹底移除', () => {
  const html = fs.readFileSync(path.join(__dirname, '../ui/index.html'), 'utf8');
  const genJs = fs.readFileSync(path.join(__dirname, '../ui/js/gen.js'), 'utf8');
  assert.doesNotMatch(html, /mossFastRow|id="mossFast"|mossDebandRow|id="mossDeband"/);
  assert.doesNotMatch(genJs, /MOSS_FAST|setMossFast|mossFast|fastLora|fastOn|fastPrevSteps|MOSS_DEBAND|setMossDeband|mossDeband|debandOn/);
});

test('MOSS-Image-Base Turbo v1.1 / v1 自動套用 10 步、CFG 1、euler + simple，切回普通 MOSS 恢復預設', () => {
  const e = makeEditor();
  e.choose('OneObsession_BASE_v2-INT8.safetensors');
  assert.equal(e.isMossTurbo(), false);
  assert.equal(Number(e.get('steps').value), 30);
  assert.equal(Number(e.get('cfg').value), 5);
  assert.equal(e.get('sampler').value, 'euler');
  assert.equal(e.get('scheduler').value, 'sgm_uniform');

  // 切到 MOSS-Image-Base Turbo v1.1 INT8
  e.choose('moss_base_turbo_v1.1_int8_convrot.safetensors');
  assert.equal(e.isMossTurbo(), true);
  assert.equal(Number(e.get('steps').value), 10);
  assert.equal(Number(e.get('cfg').value), 1);
  assert.equal(e.get('sampler').value, 'euler');
  assert.equal(e.get('scheduler').value, 'simple');
  assert.match(e.get('modelHint').textContent, /MOSS-Image-Base Turbo/);
  assert.match(e.get('modelHint').textContent, /ManualSigmas/);
  assert.match(e.get('modelHint').textContent, /SLG/);

  // 切到 v1 BF16 Stochastic 同樣套用 Turbo 預設
  e.choose('moss_base_turbo_v1_bf16_stochastic.safetensors');
  assert.equal(e.isMossTurbo(), true);
  assert.equal(Number(e.get('steps').value), 10);
  assert.equal(Number(e.get('cfg').value), 1);
  assert.equal(e.get('scheduler').value, 'simple');

  // 切回普通 MOSS Base：恢復 30 步、CFG 5、euler + sgm_uniform，且 MOSS 預設前綴與負面詞完整保留
  e.choose('OneObsession_BASE_v2-INT8.safetensors');
  assert.equal(e.isMossTurbo(), false);
  assert.equal(Number(e.get('steps').value), 30);
  assert.equal(Number(e.get('cfg').value), 5);
  assert.equal(e.get('sampler').value, 'euler');
  assert.equal(e.get('scheduler').value, 'sgm_uniform');
  assert.equal(e.get('promptPrefix').value, e.defaults.moss.promptPrefix);
  assert.equal(e.get('negative').value, e.defaults.moss.negative);
});

test('普通 MOSS 模型掛載 moss_base_turbo LoRA 時亦識別為 MOSS Turbo', () => {
  const e = makeEditor();
  e.choose('OneObsession_BASE_v2-INT8.safetensors');
  assert.equal(e.isMossTurbo(), false);
  e.S.loras.push({ name: 'moss\\moss_base_turbo_v1.1_comfy_fused_qkv.safetensors', strength: 1.0, enabled: true });
  assert.equal(e.isMossTurbo(), true);
  e.modelHint();
  assert.match(e.get('modelHint').textContent, /MOSS-Image-Base Turbo/);
});

test('MOSS 模型（文生圖／圖生圖）均隱藏構圖控制面板，Anima 正常顯示且 MOSS 不送出 moss_control', () => {
  const nodes = new Map();
  const saved = new Map();
  const get = (id) => {
    if (!nodes.has(id)) {
      nodes.set(id, {
        value: '',
        checked: false,
        hidden: false,
        disabled: false,
        title: '',
        textContent: '',
        options: ['euler', 'euler_ancestral', 'normal', 'sgm_uniform', 'simple'].map((value) => ({ value })),
        replaceChildren() {},
      });
    }
    return nodes.get(id);
  };
  const context = vm.createContext({
    $: get,
    $$: () => [],
    el: (_tag, attrs, text) => ({ ...attrs, text }),
    refs: { get: () => [] },
    promptx: {},
    library: { fillPickers() {} },
    loras: { getLoraInfo: () => null },
    pe: { refreshTask() {} },
    store: {
      get: (k, d) => structuredClone(saved.has(k) ? saved.get(k) : d),
      set: (k, v) => saved.set(k, structuredClone(v)),
    },
    app: {
      state: {
        settings: { negative: '' },
        models: {
          loras: [],
          unet_family: {
            'moss_base_turbo_v1.1_int8_convrot.safetensors': 'moss',
            'OneObsession_BASE_v2-INT8.safetensors': 'moss',
            'anima-turbo-v1.2.safetensors': 'anima',
          },
        },
      },
    },
  });
  const raw = fs.readFileSync(path.join(__dirname, '../ui/js/gen.js'), 'utf8');
  const source = raw.replace(/^import .*;\r?\n/gm, '').replace(/^export \{.*\};\r?\n/gm, '').replace(/^export /gm, '');
  vm.runInContext(
    source +
      '\nrenderLoras = () => {}; renderLocked = () => {}; fillControlModels = () => {};\n' +
      'globalThis.subject = { S, familyUI };',
    context,
  );
  const { S, familyUI } = context.subject;

  for (const mode of ['txt2img', 'img2img']) {
    S.mode = mode;
    for (const model of ['moss_base_turbo_v1.1_int8_convrot.safetensors', 'OneObsession_BASE_v2-INT8.safetensors']) {
      get('#model').value = model;
      familyUI();
      assert.equal(get('#controlBox').hidden, true, `${model} (${mode}) 應隱藏構圖控制`);
      assert.equal(get('#ctrlMossRow').hidden, true);
    }
    get('#model').value = 'anima-turbo-v1.2.safetensors';
    familyUI();
    assert.equal(get('#controlBox').hidden, false, `Anima (${mode}) 應顯示構圖控制`);
  }
  assert.doesNotMatch(raw, /p\.moss_control\s*=/);
});
