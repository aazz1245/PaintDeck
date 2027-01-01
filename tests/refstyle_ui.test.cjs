const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "ui", "index.html"), "utf8");
const mainJs = fs.readFileSync(path.join(root, "ui", "js", "main.js"), "utf8");
const genJs = fs.readFileSync(path.join(root, "ui", "js", "gen.js"), "utf8");
const refstyleJs = fs.readFileSync(path.join(root, "ui", "js", "refstyle.js"), "utf8");
const refstyleHost = fs.readFileSync(path.join(root, "ui", "plugin-host", "refstyle.html"), "utf8");
const appShim = fs.readFileSync(path.join(root, "ui", "plugin-host", "scripts", "app.js"), "utf8");
const apiShim = fs.readFileSync(path.join(root, "ui", "plugin-host", "scripts", "api.js"), "utf8");
const modRs = fs.readFileSync(path.join(root, "src-tauri", "src", "server", "mod.rs"), "utf8");
const apiRs = fs.readFileSync(path.join(root, "src-tauri", "src", "server", "api_refstyle.rs"), "utf8");

test("左側導覽列在 API 正下方新增畫風識別（refstyle）按鈕與頁面容器", () => {
  const iApi = html.indexOf('data-page="api"');
  const iRef = html.indexOf('data-page="refstyle"');
  const iQueue = html.indexOf('id="queueInfo"');
  assert.ok(iApi > 0 && iRef > iApi && iQueue > iRef, "refstyle 導覽按鈕應緊跟在 api 下方、任務上方");
  assert.match(html, /data-page="refstyle" data-ic="palette"/);
  assert.match(html, /<main id="page-refstyle" class="page">/);
  assert.match(html, /id="refstyleFrame"/);
  assert.match(mainJs, /import \* as refstyle from "\.\/refstyle\.js";/);
  assert.match(mainJs, /if \(p === "refstyle"\) refstyle\.show\(\);/);
});

test("RefStyleLoRA 後端透明代理與靜態宿主路由完整註冊", () => {
  assert.match(modRs, /mod api_refstyle;/);
  assert.match(modRs, /"\/api\/refstyle\/status"/);
  assert.match(modRs, /"\/api\/refstyle\/ext\/\{\*rest\}"/);
  assert.match(modRs, /"\/refstyle\/\{\*rest\}"/);
  assert.match(modRs, /"\/scripts\/\{file\}"/);
  assert.match(modRs, /"\/plugin-host\/refstyle\.html"/);
  assert.match(apiRs, /pub const DIR: &str = "ComfyUI-RefStyleLoRA";/);
  assert.match(apiRs, /Method::DELETE => reqwest::Method::DELETE/);
});

test("RefStyleLoRA 宿主與生成頁雙向虛擬畫布橋接完整", () => {
  assert.match(refstyleHost, /import \{ app \} from "\/scripts\/app\.js";/);
  assert.match(refstyleHost, /import "\/scripts\/api\.js";/);
  assert.match(appShim, /window\.__pdComfyApp \|\| \(window\.__pdComfyApp = \{/);
  assert.match(apiShim, /window\.__pdComfyApi \|\| \(window\.__pdComfyApi = \{/);
  assert.match(refstyleHost, /import\("\/api\/refstyle\/ext\/refstyle_sidebar\.js"\)/);
  assert.match(refstyleHost, /registerSidebarTab/);
  assert.match(refstyleHost, /PAINTDECK_REFSTYLE_SYNC/);
  assert.match(refstyleHost, /PAINTDECK_REFSTYLE_INIT_STATE/);
  assert.match(refstyleJs, /gen\.applyFromRefStyle/);
  assert.match(refstyleJs, /gen\.getRefStyleSnapshot/);
  assert.match(genJs, /export function getRefStyleSnapshot\(\)/);
  assert.match(genJs, /export function applyFromRefStyle\(msg\)/);
});
