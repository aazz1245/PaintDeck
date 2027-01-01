const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const genJs = fs.readFileSync(path.join(root, "ui", "js", "gen.js"), "utf8");

function makeKrea2Harness() {
  const nodes = new Map();
  const get = (id) => {
    if (!nodes.has(id)) {
      nodes.set(id, {
        value: "",
        checked: false,
        hidden: false,
        disabled: false,
        title: "",
        textContent: "",
        options: ["euler", "euler_ancestral", "normal", "sgm_uniform", "simple", "beta"].map((value) => ({ value })),
        replaceChildren() {},
        append(child) { this.options.push(child); },
      });
    }
    return nodes.get(id);
  };
  const S = { mode: "txt2img", loras: [], family: undefined, promptFamily: undefined };
  const app = {
    state: {
      online: true,
      models: {
        unets: [
          "krea2_anime_tuned_raw_fp8_scaled.safetensors",
          "krea2_anime_tuned_turbo_fp8_scaled.safetensors",
          "Krea2_Anime_Key_Visual_turbo_int8_convrot.safetensors",
          "krea2_meta_marked_custom.safetensors",
        ],
        unet_family: {
          "Krea2_Anime_Key_Visual_turbo_int8_convrot.safetensors": "krea2",
          "krea2_anime_tuned_turbo_fp8_scaled.safetensors": "krea2",
          "krea2_anime_tuned_raw_fp8_scaled.safetensors": "krea2",
          "krea2_meta_marked_custom.safetensors": "krea2",
        },
        unet_turbo: {
          "krea2_meta_marked_custom.safetensors": true,
        },
        family_names: { krea2: "Krea 2" },
        loras: [
          { name: "krea2\\功能性\\krea2-masterpieces-v51.safetensors", family: "krea2", title: "Aesthetic Quality Modifiers - Masterpiece" },
          { name: "krea2\\游戏风格\\krea2E9A38EE6A0BCE6A2A6E5B9BBE69F94.d0a4c5ee179e1569b89dca4b6cf112ce.safetensors", family: "krea2", title: "Moss/Krea2/Anima-光影-梦幻柔光（nai5其五）" },
        ],
      },
    },
  };

  const sliceBetween = (a, b) => {
    const i = genJs.indexOf(a);
    const j = genJs.indexOf(b, i);
    assert.notEqual(i, -1, `missing ${a}`);
    assert.notEqual(j, -1, `missing ${b}`);
    return genJs.slice(i, j).replace(/^export /gm, "");
  };
  const snippet =
    sliceBetween("const BUILTIN_FAMS", "// 選 LoRA 的視窗只列能用的") + "\n" +
    sliceBetween("function fillKrea2HybridModels(m)", "// 加了外部模型資料夾") + "\n" +
    sliceBetween("function isTurboModel()", "// ---------------------------------------------------------------- 工作流組");

  const ctx = vm.createContext({
    $: (sel) => get(sel.replace(/^#/, "")),
    F: (id) => get(id),
    S,
    app,
    pendingSel: {},
    el: (_tag, attrs, text) => ({ value: attrs?.value ?? "", textContent: text ?? "" }),
    Array,
    Set,
    Number,
    Math,
    String,
    loras: { getLoraInfo: () => null },
    store: { get: (_k, def) => def, set() {} },
    baseName: (n) => (n || "").replace(/\\/g, "/").split("/").pop().replace(/\.(safetensors|pt|bin|ckpt)$/i, ""),
    renderLoras: () => {},
    syncSize: () => {},
    familyUI: () => {},
    syncWf: () => {},
    defaultNeg: () => "",
    isFastSdxl: () => false,
    isQwenAnime: () => false,
    sdxlSub: () => "",
  });

  vm.runInContext(
    snippet + "\nglobalThis.api = { modelDefaults, modelHint, isTurboModel, isKrea2TurboModel, fillKrea2HybridModels };",
    ctx,
    { filename: "gen_krea2_defaults.js" }
  );

  return {
    ...ctx.api,
    S,
    get,
    choose(modelName) {
      get("model").value = modelName;
      ctx.api.modelDefaults();
    },
  };
}

test("ui/js/gen.js includes krea2 in BUILTIN_FAMS and BASIC_NEEDS", () => {
  assert.match(genJs, /const BUILTIN_FAMS\s*=\s*\[[^\]]*"krea2"[^\]]*\]/);
  assert.match(genJs, /krea2:\s*\["text_encoders\/qwen3vl_4b",\s*"vae\/qwen_image_vae\."\]/);
});

