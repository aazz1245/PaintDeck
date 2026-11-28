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

test("放大模式只保留模型放大與 SAM3 自動修臉，隱藏提示詞／模型／LoRA／取樣／AI 精修", () => {
  assert.match(html, /id="upRefineWrap" hidden/);
  assert.match(genJs, /const hidePrompt = mode === "strip" \|\| mode === "sheet" \|\| isUp;/);
  assert.match(genJs, /setDockVisible\("prompt", !hidePrompt\);/);
  assert.match(genJs, /const showAiStack = !isUp;/);
  assert.match(genJs, /if \(F\("modelBox"\)\) F\("modelBox"\)\.hidden = !showAiStack;/);
  assert.match(genJs, /setDockVisible\("lora", showAiStack\);/);
  assert.match(genJs, /setDockVisible\("sampler", showAiStack\);/);
  assert.match(genJs, /if \(F\("upRefineWrap"\)\) F\("upRefineWrap"\)\.hidden = true;/);
  assert.match(genJs, /p\.upscale = \{ upscaler: F\("upModel"\)\.value, scale: \+F\("upScale"\)\.value, refine: false, denoise: 0 \};/);
  assert.match(genJs, /S\.mode === "upscale" \|\| batch \|\| await pe\.beforeGenerate\(\)/);
});
