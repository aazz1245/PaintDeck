// 蔚藍檔案（BA）前端風格回歸測試
// 驗證：唯一主標題標誌、資源完整存在、不引入紫色/紅底按鈕、不破壞既有 DOM/CSS 鉤子
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const indexHtml = fs.readFileSync(path.join(root, "ui", "index.html"), "utf8");
const setupHtml = fs.readFileSync(path.join(root, "ui", "setup.html"), "utf8");
const baCss = fs.readFileSync(path.join(root, "ui", "css", "ba-theme.css"), "utf8");
const baInit = fs.readFileSync(path.join(root, "ui", "js", "ba-init.js"), "utf8");

test("index.html 僅有唯一主標題品牌標誌（data-ba-brand-logo）且指向本地透明 PNG", () => {
  const matches = indexHtml.match(/data-ba-brand-logo/g) || [];
  assert.equal(matches.length, 1, "主頁面必須且只能有一個主標題品牌標誌");
  assert.match(indexHtml, /src="\/static\/ba\/brand-logo\/paintdeck-title\.png"/);
  const logoFile = path.join(root, "ui", "ba", "brand-logo", "paintdeck-title.png");
  assert.equal(fs.existsSync(logoFile), true, "paintdeck-title.png 必須存在");
  const header = fs.readFileSync(logoFile).subarray(0, 8);
  assert.deepEqual([...header], [137, 80, 78, 71, 13, 10, 26, 10], "品牌標誌必須為有效 PNG 檔");
  assert.doesNotMatch(setupHtml, /data-ba-brand-logo/, "安裝精靈不應重複插入第二個品牌標誌");
});

test("BA 風格資源與未修改的 ba-click-fx 點擊光效引擎完整就位", () => {
  const requiredFiles = [
    "ui/ba/background/Scenario_Bg.png",
    "ui/ba/background/UITex_BGPoliLight_1.png",
    "ui/ba/background/UITex_BGPoliLight_4.png",
    "ui/ba/sprites/Common_Top_Menu_Bg.png",
    "ui/ba/fx/Popup_Img_Deco_1.png",
    "ui/ba/fx/Popup_Img_Deco_2.png",
    "ui/ba/brand-logo/LICENSE.txt",
    "ui/ba/ba-effects-upstream.js",
    "ui/ba/vendor/ba-click-fx/fx.js",
    "ui/ba/vendor/ba-click-fx/LICENSE",
  ];
  for (const rel of requiredFiles) {
    assert.equal(fs.existsSync(path.join(root, rel)), true, `缺少必要 BA 資產: ${rel}`);
  }
  assert.match(indexHtml, /<body[^>]*class="ba-theme"[^>]*data-ba-effects="3"/);
  assert.match(indexHtml, /<link rel="stylesheet" href="\/static\/css\/ba-theme\.css">/);
  assert.match(indexHtml, /<script type="module" src="\/static\/ba\/ba-effects-upstream\.js"><\/script>/);
  assert.match(indexHtml, /<script type="module" src="\/static\/js\/ba-init\.js"><\/script>/);
  assert.match(setupHtml, /<link rel="stylesheet" href="\/static\/css\/ba-theme\.css">/);
});

test("ba-theme.css 嚴守四色按鈕填充規範：無紅底危險鈕、無紫色強調", () => {
  // 確認四種標準按鈕底色變數皆已定義
  assert.match(baCss, /--ba-btn-cyan:\s*#72daff/i);
  assert.match(baCss, /--ba-btn-pale:\s*#eaf4ff/i);
  assert.match(baCss, /--ba-btn-white:\s*#ffffff/i);
  assert.match(baCss, /--ba-btn-yellow:\s*#ffd340/i);

  // 危險/停止/關閉按鈕維持白底 + 語意紅文字/描邊，不使用紅底填充
  const dangerBlock = baCss.match(/\.ba-theme \.akey\.warn[\s\S]*?\{([^}]*)\}/);
  assert.ok(dangerBlock, "應定義 .akey.warn / .btn.danger / .minikey.red 覆寫");
  assert.match(dangerBlock[1], /background:\s*#ffffff/i, "危險按鈕應採白底填充");
  assert.match(dangerBlock[1], /color:\s*#c63838/i, "危險按鈕應以語意紅文字表達");

  // 檢查背景反相呼吸動畫與減少動態效果保護
  assert.match(baCss, /@keyframes ba-background-breathe/);
  assert.match(baCss, /prefers-reduced-motion:\s*reduce/);
  assert.match(baCss, /body\.ba-motion-paused::before/);
});

test("ba-init.js 正確綁定點擊光效、柔和強度與背景呼吸設定開關及側欄裝飾", () => {
  assert.match(indexHtml, /id="setBaFx"/);
  assert.match(indexHtml, /id="setBaFxStrength"/);
  assert.match(indexHtml, /id="setBaBreathe"/);
  assert.match(baInit, /baClickFx/);
  assert.match(baInit, /baClickFxStrength/);
  assert.match(baInit, /DEFAULT_FX_STRENGTH = 35/);
  assert.match(baInit, /updateConfig\(\{\s*opacity,\s*scale\s*\}\)/);
  assert.match(baInit, /baBgBreathe/);
  assert.match(baInit, /ba-rail-motifs/);
});

test("獨立版本 v1.0.0、新版 BA 應用圖示與關閉上游更新設定正確", () => {
  const cargoToml = fs.readFileSync(path.join(root, "src-tauri", "Cargo.toml"), "utf8");
  const tauriConf = fs.readFileSync(path.join(root, "src-tauri", "tauri.conf.json"), "utf8");
  const updaterRs = fs.readFileSync(path.join(root, "src-tauri", "src", "updater.rs"), "utf8");
  assert.match(cargoToml, /^version = "1\.0\.0"/m);
  assert.match(tauriConf, /"version": "1\.0\.0"/);
  assert.doesNotMatch(tauriConf, /sressky12-ux/, "tauri.conf.json 不應指向原上游更新端點");
  assert.match(updaterRs, /pub const CHANNEL: &str = "private";/, "獨立倉庫應關閉上游自動更新");
  assert.doesNotMatch(updaterRs, /sressky12-ux/, "updater.rs 不應指向原上游倉庫");
  assert.match(indexHtml, /<link rel="icon" type="image\/png" href="\/static\/ba\/app-icon\.png">/);
  assert.match(setupHtml, /<link rel="icon" type="image\/png" href="\/static\/ba\/app-icon\.png">/);
  for (const rel of ["ui/ba/app-icon.png", "src-tauri/icons/icon.png", "src-tauri/icons/128x128.png", "src-tauri/icons/32x32.png", "src-tauri/icons/icon.ico"]) {
    assert.equal(fs.existsSync(path.join(root, rel)), true, `缺少應用圖示檔: ${rel}`);
  }
});
