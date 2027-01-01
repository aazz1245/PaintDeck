const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function makeHarness(customLoras) {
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
        options: ["euler", "euler_ancestral", "normal", "sgm_uniform", "simple"].map((value) => ({ value })),
        replaceChildren() {},
      });
    }
    return nodes.get(id);
  };
  const saved = new Map();
  const availLoras = customLoras || [
    { name: "moss\\moss_context_detaile_tweaker_20261018_rank2.safetensors", family: "moss", title: "Moss detail tweaker" },
    { name: "moss\\moss_anima_pure_text_slider_rank16.safetensors", family: "moss", title: "Moss Quality Enhance Textslider" },
    { name: "moss\\mosStyleE6A2A6E5B9BBE69F94E58589.d3a56ac02d9fd35720552cb287e52d2d.safetensors", family: "moss", title: "" },
    { name: "moss\\Moss-nai5-其三.safetensors", family: "moss", title: "Moss/Anima-油画湿润厚涂二次元（nai5其三）" },
    { name: "moss\\MossKrea2Lzzyhale_mossBaseV2Preview.safetensors", family: "moss", title: "[Moss/Krea2]LzzyHale style" },
    { name: "moss\\custom_other.safetensors", family: "moss", title: "Custom MOSS" },
    { name: "krea2\\功能性\\krea2-masterpieces-v51.safetensors", family: "krea2", title: "Aesthetic Quality Modifiers - Masterpiece" },
    { name: "krea2\\游戏风格\\krea2E9A38EE6A0BCE6A2A6E5B9BBE69F94.d0a4c5ee179e1569b89dca4b6cf112ce.safetensors", family: "krea2", title: "Moss/Krea2/Anima-光影-梦幻柔光（nai5其五）" },
  ];

  const S = { mode: "txt2img", loras: [], family: undefined, promptFamily: undefined };
  let renderCount = 0;
  const app = {
    state: {
      online: true,
      models: {
        unet_family: {
          "anima-base.safetensors": "anima",
          "OneObsession_BASE_v2-INT8.safetensors": "moss",
          "moss_base_turbo_v1.1_int8_convrot.safetensors": "moss",
          "krea2_turbo_fp8_scaled.safetensors": "krea2",
        },
        family_names: { anima: "Anima", moss: "MOSS", krea2: "Krea 2" },
        loras: availLoras,
      },
    },
  };

  const genSrc = fs.readFileSync(path.join(__dirname, "../ui/js/gen.js"), "utf8");
  const sliceBetween = (a, b) => {
    const i = genSrc.indexOf(a);
    const j = genSrc.indexOf(b, i);
    assert.notEqual(i, -1, `missing ${a}`);
    assert.notEqual(j, -1, `missing ${b}`);
    return genSrc.slice(i, j).replace(/^export /gm, "");
  };
  const snippet =
    sliceBetween("const BUILTIN_FAMS", "// 選 LoRA 的視窗只列能用的") + "\n" +
    sliceBetween("function isTurboModel()", "function modelHint()");

  const ctx = vm.createContext({
    $: (sel) => get(sel.replace(/^#/, "")),
    F: (id) => get(id),
    S,
    app,
    Array,
    Set,
    Number,
    Math,
    String,
    loras: { getLoraInfo: () => null },
    store: {
      get: (k, def) => (saved.has(k) ? saved.get(k) : def),
      set: (k, v) => saved.set(k, v),
    },
    baseName: (n) => (n || "").replace(/\\/g, "/").split("/").pop().replace(/\.(safetensors|pt|bin|ckpt)$/i, ""),
    renderLoras: () => { renderCount++; },
    syncSize: () => {},
    modelHint: () => {},
    defaultNeg: () => "",
    isFastSdxl: () => false,
  });

  vm.runInContext(
    snippet + "\nglobalThis.api = { modelDefaults, applyMossDefaultLoras, isMossDefaultLora, MOSS_DEFAULT_LORAS };",
    ctx,
    { filename: "gen_moss_defaults.js" }
  );

  return {
    ...ctx.api,
    S,
    get,
    choose(modelName) {
      get("model").value = modelName;
      ctx.api.modelDefaults();
    },
    getRenderCount: () => renderCount,
  };
}

test("切換至 MOSS 模型時自動按順序載入 5 個預設 LoRA 與指定強度", () => {
  const h = makeHarness();
  h.choose("OneObsession_BASE_v2-INT8.safetensors");

  assert.deepEqual(
    Array.from(h.S.loras, (x) => ({ name: x.name, strength: x.strength, enabled: x.enabled })),
    [
      { name: "moss\\moss_context_detaile_tweaker_20261018_rank2.safetensors", strength: 0.6, enabled: true },
      { name: "moss\\moss_anima_pure_text_slider_rank16.safetensors", strength: 0.4, enabled: true },
      { name: "moss\\mosStyleE6A2A6E5B9BBE69F94E58589.d3a56ac02d9fd35720552cb287e52d2d.safetensors", strength: 0.2, enabled: true },
      { name: "moss\\Moss-nai5-其三.safetensors", strength: 0.2, enabled: true },
      { name: "moss\\MossKrea2Lzzyhale_mossBaseV2Preview.safetensors", strength: 0.9, enabled: true },
    ]
  );
  // 第 3 個無 lora_meta.title 時仍套用中文友好標題
  assert.equal(h.S.loras[2].title, "Moss/Anima-style-梦幻柔光（nai5其五）");
});

test("已有啟用的 MOSS LoRA 時不強行覆蓋使用者選擇；切換離 MOSS 自動清理預設組並保留非預設項", () => {
  const h = makeHarness();
  h.S.loras.push({ name: "moss\\custom_other.safetensors", strength: 0.75, enabled: true });
  h.choose("moss_base_turbo_v1.1_int8_convrot.safetensors");
  assert.equal(h.S.loras.length, 1);
  assert.equal(h.S.loras[0].name, "moss\\custom_other.safetensors");

  // 清空後切回 MOSS → 自動掛入 5 個預設 LoRA
  h.S.loras.length = 0;
  h.choose("OneObsession_BASE_v2-INT8.safetensors");
  assert.equal(h.S.loras.length, 5);

  // 切到 Krea 2 → 自動移除 5 個預設 MOSS LoRA 並掛入 Krea 2 預設雙 LoRA（品質 1.0 + 夢幻柔光 0.8）
  h.choose("krea2_turbo_fp8_scaled.safetensors");
  assert.equal(h.S.loras.some((x) => h.isMossDefaultLora(x.name)), false);
  assert.deepEqual(
    Array.from(h.S.loras, (x) => ({ name: x.name, strength: x.strength })),
    [
      { name: "krea2\\功能性\\krea2-masterpieces-v51.safetensors", strength: 1 },
      { name: "krea2\\游戏风格\\krea2E9A38EE6A0BCE6A2A6E5B9BBE69F94.d0a4c5ee179e1569b89dca4b6cf112ce.safetensors", strength: 0.8 },
    ]
  );

  // 再切回 MOSS → 自動移除 Krea 2 預設並恢復 5 個 MOSS 預設
  h.choose("OneObsession_BASE_v2-INT8.safetensors");
  assert.equal(h.S.loras.length, 5);
  assert.deepEqual(Array.from(h.S.loras, (x) => x.strength), [0.6, 0.4, 0.2, 0.2, 0.9]);
});

test("MOSS 預設 LoRA 移入子目錄後仍可依檔名自動匹配掛載與清理", () => {
  const h = makeHarness([
    { name: "moss\\detail\\moss_context_detaile_tweaker_20261018_rank2.safetensors", family: "moss", title: "Moss detail tweaker" },
    { name: "moss\\style\\MossKrea2Lzzyhale_mossBaseV2Preview.safetensors", family: "moss", title: "[Moss/Krea2]LzzyHale style" },
  ]);

  h.choose("OneObsession_BASE_v2-INT8.safetensors");
  assert.deepEqual(
    Array.from(h.S.loras, (x) => ({ name: x.name, strength: x.strength })),
    [
      { name: "moss\\detail\\moss_context_detaile_tweaker_20261018_rank2.safetensors", strength: 0.6 },
      { name: "moss\\style\\MossKrea2Lzzyhale_mossBaseV2Preview.safetensors", strength: 0.9 },
    ]
  );

  h.choose("anima-base.safetensors");
  assert.equal(h.S.loras.length, 0);
});
