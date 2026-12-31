const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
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

test("index.html 與 gen.js：所有 MOSS 模型均隱藏片段庫並顯示畫師填寫框，保留三段式提示詞與表單記憶", () => {
  const html = fs.readFileSync(path.join(ROOT, "ui", "index.html"), "utf8");
  const gen = fs.readFileSync(path.join(ROOT, "ui", "js", "gen.js"), "utf8");

  // 結構順序：mossTardArtistBox 緊鄰 genAssets 下方且預設 hidden
  const idxAssets = html.indexOf('id="genAssets"');
  const idxMt = html.indexOf('id="mossTardArtistBox"');
  assert.ok(idxAssets > 0 && idxMt > idxAssets, "#mossTardArtistBox 應緊鄰 #genAssets 下方");
  assert.ok(html.includes('id="mossTardTitle"'));
  assert.ok(html.includes('id="mossTardHint"'));
  assert.ok(html.includes('id="mossTardArtists"'));
  assert.ok(html.includes('id="mossTardMix"'));
  assert.ok(html.includes('id="mossTardStr"'));
  assert.ok(html.includes('id="mossTardClear"'));
  assert.ok(html.includes('id="acMossTardArtists"'));

  // 保護三段式提示詞框未被破壞
  assert.ok(html.includes('id="promptPrefix"') && html.includes('id="prompt"') && html.includes('id="promptSuffix"'));

  // gen.js 互斥切換、表單記憶、參數收集與回填
  assert.match(gen, /F\("genAssets"\)\.hidden\s*=\s*showArtistBox/);
  assert.match(gen, /F\("mossTardArtistBox"\)\.hidden\s*=\s*!showArtistBox/);
  assert.match(gen, /"mossTardArtists",\s*"mossTardMix",\s*"mossTardStr"/);
  assert.match(gen, /p\.mosstard\s*=\s*\{\s*artists,\s*mix_mode,\s*strength\s*\}/);
  assert.match(gen, /if\s*\(p\.mosstard\s*&&\s*typeof p\.mosstard === "object"\)/);
});

