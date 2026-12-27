const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const ROOT = path.resolve(__dirname, "..");

test("ui/data/mosstard_artists.json 存在且包含 5,002 位畫師", () => {
  const p = path.join(ROOT, "ui", "data", "mosstard_artists.json");
  assert.ok(fs.existsSync(p), "缺少 ui/data/mosstard_artists.json");
  const raw = JSON.parse(fs.readFileSync(p, "utf8"));
  assert.equal(raw.num_artists, 5002);
  assert.equal(raw.artists.length, 5002);
  assert.ok(raw.artists.includes("by wlop"));
  assert.ok(raw.artists.includes("by chen bin"));
  assert.ok(raw.artists.includes("by tianliang duohe fangdongye"));
});

test("mosstard.js：模型判斷與 5,002 畫師離線搜尋/別名/模糊命中", async () => {
  const mod = await import(pathToFileURL(path.join(ROOT, "ui", "js", "mosstard.js")).href);
  assert.equal(mod.isMossTardModel("MossTard_v1_int8_convrot.safetensors"), true);
  assert.equal(mod.isMossTardModel("moss/MossTard_v1_bf16.safetensors"), true);
  assert.equal(mod.isMossTardModel("MOSS-TARD 工作流"), false);
  assert.equal(mod.isMossTardModel("OneObsession_BASE_v2-INT8.safetensors"), false);
  assert.equal(mod.isMossTardModel("krea2_anime_tuned_turbo_fp8_scaled.safetensors"), false);

  const raw = JSON.parse(fs.readFileSync(path.join(ROOT, "ui", "data", "mosstard_artists.json"), "utf8"));
  const cat = mod.buildCatalog(raw);
  assert.equal(cat.length, 5002);

  // 精確與前綴匹配
  assert.equal(mod.searchArtists(cat, "wlop", 5)[0].name, "by wlop");
  assert.equal(mod.searchArtists(cat, "by chen bin", 5)[0].name, "by chen bin");
  // 括號別名匹配
  assert.equal(mod.searchArtists(cat, "askzy", 5)[0].name, "by ask (askzy)");
  // 熱門清單（空查詢）
  const top5 = mod.searchArtists(cat, "", 5);
  assert.equal(top5.length, 5);
  assert.ok(top5[0].count >= top5[4].count);
});

test("index.html 與 gen.js：選中 MossTard 時隱藏片段庫並顯示畫師填寫框，保留三段式提示詞與表單記憶", () => {
  const html = fs.readFileSync(path.join(ROOT, "ui", "index.html"), "utf8");
  const gen = fs.readFileSync(path.join(ROOT, "ui", "js", "gen.js"), "utf8");

  // 結構順序：mossTardArtistBox 緊鄰 genAssets 下方且預設 hidden
  const idxAssets = html.indexOf('id="genAssets"');
  const idxMt = html.indexOf('id="mossTardArtistBox"');
  assert.ok(idxAssets > 0 && idxMt > idxAssets, "#mossTardArtistBox 應緊鄰 #genAssets 下方");
  assert.ok(html.includes('id="mossTardArtists"'));
  assert.ok(html.includes('id="mossTardMix"'));
  assert.ok(html.includes('id="mossTardStr"'));
  assert.ok(html.includes('id="mossTardClear"'));
  assert.ok(html.includes('id="acMossTardArtists"'));

  // 保護三段式提示詞框未被破壞
  assert.ok(html.includes('id="promptPrefix"') && html.includes('id="prompt"') && html.includes('id="promptSuffix"'));

  // gen.js 互斥切換、表單記憶、參數收集與回填
  assert.match(gen, /F\("genAssets"\)\.hidden\s*=\s*mt/);
  assert.match(gen, /F\("mossTardArtistBox"\)\.hidden\s*=\s*!mt/);
  assert.match(gen, /"mossTardArtists",\s*"mossTardMix",\s*"mossTardStr"/);
  assert.match(gen, /p\.mosstard\s*=\s*\{\s*artists,\s*mix_mode,\s*strength\s*\}/);
  assert.match(gen, /if\s*\(p\.mosstard\s*&&\s*typeof p\.mosstard === "object"\)/);
});
