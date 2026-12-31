const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const utilJs = fs.readFileSync(path.join(root, "ui", "js", "util.js"), "utf8");
const galleryJs = fs.readFileSync(path.join(root, "ui", "js", "gallery.js"), "utf8");
const queueJs = fs.readFileSync(path.join(root, "ui", "js", "queue.js"), "utf8");

function loadUpscaleHelpers() {
  const start = utilJs.indexOf("const stripModelExt");
  assert.ok(start >= 0, "upscale display helpers should exist in util.js");
  const snippet = utilJs.slice(start).replace(/export\s+function\s+/g, "function ");
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(snippet, ctx);
  return ctx;
}

test("formatUpscaleModel and formatUpscaleSummary show actual upscale model(s) accurately", () => {
  const { formatUpscaleModel, formatUpscaleSummary } = loadUpscaleHelpers();

  // 1. 純模型放大（重現 #3316）：不能誤顯未參與計算的 FlanimeAnima_v20
  const pureModel = {
    model: "FlanimeAnima_v20.safetensors",
    upscale: { model_on: true, upscaler: "4x-AnimeSharp.safetensors", scale: 2, nv_on: false, nv_style: "电影", refine: false },
  };
  assert.equal(formatUpscaleModel(pureModel), "4x-AnimeSharp");
  assert.ok(!formatUpscaleModel(pureModel).includes("FlanimeAnima_v20"));
  assert.equal(formatUpscaleSummary(pureModel), "模型放大 ×2（4x-AnimeSharp）");

  // 2. 純 N 卡放大（含 DLSS5 風格）
  const pureNv = {
    model: "FlanimeAnima_v20.safetensors",
    upscale: { model_on: false, nv_on: true, nv_scale: 2, nv_quality: "ULTRA", nv_style: "电影", refine: false },
  };
  assert.equal(formatUpscaleModel(pureNv), "N 卡超分 + 电影");
  assert.equal(formatUpscaleSummary(pureNv), "N 卡 ×2（ULTRA・电影）");

  // 3. 模型放大 + N 卡放大（無風格）
  const modelAndNv = {
    model: "FlanimeAnima_v20.safetensors",
    upscale: { model_on: true, upscaler: "4x-AnimeSharp.safetensors", scale: 2, nv_on: true, nv_scale: 2, nv_quality: "ULTRA", nv_style: "none", refine: false },
  };
  assert.equal(formatUpscaleModel(modelAndNv), "4x-AnimeSharp + N 卡超分");
  assert.equal(formatUpscaleSummary(modelAndNv), "模型放大 ×2（4x-AnimeSharp） → N 卡 ×2（ULTRA）");

  // 4. 開啟 AI 精修 + 模型放大：擴散底模確實有參與計算，需明確標註（AI 精修）
  const withRefine = {
    model: "krea2_anime_tuned_turbo_fp8_scaled.safetensors",
    upscale: { model_on: true, upscaler: "4x-AnimeSharp.safetensors", scale: 2, nv_on: false, refine: true, denoise: 0.3 },
  };
  assert.equal(formatUpscaleModel(withRefine), "krea2_anime_tuned_turbo_fp8_scaled（AI 精修） + 4x-AnimeSharp");
  assert.equal(formatUpscaleSummary(withRefine), "AI 精修（幅度 0.3） → 模型放大 ×2（4x-AnimeSharp）");

  // 5. 舊資料缺少 model_on 預設視為開啟模型放大，且帶 .pth/.pt 副檔名可剝除
  const legacyUp = {
    model: "anima_baseV10.safetensors",
    upscale: { upscaler: "RealESRGAN_x4plus_anime_6B.pth", scale: 2, refine: false },
  };
  assert.equal(formatUpscaleModel(legacyUp), "RealESRGAN_x4plus_anime_6B");
});

test("gallery.js and queue.js wire formatUpscaleModel and hide unused sampling/LoRA rows for pure upscale", () => {
  assert.match(galleryJs, /import \{[^}]*formatUpscaleModel[^}]*formatUpscaleSummary[^}]*\} from "\.\/util\.js"/);
  assert.match(galleryJs, /const isUp = full\.mode === "upscale";/);
  assert.match(galleryJs, /const pureUp = isUp && !p\.upscale\?\.refine;/);
  assert.match(galleryJs, /kv\("模型", isUp \? formatUpscaleModel\(p\)/);
  assert.match(galleryJs, /kv\("放大", isUp \? formatUpscaleSummary\(p\)/);
  assert.match(galleryJs, /kv\("取樣", !pureUp && p\.steps/);
  assert.match(galleryJs, /kv\("LoRA", !pureUp \?/);
  assert.match(queueJs, /import \{[^}]*formatUpscaleModel[^}]*\} from "\.\/util\.js"/);
  assert.match(queueJs, /s\.mode === "upscale"\s*\?\s*\(formatUpscaleModel\(j\.params\) \|\| ""\)/);
});
