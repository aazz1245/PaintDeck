const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const indexHtml = fs.readFileSync(path.join(root, "ui", "index.html"), "utf8");
const genJs = fs.readFileSync(path.join(root, "ui", "js", "gen.js"), "utf8");
const playJs = fs.readFileSync(path.join(root, "ui", "js", "play.js"), "utf8");

function loadPrepareDetail(unets = ["FlanimeAnima_v20.safetensors"]) {
  const start = playJs.indexOf("export function prepareDetailParams");
  const end = playJs.indexOf("function pickModel");
  assert.ok(start >= 0 && end > start, "prepareDetailParams should exist in play.js");
  const snippet = playJs
    .slice(start, end)
    .replace(/export\s+function\s+/g, "function ");
  const ctx = {
    pickModel: (cand, fallback) => {
      const m = String(cand || "").trim();
      if (m && !m.startsWith("wf:") && m !== "X/Y 對照表") return m;
      const f = String(fallback || "").trim();
      if (f && !f.startsWith("wf:") && f !== "X/Y 對照表") return f;
      return unets[0] || "";
    },
  };
  vm.createContext(ctx);
  vm.runInContext(snippet, ctx);
  return ctx.prepareDetailParams;
}

test("index.html exposes independent 1.1 SAM face, 1.2 SAM hand, 2. AI refine and has no SAM model selector", () => {
  assert.doesNotMatch(indexHtml, /id="upSamFace"/);
  assert.doesNotMatch(indexHtml, /id="upSamHand"/);
  assert.doesNotMatch(indexHtml, /id="upSamModel"/);
  assert.match(indexHtml, /id="upSamOn"/);
  assert.match(indexHtml, /id="upSamDenoise"/);
  assert.match(indexHtml, /id="upSamHandOn"/);
  assert.match(indexHtml, /id="upSamHandDenoise"/);
  assert.match(indexHtml, /id="upRefine"/);
  assert.match(indexHtml, /id="upDenoise"/);
});

test("prepareDetailParams preserves the exact model and sampling params used during generation", () => {
  const prepareDetailParams = loadPrepareDetail();

  const anima = prepareDetailParams({
    mode: "txt2img",
    model: "NovaAnimeAMV70.safetensors",
    steps: 24,
    cfg: 4.5,
    sampler: "euler_ancestral",
    scheduler: "normal",
    loras: [{ name: "my_style.safetensors", strength: 0.8 }],
  }, "FlanimeAnima_v20.safetensors");
  assert.equal(anima.model, "NovaAnimeAMV70.safetensors");
  assert.equal(anima.steps, 24);
  assert.equal(anima.cfg, 4.5);
  assert.deepEqual(Array.from(anima.loras, (l) => l.name), ["my_style.safetensors"]);

  const moss = prepareDetailParams({
    mode: "txt2img",
    model: "mossImage_base_pruned_int8.safetensors",
    steps: 30,
    cfg: 5,
    sampler: "euler",
    scheduler: "sgm_uniform",
  }, "FlanimeAnima_v20.safetensors");
  assert.equal(moss.model, "mossImage_base_pruned_int8.safetensors");
  assert.equal(moss.steps, 30);
  assert.equal(moss.cfg, 5);
});

test("prepareDetailParams uses back-stage model and params for krea2_hybrid images", () => {
  const prepareDetailParams = loadPrepareDetail();
  const kh = prepareDetailParams({
    mode: "krea2_hybrid",
    model: "krea2_anime_tuned_turbo_fp8_scaled.safetensors",
    steps: 8,
    cfg: 2.5,
    sampler: "euler",
    scheduler: "simple",
    negative: "bad hands",
    loras: [{ name: "krea2\\krea2_auroraNostalgia(极光旧梦)-AURORAL-1.1.safetensors", strength: 1 }],
    krea2_hybrid: {
      raw_model: "krea2_anime_tuned_raw_fp8_scaled.safetensors",
      turbo_model: "krea2_anime_tuned_turbo_fp8_scaled.safetensors",
      steps: 10,
      split_step: 2,
      raw_cfg: 2.5,
      turbo_cfg: 1.0,
      shift: 1.15,
    },
  }, "FlanimeAnima_v20.safetensors");
  assert.equal(kh.model, "krea2_anime_tuned_turbo_fp8_scaled.safetensors");
  assert.equal(kh.steps, 10);
  assert.equal(kh.cfg, 1);
  assert.equal(kh.sampler, "euler");
  assert.equal(kh.scheduler, "simple");
  assert.equal(kh.negative, "");
  assert.equal(kh.family, "krea2");
  assert.equal(kh.krea2_hybrid, undefined);
  assert.deepEqual(Array.from(kh.loras, (l) => l.name), ["krea2\\krea2_auroraNostalgia(极光旧梦)-AURORAL-1.1.safetensors"]);
});

test("prepareDetailParams falls back to active model when external image has no model metadata", () => {
  const prepareDetailParams = loadPrepareDetail();
  const ext = prepareDetailParams({ prompt: "" }, "NovaOrangeAMV60.safetensors");
  assert.equal(ext.model, "NovaOrangeAMV60.safetensors");
});

test("gen.js preserves sourceParams handoff and toInputWithParams without breaking syncUpscaleUI", () => {
  assert.match(genJs, /await play\.detailFromInput\(S\.init, first\.what, first\.denoise, rest, nodeName\);/);
  assert.match(genJs, /play\.buildUpscaleParams\(S\.init\?\.params \|\| null, baseParams\(\), p\.init_image, upscaleCfg\)/);
  assert.match(genJs, /sourceParams: S\.init\?\.params \|\| null,/);
  assert.match(genJs, /async function toInputWithParams\(rec\)/);
  assert.match(genJs, /if \(F\("modelBox"\)\) F\("modelBox"\)\.hidden = !showAiStack;/);
});

test("both SAM face and hand detail entry points share unified generic local refinement prompts", () => {
  assert.match(indexHtml, /id="upSamPrompt"/);
  assert.match(indexHtml, /detailed eyes, beautiful detailed eyes, crisp eyelashes, detailed face/);
  assert.match(indexHtml, /id="upSamHandPrompt"/);
  assert.match(indexHtml, /detailed hands, well-drawn hands, five fingers, natural finger anatomy, delicate fingers/);
  assert.match(genJs, /store\.get\("upSamPrompt"/);
  assert.match(genJs, /store\.set\("upSamPrompt"/);
  assert.match(genJs, /store\.get\("upSamHandPrompt"/);
  assert.match(genJs, /store\.set\("upSamHandPrompt"/);
  assert.match(playJs, /DEFAULT_FACE_DETAIL_PROMPT/);
  assert.match(playJs, /DEFAULT_HAND_DETAIL_PROMPT/);
  assert.match(playJs, /payload\.face_prompt = getFaceDetailPrompt\(\)/);
  assert.match(playJs, /payload\.hand_prompt = getHandDetailPrompt\(\)/);
  assert.match(playJs, /export function buildUpscaleParams/);
});
