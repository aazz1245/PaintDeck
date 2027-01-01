const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "ui", "index.html"), "utf8");
const genSrc = fs.readFileSync(path.join(root, "ui", "js", "gen.js"), "utf8");

function loadSizeLogic() {
  const start = genSrc.indexOf("const SIZE_TIERS = {");
  const end = genSrc.indexOf("const SNIPPETS = {");
  assert.ok(start >= 0 && end > start, "should locate SIZE_TIERS block in gen.js");
  const snippet = genSrc.slice(start, end);
  const ctx = vm.createContext({
    S: { mode: "txt2img" },
    F: () => null,
    el: (tag, attrs = {}, ...kids) => ({ tag, attrs, kids }),
    syncSize: () => {},
    save: () => {},
  });
  vm.runInContext(snippet + "\nglobalThis.__out = { SIZE_TIERS, SIZES, tierForSize };", ctx);
  return ctx.__out;
}

test("index.html exposes unified 1MP / 2MP / 4MP resolution tier tabs inside #sizeBox", () => {
  assert.match(html, /id="sizeTierTabs"/);
  assert.match(html, /data-tier="1mp"[^>]*>1MP<\/button>/);
  assert.match(html, /data-tier="2mp"[^>]*>2MP<\/button>/);
  assert.match(html, /data-tier="4mp"[^>]*>4MP<\/button>/);
  assert.doesNotMatch(html, /id="khSizes"/);
});

test("SIZE_TIERS defines 1mp, 2mp and 4mp presets with 32px alignment for 2mp/4mp", () => {
  const { SIZE_TIERS, tierForSize } = loadSizeLogic();
  assert.ok(SIZE_TIERS["1mp"].length >= 7);
  assert.ok(SIZE_TIERS["2mp"].length >= 4);
  assert.ok(SIZE_TIERS["4mp"].length >= 4);

  for (const [, w, h] of SIZE_TIERS["2mp"]) {
    assert.equal(w % 32, 0, `2mp width ${w} must be multiple of 32`);
    assert.equal(h % 32, 0, `2mp height ${h} must be multiple of 32`);
    const mp = (w * h) / 1e6;
    assert.ok(mp >= 1.8 && mp <= 2.3, `2mp preset ${w}x${h} should be ~2MP, got ${mp}`);
  }
  for (const [, w, h] of SIZE_TIERS["4mp"]) {
    assert.equal(w % 32, 0, `4mp width ${w} must be multiple of 32`);
    assert.equal(h % 32, 0, `4mp height ${h} must be multiple of 32`);
    const mp = (w * h) / 1e6;
    assert.ok(mp >= 3.7 && mp <= 4.4, `4mp preset ${w}x${h} should be ~4MP, got ${mp}`);
  }

  assert.equal(tierForSize(1024, 1536), "1mp");
  assert.equal(tierForSize(1248, 1664), "2mp");
  assert.equal(tierForSize(1408, 1408), "2mp");
  assert.equal(tierForSize(1728, 2304), "4mp");
  assert.equal(tierForSize(2048, 2048), "4mp");
  assert.equal(tierForSize(777, 777), null);
});

test("gen.js shares resolution tiers between txt2img and krea2_hybrid without hybrid-only hiding", () => {
  assert.doesNotMatch(genSrc, /khSizes/);
  assert.match(genSrc, /F\("sizeTierTabs"\)\?\.addEventListener\("click"/);
  assert.match(genSrc, /if \(F\("sizeTierTabs"\)\) F\("sizeTierTabs"\)\.hidden = auto;/);
});
