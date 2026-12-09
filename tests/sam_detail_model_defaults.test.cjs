const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const indexHtml = fs.readFileSync(path.join(root, "ui", "index.html"), "utf8");
const genJs = fs.readFileSync(path.join(root, "ui", "js", "gen.js"), "utf8");
const playJs = fs.readFileSync(path.join(root, "ui", "js", "play.js"), "utf8");

function loadPlayHelpers(models) {
  const start = playJs.indexOf("const SAM_DEFAULT_MODELS");
  const end = playJs.indexOf("function pickModel");
  assert.ok(start >= 0 && end > start, "SAM_DEFAULT_MODELS helpers should exist in play.js");
  const snippet = playJs
    .slice(start, end)
    .replace(/export\s+function\s+/g, "function ");
  const ctx = {
    app: { state: { models } },
    pickModel: (cand, fallback) => {
      const m = String(cand || "").trim();
      if (m && !m.startsWith("wf:") && m !== "X/Y 對照表") return m;
      const f = String(fallback || "").trim();
      if (f && !f.startsWith("wf:") && f !== "X/Y 對照表") return f;
      return (models?.unets || [])[0] || "";
    },
    curModel: () => (models?.unets || [])[0] || "",
  };
  vm.createContext(ctx);
  vm.runInContext(snippet, ctx);
  return ctx;
}

const MODELS = {
  unets: [
    "FlanimeAnima_v20.safetensors",
    "NovaAnimeAMV70.safetensors",
    "anima_baseV10.safetensors",
    "OneObsession_MOSS_BASE_v1-INT8.safetensors",
    "mossImage_base_pruned_int8.safetensors",
    "krea2_anime_tuned_raw_fp8_scaled.safetensors",
    "krea2_anime_tuned_turbo_fp8_scaled.safetensors",
    "krea2_turbo_fp8_scaled.safetensors",
  ],
  unet_family: {
    "FlanimeAnima_v20.safetensors": "anima",
    "NovaAnimeAMV70.safetensors": "anima",
    "anima_baseV10.safetensors": "anima",
    "OneObsession_MOSS_BASE_v1-INT8.safetensors": "moss",
    "mossImage_base_pruned_int8.safetensors": "moss",
    "krea2_anime_tuned_raw_fp8_scaled.safetensors": "krea2",
    "krea2_anime_tuned_turbo_fp8_scaled.safetensors": "krea2",
    "krea2_turbo_fp8_scaled.safetensors": "krea2",
  },
  loras: [
    { name: "anima-turbo-lora-v0.2.safetensors", family: "anima" },
    { name: "anima_style.safetensors", family: "anima" },
    { name: "moss_fast_lora.safetensors", family: "moss" },
    { name: "moss_style.safetensors", family: "moss" },
    { name: "krea2\\krea2_auroraNostalgia(极光旧梦)-AURORAL-1.1.safetensors", family: "krea2" },
  ],
};

test("index.html has multi-select face/hand checkboxes and no SAM model selector", () => {
  assert.match(indexHtml, /id="upSamFace"[^>]*checked/);
  assert.match(indexHtml, /id="upSamHand"/);
  assert.doesNotMatch(indexHtml, /id="upSamModel"/);
});