test("所有 MOSS 模型（MossTard / OneObsession / MOSS Turbo / MOSS 工作流）均隱藏片段庫並套用正確預設強度，非 MOSS 維持片段庫", () => {
  const nodes = new Map();
  const saved = new Map();
  const get = (id) => {
    if (!nodes.has(id)) {
      nodes.set(id, {
        value: "",
        checked: false,
        hidden: false,
        disabled: false,
        title: "",
        textContent: "",
        options: ["euler", "euler_ancestral", "normal", "sgm_uniform", "simple"].map((value) => ({ value })),
        replaceChildren() {},
      });
    }
    return nodes.get(id);
  };
  const context = vm.createContext({
    $: get,
    $$: () => [],
    el: (_tag, attrs, text) => ({ ...attrs, text }),
    refs: { get: () => [] },
    promptx: {},
    promptsec: { forModel: (v) => v },
    pe: { refreshTask() {}, paramsFor: () => ({}) },
    wfpanel: { overrides: () => null },
    library: { fillPickers() {} },
    loras: { getLoraInfo: () => null },
    store: {
      get: (k, d) => structuredClone(saved.has(k) ? saved.get(k) : d),
      set: (k, v) => saved.set(k, structuredClone(v)),
    },
    app: {
      state: {
        settings: { negative: "" },
        models: {
          mosstard_engram_table: "diffusion_models/MossTard_v1_int8_convrot.safetensors",
          loras: [],
          image_workflows: [
            { id: "wf:my_moss_wf", name: "自訂 MOSS 工作流", family: "moss", modes: ["txt2img"] },
          ],
          unet_family: {
            "MossTard_v1_int8_convrot.safetensors": "moss",
            "OneObsession_BASE_v2-INT8.safetensors": "moss",
            "moss_base_turbo_v1.1_int8_convrot.safetensors": "moss",
            "anima-turbo-v1.2.safetensors": "anima",
            "krea2_anime_tuned_turbo_fp8_scaled.safetensors": "krea2",
          },
        },
      },
    },
  });
  const raw = fs.readFileSync(path.join(ROOT, "ui", "js", "gen.js"), "utf8");
  const source = raw.replace(/^import .*;\r?\n/gm, "").replace(/^export \{.*\};\r?\n/gm, "").replace(/^export /gm, "");
  vm.runInContext(
    source +
      "\nlay = { usable: () => [] }; renderLoras = () => {}; renderLocked = () => {}; fillControlModels = () => {}; syncSize = () => {}; syncWf = () => {};\n" +
      "globalThis.subject = { S, familyUI, modelDefaults, collectParams };",
    context,
  );
  const { S, familyUI, modelDefaults, collectParams } = context.subject;
  S.mode = "txt2img";
  get("#mossTardStr").value = "1.0";
  get("#mossTardMix").value = "concat";

  // 1. 原生 MossTard：隱藏片段庫、顯示畫師框、預設強度 1.0、50 步 CFG 3
  get("#model").value = "MossTard_v1_int8_convrot.safetensors";
  modelDefaults();
  familyUI();
  assert.equal(get("#genAssets").hidden, true);
  assert.equal(get("#mossTardArtistBox").hidden, false);
  assert.equal(get("#mossTardStr").value, "1");
  assert.equal(Number(get("#steps").value), 50);
  assert.equal(Number(get("#cfg").value), 3);
  assert.match(get("#mossTardTitle").textContent, /內建/);

  // 2. 其他 MOSS 模型（OneObsession）：隱藏片段庫、顯示畫師框、強度自動切至外掛建議 1.5、50 步 CFG 3
  get("#model").value = "OneObsession_BASE_v2-INT8.safetensors";
  modelDefaults();
  familyUI();
  assert.equal(get("#genAssets").hidden, true);
  assert.equal(get("#mossTardArtistBox").hidden, false);
  assert.equal(get("#mossTardStr").value, "1.5");
  assert.equal(Number(get("#steps").value), 50);
  assert.equal(Number(get("#cfg").value), 3);
  assert.match(get("#mossTardTitle").textContent, /外掛/);

  // 2a. 普通 MOSS 留空畫師不送 p.mosstard；填畫師則送出
  get("#mossTardArtists").value = "";
  assert.equal(collectParams().mosstard, undefined);
  get("#mossTardArtists").value = "by chen bin";
  assert.deepEqual(JSON.parse(JSON.stringify(collectParams().mosstard)), { artists: "by chen bin", mix_mode: "concat", strength: 1.5 });

  // 3. MOSS Turbo 與 MOSS 匯入工作流同樣隱藏片段庫、顯示畫師框
  get("#model").value = "moss_base_turbo_v1.1_int8_convrot.safetensors";
  familyUI();
  assert.equal(get("#genAssets").hidden, true);
  assert.equal(get("#mossTardArtistBox").hidden, false);

  get("#model").value = "wf:my_moss_wf";
  familyUI();
  assert.equal(get("#genAssets").hidden, true);
  assert.equal(get("#mossTardArtistBox").hidden, false);

  // 4. 手動自訂強度（如 1.25）切回 MossTard 時不會被強制覆蓋
  get("#mossTardStr").value = "1.25";
  get("#model").value = "MossTard_v1_int8_convrot.safetensors";
  modelDefaults();
  assert.equal(get("#mossTardStr").value, "1.25");

  // 5. 非 MOSS 模型（Anima / Krea 2）：恢復顯示片段庫、隱藏畫師框
  for (const m of ["anima-turbo-v1.2.safetensors", "krea2_anime_tuned_turbo_fp8_scaled.safetensors"]) {
    get("#model").value = m;
    familyUI();
    assert.equal(get("#genAssets").hidden, false, `${m} 應顯示片段庫`);
    assert.equal(get("#mossTardArtistBox").hidden, true, `${m} 應隱藏畫師框`);
  }
});
