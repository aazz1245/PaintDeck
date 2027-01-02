const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function loadRefs(toast) {
  const source = fs.readFileSync(path.join(__dirname, '../ui/js/refs.js'), 'utf8')
    .replace(/^import .*;\r?\n/gm, '').replace(/^export /gm, '');
  const sandbox = {
    $: () => ({ innerHTML: '', textContent: '', append() {}, addEventListener() {}, classList: { add() {}, remove() {} } }),
    el: () => ({ addEventListener() {} }),
    api: async () => ({}),
    toast,
    uploadFile: async () => ({}),
    pickFromGallery: () => {},
  };
  vm.runInNewContext(`${source}\nglobalThis.__out = { set, check, setOptions };`, sandbox);
  return sandbox.__out;
}

test('index.html 包含編輯 LoRA 與 SnapRef 並行切換（BA 樣式、位於模型選擇上方）且移除前端說明與 Qwen 切換鈕', () => {
  const html = fs.readFileSync(path.join(__dirname, '../ui/index.html'), 'utf-8');
  const engineIdx = html.indexOf('id="refEngineBox"');
  const modelIdx = html.indexOf('id="modelBox"');
  assert.ok(engineIdx > 0 && modelIdx > 0 && engineIdx < modelIdx, '#refEngineBox 應位於 #modelBox 正上方');

  const engineBoxMatch = html.match(/<section class="group" id="refEngineBox"[\s\S]*?<\/section>/);
  assert.ok(engineBoxMatch, '找不到 #refEngineBox');
  const engineBox = engineBoxMatch[0];
  assert.match(engineBox, /class="piano row ref-engine-tabs" id="refEngineTabs"/);
  assert.match(engineBox, /data-ref-engine="edit_lora"[^>]*>編輯 LoRA/);
  assert.match(engineBox, /data-ref-engine="snapref"[^>]*>SnapRef/);

  const refBoxMatch = html.match(/<section class="group" id="refBox"[\s\S]*?<\/section>/);
  assert.ok(refBoxMatch, '找不到 #refBox');
  const refBox = refBoxMatch[0];

  // 編輯 LoRA (MOSS) 關鍵參數
  assert.match(refBox, /id="refMossRow"/);
  assert.match(refBox, /id="refMossFormat"/);
  assert.match(refBox, /value="Moss-Image-Edit"/);
  assert.match(refBox, /id="refMossMount"/);
  assert.match(refBox, /id="refPixels"/);

  // SnapRef (MOSS) 關鍵參數
  assert.match(refBox, /id="refSnapRow"/);
  assert.match(refBox, /id="refSnapStr"/);
  assert.match(refBox, /id="refSnapFid"/);
  assert.match(refBox, /id="refSnapRembg"/);

  // 簡化介面：不直接在前端寫說明，移除 Qwen 切換鈕與範本區
  assert.doesNotMatch(refBox, /class="muted sm"/);
  assert.doesNotMatch(refBox, /id="refMossHint"/);
  assert.doesNotMatch(refBox, /id="refKrea2Hint"/);
  assert.doesNotMatch(refBox, /id="refSwitchModel"/);
  assert.doesNotMatch(refBox, /id="refTemplates"/);
  assert.doesNotMatch(refBox, /id="refCompose"/);
  assert.doesNotMatch(refBox, /Qwen/i);
});

test('gen.js 區分編輯 LoRA（MOSS/Krea 2）與 SnapRef（僅 MOSS）、動態過濾模型清單且移除 Qwen/Anima 支援', () => {
  const genSrc = fs.readFileSync(path.join(__dirname, '../ui/js/gen.js'), 'utf-8');
  assert.match(genSrc, /function allowedModelFamilies\(\)/);
  assert.match(genSrc, /return refEngine\(\) === "snapref" \? \["moss"\] : \["moss", "krea2"\];/);
  assert.match(genSrc, /if \(F\("refEngineBox"\)\) F\("refEngineBox"\)\.hidden = mode !== "multiref";/);
  assert.match(genSrc, /const canRef = isSnap \? fam\(\) === "moss" : \(fam\(\) === "moss" \|\| fam\(\) === "krea2"\);/);
  assert.match(genSrc, /F\("refSnapRow"\)\.hidden = !\(fam\(\) === "moss" && S\.mode === "multiref" && isSnap\);/);
  assert.match(genSrc, /p\.ref_engine = eng;/);
  assert.match(genSrc, /p\.snapref = \{/);
  assert.match(genSrc, /if \(fam\(\) === "moss" && S\.mode === "multiref" && refEngine\(\) === "edit_lora"\) p\.moss_edit = F\("refMossFormat"\)\?\.value \|\| "auto";/);
  assert.match(genSrc, /if \(fam\(\) !== "moss" && fam\(\) !== "krea2"\) return toast\("編輯 LoRA 多圖參考僅支援 MOSS-Image 與 Krea 2 模型", "err"\);/);
  assert.match(genSrc, /if \(fam\(\) !== "moss"\) return toast\("SnapRef 多圖參考僅支援 MOSS-Image 模型", "err"\);/);
  assert.doesNotMatch(genSrc, /F\("refSwitchModel"\)/);
  assert.match(genSrc, /"refSnapStr"/);
  assert.match(genSrc, /"refSnapFid"/);
  assert.match(genSrc, /"refSnapRembg"/);
});

test('refs.check 同時相容 <imageN>、image N、Picture N 與中文圖N 標記', () => {
  const toasts = [];
  const mod = loadRefs((m) => toasts.push(m));
  assert.equal(typeof mod.check, 'function');
  mod.set([{ name: 'a.png' }, { name: 'b.png' }]);

  assert.equal(mod.check('Dress the person in <image1> in the outfit from <image2>.'), null);
  assert.equal(mod.check('Dress the person in image 1 in the outfit from image 2.'), null);
  assert.equal(mod.check('把图1的人换上Picture 2的衣服'), null);
  assert.equal(toasts.length, 0);

  // 超出張數應回報錯誤
  assert.match(mod.check('Dress image 3 on image 1'), /第 3 張圖沒有對應的參考圖/);
  assert.match(mod.check('Use <image3>'), /<image3> 沒有對應的參考圖/);

  // 兩張圖以上卻沒任何標記才提示
  assert.equal(mod.check('no reference markers at all'), null);
  assert.equal(toasts.length, 1);
});

test('生成頁已精簡：隱藏動態說明槽並移除靜態長段教學描述', () => {
  const html = fs.readFileSync(path.join(__dirname, '../ui/index.html'), 'utf-8');
  const css = fs.readFileSync(path.join(__dirname, '../ui/css/app.css'), 'utf-8');
  assert.match(html, /id="modelHint" hidden/);
  assert.match(html, /id="mossTardHint" hidden/);
  assert.match(html, /id="denoiseHint" hidden/);
  assert.match(css, /#modelHint,\s*#mossTardHint,\s*#denoiseHint,\s*#ipModeHint,\s*#ctrlSizeHint,\s*#stripNote\s*\{\s*display:\s*none\s*!important;\s*\}/);
  assert.doesNotMatch(html, /class="muted sm lay-note"/);
  assert.doesNotMatch(html, /class="muted sm booru-tip"/);
  assert.doesNotMatch(html, /官方推薦：Raw 跑 0→2 步/);
});