test("prepareDetailParams maps Anima, MOSS, and Krea 2 (including hybrid) to family default SAM models", () => {
  const h = loadPlayHelpers(MODELS);

  const a = h.prepareDetailParams({
    mode: "txt2img",
    model: "NovaAnimeAMV70.safetensors",
    steps: 8,
    cfg: 1,
    turbo_lora: "anima-turbo-lora-v0.2.safetensors",
    loras: [
      { name: "anima-turbo-lora-v0.2.safetensors", strength: 1 },
      { name: "anima_style.safetensors", strength: 0.7 },
      { name: "moss_style.safetensors", strength: 0.5 },
    ],
  }, "anima", MODELS);
  assert.equal(a.family, "anima");
  assert.equal(a.model, "anima_baseV10.safetensors");
  assert.equal(a.steps, 30);
  assert.equal(a.cfg, 5);
  assert.equal(a.sampler, "euler_ancestral");
  assert.equal(a.scheduler, "normal");
  assert.equal(a.turbo_lora, false);
  assert.deepEqual(Array.from(a.loras, (l) => l.name), ["anima_style.safetensors"]);

  const m = h.prepareDetailParams({
    mode: "txt2img",
    model: "mossImage_base_pruned_int8.safetensors",
    steps: 10,
    cfg: 5,
    loras: [
      { name: "moss_fast_lora.safetensors", strength: 0.35 },
      { name: "moss_style.safetensors", strength: 0.6 },
      { name: "anima_style.safetensors", strength: 0.7 },
    ],
  }, "anima", MODELS);
  assert.equal(m.family, "moss");
  assert.equal(m.model, "OneObsession_MOSS_BASE_v1-INT8.safetensors");
  assert.equal(m.steps, 30);
  assert.equal(m.cfg, 5);
  assert.equal(m.sampler, "euler");
  assert.equal(m.scheduler, "sgm_uniform");
  assert.deepEqual(Array.from(m.loras, (l) => l.name), ["moss_style.safetensors"]);

  const k = h.prepareDetailParams({
    mode: "krea2_hybrid",
    model: "krea2_anime_tuned_raw_fp8_scaled.safetensors",
    negative: "bad hands",
    krea2_hybrid: { raw_model: "krea2_anime_tuned_raw_fp8_scaled.safetensors", turbo_model: "krea2_anime_tuned_turbo_fp8_scaled.safetensors" },
    loras: [
      { name: "krea2\\krea2_auroraNostalgia(极光旧梦)-AURORAL-1.1.safetensors", strength: 1 },
      { name: "anima_style.safetensors", strength: 0.5 },
    ],
  }, "anima", MODELS);
  assert.equal(k.family, "krea2");
  assert.equal(k.model, "krea2_anime_tuned_turbo_fp8_scaled.safetensors");
  assert.equal(k.steps, 8);
  assert.equal(k.cfg, 1);
  assert.equal(k.sampler, "euler");
  assert.equal(k.scheduler, "simple");
  assert.equal(k.negative, "");
  assert.equal(k.krea2_hybrid, undefined);
  assert.deepEqual(Array.from(k.loras, (l) => l.name), ["krea2\\krea2_auroraNostalgia(极光旧梦)-AURORAL-1.1.safetensors"]);
});

test("prepareDetailParams falls back to active family when external image has no metadata", () => {
  const h = loadPlayHelpers(MODELS);
  const kNoMeta = h.prepareDetailParams({ prompt: "" }, "krea2", MODELS);
  assert.equal(kNoMeta.family, "krea2");
  assert.equal(kNoMeta.model, "krea2_anime_tuned_turbo_fp8_scaled.safetensors");

  const mNoMeta = h.prepareDetailParams({ prompt: "" }, "moss", MODELS);
  assert.equal(mNoMeta.family, "moss");
  assert.equal(mNoMeta.model, "OneObsession_MOSS_BASE_v1-INT8.safetensors");
});

test("gen.js wires multi-select SAM targets, validation, and sourceParams handoff without breaking syncUpscaleUI", () => {
  assert.match(genJs, /if \(samOn && !samFace && !samHand\) return toast\(/);
  assert.match(genJs, /const samWhat = samFace && samHand \? "both" : samHand \? "hand" : "face";/);
  assert.match(genJs, /await play\.detailFromInput\(S\.init, samWhat, samDenoise, nvCfg\);/);
  assert.match(genJs, /detailWhat: samWhat,/);
  assert.match(genJs, /sourceParams: S\.init\?\.params \|\| null,/);
  assert.match(genJs, /async function toInputWithParams\(rec\)/);
  assert.match(genJs, /if \(F\("modelBox"\)\) F\("modelBox"\)\.hidden = !showAiStack;/);
});
