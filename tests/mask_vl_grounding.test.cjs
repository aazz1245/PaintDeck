const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "ui", "index.html"), "utf8");
const maskJs = fs.readFileSync(path.join(root, "ui", "js", "mask.js"), "utf8");
const peRs = fs.readFileSync(path.join(root, "src-tauri", "src", "pe.rs"), "utf8");
const graphsRs = fs.readFileSync(path.join(root, "src-tauri", "src", "graphs.rs"), "utf8");
const apiPlayRs = fs.readFileSync(path.join(root, "src-tauri", "src", "server", "api_play.rs"), "utf8");
const modRs = fs.readFileSync(path.join(root, "src-tauri", "src", "server", "mod.rs"), "utf8");

test("遮罩編輯器支援 SAM 3.1 快速與 Qwen3-VL 4B 精準雙模式與一鍵安裝 UI", () => {
  assert.match(html, /id="maskAutoMode"/);
  assert.match(html, /data-m="sam"/);
  assert.match(html, /data-m="vl"/);
  assert.match(html, /id="maskVlInstall"/);
  assert.match(html, /id="maskGuide"/);
  assert.match(html, /data-vl="兩條腿上的絲襪與襪子，排除裙擺和鞋子"/);
  assert.match(maskJs, /\/api\/mask\/vl\/status/);
  assert.match(maskJs, /\/api\/mask\/vl\/download/);
  assert.match(maskJs, /mode: autoMode/);
  assert.match(maskJs, /flashGuideBoxes/);
});

test("遮罩編輯器支援畫布縮放（滾輪中心縮放）、Shift+滾輪調筆刷與抓手／空白鍵／右鍵平移", () => {
  assert.match(html, /data-t="pan"/);
  assert.match(html, /id="maskZoomOut"/);
  assert.match(html, /id="maskZoomReset"/);
  assert.match(html, /id="maskZoomIn"/);
  assert.match(maskJs, /if \(e\.shiftKey\)/);
  assert.match(maskJs, /zoomAt\(zoom \* factor, e\.clientX, e\.clientY\)/);
  assert.match(maskJs, /spaceDown \|\| tool === "pan" \|\| e\.button === 1 \|\| e\.button === 2/);
  assert.match(maskJs, /st\.addEventListener\("contextmenu"/);
  assert.match(maskJs, /resetView/);
});

test("後端完整註冊 Qwen3-VL 4B (Q8_0 + F16 mmproj) 定位、自動釋放與點框聯合 SAM 3.1 管線", () => {
  assert.match(modRs, /"\/api\/mask\/vl\/status"/);
  assert.match(modRs, /"\/api\/mask\/vl\/download"/);
  assert.match(peRs, /Qwen3VL-4B-Instruct-Q8_0\.gguf/);
  assert.match(peRs, /mmproj-Qwen3VL-4B-Instruct-F16\.gguf/);
  assert.match(peRs, /release_for_generation\(\)\.await/);
  assert.match(peRs, /!is_vl_grounding_model\(&n\)/);
  assert.match(graphsRs, /pub fn sam3_grounded_detect_graph/);
  assert.match(graphsRs, /positive_coords/);
  assert.match(graphsRs, /negative_coords/);
  assert.match(apiPlayRs, /pub async fn vl_mask_status/);
  assert.match(apiPlayRs, /pub async fn vl_mask_download/);
  assert.match(apiPlayRs, /vl_grounding_locate/);
});
