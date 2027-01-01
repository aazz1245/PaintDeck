const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "ui", "index.html"), "utf8");
const genJs = fs.readFileSync(path.join(root, "ui", "js", "gen.js"), "utf8");
const maskJs = fs.readFileSync(path.join(root, "ui", "js", "mask.js"), "utf8");
const graphsRs = fs.readFileSync(path.join(root, "src-tauri", "src", "graphs.rs"), "utf8");
const apiPlayRs = fs.readFileSync(path.join(root, "src-tauri", "src", "server", "api_play.rs"), "utf8");

test("Anima / Krea 2 / MOSS 三家族局部重繪前端統一兩檔視圖與動態引擎標籤", () => {
  assert.match(html, /<option value="dedicated" id="ipDedicatedOpt">專用重繪（推薦）<\/option>/);
  assert.match(html, /<option value="latent">一般遮罩重繪<\/option>/);
  assert.match(html, /id="ipAreaRow"/);
  assert.match(html, /id="ipBlurRow"/);
  assert.match(html, /id="ipAnyBoundaryRow"/);
  assert.match(html, /id="ipAnyBoundary"/);
  assert.match(html, /id="ipModeHint"/);
  assert.match(html, /id="presetRow"/);

  assert.match(genJs, /const INPAINT_DEDICATED = \{/);
  assert.match(genJs, /Anima LLLite 專用重繪（推薦）/);
  assert.match(genJs, /Krea 2 AnyPaint 專用重繪（推薦）/);
  assert.match(genJs, /MOSS AnyPaint 專用重繪（推薦）/);
  assert.match(genJs, /const MODE_HINT_K = \{/);
  assert.match(genJs, /const normalizeIpMethod = \(v\) => \(v === "latent" \? "latent" : "dedicated"\);/);
  assert.match(genJs, /export function syncInpaintUI\(\)/);
  assert.match(genJs, /const useDedicated = isInpaint && !!spec && \(sel\?\.value !== "latent"\);/);
  assert.match(genJs, /if \(F\("ipAreaRow"\)\) F\("ipAreaRow"\)\.hidden = useDedicated;/);
  assert.match(genJs, /if \(F\("ipBlurRow"\)\) F\("ipBlurRow"\)\.hidden = useAnyPaint;/);
  assert.match(genJs, /if \(F\("ipAnyBoundaryRow"\)\) F\("ipAnyBoundaryRow"\)\.hidden = !useAnyPaint;/);
  assert.match(genJs, /if \(F\("denoiseBox"\) && isInpaint\) F\("denoiseBox"\)\.hidden = useDedicated;/);
  assert.match(genJs, /boundary_redraw_px: \+\(F\("ipAnyBoundary"\)\?\.value \?\? 0\)/);
  assert.match(genJs, /dedicated:\s*\{\s*ipGrow:\s*8,\s*ipAnyBoundary:\s*0\s*\}/);
  assert.match(genJs, /latent:\s*\{\s*ipGrow:\s*4,\s*ipBlur:\s*10,\s*ipPad:\s*128\s*\}/);
  assert.match(genJs, /applyInpaintMethodDefaults\(v\)/);
  assert.match(html, /id="ipAnyBoundary" min="0" max="128" step="4" value="0"/);
});

test("局部重繪模式精簡隱藏無關面板並突出畫遮罩按鈕", () => {
  assert.match(genJs, /setDockVisible\("extra", showAiStack && !isInpaint\);/);
  assert.match(genJs, /if \(F\("exportRow"\)\) F\("exportRow"\)\.hidden = isUp \|\| isInpaint;/);
  assert.match(genJs, /if \(F\("presetRow"\)\) F\("presetRow"\)\.hidden = isInpaint;/);
  assert.match(genJs, /if \(F\("maskEdit"\)\) F\("maskEdit"\)\.classList\.toggle\("go", isInpaint\);/);
  assert.match(genJs, /F\("page-gen"\)\?\.classList\.toggle\("mode-inpaint", isInpaint\);/);
});

test("遮罩編輯器內建 SAM 3.1 AI 自動選區（含腿部與絲襪預設）", () => {
  assert.match(html, /id="maskAutoBar"/);
  assert.match(html, /data-p="legs"/);
  assert.match(html, /data-p="stockings, pantyhose, socks"/);
  assert.match(html, /id="maskAutoPrompt"/);
  assert.match(html, /id="maskAutoGo"/);
  assert.match(maskJs, /api\("\/api\/mask\/auto"/);
  assert.match(maskJs, /applyAutoMaskDataUrl/);
  assert.match(apiPlayRs, /pub async fn auto_mask/);
});

test("後端 graphs.rs 統一接入 MOSS AnyPaint 與 Krea 2 AnyPaint 節點管線", () => {
  assert.match(graphsRs, /pub const MOSS_ANYPAINT_LORA: &str = "moss\\\\moss_anypaint_rank32\.safetensors";/);
  assert.match(graphsRs, /pub const KREA2_ANYPAINT_LORA: &str = "krea2\\\\krea2_anypaint_rank32\.safetensors";/);
  assert.match(graphsRs, /"MOSSAnyPaintPrepare"/);
  assert.match(graphsRs, /"MOSSAnyPaintEncode"/);
  assert.match(graphsRs, /"MOSSAnyPaintModelPatch"/);
  assert.match(graphsRs, /"Krea2AnyPaintPrepare"/);
  assert.match(graphsRs, /"Krea2AnyPaintEncode"/);
  assert.match(graphsRs, /"Krea2AnyPaintModelPatch"/);
});
