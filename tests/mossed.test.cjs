const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "ui", "index.html"), "utf8");
const taglibJs = fs.readFileSync(path.join(root, "ui", "js", "taglibpage.js"), "utf8");
const hostHtml = fs.readFileSync(path.join(root, "ui", "plugin-host", "host.html"), "utf8");
const apiShim = fs.readFileSync(path.join(root, "ui", "plugin-host", "scripts", "api.js"), "utf8");
const modRs = fs.readFileSync(path.join(root, "src-tauri", "src", "server", "mod.rs"), "utf8");
const wardrobeRs = fs.readFileSync(path.join(root, "src-tauri", "src", "server", "api_wardrobe.rs"), "utf8");
const mossedRs = fs.readFileSync(path.join(root, "src-tauri", "src", "server", "api_mossed.rs"), "utf8");

test("ui/index.html registers third random tab and iframe for MOSS Editorial", () => {
  assert.match(html, /<button data-eng="moss" type="button" role="tab" aria-selected="false">MOSS 隨機<\/button>/);
  assert.match(html, /<iframe id="tlMossedFrame" class="tlp-frame" src="about:blank" title="Comfyui-MOSS-Editorial" hidden><\/iframe>/);
});

test("taglibpage.js supports moss engine status, install, iframe host and normalization", () => {
  assert.match(taglibJs, /moss:\s*"\/plugin-host\/host\.html\?engine=moss"/);
  assert.match(taglibJs, /moss:\s*"\/api\/mossed\/status"/);
  assert.match(taglibJs, /moss:\s*"\/api\/mossed\/install"/);
  assert.match(taglibJs, /moss:\s*"#tlMossedFrame"/);
  assert.match(taglibJs, /function normEngine\(v\)/);
});

test("plugin-host supports MOSSEditorialBuilder panel, mossed-ta sync and /mossed/build interception", () => {
  assert.match(hostHtml, /body > \.mossed-mask/);
  assert.match(hostHtml, /\.mossed-panel/);
  assert.match(hostHtml, /nodeName:\s*"MOSSEditorialBuilder"/);
  assert.match(hostHtml, /scriptUrl:\s*"\/api\/mossed\/ext\/mossed_panel\.js"/);
  assert.match(hostHtml, /#mossed-rnd/);
  assert.match(hostHtml, /#mossed-ta/);
  assert.match(apiShim, /\/mossed\/build/);
});

test("Rust backend exposes /api/mossed/*, /mossed/* and MOSSEditorialBuilder object_info whitelist", () => {
  assert.match(modRs, /mod api_mossed;/);
  assert.match(modRs, /\.route\("\/api\/mossed\/status"/);
  assert.match(modRs, /\.route\("\/api\/mossed\/install"/);
  assert.match(modRs, /\.route\("\/api\/mossed\/x\/\{\*rest\}"/);
  assert.match(modRs, /\.route\("\/api\/mossed\/ext\/\{\*rest\}"/);
  assert.match(modRs, /\.route\("\/mossed\/\{\*rest\}"/);
  assert.match(wardrobeRs, /MOSSEditorialBuilder/);
  assert.match(mossedRs, /Comfyui-MOSS-Editorial/);
  assert.match(mossedRs, /pose\/img\//);
});
