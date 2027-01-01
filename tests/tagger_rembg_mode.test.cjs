const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "ui", "index.html"), "utf8");
const genJs = fs.readFileSync(path.join(root, "ui", "js", "gen.js"), "utf8");
const taggerModeJs = fs.readFileSync(path.join(root, "ui", "js", "tagger_mode.js"), "utf8");
const deckJs = fs.readFileSync(path.join(root, "ui", "js", "deck.js"), "utf8");
const utilJs = fs.readFileSync(path.join(root, "ui", "js", "util.js"), "utf8");

test("生成頁模式列於「畫廊」之後緊接提供「反推」與「去背」按鈕", () => {
  const segMatch = html.match(/<div class="piano" id="modeSeg"[\s\S]*?<\/div>/);
  assert.ok(segMatch, "找不到 #modeSeg 模式列");
  const seg = segMatch[0];
  const iBooru = seg.indexOf('data-mode="booru"');
  const iTagger = seg.indexOf('data-mode="tagger"');
  const iRembg = seg.indexOf('data-mode="rembg"');
  assert.ok(iBooru >= 0 && iTagger > iBooru && iRembg > iTagger, "按鈕順序應為 畫廊 → 反推 → 去背");
  assert.match(seg, /data-mode="tagger"[^>]*>反推<\/button>/);
  assert.match(seg, /data-mode="rembg"[^>]*>去背<\/button>/);
  assert.match(deckJs, /\bcutout:/);
  assert.match(utilJs, /tagger:\s*"反推"/);
  assert.match(utilJs, /rembg:\s*"去背"/);
});

test("反推與去背介面極簡：只保留必要模型與參數，不含冗餘說明文字", () => {
  const sideMatch = html.match(/<section class="group" id="taggerSideBox"[\s\S]*?<\/section>/);
  const rembgMatch = html.match(/<section class="group" id="rembgBox"[\s\S]*?<\/section>/);
  const panelMatch = html.match(/<section class="panel screws tgp-panel" id="taggerPanel"[\s\S]*?<\/section>/);
  assert.ok(sideMatch && rembgMatch && panelMatch, "缺少反推或去背面板容器");

  // 必要參數與模型存在
  assert.match(sideMatch[0], /id="tgpModelName"/);
  assert.match(sideMatch[0], /id="tgpThr"/);
  assert.match(sideMatch[0], /id="tgpFmt"/);
  assert.match(sideMatch[0], /id="tgpClean"/);
  assert.match(sideMatch[0], /id="tgpZh"/);
  assert.match(rembgMatch[0], /id="rembgModelName"/);
  assert.match(rembgMatch[0], /id="rembgModelState"/);
  assert.match(panelMatch[0], /id="tgpResult"/);
  assert.match(panelMatch[0], /id="tgpCapGo"/);
  assert.match(panelMatch[0], /id="tgpApplyGo"/);

  // 極簡要求：不含任何 muted/hint 說明標註區塊
  for (const seg of [sideMatch[0], rembgMatch[0], panelMatch[0]]) {
    assert.doesNotMatch(seg, /class="muted\b/);
    assert.doesNotMatch(seg, /class="notice\b/);
  }
});

test("工具模式（反推／去背）獨立記憶保護與正確串接後端 API", () => {
  assert.match(genJs, /const TOOL_MODES = new Set\(\["tagger", "rembg"\]\);/);
  assert.match(genJs, /if \(prevMode && prevMode !== mode && !TOOL_MODES\.has\(prevMode\)\)/);
  assert.match(genJs, /if \(!TOOL_MODES\.has\(mode\)\)/);
  assert.match(genJs, /mode === "tagger" \? "反推" : mode === "rembg" \? "去背" : "生成"/);
  assert.match(genJs, /if \(S\.mode === "tagger"\)/);
  assert.match(genJs, /if \(S\.mode === "rembg"\)/);
  assert.match(genJs, /mode: "rembg", model: F\("model"\)\?\.value \|\| "", init_image: S\.init\.name/);
  assert.match(genJs, /F\("sizeBox"\)\.hidden = \["inpaint", "upscale", "strip", "sheet", "outpaint", "tagger", "rembg"\]\.includes\(S\.mode\)/);
  assert.match(genJs, /setDockVisible\("params", !isTool\);/);
  assert.match(genJs, /for \(const id of \["sizeReadoutLbl", "sizeVfd", "sizeAspect"\]\)/);
  const srcMatch = html.match(/<div class="dock-grp" data-dock="source">[\s\S]*?<div class="dock-grp" data-dock="prompt">/);
  assert.ok(srcMatch && srcMatch[0].includes('id="taggerSideBox"') && srcMatch[0].includes('id="rembgBox"'), "反推與去背控制區應位於 source 面板，不依賴 params（尺寸與模式設定）面板");

  assert.match(taggerModeJs, /api\("\/api\/tagger"/);
  assert.match(taggerModeJs, /fetch\("\/api\/pe\/rewrite"/);
  assert.match(taggerModeJs, /api\("\/api\/play\/models"\)/);
});
