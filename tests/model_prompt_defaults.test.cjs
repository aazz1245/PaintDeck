const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function editor(saved = new Map()) {
  const nodes = new Map();
  const get = (id) => {
    if (!nodes.has(id)) nodes.set(id, { value: '', options: ['euler', 'euler_ancestral', 'normal', 'sgm_uniform', 'simple'].map((value) => ({ value })) });
    return nodes.get(id);
  };
  const context = vm.createContext({
    $: get, $$: () => [], refs: { get: () => [] }, promptx: {}, library: { fillPickers() {} },
    loras: { getLoraInfo: () => null },
    store: { get: (k, d) => structuredClone(saved.has(k) ? saved.get(k) : d), set: (k, v) => saved.set(k, structuredClone(v)) },
    app: {
      state: {
        settings: { negative: 'old default' },
        models: {
          loras: [],
          unet_family: {
            anima: 'anima',
            anima_turbo: 'anima',
            moss: 'moss',
            'OneObsession_BASE_v2-INT8.safetensors': 'moss',
            krea2_turbo: 'krea2',
            qwen: 'qwen21',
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
      '\nmodelHint = () => {}; renderLoras = () => {}; swapCart = () => {}; syncSize = () => {};\n' +
      binding +
      '\nglobalThis.subject = {MODEL_PROMPTS, LEGACY_ANIMA_NEG, rememberModelPrompts, migrateModelPrompts, save};',
    context,
  );
  const choose = (model) => { get('#model').value = model; get('#model').onchange(); };
  const edit = (id, value) => { get('#' + id).value = value; context.subject.rememberModelPrompts([id]); };
  return {
    choose,
    edit,
    get: (id) => get('#' + id),
    defaults: context.subject.MODEL_PROMPTS,
    legacyAnimaNeg: context.subject.LEGACY_ANIMA_NEG,
    saved,
    save: context.subject.save,
    migrate: context.subject.migrateModelPrompts,
  };
}

test('預設前綴與負面詞符合預設設定文件（Anima／MOSS／Krea 2）', () => {
  const e = editor();
  assert.equal(
    e.defaults.anima.promptPrefix,
    'masterpiece, best quality, score_9, score_8, score_7, year 2025, newest, highres, absurdres, very aesthetic, scenery, ',
  );
  assert.equal(
    e.defaults.anima.negative,
    '(sheer pantyhose:2), (sheer tights:2), worst quality, low quality, early, old, score_1, score_2, score_3, artist name, watermark, signature, bad hands, missing fingers, extra fingers, extra digits, fewer digits, speech bubble',
  );
  assert.equal(
    e.defaults.moss.promptPrefix,
    'masterpiece, best quality, very aesthetic, ultra-detailed, high contrast, ',
  );
  assert.equal(
    e.defaults.moss.negative,
    'deformed hands, extra fingers, bad hands, mutated fingers, extra toes, lowres, (bad), text, error, fewer, extra, missing, worst quality, jpeg artifacts, low quality, watermark, unfinished, displeasing, oldest, early, signature, artistic error, username, bad feet, scan, [abstract], english text, shiny hair',
  );
});

test('選模型切換前綴和負面詞，包含 OneObsession_BASE_v2-INT8 與 Krea 2 往返，主詞與後綴保留', () => {
  const e = editor();
  e.get('prompt').value = 'my subject';
  e.get('promptSuffix').value = 'my suffix';
  for (const model of ['anima', 'OneObsession_BASE_v2-INT8.safetensors', 'anima_turbo']) {
    e.choose(model);
    const defaults = e.defaults[model.includes('OneObsession') ? 'moss' : 'anima'];
    assert.equal(e.get('promptPrefix').value, defaults.promptPrefix);
    assert.equal(e.get('negative').value, defaults.negative);
    assert.equal(e.get('prompt').value, 'my subject');
    assert.equal(e.get('promptSuffix').value, 'my suffix');
    assert.equal(e.saved.get('form').negative, defaults.negative);
  }
  // 切到 Krea 2：無前綴、無負面；再切回 OneObsession_BASE_v2-INT8 自動補回 MOSS 前綴與負面
  e.choose('krea2_turbo');
  assert.equal(e.get('promptPrefix').value, '');
  assert.equal(e.get('negative').value, '');
  e.choose('OneObsession_BASE_v2-INT8.safetensors');
  assert.equal(e.get('promptPrefix').value, e.defaults.moss.promptPrefix);
  assert.equal(e.get('negative').value, e.defaults.moss.negative);
});

test('手動輸入非空值立即按模型記住，快速切換不丟失，重新載入仍能還原', () => {
  const e = editor();
  e.choose('anima');
  e.edit('promptPrefix', 'my anime prefix, ');
  e.edit('negative', 'my anime negative');
  e.choose('OneObsession_BASE_v2-INT8.safetensors');
  e.edit('promptPrefix', 'my moss prefix, ');
  e.edit('negative', 'my moss negative');
  e.choose('anima_turbo');
  assert.equal(e.get('promptPrefix').value, 'my anime prefix, ');
  assert.equal(e.get('negative').value, 'my anime negative');
  const reloaded = editor(e.saved);
  reloaded.choose('OneObsession_BASE_v2-INT8.safetensors');
  assert.equal(reloaded.get('promptPrefix').value, 'my moss prefix, ');
  assert.equal(reloaded.get('negative').value, 'my moss negative');
});

test('清空或程式套用空白前綴並 save 不會污染模型預設，再次切換回 MOSS 仍自動填入預設前綴', () => {
  const e = editor();
  e.choose('OneObsession_BASE_v2-INT8.safetensors');
  // 模擬點「清空」或從圖庫套用舊圖（無 promptPrefix）後呼叫 save()
  e.get('promptPrefix').value = '';
  e.save();
  e.choose('anima');
  e.choose('OneObsession_BASE_v2-INT8.safetensors');
  assert.equal(e.get('promptPrefix').value, e.defaults.moss.promptPrefix);
  // 手動把輸入框刪空也不會把 "" 永久鎖成預設
  e.edit('promptPrefix', '');
  assert.equal(e.saved.get('modelPrompts')?.moss, undefined);
  e.choose('anima');
  e.choose('OneObsession_BASE_v2-INT8.safetensors');
  assert.equal(e.get('promptPrefix').value, e.defaults.moss.promptPrefix);
});

test('舊版被空白前綴或舊 Anima 負面詞污染的 localStorage 會在遷移時自動修復', () => {
  const stale = new Map([
    ['modelPrompts', {
      moss: { promptPrefix: '', negative: '   ' },
      anima: { negative: 'worst quality, low quality, early, old, score_1, score_2, score_3, artist name, watermark, signature, bad hands, missing fingers, extra fingers, extra digits, fewer digits, speech bubble' },
    }],
  ]);
  const e = editor(stale);
  e.choose('OneObsession_BASE_v2-INT8.safetensors');
  assert.equal(e.get('promptPrefix').value, e.defaults.moss.promptPrefix);
  assert.equal(e.get('negative').value, e.defaults.moss.negative);
  e.choose('anima');
  assert.equal(e.get('negative').value, e.defaults.anima.negative);
});