test("ui/js/gen.js applies Krea 2 Turbo defaults for krea2_turbo_fp8_scaled", () => {
  assert.match(genJs, /function isTurboModel\(\)/);
  assert.match(genJs, /function isKrea2TurboModel\(name, family\)/);
  assert.equal(/turbo/i.test("krea2_turbo_fp8_scaled.safetensors"), true);
  assert.match(genJs, /const KREA2_DEFAULTS = \{/);
  assert.match(genJs, /width:\s*1024,\s*\r?\n\s*height:\s*1536/);
  assert.match(genJs, /krea2-masterpieces-v51\.safetensors",\s*strength:\s*1\b/);
  assert.match(genJs, /krea2E9A38EE6A0BCE6A2A6E5B9BBE69F94\.d0a4c5ee179e1569b89dca4b6cf112ce\.safetensors",\s*strength:\s*0\.8/);
  assert.doesNotMatch(genJs, /wlop_c1-st4000\.safetensors/);
  assert.doesNotMatch(genJs, /si_\(wooupp\)_000001000\.safetensors/);
  assert.match(genJs, /applyKrea2DefaultLoras\(\);/);
  assert.match(genJs, /fam\(\) === "custom" \|\| fam\(\) === "krea2" \? ""/);
});

test("Krea 2 Anime Key Visual Turbo 與 metadata 標記的 Turbo 模型均套用 Turbo 標準參數，Raw 模型維持 30 步 CFG 4", () => {
  const h = makeKrea2Harness();

  for (const modelName of [
    "Krea2_Anime_Key_Visual_turbo_int8_convrot.safetensors",
    "krea2_anime_tuned_turbo_fp8_scaled.safetensors",
    "krea2_meta_marked_custom.safetensors",
  ]) {
    h.get("steps").value = "30";
    h.get("cfg").value = "4";
    h.get("sampler").value = "euler_ancestral";
    h.get("scheduler").value = "normal";
    h.choose(modelName);
    assert.equal(h.isTurboModel(), true, `${modelName} 應判為 Turbo`);
    assert.equal(Number(h.get("steps").value), 8, `${modelName} 預設步數應為 8`);
    assert.equal(Number(h.get("cfg").value), 1, `${modelName} 預設 CFG 應為 1`);
    assert.equal(h.get("sampler").value, "euler", `${modelName} 預設取樣器應為 euler`);
    assert.equal(h.get("scheduler").value, "simple", `${modelName} 預設排程器應為 simple`);
    assert.equal(Number(h.get("width").value), 1024);
    assert.equal(Number(h.get("height").value), 1536);
    assert.match(h.get("modelHint").textContent, /Krea 2 Turbo/);
  }

  // Hybrid 預設後段優先選中 Krea2_Anime_Key_Visual_turbo_int8_convrot，前段選中 Raw
  h.fillKrea2HybridModels(h.app ? h.app.state.models : {
    unets: [
      "krea2_anime_tuned_raw_fp8_scaled.safetensors",
      "krea2_anime_tuned_turbo_fp8_scaled.safetensors",
      "Krea2_Anime_Key_Visual_turbo_int8_convrot.safetensors",
    ],
    unet_family: {
      "krea2_anime_tuned_raw_fp8_scaled.safetensors": "krea2",
      "krea2_anime_tuned_turbo_fp8_scaled.safetensors": "krea2",
      "Krea2_Anime_Key_Visual_turbo_int8_convrot.safetensors": "krea2",
    },
  });
  assert.equal(h.get("khRawModel").value, "krea2_anime_tuned_raw_fp8_scaled.safetensors");
  assert.equal(h.get("khTurboModel").value, "Krea2_Anime_Key_Visual_turbo_int8_convrot.safetensors");

  // 圖生圖（二採）下選中 Anime Key Visual Turbo 自動套用 10 步、CFG 1、denoise 0.45、euler + beta
  h.S.mode = "img2img";
  h.get("width").value = "";
  h.get("height").value = "";
  h.choose("Krea2_Anime_Key_Visual_turbo_int8_convrot.safetensors");
  assert.equal(Number(h.get("steps").value), 10);
  assert.equal(Number(h.get("cfg").value), 1);
  assert.equal(Number(h.get("denoise").value), 0.45);
  assert.equal(h.get("sampler").value, "euler");
  assert.equal(h.get("scheduler").value, "beta");
  assert.equal(h.get("width").value, "");
  assert.match(h.get("modelHint").textContent, /Anime Key Visual INT8/);

  h.S.mode = "txt2img";
  h.choose("Krea2_Anime_Key_Visual_turbo_int8_convrot.safetensors");
  assert.match(h.get("modelHint").textContent, /Anime Key Visual INT8/);

  h.choose("krea2_anime_tuned_raw_fp8_scaled.safetensors");
  assert.equal(h.isTurboModel(), false, "Raw 模型不應判為 Turbo");
  assert.equal(Number(h.get("steps").value), 30);
  assert.equal(Number(h.get("cfg").value), 4);
  assert.match(h.get("modelHint").textContent, /Krea 2 Raw/);
});

test("loraDisplayTitle keeps slash-separated model titles like wlop Anima/krea2/moss", () => {
  const lorasJs = fs.readFileSync(path.join(root, "ui", "js", "loras.js"), "utf8");
  assert.match(lorasJs, /krea2:\s*"Krea 2"/);
  assert.match(genJs, /const isPathTitle = \(t, name\) => !t \|\| t === name \|\| \/\\\.\(safetensors\|pt\|bin\|ckpt\)\$\/i\.test\(t\);/);
});
