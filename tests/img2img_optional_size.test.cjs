const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const indexHtml = fs.readFileSync(path.join(root, "ui", "index.html"), "utf8");
const genJs = fs.readFileSync(path.join(root, "ui", "js", "gen.js"), "utf8");
const graphsRs = fs.readFileSync(path.join(root, "src-tauri", "src", "graphs.rs"), "utf8");

test("index.html allows up to 4096 size inputs and provides clearSize reset button", () => {
  assert.match(indexHtml, /id="width"[^>]*max="4096"/);
  assert.match(indexHtml, /id="height"[^>]*max="4096"/);
  assert.match(indexHtml, /id="clearSize"[^>]*hidden/);
});

test("img2img defaults to original size (empty width/height, autoSize unchecked)", () => {
  assert.match(
    genJs,
    /else if \(mode === "img2img"\) \{\s*if \(F\("autoSize"\)\) F\("autoSize"\)\.checked = false;\s*if \(F\("width"\)\) F\("width"\)\.value = "";\s*if \(F\("height"\)\) F\("height"\)\.value = "";/
  );
  assert.match(genJs, /img2imgOrigSizeMigrated/);
});

test("img2img collectParams emits original when size is empty, fixed when both set, auto when checked", () => {
  assert.match(genJs, /p\.size_mode = "original";\s*delete p\.width;\s*delete p\.height;/);
  assert.match(genJs, /if \(F\("autoSize"\)\.checked\) \{\s*p\.size_mode = "auto";\s*\} else if \(w > 0 && h > 0\) \{\s*p\.size_mode = "fixed";/);
});

test("img2img supports toggling size chips off, clearSize reset, and skips Krea 2 width/height overwrite", () => {
  assert.match(genJs, /if \(S\.mode === "img2img" && !F\("autoSize"\)\.checked && \+F\("width"\)\.value === w && \+F\("height"\)\.value === h\)/);
  assert.match(genJs, /if \(F\("clearSize"\)\) F\("clearSize"\)\.onclick =/);
  assert.match(genJs, /if \(F\("width"\) && F\("height"\) && S\.mode !== "img2img"\)/);
  assert.match(genJs, /if \(F\("modelBox"\)\) F\("modelBox"\)\.hidden = !showAiStack;/);
});

test("graphs.rs handles img2img original size mode and missing fixed size fallback", () => {
  assert.match(graphsRs, /let use_original = size_mode == "original"\s*\|\| \(size_mode != "auto" && \(req_w <= 0\.0 \|\| req_h <= 0\.0\)\);/);
  assert.match(graphsRs, /let src = if use_original && w0 == ow && h0 == oh \{/);
});
