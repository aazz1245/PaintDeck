const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "ui", "index.html"), "utf8");
const genJs = fs.readFileSync(path.join(root, "ui", "js", "gen.js"), "utf8");

test("高解析修復只在放大模式處理，文生圖／圖生圖隱藏 hiresBox 且停用 hires", () => {
  assert.match(html, /<details class="fold sw" id="hiresBox" hidden>/);
  assert.match(genJs, /F\("hiresBox"\)\.hidden = true;/);
  assert.match(genJs, /p\.hires = \{ enabled: false,/);
});

test("局部重繪（inpaint）精簡佈局：隱藏不需要的附加面板、塗鴉草圖、匯出列與整套預設列", () => {
  assert.match(genJs, /const isInpaint = mode === "inpaint";/);
  assert.match(genJs, /setDockVisible\("extra", showAiStack && !isInpaint\);/);
  assert.match(genJs, /if \(F\("sketchOpen"\)\) F\("sketchOpen"\)\.hidden = true;/);
  assert.match(genJs, /if \(F\("initSketch"\)\) F\("initSketch"\)\.hidden = true;/);
  assert.match(genJs, /if \(F\("ctrlSketch"\)\) F\("ctrlSketch"\)\.hidden = true;/);
  assert.match(genJs, /if \(F\("exportRow"\)\) F\("exportRow"\)\.hidden = isUp \|\| isInpaint;/);
  assert.match(genJs, /if \(F\("presetRow"\)\) F\("presetRow"\)\.hidden = isInpaint;/);
});

test("放大模式提供 1.1 SAM 修臉 → 1.2 SAM 修手 → 2. AI 精修細節 → 3. 模型放大 → 4. N 卡放大可任意開關的有序流水線", () => {
  assert.match(html, /固定順序：1\.1 SAM 修臉 → 1\.2 SAM 修手 → 2\. AI 精修細節 → 3\. 模型放大 → 4\. N 卡放大/);
  const iSamFace = html.indexOf('id="upSamOn"');
  const iSamHand = html.indexOf('id="upSamHandOn"');
  const iRefine = html.indexOf('id="upRefine"');
  const iModel = html.indexOf('id="upModelOn"');
  const iNv = html.indexOf('id="upNvOn"');
  assert.ok(
    iSamFace > 0 && iSamHand > iSamFace && iRefine > iSamHand && iModel > iRefine && iNv > iModel,
    "HTML 順序應為 upSamOn → upSamHandOn → upRefine → upModelOn → upNvOn",
  );
  assert.match(html, /id="upNvScale"/);
  assert.match(html, /id="upNvQuality"/);
  assert.match(html, /id="upRefineWrap">/);
  assert.doesNotMatch(html, /id="upRefineWrap" hidden/);
  assert.match(genJs, /const hidePrompt = mode === "strip" \|\| mode === "sheet" \|\| isUp;/);
  assert.match(genJs, /setDockVisible\("prompt", !hidePrompt\);/);
  assert.match(genJs, /const showAiStack = !isUp;/);
  assert.match(genJs, /if \(F\("modelBox"\)\) F\("modelBox"\)\.hidden = !showAiStack;/);
  assert.match(genJs, /setDockVisible\("lora", showAiStack\);/);
  assert.match(genJs, /setDockVisible\("sampler", showAiStack\);/);
  assert.match(genJs, /if \(!samFaceOn && !samHandOn && !refineOn && !modelOn && !nvOn\)/);
  assert.match(genJs, /await play\.detailFromInput\(S\.init, first\.what, first\.denoise, rest, nodeName\)/);
  assert.match(genJs, /refine: refineOn, denoise: refineDenoise, model_on: modelOn, nv_on: nvOn/);
  assert.match(html, /<details class="fold sw" id="detailBox" hidden>/);
  assert.match(genJs, /if \(F\("detailBox"\)\) F\("detailBox"\)\.hidden = true;/);
  const playJs = fs.readFileSync(path.join(root, "ui", "js", "play.js"), "utf8");
  assert.match(playJs, /pInfo\?\.upscalePipeline\?\.length/);
  assert.match(playJs, /detail\(rec, "face", true, denoise, pInfo\?\.sourceParams \|\| null\)/);
  const graphsRs = fs.readFileSync(path.join(root, "src-tauri", "src", "graphs.rs"), "utf8");
  assert.match(graphsRs, /"RTXVideoSuperResolution"/);
  assert.match(graphsRs, /"resize_type\.scale": nv_sc/);
  assert.match(graphsRs, /"DLSS5NeuralRender"/);
  assert.match(html, /id="upNvStyle"/);
});
