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

test("塗鴉畫布只保留在局部重繪（inpaint）模式顯示", () => {
  assert.match(genJs, /const isInpaint = mode === "inpaint";/);
  assert.match(genJs, /if \(F\("sketchOpen"\)\) F\("sketchOpen"\)\.hidden = !isInpaint;/);
  assert.match(genJs, /if \(F\("initSketch"\)\) F\("initSketch"\)\.hidden = !isInpaint;/);
  assert.match(genJs, /if \(F\("ctrlSketch"\)\) F\("ctrlSketch"\)\.hidden = true;/);
});

test("放大模式提供 1. 模型放大 → 2. N 卡放大 → 3. SAM 修臉可任意開關的有序流水線", () => {
  assert.match(html, /固定順序：1\. 模型放大 → 2\. N 卡放大 → 3\. SAM 修臉/);
  const iModel = html.indexOf('id="upModelOn"');
  const iNv = html.indexOf('id="upNvOn"');
  const iSam = html.indexOf('id="upSamOn"');
  assert.ok(iModel > 0 && iNv > iModel && iSam > iNv, "HTML 順序應為 upModelOn → upNvOn → upSamOn");
  assert.match(html, /id="upNvScale"/);
  assert.match(html, /id="upNvQuality"/);
  assert.match(html, /id="upRefineWrap" hidden/);
  assert.match(genJs, /const hidePrompt = mode === "strip" \|\| mode === "sheet" \|\| isUp;/);
  assert.match(genJs, /setDockVisible\("prompt", !hidePrompt\);/);
  assert.match(genJs, /const showAiStack = !isUp;/);
  assert.match(genJs, /if \(F\("modelBox"\)\) F\("modelBox"\)\.hidden = !showAiStack;/);
  assert.match(genJs, /setDockVisible\("lora", showAiStack\);/);
  assert.match(genJs, /setDockVisible\("sampler", showAiStack\);/);
  assert.match(genJs, /if \(!modelOn && !nvOn && !samOn\) return toast/);
  assert.match(genJs, /if \(!modelOn && !nvOn && samOn\)[\s\S]*?await play\.detailFromInput\(S\.init, "face", samDenoise\)/);
  assert.match(genJs, /model_on: modelOn, nv_on: nvOn/);
  assert.match(genJs, /autoDetail: samOn/);
  assert.match(html, /<details class="fold sw" id="detailBox" hidden>/);
  assert.match(genJs, /if \(F\("detailBox"\)\) F\("detailBox"\)\.hidden = true;/);
  const playJs = fs.readFileSync(path.join(root, "ui", "js", "play.js"), "utf8");
  assert.match(playJs, /detail\(rec, "face", true, denoise, pInfo\?\.sourceParams \|\| null\)/);
  const graphsRs = fs.readFileSync(path.join(root, "src-tauri", "src", "graphs.rs"), "utf8");
  assert.match(graphsRs, /"RTXVideoSuperResolution"/);
  assert.match(graphsRs, /"resize_type\.scale": nv_sc/);
  assert.match(graphsRs, /"DLSS5NeuralRender"/);
  assert.match(html, /id="upNvStyle"/);
});
