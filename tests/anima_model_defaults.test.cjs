const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function makeHarness() {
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
  const S = { mode: "txt2img", loras: [], family: undefined, promptFamily: undefined };
  const app = {
    state: {
      online: true,
      models: {
        unet_family: {
          "silvermoonmixAnimaEvolved_v2329B_bf16.safetensors": "anima",
          "silvermoonmixAnimaEvolved_v2329BTurbo.safetensors": "anima",
          "anima-base.safetensors": "anima",
        },
        family_names: { anima: "Anima" },
        loras: [],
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
    sliceBetween("function isTurboModel()", "// ---------------------------------------------------------------- 工作流組");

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
    snippet + "\nglobalThis.api = { modelDefaults, modelHint, animaModelDefault };",
    ctx,
    { filename: "gen_anima_model_defaults.js" }
  );

  return {
    ...ctx.api,
    get,
    choose(modelName) {
      get("model").value = modelName;
      ctx.api.modelDefaults();
    },
  };
}

test("silvermoonmixAnimaEvolved_v2329B_bf16 套用預設 Euler a、CFG 3、28 步，且不影響 Turbo 與其他 Anima 模型", () => {
  const h = makeHarness();

  // 先設成其他採樣器，驗證會自動切回 euler_ancestral (Euler a)
  h.get("sampler").value = "euler";
  h.get("scheduler").value = "simple";
  h.choose("silvermoonmixAnimaEvolved_v2329B_bf16.safetensors");
  assert.equal(Number(h.get("steps").value), 28);
  assert.equal(Number(h.get("cfg").value), 3);
  assert.equal(h.get("sampler").value, "euler_ancestral");
  assert.equal(h.get("scheduler").value, "normal");
  assert.match(h.get("modelHint").textContent, /28 步、CFG 3、euler_ancestral/);

  // 開啟 Turbo LoRA 時優先套用加速 LoRA 參數
  h.get("turboLora").value = "anima-turbo-lora-v0.2.safetensors";
  h.modelDefaults();
  assert.equal(Number(h.get("steps").value), 10);
  assert.equal(Number(h.get("cfg").value), 1);
  h.get("turboLora").value = "";

  // 同系列 Turbo 版仍套用 Anima Turbo 預設（10 步 / CFG 1）
  h.choose("silvermoonmixAnimaEvolved_v2329BTurbo.safetensors");
  assert.equal(Number(h.get("steps").value), 10);
  assert.equal(Number(h.get("cfg").value), 1);

  // 普通 Anima 模型維持 30 步 / CFG 5
  h.choose("anima-base.safetensors");
  assert.equal(Number(h.get("steps").value), 30);
  assert.equal(Number(h.get("cfg").value), 5);
});
