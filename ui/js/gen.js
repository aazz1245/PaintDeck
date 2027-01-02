// 生成頁：表單、模式切換、送出任務、即時預覽、結果列與圖片動作
import { $, $$, el, api, toast, debounce, store, uploadFile, pickFile, makeDrop, openModal, closeModal, modeName, isVideo, IMAGE_ONLY_ACTS, VIDEO_ONLY_ACTS, fmtSecs } from "./util.js";
import { mediaSlotsControl } from "./video-slots.js";
import { app } from "./state.js";
import { attachAutocomplete, punctFixOn } from "./autocomplete.js";
import * as mask from "./mask.js";
import * as loras from "./loras.js";
import * as tagger from "./tagger.js";
import * as taggerMode from "./tagger_mode.js";
import * as refs from "./refs.js";
import * as pe from "./pe.js";
import * as promptx from "./promptx.js";
import * as promptsec from "./promptsec.js";
import * as taglib from "./taglib.js";
import * as taglibPage from "./taglibpage.js";
import * as library from "./library.js";
import { pickFromGallery, openLightboxRecord } from "./gallery.js";
import * as deck from "./deck.js";
import { layoutEditor } from "./layout.js";
import * as play from "./play.js";
import * as wfpanel from "./wfpanel.js";
import * as models from "./models.js";
import * as drawer from "./assetdrawer.js";
import { attachArtistAutocomplete } from "./mosstard.js";
import * as lk from "./lockedchips.js";
import * as booru from "./booru.js";

export { refs };
import * as imgmeta from "./imgmeta.js";
import { refreshGenNode } from "./nodes.js";

const SIZE_TIERS = {
  "1mp": [
    ["直 1024×1536", 1024, 1536], ["直 832×1216", 832, 1216], ["直 896×1152", 896, 1152], ["方 1024×1024", 1024, 1024],
    ["橫 1216×832", 1216, 832], ["橫 1536×1024", 1536, 1024], ["寬 1344×768", 1344, 768],
  ],
  "2mp": [
    ["直 1152×1728", 1152, 1728], ["直 1248×1664", 1248, 1664], ["方 1408×1408", 1408, 1408],
    ["橫 1664×1248", 1664, 1248], ["橫 1728×1152", 1728, 1152], ["寬 1920×1088", 1920, 1088],
  ],
  "4mp": [
    ["直 1664×2496", 1664, 2496], ["直 1728×2304", 1728, 2304], ["方 2048×2048", 2048, 2048],
    ["橫 2304×1728", 2304, 1728], ["橫 2496×1664", 2496, 1664], ["寬 2688×1536", 2688, 1536],
  ],
};
const SIZES = SIZE_TIERS["1mp"];
let sizeTier = "1mp";

function tierForSize(w, h) {
  for (const [tier, list] of Object.entries(SIZE_TIERS)) {
    if (list.some(([, tw, th]) => tw === w && th === h)) return tier;
  }
  return null;
}

function renderSizeChips(tier = sizeTier) {
  sizeTier = SIZE_TIERS[tier] ? tier : "1mp";
  const tabs = F("sizeTierTabs");
  if (tabs) {
    tabs.querySelectorAll("button[data-tier]").forEach((b) => {
      const on = b.dataset.tier === sizeTier;
      b.classList.toggle("on", on);
      b.setAttribute("aria-selected", on ? "true" : "false");
    });
  }
  const chips = F("sizeChips");
  if (!chips) return;
  chips.replaceChildren(...SIZE_TIERS[sizeTier].map(([label, w, h]) => el("button", {
    class: "chip",
    type: "button",
    "data-w": w,
    "data-h": h,
    onclick: () => {
      if (S.mode === "img2img" && !F("autoSize").checked && +F("width").value === w && +F("height").value === h) {
        F("width").value = "";
        F("height").value = "";
      } else {
        if (S.mode === "img2img" && F("autoSize").checked) F("autoSize").checked = false;
        F("width").value = w;
        F("height").value = h;
      }
      syncSize({ keepTier: true });
      save();
    },
  }, label)));
}
const SNIPPETS = {
  "品質與評級": ["masterpiece, best quality", "safe", "sensitive", "nsfw", "explicit"],
  "光影": ["backlighting", "sunlight", "light rays", "volumetric lighting", "cinematic lighting", "lens flare", "rim lighting", "soft lighting", "dramatic lighting", "night, moonlight", "golden hour"],
  "鏡頭與構圖": ["close-up", "upper body", "cowboy shot", "full body", "wide shot", "from above", "from below", "from side", "from behind", "dutch angle", "depth of field", "looking at viewer"],
  "畫風": ["flat color", "watercolor (medium)", "sketch", "anime screencap", "official art", "chromatic aberration", "film grain"],
  "背景": ["simple background, white background", "detailed background", "outdoors", "indoors", "bedroom", "classroom", "city street", "forest", "beach", "night sky, stars"],
};
const MODE_HINT = {
  img2img: "0.3～0.5 保留構圖改細節；0.6～0.8 大幅重畫",
  inpaint: "LLLite 重繪用 1.0；一般遮罩重繪約 0.6～0.8",
};
// 四視圖「常用要求」：簡體跟工作流原文一致；全裸那句是 2026-10-18 實測過的版本＋陰部描述
export const SHEET_PRESETS = {
  cloth: "将图1角色身上的整套服装换成图2中的服装，保留图1的发型和发饰。",
  // 「上衣」太模糊（外套底下還有襯衫時兩個種子都沒改），點名「红色西装外套」才改得到
  color: "将图1中角色的红色西装外套改成黑色，保留原有款式，其他内容不变。",
  nude: "把图1中角色身上的衣服全部脱掉，变成全裸，连靴子也脱掉、光着脚。她是成年女性，胸部大小依原本衣服的轮廓延续；"
    + "原本被衣服盖住的地方画成皮肤，肤色和光影跟露出的皮肤一致；乳头和阴部依各视角自然露出，背面视角只露出背部和臀部。"
    + "看得到阴部的视角，外阴完整画出来：阴阜微微隆起，大阴唇闭合成一条清楚的缝，缝的两侧有柔和的阴影，颜色比周围皮肤略带粉红。",
  under: "把图1中角色的外衣全部脱掉，只留下胸罩和内裤，内衣的颜色和款式跟原本服装协调；原本被衣服盖住的地方画成皮肤，肤色和光影跟露出的皮肤一致。",
};
const SIZE_AUTO_TEXT ={ img2img: "依原圖比例自動縮放（約 150 萬像素）", multiref: "跟第 1 張參考圖（底圖）一樣比例（約 100 萬像素）" };
const MODE_HINT_Q = {
  img2img: "1.0＝把輸入圖當參考、整張重畫（轉真人用這個）；0.6～0.9 從原圖像素出發，保留更多原樣",
  inpaint: "遮罩區重畫：約 0.8～1.0",
};
// MOSS 圖生圖（2026-10-17 實測 E:\AI\moss_test\exp_replace.py）：0.7 構圖、姿勢幾乎不變但畫風改不動；0.85 整張重畫、構圖也換掉
const MODE_HINT_M = {
  img2img: "0.5～0.7 保留構圖和姿勢、改細節和光線；0.8 以上幾乎整張重畫（構圖會跑掉）",
  inpaint: "MOSS 一般遮罩重繪約 0.65～0.85；建議優先使用 MOSS AnyPaint 專用重繪",
};
const MODE_HINT_K = {
  img2img: "0.35～0.55 保留構圖與人物精修；0.65 以上大幅重畫",
  inpaint: "Krea 2 一般遮罩重繪約 0.65～0.85；建議優先使用 Krea 2 AnyPaint 專用重繪",
};
// Anima / Krea 2 / MOSS 三家族統一局部重繪專用引擎設定（前端共用 dedicated / latent 兩檔視圖）
const INPAINT_DEDICATED = {
  anima: {
    label: "Anima LLLite 專用重繪（推薦）",
    backend: "lllite",
    kind: "lllite",
    hint: "Anima LLLite 重繪：固定重繪 1.0，自動套用 inpainting-v2 鎖定遮罩外原圖；只需調整遮罩擴張與邊緣柔化。",
  },
  krea2: {
    label: "Krea 2 AnyPaint 專用重繪（推薦）",
    backend: "anypaint",
    kind: "anypaint",
    hint: "Krea 2 AnyPaint：自動掛載 AnyPaint LoRA、非遮罩區像素級鎖定（重繪固定 1.0，推薦 8 步 CFG 1）。提示詞請寫修改後的完整畫面描述。",
  },
  moss: {
    label: "MOSS AnyPaint 專用重繪（推薦）",
    backend: "anypaint",
    kind: "anypaint",
    hint: "MOSS AnyPaint：自動掛載 AnyPaint LoRA、非遮罩區像素級鎖定（重繪固定 1.0）。提示詞請寫修改後的完整畫面描述（含新服裝／絲襪）。",
  },
};
const normalizeIpMethod = (v) => (v === "latent" ? "latent" : "dedicated");
const INPAINT_DEFAULTS = {
  dedicated: { ipGrow: 8, ipAnyBoundary: 0 },
  latent: { ipGrow: 4, ipBlur: 10, ipPad: 128 },
};
function applyInpaintMethodDefaults(method) {
  const m = normalizeIpMethod(method);
  const cfg = INPAINT_DEFAULTS[m];
  const setPair = (id, outId, val) => {
    if (val == null) return;
    if (F(id)) F(id).value = String(val);
    if (F(outId)) F(outId).textContent = String(val);
  };
  setPair("ipGrow", "ipGrowOut", cfg.ipGrow);
  setPair("ipBlur", "ipBlurOut", cfg.ipBlur);
  setPair("ipPad", "ipPadOut", cfg.ipPad);
  setPair("ipAnyBoundary", "ipAnyBoundaryOut", cfg.ipAnyBoundary);
}
// Noct Q 作者附的負面提示詞（只有 CFG > 1 才有作用）
const QWEN_NEG = "artifacts, gpt-image, washed-out colors, low quality, low resolution, AI slop, deviantart, sloppy lines, rough sketch, blurry, indistinct, missing fingers, badly drawn hands, wrong number of fingers";
// Noct Q Anime 作者附的負面詞：多了 photograph、photorealistic，免得畫成照片
const QWEN_ANIME_NEG = "low quality, low resolution, blurry, jpeg artifacts, washed-out colors, sloppy lines, messy line art, extra fingers, missing fingers, badly drawn hands, deformed anatomy, 3d render, photograph, photorealistic";

const LEGACY_ANIMA_NEG = "worst quality, low quality, early, old, score_1, score_2, score_3, artist name, watermark, signature, bad hands, missing fingers, extra fingers, extra digits, fewer digits, speech bubble";
const MODEL_PROMPTS = {
  anima: {
    promptPrefix: "masterpiece, best quality, score_9, score_8, score_7, year 2025, newest, highres, absurdres, very aesthetic, scenery, ",
    negative: "(sheer pantyhose:2), (sheer tights:2), worst quality, low quality, early, old, score_1, score_2, score_3, artist name, watermark, signature, bad hands, missing fingers, extra fingers, extra digits, fewer digits, speech bubble",
  },
  moss: {
    promptPrefix: "masterpiece, best quality, very aesthetic, ultra-detailed, high contrast, ",
    negative: "deformed hands, extra fingers, bad hands, mutated fingers, extra toes, lowres, (bad), text, error, fewer, extra, missing, worst quality, jpeg artifacts, low quality, watermark, unfinished, displeasing, oldest, early, signature, artistic error, username, bad feet, scan, [abstract], english text, shiny hair",
  },
};

export const S = {
  mode: "txt2img", refEngine: "edit_lora", init: null, mask: null, ctrl: null,
  loras: [], openNotes: new Set(), results: [], current: null, lastSeed: null, pending: new Map(), running: null, previewUrl: null,
  locked: [],  // 鎖定角色標籤（lockedchips.js）：送出時接在提示詞最前面
  controlModels: {}, controlPreModels: {},
};

function refEngine() {
  return S.refEngine === "snapref" ? "snapref" : "edit_lora";
}

function setRefEngine(eng) {
  S.refEngine = eng === "snapref" ? "snapref" : "edit_lora";
  const tabs = F("refEngineTabs");
  if (tabs && typeof tabs.querySelectorAll === "function") {
    tabs.querySelectorAll("button[data-ref-engine]").forEach((b) => {
      const on = b.dataset.refEngine === S.refEngine;
      b.classList.toggle("on", on);
      b.setAttribute("aria-selected", on ? "true" : "false");
    });
  }
}

function allowedModelFamilies() {
  if (S.mode === "multiref") {
    return refEngine() === "snapref" ? ["moss"] : ["moss", "krea2"];
  }
  return BUILTIN_FAMS;
}

function refreshModelSelect(silent = true) {
  if (app.state?.models) fillModels(app.state.models, { silent });
}

const CTRL_MODEL_DEF = {
  any: "anima-lllite-any-test-like-v2.safetensors",
  lineart: "anima-lllite-lineart-1.safetensors",
  scribble: "anima-lllite-scribble-1.safetensors",
  depth: "anima-lllite-depth-1.safetensors",
  depth_remap: "anima-lllite-depth-1.safetensors",
  pose: "anima-lllite-pose-1.safetensors",
};
const CTRL_PRE_MODEL = {
  depth: { key: "control_depth", def: "depth_anything_3_mono_large.safetensors" },
  depth_anything: { key: "control_depth_anything", def: "depth_anything_vitl14.pth" },
  pose: { key: "control_pose", def: "sdpose_wholebody_fp16.safetensors" },
};
const ctrlBase = (p) => String(p || "").split(/[\\/]/).pop().toLowerCase();

function fillCtrlSelect(sel, list, want, defBase) {
  if (!sel) return;
  const items = Array.isArray(list) ? list : [];
  const opts = items.map((x) => el("option", { value: x }, x));
  let picked = "";
  if (want) {
    picked = items.find((x) => x === want) || items.find((x) => ctrlBase(x) === ctrlBase(want)) || "";
    if (!picked) {
      opts.push(el("option", { value: want }, `${want}（不在目前清單）`));
      picked = want;
    }
  } else {
    picked = (defBase && items.find((x) => ctrlBase(x) === ctrlBase(defBase))) || items[0] || "";
  }
  sel.replaceChildren(...opts);
  sel.value = picked;
}

function fillControlModels() {
  const m = app.state?.models || {};
  const type = F("ctrlType")?.value || "any";
  const pre = F("ctrlPre")?.value || "none";
  const isMoss = fam() === "moss";
  const modelList = type === "depth_remap" ? m.control_remap : m.control_patches;
  fillCtrlSelect(F("ctrlModel"), modelList, S.controlModels[type], CTRL_MODEL_DEF[type] || CTRL_MODEL_DEF.any);
  if (F("ctrlModelRow")) F("ctrlModelRow").hidden = isMoss;
  const preSpec = CTRL_PRE_MODEL[pre];
  if (F("ctrlPreModelRow")) F("ctrlPreModelRow").hidden = isMoss || !preSpec;
  if (preSpec) fillCtrlSelect(F("ctrlPreModel"), m[preSpec.key], S.controlPreModels[pre], preSpec.def);
  else if (F("ctrlPreModel")) F("ctrlPreModel").replaceChildren();
  if (F("ctrlSizeHint")) F("ctrlSizeHint").hidden = isMoss || type !== "depth_remap";
}

function rememberControlModels() {
  const type = F("ctrlType")?.value || "any";
  const pre = F("ctrlPre")?.value || "none";
  if (F("ctrlModel")?.value) S.controlModels[type] = F("ctrlModel").value;
  if (CTRL_PRE_MODEL[pre] && F("ctrlPreModel")?.value) S.controlPreModels[pre] = F("ctrlPreModel").value;
}

function controlTypeChanged() {
  const t = F("ctrlType").value;
  if (t === "depth_remap") {
    F("ctrlPre").value = "depth_anything";
    F("ctrlInvert").checked = false;
    F("ctrlEnd").value = 1;
    if (F("ctrlEndOut")) F("ctrlEndOut").textContent = "1";
  } else {
    F("ctrlPre").value = t === "depth" ? "depth" : t === "pose" ? "pose" : t === "any" ? "canny" : "none";
    F("ctrlInvert").checked = t === "any";
  }
  fillControlModels();
}

const F = (id) => $("#" + id);
// 生成頁或它的分身「詞庫」頁（借了生成頁的面板）：貼圖、Ctrl+Enter 在這兩頁都算
const onGenPage = () => app.page === "gen" || app.page === "taglib";
const num = (id) => parseFloat(F(id).value);
// 模型家族由伺服器看檔頭判斷（anima／qwen21／moss）；LoRA 只能用在同家族的模型上
// 內建畫得出來的模型家族（families.rs 的 BUILTIN）；SDXL、Flux、SD1.5 這些靠匯入的工作流組
const BUILTIN_FAMS = ["anima", "qwen21", "moss", "krea2", "sdxl"];
// 設定頁匯入的生圖工作流組（值是 wf:<id>）算 custom：模型照工作流，步數、CFG 預設也照工作流（可勾「用生成頁的」）
const fam = (name = F("model").value) => S.mode === "krea2_hybrid" ? "krea2" : (name || "").startsWith("wf:") ? "custom" : app.state?.models?.unet_family?.[name] || "anima";
// 選到的工作流組（/api/state 的 models.image_workflows 其中一筆：{id, name, modes, family, options}）；不是工作流或找不到就是 null
const wfSet = (name = F("model").value) => ((name || "").startsWith("wf:") ? (app.state?.models?.image_workflows || []).find((w) => w.id === name) || null : null);
// 畫師版 MOSS（MOSS-T.A.R.D）：內建模型檔名或匯入工作流名稱含 mosstard 時走原生內建 Engram
const isMossTard = (name = F("model")?.value) => /mosstard/i.test(String(name || "")) || /mosstard/i.test(String(wfSet(name)?.name || ""));
// 所有 MOSS 家族模型（含原生 MOSS-TARD、OneObsession、MOSS Turbo 與 MOSS 家族匯入工作流）：均以畫師填寫框取代片段庫
const isMossModel = (name = F("model")?.value) => fam(name) === "moss" || (fam(name) === "custom" && wfSet(name)?.family === "moss") || isMossTard(name);
// 工作流組的模型家族（看檔頭；認不出來＝null：LoRA 就都不篩）
const wfFam = () => { const f = wfSet()?.family; return f && f !== "other" ? f : null; };
const famLabel = (f) => app.state?.models?.family_names?.[f] || f;
const famShort = (f) => famLabel(f).replace(/（.*?）/g, "").trim();  // 「SDXL（含 Pony…）」→「SDXL」
const loraFam = (l) => (app.state?.models?.loras || []).find((x) => x.name === l.name)?.family;
// LoRA 不能用在目前的模型上：內建模型要同家族；工作流組看它自己的家族（LoRA 的家族認不出來＝other 照樣可以接，跟後端 prepare 一樣）
const mismatch = (l) => {
  const lf = loraFam(l);
  if (!lf) return false;
  if (fam() !== "custom") return lf !== fam();
  const sf = wfFam();
  return !!sf && lf !== "other" && lf !== sf;
};
// 選 LoRA 的視窗只列能用的（工作流組認不出家族＝全列）；loras.js 的 openPicker 收家族名或判斷函式
const pickerFam = () => (fam() !== "custom" ? fam() : wfFam() ? (l) => !l.family || l.family === "other" || l.family === wfFam() : null);

// ---------------------------------------------------------------- 初始化
let assetDrawer = null;  // 提示詞上面的資產抽屜（assetdrawer.js）

export function init() {
  // 資產：Anima 的圖可以當底圖或構圖控制；Qwen 2.1 的圖放進多圖參考（會切到多圖參考模式）
  assetDrawer = drawer.mount(F("genAssets"), {
    family: () => fam(),
    insert: appendPrompt,
    remove: removePrompt,
    has: hasPrompt,
    toggle: togglePrompt,
    isLocked: (id) => (S.locked || []).some((c) => c.id === id),
    unlock: (id) => { S.locked = (S.locked || []).filter((c) => c.id !== id); renderLocked(); save(); },
    images: {
      base: (r) => useInput("img2img", r),
      control: (r) => setCtrl(r),
      ref: { add: (r) => { if (S.mode !== "multiref") setMode("multiref"); return refs.add(r); }, count: () => refs.get().length, max: refs.MAX,
        has: (name) => refs.get().some((x) => x.name === name) },
    },
    lock: (chip) => { S.locked = lk.addChip(S.locked, chip); renderLocked(); save(); },
  });
  lay = layoutEditor({ onChange: () => { layCount(); save(); } });
  F("layMount").append(lay.el);
  $("#modeSeg").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.mode === "booru" && S.mode === "booru") {
      setMode("txt2img");
      return;
    }
    setMode(b.dataset.mode);
  });
  taggerMode.init({
    getInit: () => S.init,
    getFamily: () => fam(),
    getTriggers: triggerWords,
    apply: applyTags,
    applyAndGo: (text) => {
      setMode("txt2img");
      applyTags(text, true);
    },
  });

  // 尺寸（統一 1MP / 2MP / 4MP 解析度檔位）
  renderSizeChips(sizeTier);
  F("sizeTierTabs")?.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-tier]");
    if (!b || b.dataset.tier === sizeTier) return;
    renderSizeChips(b.dataset.tier);
    syncSize({ keepTier: true });
  });
  F("swapWH").onclick = () => { [F("width").value, F("height").value] = [F("height").value, F("width").value]; syncSize(); save(); };
  if (F("clearSize")) F("clearSize").onclick = () => {
    F("width").value = "";
    F("height").value = "";
    if (F("autoSize")) F("autoSize").checked = false;
    syncSize();
    save();
  };
  ["width", "height"].forEach((id) => F(id).addEventListener("input", () => syncSize()));
  F("autoSize").onchange = () => { syncSize(); save(); };

  // 片段（內建＋我的片段）
  const sel = F("snippetSel");
  fillSnippets();
  sel.onchange = () => {
    const v = sel.value;
    sel.value = "";
    if (v === "__save") library.saveSnippetFromSelection();
    else if (v === "__manage") library.open("snippet");
    else if (v.startsWith("lib:")) library.useById(+v.slice(4));
    else if (v) appendPrompt(v);
  };
  F("promptLib").onclick = () => library.open();
  F("promptClear").onclick = () => {
    if (F("promptPrefix")) F("promptPrefix").value = "";
    F("prompt").value = "";
    if (F("promptSuffix")) F("promptSuffix").value = "";
    save();
    promptx.refresh?.();
    renderTrig();
    assetDrawer?.refresh?.();
    getActivePromptEl().focus();
  };
  attachAutocomplete(F("promptPrefix"), F("acPromptPrefix"));
  attachAutocomplete(F("prompt"), F("acPrompt"));
  attachAutocomplete(F("promptSuffix"), F("acPromptSuffix"));
  attachAutocomplete(F("negative"), F("acNeg"));
  if (typeof attachArtistAutocomplete === "function") attachArtistAutocomplete(F("mossTardArtists"), F("acMossTardArtists"));
  if (F("mossTardArtists")) F("mossTardArtists").addEventListener("input", debounce(() => save(), 150));
  if (F("mossTardMix")) F("mossTardMix").addEventListener("change", () => save());
  if (F("mossTardStr")) F("mossTardStr").addEventListener("input", debounce(() => save(), 150));
  if (F("mossTardClear")) F("mossTardClear").onclick = () => {
    if (F("mossTardArtists")) F("mossTardArtists").value = "";
    save();
    F("mossTardArtists")?.focus();
  };
  promptx.init({
    prompt: F("prompt"),
    promptPrefix: F("promptPrefix"),
    promptSuffix: F("promptSuffix"),
    negative: F("negative"),
    family: () => fam(),
    save: () => save(),
    getFullPrompt: () => getRawPrompt(),
    getActive: () => getActivePromptEl()
  });

  for (const id of ["promptPrefix", "prompt", "promptSuffix"]) {
    const el = F(id);
    if (!el) continue;
    el.addEventListener("focus", () => setActivePrompt(id));
    el.addEventListener("click", () => setActivePrompt(id));
    el.addEventListener("input", debounce(() => {
      save();
      promptx.refresh?.();
      renderTrig();
      assetDrawer?.refresh?.();
    }, 150));
  }
  watchPromptValue(F("prompt"), debounce(renderTrig, 150));
  promptsec.init({ prompt: F("prompt"), wrap: F("prompt").parentElement, mount: F("promptSecs"), toggle: F("promptSecBtn"), save: () => save() });
  // 全形標點自動換半形（autocomplete.js 的 fixPunct）：開關
  const pf = F("punctFixBtn");
  const pfShow = () => { pf.classList.toggle("on", punctFixOn()); pf.setAttribute("aria-pressed", String(punctFixOn())); };
  pf.onclick = () => { store.set("punctFix", !punctFixOn()); pfShow(); toast(punctFixOn() ? "英文 tag 後面的全形標點會自動換成半形" : "全形標點不再自動換"); };
  pfShow();
  taglib.init({ box: F("tagLib"), btn: F("tagLibBtn"), main: F("prompt"), watch: [F("promptSecs"), F("negative").parentElement] });

  // 滑桿數值顯示
  const outs = [["denoise", "denoiseOut"], ["ipGrow", "ipGrowOut"], ["ipBlur", "ipBlurOut"], ["ipAnyBoundary", "ipAnyBoundaryOut"], ["ipPad", "ipPadOut"], ["upDenoise", "upDenoiseOut"],
    ["upSamDenoise", "upSamDenoiseOut"], ["upSamHandDenoise", "upSamHandDenoiseOut"], ["upNvIntensity", "upNvIntensityOut"], ["upNvOutputMix", "upNvOutputMixOut"], ["upNvLocalTone", "upNvLocalToneOut"], ["upNvLocalStruct", "upNvLocalStructOut"],
    ["hiresScale", "hiresScaleOut"], ["hiresDenoise", "hiresDenoiseOut"], ["ctrlStr", "ctrlStrOut"], ["ctrlEnd", "ctrlEndOut"], ["stripDenoise", "stripDenoiseOut"],
    ["opFeather", "opFeatherOut"], ["detailDenoise", "detailDenoiseOut"]];
  for (const [i, o] of outs) if (F(i) && F(o)) F(i).addEventListener("input", () => (F(o).textContent = F(i).value));

  // 擴圖：四邊像素、快捷比例、示意圖；生圖玩法的按鈕（play.js）
  for (const id of OP_SIDES) F(id).addEventListener("input", opPreview);
  F("opQuick").addEventListener("click", (e) => { const b = e.target.closest("[data-op]"); if (b) opQuick(b.dataset.op); });
  F("xyOpen").onclick = () => play.openXY();
  for (const id of ["sketchOpen", "initSketch", "ctrlSketch"]) F(id).onclick = () => play.openSketch();

  F("model").onchange = () => { modelDefaults(); familySwitch(); save(); swapCart(); assetDrawer?.refresh(); };
  for (const id of ["promptPrefix", "negative"]) F(id).addEventListener("input", () => rememberModelPrompts([id]));
  // 工作流參數面板（選了「⚙ 生圖工作流」才出現）、把內建功能匯出成 ComfyUI 工作流
  wfpanel.init({ adopt: adoptSampler });
  F("exportGraph").onclick = exportBuiltin;
  // 讀圖片參數：套用時照圖的模式（ComfyUI、WebUI 的圖是文生圖）；匯入工作流到設定頁的匯入欄
  imgmeta.init({ apply: (p) => applyParams(p, true), importWf: (f) => { app.showPage("settings"); models.importImageFile(f); } });
  F("readMeta").onclick = () => imgmeta.open();
  F("expSave").onclick = exportSave;
  F("expOpen").onclick = () => wfpanel.reveal(F("expOpen").dataset.path);
  F("expGoImport").onclick = goImport;
  F("otherModelsGo").onclick = () => { app.showPage("settings"); models.focusImport(); };
  F("basicMissingHide").onclick = () => { store.set("basicMissingHide", true); F("basicMissing").hidden = true; };
  F("dirsPendingGo").onclick = restartForDirs;
  F("comfyUpdatedGo").onclick = restartForUpdate;
  F("dirsPendingHide").onclick = () => { store.set("dirsPendingHide", dirsPendingSig(app.state?.models?.dirs_pending)); F("dirsPending").hidden = true; };
  F("turboLora").onchange = () => { modelDefaults(); save(); };
  F("mossEdit").onchange = (e) => setMossEdit(e.target.checked);
  if (F("refMossFormat")) F("refMossFormat").onchange = () => { modelHint(); save(); };
  if (F("refMossMount")) F("refMossMount").onclick = () => mountMossEditLora();
  if (F("refEngineTabs") && typeof F("refEngineTabs").querySelectorAll === "function") {
    F("refEngineTabs").querySelectorAll("button[data-ref-engine]").forEach((b) => {
      b.onclick = () => { setRefEngine(b.dataset.refEngine); refreshModelSelect(true); modelHint(); syncSize(); save(); };
    });
    setRefEngine(refEngine());
  }
  F("ipMethod").onchange = () => {
    const v = normalizeIpMethod(F("ipMethod").value);
    F("ipMethod").value = v;
    F("denoise").value = v === "dedicated" ? 1 : 0.75;
    F("denoiseOut").textContent = F("denoise").value;
    applyInpaintMethodDefaults(v);
    syncInpaintUI();
    save();
  };
  F("ipArea").onchange = () => { syncInpaintUI(); save(); };
  F("upRefine").onchange = () => { F("upRefineRow").hidden = !F("upRefine").checked; syncUpscaleUI(); save(); };
  for (const id of ["upModelOn", "upSamOn", "upSamHandOn", "upNvOn", "upNvStyle"]) F(id)?.addEventListener("change", () => { syncUpscaleUI(); save(); });
  if (F("upSamPrompt")) {
    const savedFacePrompt = store.get("upSamPrompt", null);
    if (typeof savedFacePrompt === "string") F("upSamPrompt").value = savedFacePrompt;
    F("upSamPrompt").addEventListener("input", () => store.set("upSamPrompt", F("upSamPrompt").value));
  }
  if (F("upSamHandPrompt")) {
    const savedHandPrompt = store.get("upSamHandPrompt", null);
    if (typeof savedHandPrompt === "string") F("upSamHandPrompt").value = savedHandPrompt;
    F("upSamHandPrompt").addEventListener("input", () => store.set("upSamHandPrompt", F("upSamHandPrompt").value));
  }
  F("stripRefine").onchange = () => { F("stripRefineRow").hidden = !F("stripRefine").checked; save(); };
  // 四視圖：做新角色設定圖（工坊）；常用要求填進框裡；服裝參考圖（圖2）
  F("csOpen").onclick = async () => (await import("./charsheet.js")).open();
  F("sheetPreset").onchange = () => {
    const t = SHEET_PRESETS[F("sheetPreset").value];
    if (t) { F("sheetReq").value = t; save(); }
    F("sheetPreset").value = "";
  };
  const setSheetRef = (r) => { S.sheetRef = r; showSheetRef(); save(); };
  const setSheetRefFile = async (f) => { try { setSheetRef(await uploadFile(f)); } catch (e) { toast(e.message, "err"); } };
  makeDrop(F("sheetRefDrop"), setSheetRefFile);
  F("sheetRefPick").onclick = async () => { const f = await pickFile(); if (f) setSheetRefFile(f); };
  F("sheetRefGallery").onclick = () => pickFromGallery(async (rec) => setSheetRef(await api("/api/to_input", { json: { id: rec.id } })));
  F("sheetRefImg").onclick = () => setSheetRef(null);
  F("ctrlType").onchange = () => { controlTypeChanged(); save(); };
  F("ctrlPre").onchange = () => { fillControlModels(); save(); };
  if (F("ctrlModel")) F("ctrlModel").onchange = () => { rememberControlModels(); save(); };
  if (F("ctrlPreModel")) F("ctrlPreModel").onchange = () => { rememberControlModels(); save(); };

  // 輸入圖
  const setInitFile = async (f) => { try { setInit(await uploadFile(f)); } catch (e) { toast(e.message, "err"); } };
  makeDrop(F("initDrop"), setInitFile);
  F("initPick").onclick = async () => { const f = await pickFile(); if (f) setInitFile(f); };
  F("initFromGallery").onclick = () => pickFromGallery(async (rec) => setInit(await toInputWithParams(rec)));
  F("maskEdit").onclick = () => S.init && mask.open(S.init, (m) => { S.mask = m; showInit(); });
  F("initTagger").onclick = () => S.init && tagger.open({ name: S.init.name }, applyTags, fam(), triggerWords);
  F("initParams").onclick = () => S.init?.params && applyParams(S.init.params, false);
  document.addEventListener("paste", async (e) => {
    if (!onGenPage() || !$("#imModal").hidden || !$("#loraPrev").hidden) return; // 讀圖片參數、換 LoRA 預覽圖的視窗開著：貼給它們
    const files = [...(e.clipboardData?.files || [])].filter((x) => x.type.startsWith("image/"));
    if (!files.length) return;
    e.preventDefault();
    if (S.mode === "multiref") return refs.addFiles(files);
    const f = files[0];
    if (S.mode === "txt2img") setMode("img2img");
    setInitFile(f);
  });

  // 多圖參考
  refs.init({
    prompt: F("prompt"),
    promptPrefix: F("promptPrefix"),
    promptSuffix: F("promptSuffix"),
    getActive: () => getActivePromptEl(),
    save: () => save(),
    onChange: () => familyUI()
  });

  // AI 改寫提示詞
  pe.init({
    prompt: F("prompt"), getFullPrompt: () => getRawPrompt(), save: () => save(), family: () => fam(), mode: () => S.mode, model: () => F("model").value,
    images: () => (S.mode === "multiref" ? refs.get().map((r) => r.name) : S.init && S.mode !== "txt2img" ? [S.init.name] : []),
    size: () => {
      const w = +F("width").value, h = +F("height").value;
      return S.mode === "img2img" && (!(w > 0 && h > 0) || F("autoSize").checked) && S.init?.width && S.init?.height
        ? [S.init.width, S.init.height]
        : [w, h];
    },
    canSize: () => !(S.mode === "inpaint" || S.mode === "upscale"),
    setSize: (w, h) => {
      if ((S.mode === "img2img" || S.mode === "multiref") && F("autoSize").checked) F("autoSize").checked = false;
      F("width").value = w; F("height").value = h; syncSize(); save();
    },
  });

  // 控制圖
  const setCtrlFile = async (f) => { try { S.ctrl = await uploadFile(f); showCtrl(); save(); } catch (e) { toast(e.message, "err"); } };
  makeDrop(F("ctrlDrop"), setCtrlFile);
  F("ctrlPick").onclick = async () => { const f = await pickFile(); if (f) setCtrlFile(f); };
  F("ctrlImg").onclick = () => { S.ctrl = null; showCtrl(); save(); };

  // LoRA
  F("addLora").onclick = () => loras.openPicker((l) => addLora(l), pickerFam());

  // 種子、提示詞庫的整套設定
  F("seedRandom").onclick = () => { F("seed").value = ""; save(); };
  F("seedReuse").onclick = () => { if (S.lastSeed != null) F("seed").value = S.lastSeed; save(); };
  F("presetSave").onclick = () => library.saveDialog({ kind: "set" });
  F("presetLib").onclick = () => library.open("set");
  F("presetSel").onchange = () => {
    const v = F("presetSel").value;
    F("presetSel").value = "";
    if (v === "__other") library.open("set", "all");
    else if (v) library.useById(+v);
  };
  library.init({
    collect: libSnapshot, apply: applyLibSet, insert: appendPrompt,
    replace: (t) => { const el = getActivePromptEl(); el.value = t; save(); promptx.refresh?.(); },
    family: () => fam(), famOf: (m) => app.state?.models?.unet_family?.[m] || "", current: () => S.current, promptEl: () => getActivePromptEl(),
    onChange: fillSnippets,
  });

  // 生成
  F("genBtn").onclick = generate;
  F("stopBtn").onclick = async () => { try { await api("/api/interrupt", { json: {} }); } catch (e) { toast("停止失敗：" + e.message, "err"); } };
  F("clearBtn").onclick = async () => {
    try { await api("/api/clear_queue", { json: {} }); } catch (e) { return toast("全停失敗：" + e.message, "err"); }
    S.pending.clear(); S.running = null; F("liveBadge").hidden = true; renderStrip();
  };
  document.addEventListener("keydown", (e) => {
    // 有浮層開著（提示詞庫、反推、影片、遮罩…）時不要在背景偷偷生成
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && onGenPage() && !document.querySelector(".modal:not([hidden])")) { e.preventDefault(); generate(); }
  });

  // 預覽圖動作
  F("viewImg").onclick = () => S.current && openLightboxRecord(S.current, S.results);
  const handlePreviewContextMenu = (e) => {
    if (S.current) {
      e.preventDefault();
      e.stopPropagation();
      if (e.shiftKey || e.ctrlKey) openImageFolder(S.current);
      else openImageContextMenu(e, S.current);
    }
  };
  F("viewImg").addEventListener("contextmenu", handlePreviewContextMenu);
  F("viewVid")?.addEventListener("contextmenu", handlePreviewContextMenu);
  F("viewActions").addEventListener("click", (e) => {
    const b = e.target.closest("[data-act]");
    if (b && S.current && b.dataset.act !== "download") imageAction(b.dataset.act, S.current, b);
  });

  // 隨機頁借走生成頁面板時，面板裡的改動冒泡到隨機頁：兩頁都要聽（borrow.js）
  const saveSoon = debounce(save, 400), saveNow = debounce(save, 100);
  for (const pg of [F("page-gen"), F("page-taglib")]) { pg.addEventListener("input", saveSoon); pg.addEventListener("change", saveNow); }
  restore();
  seedRecent();

  // 多節點「送到」下拉：開頁先填一次，之後每 15 秒（看得到頁面時）跟按生成前各更新一次排隊數
  refreshGenNode();
  setInterval(() => { if (document.visibilityState === "visible") refreshGenNode(); }, 15000);
}

// 換模型：卡匣插槽的卡帶退出再插入（動畫在 motion.css 第 11 段）
function swapCart() {
  const w = F("modelWell");
  if (!w) return;
  w.classList.remove("swap");
  void w.offsetWidth;  // 重新觸發動畫
  w.classList.add("swap");
  w.addEventListener("animationend", () => w.classList.remove("swap"), { once: true });
}

// 開機時幻燈片匣先放圖庫最新的 6 張（檔案還在的），待機時就有東西可以點來接著改；已經開始畫了就不放舊的
async function seedRecent() {
  try {
    const r = await api("/api/gallery?offset=0&limit=12&sort=new");
    const ids = r.items.filter((x) => !x.missing).slice(0, 6).map((x) => x.id);
    const recs = (await Promise.all(ids.map((i) => api(`/api/image/${i}`).catch(() => null)))).filter(Boolean);
    if (S.results.length || S.pending.size) return;
    for (const rec of recs) { S.results.push(rec); stripSeen.add(rec.id); }
    renderStrip();
  } catch { /* 圖庫讀不到就算了，幻燈片匣維持空的 */ }
}

// ---------------------------------------------------------------- 伺服器狀態（模型清單等）
export function onState(st) {
  const m = st.models || {};
  fillModels(m);
  assetDrawer?.refresh();
  if (S.family === undefined) S.family = fam();
  fillSelect(F("sampler"), m.samplers || ["euler"], store.get("form", {}).sampler || "euler");
  fillSelect(F("scheduler"), m.schedulers || ["simple"], store.get("form", {}).scheduler || "simple");
  const ts = F("turboLora"), want = ts.value || store.get("form", {}).turboLora || "";
  ts.innerHTML = '<option value="">不使用（30 步、品質優先）</option>';
  for (const t of m.turbo_loras || []) {
    const label = /anima-turbo-lora/i.test(t.name) ? "官方 Turbo LoRA v0.2（10 步）" : `${t.title || t.name}${t.version ? " " + t.version : ""}（12 步）`;
    ts.append(el("option", { value: t.name }, label));
  }
  ts.value = [...ts.options].some((o) => o.value === want) ? want : "";
  for (const id of ["hiresUpscaler", "upModel"]) fillSelect(F(id), m.upscalers || [], store.get("form", {})[id] || "4x-AnimeSharp.safetensors");
  fillControlModels();
  // 選單都有選項了：之後以畫面上的值為準
  for (const k of Object.keys(pendingSel)) delete pendingSel[k];
  library.fillPickers();
  if (!F("negative").value) F("negative").value = defaultNeg();  // 工作流／Krea 2：空白；Anima／MOSS 走 MODEL_PROMPTS
  // 已加入的 LoRA 同步最新的上下限設定（例如滑桿的可用範圍）
  const meta = Object.fromEntries((m.loras || []).map((x) => [x.name, x]));
  for (const l of S.loras) if (meta[l.name]) Object.assign(l, { min: meta[l.name].min, max: meta[l.name].max, slider: meta[l.name].slider });
  renderLoras();
  wfFresh = true;
  try { modelHint(); } finally { wfFresh = false; }
}

// 模型選單依家族分組；認不出家族的模型（例如別的架構）不列出，免得選了跑不動
function fillModels(m, opts = {}) {
  const sel = F("model"), had = sel.value;
  const savedModel = (S.mode ? getModeForms()[S.mode]?.model : null) || store.get("form", {}).model || "anima-turbo-v1.1.safetensors";
  const want = had || pendingSel.model || savedModel;
  const fams = m.unet_family || {};
  const allowed = allowedModelFamilies();
  sel.innerHTML = "";
  // 只列目前模式允許且內建畫得出來的家族（multiref 依編輯 LoRA / SnapRef 進一步過濾）
  for (const [key, label] of Object.entries(m.family_names || { anima: "Anima" }).filter(([k]) => allowed.includes(k))) {
    const items = (m.unets || []).filter((x) => fams[x] === key);
    if (!items.length) continue;
    const og = el("optgroup", { label });
    for (const x of items) og.append(el("option", { value: x }, x.replace(/\.safetensors$/, "")));
    sel.append(og);
  }
  const flows = (m.image_workflows || []).filter((w) => {
    if (S.mode !== "multiref") return true;
    const modesOk = !Array.isArray(w.modes) || w.modes.includes("multiref");
    const famOk = !w.family || allowed.includes(w.family);
    return modesOk && famOk;
  });
  if (flows.length) sel.append(el("optgroup", { label: "⚙ 生圖工作流" }, ...flows.map((w) => el("option", { value: w.id, title: (w.modes || []).map((m) => modeName[m] || m).join("、") }, "⚙ " + w.name))));
  if ([...sel.options].some((o) => o.value === want)) {
    sel.value = want;
    delete pendingSel.model;
  } else if (sel.options.length) {
    sel.value = sel.options[0].value;
    delete pendingSel.model;
    if (had && sel.value !== had) {
      modelDefaults(); familySwitch();
      if (!opts.silent) {
        save();
        toast(`原本選的模型「${had.replace(/\.safetensors$/, "")}」不在清單裡了，改用「${sel.selectedOptions[0]?.textContent || sel.value}」，步數和 CFG 換成它的預設`, "err");
      }
    }
  }
  // ComfyUI 連上了、卻一個認得的模型都沒有（多半是安裝精靈跳過了下載）：給一個回到下載畫面的入口
  F("noModels").hidden = !(app.state?.online && Array.isArray(m.unets)) || sel.options.length > 0;
  // 只有 SDXL、Flux 這類內建畫不了的模型（老手）：選單裡不列，告訴他可以把自己的工作流匯進來用。
  // 後端 other_families 另外算了 checkpoints 資料夾的；已經匯入過工作流就不再提
  const other = {};
  for (const x of m.unets || []) { const f = fams[x]; if (f && f !== "other" && !BUILTIN_FAMS.includes(f)) other[f] = (other[f] || 0) + 1; }
  for (const [f, n] of Object.entries(m.other_families || {})) if (!BUILTIN_FAMS.includes(f)) other[f] = Math.max(other[f] || 0, n);
  const names = Object.entries(other).map(([f, n]) => `${(m.family_names || {})[f] || f} ${n} 個`);
  F("otherModels").hidden = !(app.state?.online && names.length && !flows.length);
  if (names.length) F("otherModelsText").textContent = `你的 ComfyUI 裡還有 ${names.join("、")}：生圖站內建的功能畫不了它們，但可以把你平常用的 ComfyUI 工作流匯進來用（之後模型選單最下面會出現「⚙ 工作流」）。`;
  paintDirsPending(m.dirs_pending);
  paintComfyUpdated(m.comfy_updated);
  checkBasic(m);
  fillKrea2HybridModels(m);
}

function fillKrea2HybridModels(m) {
  const fams = m.unet_family || {};
  const krea2 = (m.unets || []).filter((x) => fams[x] === "krea2");
  const saved = store.get("modeForms", {})?.krea2_hybrid || store.get("form", {}) || {};
  const fillOne = (id, prefers) => {
    const sel = F(id);
    if (!sel) return;
    const want = sel.value || pendingSel[id] || saved[id] || "";
    sel.innerHTML = "";
    for (const x of krea2) sel.append(el("option", { value: x }, x.replace(/\.safetensors$/, "")));
    if (want && krea2.includes(want)) sel.value = want;
    else {
      const fns = Array.isArray(prefers) ? prefers : [prefers];
      const auto = fns.map((fn) => krea2.find(fn)).find(Boolean) || krea2[0] || "";
      if (auto) sel.value = auto;
    }
    delete pendingSel[id];
  };
  fillOne("khRawModel", [(x) => /(^|[^a-z0-9])raw([^a-z0-9]|$)/i.test(x), (x) => !isKrea2TurboModel(x, "krea2")]);
  fillOne("khTurboModel", [(x) => isKrea2KeyVisualTurbo(x), (x) => /turbo/i.test(x), (x) => isKrea2TurboModel(x, "krea2")]);
}

// 加了外部模型資料夾、ComfyUI 還沒讀到：提醒重開（後端 model_dirs::pending_restart）。「不要再提醒」只記這一組資料夾，之後又加新的會再提醒
const dirsPendingSig = (p) => (p?.list || []).map((d) => `${d.kind}|${d.path}`).sort().join("\n");
function paintDirsPending(p) {
  const box = F("dirsPending");
  box.hidden = !p?.list?.length || !app.state?.online || store.get("dirsPendingHide", "") === dirsPendingSig(p);
  if (box.hidden) return;
  F("dirsPendingList").textContent = p.list.map((d) => `${d.label}（${d.path}）`).join("、");
  F("dirsPendingGo").hidden = !p.can_restart;
  F("dirsPendingManual").hidden = !!p.can_restart;
}
function paintComfyUpdated(u) {
  const box = F("comfyUpdated");
  box.hidden = !u?.list?.length;
  if (box.hidden) return;
  F("comfyUpdatedList").textContent = u.list.join("、");
  F("comfyUpdatedGo").hidden = !u.can_restart;
  F("comfyUpdatedManual").hidden = !!u.can_restart;
}
async function restartForUpdate() {
  try {
    await api("/api/models/restart_comfy", { json: {} });
    F("comfyUpdated").hidden = true;
    toast("ComfyUI 重開中，大約半分鐘後就是新版", "ok");
  } catch (e) { toast(e.message, "err"); }
}

// 安裝清單裡的檔（MOSS 加速／編輯 LoRA）不在：問要不要下載，下載好重新整理模型清單再接著做 then（/api/models/fetch_listed）
// 清單裡的 LoRA：檔名對得上 re，或是後端說「別的資料夾已經有同一顆」時記下的名稱（store loraAlias，fetchListed 寫）
function listed(d) {
  d.is = (name) => d.re.test(name) || name === store.get("loraAlias", {})[d.rel];
  return d;
}
fetchListed.last = {};
const rememberAlias = (rel, lora) => lora && store.set("loraAlias", { ...store.get("loraAlias", {}), [rel]: lora });

async function fetchListed(rel, label, size, then) {
  // 先問有沒有：別的資料夾有大小＋SHA256 一樣的同一顆也算（後端回它的名稱 lora），就不用問要不要下載
  try {
    const c = await api("/api/models/fetch_listed", { json: { rel, check: true } });
    if (c.have) {
      // 檔在、LoRA 選單卻還沒列出來（ComfyUI 還沒讀到）：then 又會叫回來，不要一直繞
      if (Date.now() - (fetchListed.last[rel] || 0) < 10000) return toast(`${label.trim()}的檔已經在了，但 ComfyUI 的清單還沒更新：等幾秒再試，或到模型頁按「重開 ComfyUI」`, "err");
      fetchListed.last[rel] = Date.now();
      rememberAlias(rel, c.lora);
      await app.refreshState();
      return then();
    }
  } catch { /* 問不到就照舊問要不要下載 */ }
  if (!confirm(`找不到${label}（${rel}）。現在下載嗎？約 ${size}，下載好會自動套用。`)) return;
  try {
    const r = await api("/api/models/fetch_listed", { json: { rel } });
    if (r.have) { rememberAlias(rel, r.lora); await app.refreshState(); return then(); }
    toast(`開始下載${label}（約 ${size}），好了會自動套用；進度在設定頁的下載清單`, "ok");
    const t = setInterval(async () => {
      let d;
      try { d = ((await api("/api/models/downloads")).downloads || []).find((x) => x.id === r.id); } catch { return; }
      if (!d || d.status === "run") return;
      clearInterval(t);
      if (d.status !== "done") return toast(`${label}下載失敗：${d.error || "不明原因"}（再勾一次會接著下載）`, "err");
      await app.refreshState();
      toast(`${label}下載好了`, "ok");
      then();
    }, 2000);
  } catch (e) { toast(e.message, "err"); }
}

async function restartForDirs() {
  try {
    await api("/api/models/restart_comfy", { json: {} });
    F("dirsPending").hidden = true;
    toast("ComfyUI 重開中，大約半分鐘後模型選單就會多出來", "ok");
  } catch (e) { toast(e.message, "err"); }
}

// 基本版只裝了一半（例如安裝到一半關掉）：主模型在、它要的文字編碼器或 VAE 卻不在，畫圖一定失敗。
// 跟 graphs.rs 的預設檔名一致（CLIP／VAE、QWEN21_TE／QWEN21_VAE、MOSS_TE／MOSS_VAE）；只看主模型在的家族，只裝動漫的不會被提醒
const BASIC_NEEDS = {
  anima: ["text_encoders/qwen_3_06b_base", "vae/qwen_image_vae."],
  qwen21: ["text_encoders/qwen3vl_8b", "vae/qwen_image_2.1_vae"],
  moss: ["text_encoders/qwen3.5_9b", "vae/flux2-vae"],
  krea2: ["text_encoders/qwen3vl_4b", "vae/qwen_image_vae."],
};
let basicChecked = false;
async function checkBasic(m) {
  if (basicChecked || !app.state?.online || store.get("basicMissingHide", false)) return;
  const fams = new Set(Object.values(m.unet_family || {}));
  const have = Object.keys(BASIC_NEEDS).filter((f) => fams.has(f));
  if (!have.length) return;
  basicChecked = true;
  let v;
  try { v = await api("/api/models/inventory", { timeout: 0 }); } catch { return; }
  const miss = (v.missing?.basic || []).map((x) => x.rel).filter((rel) => have.some((f) => BASIC_NEEDS[f].some((p) => rel.startsWith(p))));
  if (!miss.length) return;
  F("basicMissingText").textContent = `有模型要用的檔不見了：${miss.join("、")}。可能是安裝到一半被關掉，現在畫圖會失敗。`;
  F("basicMissing").hidden = false;
}

const isQwenAnime = () => fam() === "qwen21" && /anime/i.test(F("model").value || "");
// MOSS-Image：官方使用說明建議的負面詞拿掉 nsfw（設定頁的預設負面詞是 Anima 用的 tag）
const MOSS_NEG = "worst quality, bad anatomy, watermark, jpeg artifact";
// SDXL 系（Illustrious、NoobAI、Pony）：NoobAI-XL 1.1 官方說明的負面詞，拿掉 nsfw 和防獸人的那幾個（跟 graphs.rs SDXL_NEG 同一句）
const SDXL_NEG = "worst quality, old, early, low quality, lowres, signature, username, logo, bad hands, mutated hands";
// SDXL 加速版（Lightning、Hyper、Turbo、DMD2、LCM）：檔名看得出來（跟 graphs.rs is_fast_sdxl 同一套）
const isFastSdxl = () => /lightning|hyper|turbo|dmd|lcm/i.test(F("model").value || "");
const sdxlSub = () => app.state?.models?.unet_sub?.[F("model").value] || "";
// 生圖工作流：負面詞空白＝照工作流自己寫的
// Krea 2：Turbo 是 CFG 1，官方範本的負面＝把正面歸零（graphs.rs neg_text），負面詞不會用到；預設留空
// 生圖工作流：負面詞空白＝照工作流自己寫的
const defaultNeg = () => (fam() === "qwen21" ? (isQwenAnime() ? QWEN_ANIME_NEG : QWEN_NEG) : MODEL_PROMPTS[fam()]?.negative || (fam() === "moss" ? MOSS_NEG : fam() === "sdxl" ? SDXL_NEG : fam() === "custom" || fam() === "krea2" ? "" : (app.state?.settings?.negative || "")));

const MODEL_PROMPTS_VER = 2;
function migrateModelPrompts() {
  if (store.get("modelPromptsVer", 0) >= MODEL_PROMPTS_VER) return;
  store.set("modelPromptsVer", MODEL_PROMPTS_VER);
  const profiles = store.get("modelPrompts", {});
  let changed = false;
  for (const [f, defaults] of Object.entries(MODEL_PROMPTS)) {
    const p = profiles[f];
    if (!p || typeof p !== "object") continue;
    for (const id of ["promptPrefix", "negative"]) {
      if (!(id in p)) continue;
      const val = typeof p[id] === "string" ? p[id] : "";
      if (!val.trim() || val === defaults[id] || (f === "anima" && id === "negative" && val.trim() === LEGACY_ANIMA_NEG)) {
        delete p[id];
        changed = true;
      }
    }
    if (!Object.keys(p).length) {
      delete profiles[f];
      changed = true;
    }
  }
  if (changed) store.set("modelPrompts", profiles);
}

function rememberModelPrompts(ids = ["promptPrefix", "negative"]) {
  const f = fam(), defaults = MODEL_PROMPTS[f];
  if (!defaults) return;
  const profiles = store.get("modelPrompts", {}), profile = { ...profiles[f] };
  for (const id of ids) {
    const val = F(id)?.value ?? "";
    if (!val.trim() || val === defaults[id]) delete profile[id];
    else profile[id] = val;
  }
  if (Object.keys(profile).length) profiles[f] = profile;
  else delete profiles[f];
  store.set("modelPrompts", profiles);
}

// MOSS 4B 文字編碼器（2026-10-31）：Qwen3.5-4B＋投影轉接器，graphs.rs MOSS_TE_4B／MOSS_4B_ADAPTER。不在 LoRA 清單裡，問後端有沒有
const MOSS_4B = [["text_encoders/Qwen3.5-4B_int8_convrot.safetensors", " MOSS 4B 文字編碼器", "4.8 GB"],
  ["moss_encoder_adapters/moss_qwen35_4b_to_9b_1600_train.safetensors", " MOSS 4B 轉接器", "21 MB"]];
// 都有＝true；缺的話一個接一個下載（每個都先問），回 false
async function have4b() {
  const miss = [];
  for (const f of MOSS_4B) {
    try { if (!(await api("/api/models/fetch_listed", { json: { rel: f[0], check: true } })).have) miss.push(f); } catch { return true; }
  }
  if (!miss.length) return true;
  const next = () => { const f = miss.shift(); if (f) fetchListed(f[0], f[1], f[2], miss.length ? next : () => toast("4B 文字編碼器都下載好了，再按一次生成", "ok")); };
  next();
  return false;
}

// MOSS 色彩／深度控制的轉接器（darask0，2026-10-31）：用一般 LoRA 載入器掛，所以放在 loras 底下；graphs.rs MOSS_CONTROL_LORA
const MOSS_CONTROL = listed({ re: /(^|[\\/])moss-color-depth-control[^\\/]*\.safetensors$/i, rel: "loras/moss/moss-color-depth-control.safetensors" });
const controlLora = () => (app.state?.models?.loras || []).find((x) => MOSS_CONTROL.is(x.name));

// MOSS 照指令改圖／多圖參考（2026-10-30）：輸入圖當參考圖（ComfyUI 的 TextEncodeMOSSImageEdit），掛編輯 LoRA
// 預設的 chinoll Moss-Image-Edit 在 MOSS 清單裡；同時辨識自行改名放進 loras 的 chinoll / moss-image-edit / adapter_model
const MOSS_EDIT_RE = /(^|[\\/])(moss_edit_chinoll|moss[-_]image[-_]edit|chinoll|adapter_model)[^\\/]*\.safetensors$/i;
const MOSS_EDIT = listed({ re: MOSS_EDIT_RE, rel: "loras/moss/moss_edit_chinoll.safetensors", strength: 1.0 });
const mossEditLoraInList = () => (app.state?.models?.loras || []).find((x) => MOSS_EDIT.is(x.name))
  || (app.state?.models?.loras || []).find((x) => (!x.family || x.family === "moss") && /(edit|chinoll|a2r|2real|2anime)/i.test(x.name));
const hasMossEditLora = () => S.loras.some((l) => l.enabled && (/edit|chinoll|adapter_model|a2r|2real|2anime/i.test(l.name) || MOSS_EDIT.is(l.name)));
const editOn = () => fam() === "moss" && S.mode === "img2img" && F("mossEdit").checked;
function mountMossEditLora(afterFetch) {
  const l = mossEditLoraInList();
  if (!l) {
    fetchListed("loras/moss/moss_edit_chinoll.safetensors", " MOSS 編輯 LoRA (chinoll/Moss-Image-Edit)", "300 MB", () => {
      if (afterFetch) afterFetch();
      else mountMossEditLora();
    });
    return false;
  }
  const have = S.loras.find((x) => x.name === l.name);
  if (have) Object.assign(have, { enabled: true, strength: have.strength || MOSS_EDIT.strength });
  else S.loras.push({ name: l.name, strength: MOSS_EDIT.strength, enabled: true, title: l.title, min: l.min, max: l.max, slider: l.slider });
  renderLoras();
  familyUI();
  save();
  return true;
}
function setMossEdit(on) {
  F("mossEdit").checked = on;
  if (on && !hasMossEditLora()) {
    const l = mossEditLoraInList();
    if (!l) fetchListed("loras/moss/moss_edit_chinoll.safetensors", " MOSS 編輯 LoRA", "300 MB", () => F("mossEdit").checked && setMossEdit(true));
    else mountMossEditLora();
    return;
  }
  renderLoras();
  familyUI();
  save();
}

// Anima／MOSS 分別記住手動修改的非空前綴和負面詞；Krea 2 清空；其他家族沿用原本的負面詞切換。
function familySwitch() {
  migrateModelPrompts();
  const f = fam();
  if (MODEL_PROMPTS[f]) {
    const profile = store.get("modelPrompts", {})[f] || {};
    for (const id of ["promptPrefix", "negative"]) {
      const custom = profile[id];
      F(id).value = (typeof custom === "string" && custom.trim()) ? custom : MODEL_PROMPTS[f][id];
    }
    S.promptFamily = f;
  } else {
    if (f === "krea2") {
      if (F("promptPrefix")) F("promptPrefix").value = "";
      F("negative").value = "";
    } else {
      const neg = F("negative").value.trim();
      if (!neg || [app.state?.settings?.negative || "", LEGACY_ANIMA_NEG, QWEN_NEG, QWEN_ANIME_NEG, ...Object.values(MODEL_PROMPTS).map((p) => p.negative)].some((d) => d.trim() === neg)) F("negative").value = defaultNeg();
    }
    S.promptFamily = null;
  }
  // 換到另一組工作流（家族都是 custom）也要重新檢查 LoRA 合不合
  const wfChanged = f === "custom" && S.wfModel !== F("model").value;
  if (S.family && S.family !== f) {
    if (S.mode === "img2img") { F("denoise").value = f === "qwen21" ? 1 : 0.6; F("denoiseOut").textContent = F("denoise").value; }
  }
  if ((S.family && S.family !== f) || wfChanged) {
    const off = S.loras.filter(mismatch).length;
    if (off) toast(`清單裡有 ${off} 個 LoRA 不適用這個模型，生成時會略過（劃掉的那幾個）`);
    renderLoras();
  }
  S.family = f;
  S.wfModel = f === "custom" ? F("model").value : null;
  library.fillPickers();
}

function fillSelect(sel, items, want) {
  const cur = sel.value || want;
  sel.innerHTML = "";
  for (const it of items) sel.append(el("option", { value: it }, it.replace(/\.safetensors$|\.pth$/, "")));
  if (items.includes(cur)) sel.value = cur;
  else if (items.includes(want)) sel.value = want;
}

function isTurboModel() {
  const m = F("model").value || "";
  return isKrea2TurboModel(m, fam());
}
function isKrea2TurboModel(name, family) {
  const m = String(name || "");
  if (/turbo/i.test(m)) return true;
  if (app.state?.models?.unet_turbo?.[m]) return true;
  const f = family ?? app.state?.models?.unet_family?.[m];
  return f === "krea2" && /uwu/i.test(m) && !/(^|[^a-z0-9])raw([^a-z0-9]|$)/i.test(m);
}
const isKrea2KeyVisualTurbo = (name = F("model")?.value) => /krea2[_ ]anime[_ ]key[_ ]visual[_ ]turbo/i.test(String(name || ""));
// 官方 Qwen-Image-2.1-Turbo（完整模型，或掛官方 Turbo LoRA）：後端用官方 8 步排程（graphs::is_official_qwen21_turbo）
const OFFICIAL_TURBO = /qwen[_-]image[_-]2\.1[_-]turbo/i;
function isOfficialTurbo() {
  return fam() === "qwen21" && (OFFICIAL_TURBO.test(F("model").value || "") || S.loras.some((l) => l.enabled && l.strength && OFFICIAL_TURBO.test(l.name)));
}
// MOSS-Image-Base Turbo（v1／v1.1 完整模型，或掛載官方 moss_base_turbo* 加速 LoRA；對應 graphs::is_moss_turbo）
const MOSS_TURBO_LORA = /moss[_-]base[_-]turbo/i;
function isMossTurbo() {
  return fam() === "moss" && (isTurboModel() || S.loras.some((l) => l.enabled && l.strength && MOSS_TURBO_LORA.test(l.name)));
}

// 下拉選單有這個選項才換（ComfyUI 版本不同，清單可能不一樣）
function pick(id, v) { if ([...F(id).options].some((o) => o.value === v)) F(id).value = v; }

const ANIMA_MODEL_DEFAULTS = [
  { match: /silvermoonmixAnimaEvolved_v2329B_bf16/i, steps: 28, cfg: 3, sampler: "euler_ancestral", scheduler: "normal", label: "silvermoonmixAnimaEvolved_v2329B_bf16" },
];
const animaModelDefault = (name = F("model")?.value) => ANIMA_MODEL_DEFAULTS.find((d) => d.match.test(String(name || ""))) || null;

const KREA2_DEFAULTS = {
  width: 1024,
  height: 1536,
  steps: 8,
  cfg: 1,
  sampler: "euler",
  scheduler: "simple",
  loras: [
    { name: "krea2\\功能性\\krea2-masterpieces-v51.safetensors", strength: 1, title: "Aesthetic Quality Modifiers - Masterpiece" },
    { name: "krea2\\游戏风格\\krea2E9A38EE6A0BCE6A2A6E5B9BBE69F94.d0a4c5ee179e1569b89dca4b6cf112ce.safetensors", strength: 0.8, title: "Moss/Krea2/Anima-光影-梦幻柔光（nai5其五）" },
  ],
};
const normLoraKey = (n) => String(n || "").replace(/\\/g, "/").toLowerCase();
const isKrea2DefaultLora = (name) => {
  const k = normLoraKey(name);
  const b = baseName(name).toLowerCase();
  return KREA2_DEFAULTS.loras.some((d) => normLoraKey(d.name) === k || baseName(d.name).toLowerCase() === b);
};

const MOSS_DEFAULT_LORAS = [
  { name: "moss\\moss_context_detaile_tweaker_20261018_rank2.safetensors", strength: 0.6, title: "Moss detail tweaker" },
  { name: "moss\\moss_anima_pure_text_slider_rank16.safetensors", strength: 0.4, title: "Moss Quality Enhance Textslider" },
  { name: "moss\\mosStyleE6A2A6E5B9BBE69F94E58589.d3a56ac02d9fd35720552cb287e52d2d.safetensors", strength: 0.2, title: "Moss/Anima-style-梦幻柔光（nai5其五）" },
  { name: "moss\\Moss-nai5-其三.safetensors", strength: 0.2, title: "Moss/Anima-油画湿润厚涂二次元（nai5其三）" },
  { name: "moss\\MossKrea2Lzzyhale_mossBaseV2Preview.safetensors", strength: 0.9, title: "[Moss/Krea2]LzzyHale style" },
];
const isMossDefaultLora = (name) => {
  const k = normLoraKey(name);
  const b = baseName(name).toLowerCase();
  return MOSS_DEFAULT_LORAS.some((d) => normLoraKey(d.name) === k || baseName(d.name).toLowerCase() === b);
};

function applyMossDefaultLoras() {
  const avail = app.state?.models?.loras || [];
  const hasMoss = S.loras.some((l) => l.enabled && !mismatch(l));
  if (hasMoss) return;
  let changed = false;
  for (const d of MOSS_DEFAULT_LORAS) {
    const wantKey = normLoraKey(d.name);
    const wantBase = baseName(d.name).toLowerCase();
    const found = avail.find((x) => normLoraKey(x.name) === wantKey)
      || avail.find((x) => x.family === "moss" && baseName(x.name).toLowerCase() === wantBase);
    if (!found) continue;
    if (S.loras.some((x) => normLoraKey(x.name) === normLoraKey(found.name))) continue;
    const info = loras.getLoraInfo?.(found.name);
    const rawTrigs = [...(found.triggers || []), ...(info?.triggers || [])];
    const triggers = [...new Set(rawTrigs.flatMap((x) => (typeof x === "string" ? x.split(",") : [])).map((s) => s.trim()).filter(Boolean))];
    S.loras.push({
      name: found.name,
      strength: d.strength,
      enabled: true,
      title: found.title || info?.title || d.title || baseName(found.name),
      min: found.min,
      max: found.max,
      slider: found.slider,
      triggers,
    });
    changed = true;
  }
  if (changed) renderLoras();
}

function applyKrea2DefaultLoras() {
  const avail = app.state?.models?.loras || [];
  const hasKrea2 = S.loras.some((l) => l.enabled && !mismatch(l));
  if (hasKrea2) return;
  let changed = false;
  for (const d of KREA2_DEFAULTS.loras) {
    const wantKey = normLoraKey(d.name);
    const wantBase = baseName(d.name).toLowerCase();
    const found = avail.find((x) => normLoraKey(x.name) === wantKey)
      || avail.find((x) => x.family === "krea2" && baseName(x.name).toLowerCase() === wantBase);
    if (!found) continue;
    if (S.loras.some((x) => normLoraKey(x.name) === normLoraKey(found.name))) continue;
    const info = loras.getLoraInfo?.(found.name);
    const rawTrigs = [...(found.triggers || []), ...(info?.triggers || [])];
    const triggers = [...new Set(rawTrigs.flatMap((x) => (typeof x === "string" ? x.split(",") : [])).map((s) => s.trim()).filter(Boolean))];
    S.loras.push({
      name: found.name,
      strength: d.strength,
      enabled: true,
      title: found.title || info?.title || d.title || baseName(found.name),
      min: found.min,
      max: found.max,
      slider: found.slider,
      triggers,
    });
    changed = true;
  }
  if (changed) renderLoras();
}

function modelDefaults() {
  // Krea 2 預設 LoRA 組只給 Krea 2 用，換到別的模型自動移除
  if (fam() !== "krea2" && S.loras.some((l) => isKrea2DefaultLora(l.name))) {
    S.loras = S.loras.filter((x) => !isKrea2DefaultLora(x.name));
    renderLoras();
  }
  // MOSS 預設 LoRA 組只給 MOSS 用，換到別的模型自動移除
  if (fam() !== "moss" && S.loras.some((l) => isMossDefaultLora(l.name))) {
    S.loras = S.loras.filter((x) => !isMossDefaultLora(x.name));
    renderLoras();
  }
  if (fam() === "moss") {
    if (isMossTurbo()) {
      F("steps").value = 10;
      F("cfg").value = 1;
      pick("sampler", "euler");
      pick("scheduler", "simple");
    } else if (isMossTard()) {
      F("steps").value = 50;
      F("cfg").value = 3;
      pick("sampler", "euler");
      pick("scheduler", "simple");
    } else {
      F("steps").value = 50;
      F("cfg").value = 3;
      pick("sampler", "euler");
      pick("scheduler", "sgm_uniform");
    }
    // 切換原生 MossTard ↔ 其他 MOSS 模型時，若強度仍是預設推薦值（1.0 / 1.5）則自動切換對應推薦強度
    if (F("mossTardStr")) {
      const curStr = parseFloat(F("mossTardStr").value);
      const wantStr = isMossTard() ? 1.0 : 1.5;
      if (!Number.isFinite(curStr) || Math.abs(curStr - 1.0) < 1e-4 || Math.abs(curStr - 1.5) < 1e-4) {
        F("mossTardStr").value = String(wantStr);
      }
    }
    applyMossDefaultLoras();
  }
  else if (fam() === "qwen21") { F("steps").value = isOfficialTurbo() ? 8 : isTurboModel() ? 6 : 25; F("cfg").value = isOfficialTurbo() || isTurboModel() ? 1 : 3; }
  // Krea 2 Turbo：文生圖預設 1024×1536、8 步、CFG 1、euler＋simple；圖生圖二採預設 10 步、CFG 1、denoise 0.45、euler＋beta
  else if (fam() === "krea2") {
    const kTurbo = isTurboModel();
    const kImg2Img = kTurbo && S.mode === "img2img";
    F("steps").value = kImg2Img ? 10 : kTurbo ? KREA2_DEFAULTS.steps : 30;
    F("cfg").value = kTurbo ? KREA2_DEFAULTS.cfg : 4;
    pick("sampler", KREA2_DEFAULTS.sampler);
    pick("scheduler", kImg2Img ? "beta" : KREA2_DEFAULTS.scheduler);
    if (kImg2Img && F("denoise")) {
      F("denoise").value = 0.45;
      if (F("denoiseOut")) F("denoiseOut").textContent = "0.45";
    }
    if (F("width") && F("height") && S.mode !== "img2img") {
      F("width").value = KREA2_DEFAULTS.width;
      F("height").value = KREA2_DEFAULTS.height;
      syncSize();
    }
    applyKrea2DefaultLoras();
  }
  // SDXL：NoobAI 官方建議 25～30 步、CFG 5～6、Euler a；加速版 8 步、CFG 1.5（各家建議不一樣，畫不好再照模型頁調）
  else if (fam() === "sdxl") { F("steps").value = isFastSdxl() ? 8 : 28; F("cfg").value = isFastSdxl() ? 1.5 : 5; pick("sampler", "euler_ancestral"); pick("scheduler", isFastSdxl() ? "sgm_uniform" : "normal"); }
  else if (fam() === "custom") { /* 步數、CFG 照工作流，這裡的不用 */ }
  else {
    const customAnima = !isTurboModel() && !F("turboLora").value ? animaModelDefault() : null;
    if (isTurboModel()) { F("steps").value = 10; F("cfg").value = 1; }
    else if (F("turboLora").value) { F("steps").value = /anima-turbo-lora/i.test(F("turboLora").value) ? 10 : 12; F("cfg").value = 1; }
    else if (customAnima) { F("steps").value = customAnima.steps; F("cfg").value = customAnima.cfg; }
    else { F("steps").value = 30; F("cfg").value = 5; }
    pick("sampler", customAnima?.sampler || "euler_ancestral"); pick("scheduler", customAnima?.scheduler || "normal");
  }
  modelHint();
}

function modelHint() {
  const q = fam() === "qwen21";
  F("turboRow").hidden = fam() !== "anima" || isTurboModel();
  // Qwen 2.1 Turbo：graphs.sample 用 ManualSigmas（turbo_sigmas），KSampler 的步數和排程不會用到
  const official = isOfficialTurbo();
  const locked = q && (isTurboModel() || official);
  // 工作流組：步數、CFG、取樣器、排程預設照工作流（在「工作流參數」改）；勾了「用生成頁的步數、CFG、取樣器」才用這裡的旋鈕
  const wf = fam() === "custom", wfLock = wf && !wfSet()?.options?.page_sampler;
  for (const id of ["steps", "scheduler"]) {
    F(id).disabled = locked || wfLock;
    F(id).title = locked ? `這個模型固定 ${official ? 8 : 6} 步排程，改了不會生效` : wfLock ? "照工作流（要用這裡的：勾「工作流參數」裡的「用生成頁的步數、CFG、取樣器」）" : "";
  }
  for (const id of ["cfg", "sampler"]) {
    F(id).disabled = wfLock;
    F(id).title = wfLock ? "照工作流（要用這裡的：勾「工作流參數」裡的「用生成頁的步數、CFG、取樣器」）" : "";
  }
  F("samplerLock").hidden = !(locked || wfLock);
  if (locked) F("samplerLock").textContent = official
    ? "官方 Qwen 2.1 Turbo 固定用官方的 8 步排程，步數和排程改了不會生效；取樣器、CFG 仍然有作用。"
    : "Qwen 2.1 Turbo 固定用作者的 6 步排程（依尺寸自動計算），步數和排程改了不會生效；取樣器、CFG 仍然有作用。";
  else if (wfLock) F("samplerLock").textContent = "工作流的步數、CFG、取樣器、排程照工作流本身，在上面的「工作流參數」改；勾「用生成頁的步數、CFG、取樣器」才會用這裡的。";
  const mossTurbo = isMossTurbo();
  F("mossTeRow").hidden = fam() !== "moss";
  F("exportRow").hidden = wf;  // 匯入的工作流本來就是 ComfyUI 的工作流，匯出在設定頁
  F("modelHint").textContent = wf
    ? "匯入的工作流：提示詞、負面提示詞（空白＝照工作流）、種子、寬高（文生圖）、張數、輸入圖、遮罩都會套進工作流；生成頁選的 LoRA 會自動接在主模型載入節點後面。" +
      "步數、CFG、取樣器等其他欄位在下面的「工作流參數」改。要指定放哪裡，可以在節點標題或文字裡寫 {{prompt}}、{{negative}}、{{image}}、{{mask}}、{{model}}、{{sampler}} 這些標記（說明在設定 → 模型與工作流）。" +
      (wfFam() ? `模型家族：${famLabel(wfFam())}，LoRA 只會接同家族的。` : "看不出這組工作流的模型家族，LoRA 都會接上去。")
    : fam() === "moss"
    ? (mossTurbo
      ? "MOSS-Image-Base Turbo：10 步（快草稿可用 8 步）、CFG 1、euler＋simple（10／8 步且 simple 時自動套用官方 v1.1 ManualSigmas 排程，Shift 5.0、已關閉 SLG，負面提示詞不生效）。請使用 plain euler，可疊加 MOSS-Image-Base 風格／角色 LoRA（不適用 SFT LoRA）。建議尺寸：1024×1024、960×1440、832×1248、1248×832。"
      : isMossTard()
      ? "MOSS-T.A.R.D v1.0（內建 5,002 畫師 Engram）：文生圖預設 50 步、CFG 3、euler＋simple（僅 m+k 二採一採草圖用 22 步、CFG 3.2）；負面詞可留空。請在上方「畫師」框填入畫師（如 by chen bin, (by wlop:0.75)），可選 concat 串聯或 blend 融合；自動走 ComfyUI-MossTard 節點並與版面框 JSON 相容。"
      : "MOSS-Image：文生圖預設 50 步、CFG 3、euler＋sgm_uniform（僅 m+k 二採一採草圖用 22 步、CFG 3.2）；文字編碼器 qwen3.5_9b_w4a8_gptq（負面提示詞有效）。" +
      "擅長排版和畫字（中英文都行），提示詞用完整句子描述；要畫的字放在引號裡。不支援 Anima 的 LoRA、構圖控制。")
    : fam() === "krea2"
    ? (isTurboModel()
      ? (isKrea2KeyVisualTurbo()
        ? "Krea 2 Turbo（Anime Key Visual INT8）：文生圖 8 步、圖生圖二採 10 步（denoise 0.45、euler＋beta）、CFG 1、qwen_image_vae（負面提示詞無效，全場景預設 Krea 2 Turbo 底模）。"
        : "Krea 2 Turbo：8 步、CFG 1、euler＋simple（ComfyUI 官方範本；負面提示詞無效）。寫實照片、插畫、各種畫風都行，提示詞用英文完整句子描述畫面。可以疊 Krea 2 的 LoRA（官方畫風 LoRA 要寫觸發詞）。")
      : "Krea 2 Raw（沒蒸餾的底模，多半拿來練 LoRA）：先用 30 步、CFG 4，負面提示詞有效。日常出圖建議換 Turbo。")
    : fam() === "sdxl"
    ? (isFastSdxl()
      ? "SDXL 加速版：先用 8 步、CFG 1.5、euler_ancestral＋sgm_uniform（Lightning、DMD2 各家建議不同，畫不好照模型頁調）。"
      : "SDXL：28 步、CFG 5、euler_ancestral＋normal，負面提示詞有效。832×1216、1024×1024 這類約 1MP 的尺寸最穩。") +
      (sdxlSub() === "Pony"
        ? "Pony 系：提示詞開頭寫 score_9, score_8_up, score_7_up，負面寫 score_4, score_5, score_6。"
        : "Illustrious／NoobAI 系：用 Danbooru tag，開頭加 masterpiece, best quality, newest, absurdres, highres。") +
      "只能疊 SDXL 的 LoRA；不支援 Anima 的構圖控制。"
    : q
    ? (official
      ? "官方 Qwen 2.1 Turbo：固定 8 步、CFG 1（負面提示詞無效）。官方建議約 2K（例如 1696×2528），1024 也能畫。研究授權，不能商用。不要再疊其他加速 LoRA。"
      : isTurboModel()
      ? "Noct Q Turbo：固定 6 步、CFG 1（負面提示詞無效）。832×1248 畫人體最穩。提示詞用英文完整句子描述效果最好。"
      : isQwenAnime()
        ? "Noct Q Anime：提示詞開頭寫 An anime illustration of…（沒寫 anime 會畫成照片）。25 步、CFG 3。想快：加「Pruna 加速 8 步」LoRA，步數 8、CFG 1、取樣器 er_sde、排程 beta（畫面會偏灰，適合打草稿）。"
        : "Qwen 2.1：25 步、CFG 3（負面提示詞有效、較慢）；CFG 改 1 快一倍，但負面詞失效。想快可加「Pruna 加速 8 步」LoRA。")
    : isTurboModel()
      ? "Anima Turbo：10 步、CFG 1、euler_ancestral＋normal。不要再疊 Turbo LoRA。"
      : F("turboLora").value
        ? "加速 LoRA 開啟：10～12 步、CFG 1、euler_ancestral＋normal。"
        : animaModelDefault()
          ? `${animaModelDefault().label}：${animaModelDefault().steps} 步、CFG ${animaModelDefault().cfg}、${animaModelDefault().sampler}＋${animaModelDefault().scheduler}。`
          : "Anima 普通版：30 步、CFG 5、euler_ancestral＋normal。";
  familyUI();
  syncWf();
}

// ---------------------------------------------------------------- 工作流組（模式鍵、工作流參數面板）
// 工作流組只有文生圖、圖生圖、局部重繪、放大、多圖參考（image_wf.rs 的 MODES）；擴圖、四視圖這些是內建流程獨有的
/** 選了工作流組：模式鍵只亮它有的（其他灰掉、滑鼠停上去講原因），目前的模式它沒有就切到它的第一個模式，並更新「工作流參數」面板。換回內建模型就全部恢復 */
let wfFresh = false;  // onState 呼叫的那一輪：工作流參數要重新讀（ComfyUI 剛上線、模型清單變了）
function syncWf() {
  const w = wfSet(), wf = fam() === "custom";
  for (const b of $$("#modeSeg button")) {
    if (b.dataset.t0 === undefined) b.dataset.t0 = b.title || "";
    const m = b.dataset.mode;
    const off = wf && !!w && !w.modes.includes(m);
    b.disabled = off;
    b.title = !off ? b.dataset.t0
      : ["txt2img", "img2img", "inpaint", "multiref", "upscale"].includes(m)
        ? `「${w.name}」這組工作流沒有${modeName[m]}的工作流。到「設定 → 模型與工作流」，在匯入時選「${modeName[m]}」、放進「${w.name}」就能補上。`
        : "匯入的工作流沒有這個功能（只有文生圖、圖生圖、局部重繪、放大、多圖參考）：想用它請換回一般模型。";
  }
  // 匯出成 ComfyUI 工作流：只有工作流組也有的那幾種模式匯得出來（匯回去才有地方放）
  const eb = F("exportGraph"), canExp = ["txt2img", "img2img", "inpaint", "upscale", "multiref"].includes(S.mode);
  if (eb.dataset.t0 === undefined) eb.dataset.t0 = eb.title;
  eb.disabled = !canExp;
  eb.title = canExp ? eb.dataset.t0 : "這個功能沒辦法匯出成工作流（可以匯出的：文生圖、圖生圖、局部重繪、放大、多圖參考）";
  if (wf && w && w.modes.length && !w.modes.includes(S.mode)) {
    const old = S.mode;
    toast(`「${w.name}」沒有${modeName[old] || old}的工作流，已切到${modeName[w.modes[0]]}`);
    setMode(w.modes[0]);
    return;  // setMode 裡面會再同步一次
  }
  wfpanel.sync(wf ? w : null, S.mode, wfFresh);
}

/** 打開「用生成頁的步數、CFG、取樣器」：生成頁的旋鈕先對齊工作流原本的值（不然會拿 Anima 的預設去跑別的模型） */
function adoptSampler(v) {
  if (v.steps != null) F("steps").value = v.steps;
  if (v.cfg != null) F("cfg").value = v.cfg;
  if (v.sampler_name) pick("sampler", v.sampler_name);
  if (v.scheduler) pick("scheduler", v.scheduler);
  save();
}

/** 「拿去 ComfyUI 改…」：先開小視窗說明要存什麼、怎麼改、怎麼匯回來（三步說明第一次自動打開），按「存成檔…」才存 */
function exportBuiltin() {
  const p = collectParams();
  const f = fam();
  F("expWhat").textContent = `要存的是：${app.state?.models?.family_names?.[f] || f}的「${modeName[S.mode] || S.mode}」，照生成頁現在的設定（模型、提示詞、步數…）。`;
  // 還沒放圖也能存：後端用佔位圖代替（image_wf::export_placeholders）
  const miss = [];
  if (["img2img", "inpaint", "upscale"].includes(S.mode) && !p.init_image) miss.push("輸入圖");
  if (S.mode === "inpaint" && !p.mask) miss.push("遮罩");
  if (S.mode === "multiref" && !p.refs?.length) miss.push("參考圖");
  F("expHolder").hidden = !miss.length;
  F("expHolder").textContent = miss.length ? `還沒放${miss.join("、")}：先用佔位圖代替（灰色的圖、中間一塊方形的遮罩），到 ComfyUI 再換成你要的。` : "";
  F("expDone").hidden = F("expOpen").hidden = true;
  F("expSteps").open = !store.get("expSeen", false);
  store.set("expSeen", true);
  openModal("#expModal");
  F("expSave").focus();
}

async function exportSave() {
  const b = F("expSave");
  b.disabled = true;
  try {
    const r = await wfpanel.exportGraph(collectParams());
    if (r.cancelled) return;
    F("expDone").textContent = `已存到 ${r.path}`;
    F("expOpen").dataset.path = r.path;
    F("expDone").hidden = F("expOpen").hidden = false;
  } catch (e) {
    toast("存不了：" + e.message, "err");
  } finally {
    b.disabled = false;
  }
}

/** 到「設定 → 模型與工作流」的匯入欄 */
function goImport() {
  closeModal("#expModal");
  app.showPage("settings");
  models.focusImport();
}

// ---------------------------------------------------------------- 版面框（MOSS 專用，元件在 layout.js；後端 graphs.rs 的 Layout）
let lay = null;
const layOn = () => fam() === "moss" && (S.mode === "txt2img" || S.mode === "img2img");
function layCount() {
  const n = lay?.count() || 0;
  F("layCount").hidden = !n;
  F("layCount").textContent = String(n).padStart(2, "0");
}
// 畫布比例：圖生圖自動／原圖尺寸跟輸入圖，其他照寬高
function layAspect() {
  if (!lay) return;
  const w = +F("width").value, h = +F("height").value;
  const useInit = S.mode === "img2img" && S.init?.width && (F("autoSize").checked || !(w > 0 && h > 0));
  lay.setAspect(useInit ? S.init.width : w, useInit ? S.init.height : h);
}

// LLLite 只有 Anima 有：Qwen 2.1、MOSS-Image 的構圖控制、LLLite 重繪都不適用
function familyUI() {
  const q = fam() === "qwen21", noLllite = fam() !== "anima", isKrea2 = fam() === "krea2";
  const showArtistBox = isMossModel(), mt = isMossTard();
  if (F("genAssets")) F("genAssets").hidden = showArtistBox;
  if (F("mossTardArtistBox")) F("mossTardArtistBox").hidden = !showArtistBox;
  if (showArtistBox) {
    if (F("mossTardTitle")) F("mossTardTitle").textContent = mt ? "畫師（MOSS-T.A.R.D 內建）" : "畫師（MOSS 外掛 Engram）";
    if (F("mossTardHint")) {
      if (mt) {
        F("mossTardHint").textContent = "支援 by 畫師、@畫師、裸名與冒號權重 (by wlop:0.8)；本模型預設強度 1.0，與版面框 JSON 零衝突。";
      } else if (app.state?.models && !app.state.models.mosstard_engram_table) {
        F("mossTardHint").textContent = "尚未偵測到本機 MossTard 畫師表；留空可照常使用原生 MOSS，若需外掛畫師請放入 MossTard 模型或 engrams_only 檔案。";
      } else {
        F("mossTardHint").textContent = "已自動復用本機 5,002 畫師表（外掛建議強度 1.5）；留空則維持原生 MOSS 不掛載，與版面框 JSON 零衝突。";
      }
    }
  }
  if (F("secPromptPrefix")) F("secPromptPrefix").hidden = isKrea2;
  if (F("negDetails")) F("negDetails").hidden = isKrea2;
  if (isKrea2 && activePromptId === "promptPrefix") setActivePrompt("prompt");
  F("layBox").hidden = !layOn();
  // MOSS 不顯示構圖控制；構圖控制僅適用於 Anima 的文生圖與圖生圖
  F("controlBox").hidden = noLllite || !(S.mode === "txt2img" || S.mode === "img2img");
  for (const id of ["ctrlTypeWrap", "ctrlPreWrap", "ctrlInvertRow"]) F(id).hidden = false;
  if (F("ctrlMossRow")) F("ctrlMossRow").hidden = true;
  fillControlModels();
  F("hiresBox").hidden = true;
  syncInpaintUI();
  const eng = refEngine();
  const isSnap = eng === "snapref";
  const canRef = isSnap ? fam() === "moss" : (fam() === "moss" || fam() === "krea2");
  if (F("refFamilyWarn")) {
    F("refFamilyWarn").hidden = canRef || fam() === "custom" || S.mode !== "multiref";
    F("refFamilyWarn").textContent = isSnap ? "SnapRef 僅支援 MOSS" : "編輯 LoRA 僅支援 MOSS / Krea 2";
  }
  if (F("refMossRow")) {
    const showMossRef = fam() === "moss" && S.mode === "multiref" && !isSnap;
    F("refMossRow").hidden = !showMossRef;
    if (showMossRef && F("refMossMount")) {
      const mounted = hasMossEditLora();
      F("refMossMount").hidden = mounted;
      F("refMossMount").textContent = mossEditLoraInList() ? "自動掛載編輯 LoRA" : "下載編輯 LoRA";
    }
  }
  if (F("refKrea2Row")) {
    F("refKrea2Row").hidden = !(fam() === "krea2" && S.mode === "multiref" && !isSnap);
  }
  if (F("refSnapRow")) {
    F("refSnapRow").hidden = !(fam() === "moss" && S.mode === "multiref" && isSnap);
  }
  if (S.mode === "multiref") {
    refs.setOptions?.({ showTags: !isSnap && fam() === "moss", max: isSnap ? 4 : fam() === "krea2" ? 2 : 10 });
    if (F("autoSizeRow")) F("autoSizeRow").hidden = isSnap;
  }
  // 工作流組：寬高只有文生圖照生成頁；遮罩擴張／柔化、放大模型這些都在工作流裡（「工作流參數」改），生成頁這幾塊沒作用就藏起來
  const cw = fam() === "custom";
  F("sizeBox").hidden = ["inpaint", "upscale", "strip", "sheet", "outpaint", "tagger", "rembg"].includes(S.mode) || (cw && S.mode !== "txt2img");
  F("inpaintBox").hidden = S.mode !== "inpaint" || cw;
  F("upscaleBox").hidden = S.mode !== "upscale" || cw;
  F("denoiseHint").textContent = (q ? MODE_HINT_Q : fam() === "moss" ? MODE_HINT_M : fam() === "krea2" ? MODE_HINT_K : MODE_HINT)[S.mode] || "";
  F("mossEditRow").hidden = !(fam() === "moss" && S.mode === "img2img");
  if (editOn()) F("denoiseHint").textContent = "照指令改圖：輸入圖只當參考，從空白重畫（重繪固定 1）。提示詞寫要怎麼改，例如「把外套改成紅色，其他保持不變」。";
  pe.refreshTask();
  renderLocked();
}

// ---------------------------------------------------------------- 模式
let modeForms = null;

export function getModeForms() {
  if (!modeForms) modeForms = store.get("modeForms", {}) || {};
  return modeForms;
}

export function saveModeForm(mode) {
  if (!mode) return;
  const mf = getModeForms();
  mf[mode] = collectForm();
  store.set("modeForms", mf);
}

export function loadModeForm(mode) {
  if (!mode) return;
  const mf = getModeForms();
  if (mf[mode]) {
    applyModeForm(mf[mode]);
  } else {
    initModeDefaults(mode);
    mf[mode] = collectForm();
    store.set("modeForms", mf);
  }
}

export function initModeDefaults(mode) {
  if (mode === "krea2_hybrid") {
    if (F("width")) F("width").value = 1728;
    if (F("height")) F("height").value = 2304;
    if (F("khSteps")) F("khSteps").value = 8;
    if (F("khSplit")) F("khSplit").value = 2;
    if (F("khRawCfg")) F("khRawCfg").value = 2.5;
    if (F("khTurboCfg")) F("khTurboCfg").value = 1;
    if (F("khShift")) F("khShift").value = 1.15;
    pick("sampler", "euler");
    pick("scheduler", "simple");
    if (app.state?.models) fillKrea2HybridModels(app.state.models);
    applyKrea2DefaultLoras();
  } else if (mode === "inpaint") {
    const spec = INPAINT_DEDICATED[fam()];
    const ipM = spec ? "dedicated" : "latent";
    if (F("ipMethod")) F("ipMethod").value = ipM;
    if (fam() === "qwen21") F("denoise").value = 0.9;
    else if (spec) F("denoise").value = 1;
    else F("denoise").value = 0.75;
    if (F("denoiseOut")) F("denoiseOut").textContent = F("denoise").value;
    applyInpaintMethodDefaults(ipM);
  } else if (mode === "img2img") {
    if (F("autoSize")) F("autoSize").checked = false;
    if (F("width")) F("width").value = "";
    if (F("height")) F("height").value = "";
    if (fam() === "krea2") {
      const krea2List = (app.state?.models?.unets || []).filter((x) => app.state?.models?.unet_family?.[x] === "krea2");
      const kvTurbo = krea2List.find((x) => isKrea2KeyVisualTurbo(x));
      if (kvTurbo && [...(F("model")?.options || [])].some((o) => o.value === kvTurbo)) F("model").value = kvTurbo;
      if (isTurboModel()) {
        F("steps").value = 10;
        F("cfg").value = 1;
        F("denoise").value = 0.45;
        pick("sampler", "euler");
        pick("scheduler", "beta");
        modelHint();
      }
    } else if (fam() === "qwen21") F("denoise").value = 1;
    else if (!(num("denoise") < 1)) F("denoise").value = 0.6;
    if (F("denoiseOut")) F("denoiseOut").textContent = F("denoise").value;
  } else if (mode === "upscale") {
    if (F("count")) F("count").value = "1";
    if (F("upSamOn")) F("upSamOn").checked = false;
    if (F("upSamDenoise")) F("upSamDenoise").value = "0.4";
    if (F("upSamDenoiseOut")) F("upSamDenoiseOut").textContent = "0.4";
    if (F("upSamHandOn")) F("upSamHandOn").checked = false;
    if (F("upSamHandDenoise")) F("upSamHandDenoise").value = "0.4";
    if (F("upSamHandDenoiseOut")) F("upSamHandDenoiseOut").textContent = "0.4";
    if (F("upRefine")) F("upRefine").checked = false;
    if (F("upDenoise")) F("upDenoise").value = "0.3";
    if (F("upDenoiseOut")) F("upDenoiseOut").textContent = "0.3";
    if (F("upRefineRow")) F("upRefineRow").hidden = true;
    if (F("upModelOn")) F("upModelOn").checked = true;
    if (F("upScale")) F("upScale").value = "2";
    if (F("upNvOn")) F("upNvOn").checked = false;
    if (F("upNvScale")) F("upNvScale").value = "2";
    if (F("upNvQuality")) F("upNvQuality").value = "ULTRA";
    if (F("upNvStyle")) F("upNvStyle").value = "默认";
    for (const [i, o] of [["upNvIntensity", "upNvIntensityOut"], ["upNvOutputMix", "upNvOutputMixOut"], ["upNvLocalTone", "upNvLocalToneOut"], ["upNvLocalStruct", "upNvLocalStructOut"]]) {
      if (F(i)) F(i).value = "1";
      if (F(o)) F(o).textContent = "1";
    }
  }
}

function setDockVisible(id, visible) {
  const node = $(`[data-dock="${id}"]`);
  if (!node) return;
  const panel = node.closest?.(".dock-panel");
  if (panel) {
    panel.classList.toggle("mode-hidden", !visible);
    node.classList.remove("mode-hidden");
    node.hidden = false;
  } else {
    node.classList.toggle("mode-hidden", !visible);
    node.hidden = !visible;
  }
}

export function onShow() {
  familyUI();
  syncUpscaleUI();
  promptx.refresh?.();
}

export function syncInpaintUI() {
  const isInpaint = S.mode === "inpaint";
  const f = fam(), cw = f === "custom";
  const spec = cw ? null : (INPAINT_DEDICATED[f] || null);
  const sel = F("ipMethod");
  if (sel) {
    const opt = F("ipDedicatedOpt") || sel.querySelector('option[value="dedicated"]');
    if (opt && spec) opt.textContent = spec.label;
    sel.value = normalizeIpMethod(sel.value);
  }
  if (F("ipMethodRow")) F("ipMethodRow").hidden = !spec;
  const useDedicated = isInpaint && !!spec && (sel?.value !== "latent");
  const useAnyPaint = useDedicated && spec.kind === "anypaint";
  if (F("ipAreaRow")) F("ipAreaRow").hidden = useDedicated;
  if (F("ipBlurRow")) F("ipBlurRow").hidden = useAnyPaint;
  if (F("ipAnyBoundaryRow")) F("ipAnyBoundaryRow").hidden = !useAnyPaint;
  if (F("ipPadRow")) F("ipPadRow").hidden = useDedicated || F("ipArea")?.value !== "masked";
  if (F("ipModeHint")) {
    F("ipModeHint").hidden = !useDedicated;
    if (useDedicated) F("ipModeHint").textContent = spec.hint;
  }
  if (F("denoiseBox") && isInpaint) F("denoiseBox").hidden = useDedicated;
}

export function syncUpscaleUI() {
  const mode = S.mode;
  const isUp = mode === "upscale";
  const isInpaint = mode === "inpaint";
  const isTool = mode === "tagger" || mode === "rembg";
  const hidePrompt = mode === "strip" || mode === "sheet" || isUp;
  if (F("promptBox")) F("promptBox").hidden = hidePrompt;
  setDockVisible("prompt", !hidePrompt);
  // 放大模式保留 4 段有序流水線（1.1 SAM 修臉 → 1.2 SAM 修手 → 2. AI 精修細節 → 3. 模型放大 → 4. N 卡放大）：隱藏生圖模型、LoRA、取樣、反推、X/Y 與重複的附加修臉
  const showAiStack = !isUp;
  if (F("modelBox")) F("modelBox").hidden = !showAiStack;
  if (mode === "krea2_hybrid" && F("modelBox")) F("modelBox").hidden = true;
  setDockVisible("lora", showAiStack);
  setDockVisible("sampler", showAiStack);
  // 局部重繪精簡佈局：隱藏重繪不需要的「附加」面板、草圖按鈕、匯出工作流列與整套預設列
  setDockVisible("extra", showAiStack && !isInpaint);
  if (F("detailBox")) F("detailBox").hidden = true;
  if (F("upSamRow") && F("upSamOn")) F("upSamRow").hidden = !F("upSamOn").checked;
  if (F("upSamHandRow") && F("upSamHandOn")) F("upSamHandRow").hidden = !F("upSamHandOn").checked;
  if (F("upRefineWrap")) F("upRefineWrap").hidden = false;
  if (F("upRefineRow") && F("upRefine")) F("upRefineRow").hidden = !F("upRefine").checked;
  if (F("upModelRow") && F("upModelOn")) F("upModelRow").hidden = !F("upModelOn").checked;
  if (F("upNvRow") && F("upNvOn")) F("upNvRow").hidden = !F("upNvOn").checked;
  if (F("upNvStyleParams") && F("upNvStyle")) F("upNvStyleParams").hidden = F("upNvStyle").value === "none";
  if (F("initTagger")) F("initTagger").hidden = isUp;
  if (F("xyOpen")) F("xyOpen").hidden = isUp || isInpaint;
  if (F("sketchOpen")) F("sketchOpen").hidden = true;
  if (F("initSketch")) F("initSketch").hidden = true;
  if (F("ctrlSketch")) F("ctrlSketch").hidden = true;
  if (F("exportRow")) F("exportRow").hidden = isUp || isInpaint;
  if (F("presetRow")) F("presetRow").hidden = isInpaint;
  setDockVisible("params", !isTool);
  if (isTool) {
    if (F("promptBox")) F("promptBox").hidden = true;
    setDockVisible("prompt", false);
    if (F("modelBox")) F("modelBox").hidden = true;
    setDockVisible("lora", false);
    setDockVisible("sampler", false);
    setDockVisible("extra", false);
    if (F("sizeBox")) F("sizeBox").hidden = true;
    if (F("initTagger")) F("initTagger").hidden = true;
    if (F("xyOpen")) F("xyOpen").hidden = true;
    if (F("exportRow")) F("exportRow").hidden = true;
    if (F("presetRow")) F("presetRow").hidden = true;
  }
  for (const id of ["sizeReadoutLbl", "sizeVfd", "sizeAspect"]) {
    if (F(id)) F(id).hidden = isTool;
  }
  if (F("maskEdit")) F("maskEdit").classList.toggle("go", isInpaint);
  F("page-gen")?.classList.toggle("mode-inpaint", isInpaint);
  if (F("hiresBox")) F("hiresBox").hidden = true;
  syncInpaintUI();
}

const TOOL_MODES = new Set(["tagger", "rembg"]);

function syncGenBtnLabel(mode) {
  const btn = F("genBtn");
  if (!btn) return;
  const label = mode === "tagger" ? "反推" : mode === "rembg" ? "去背" : "生成";
  btn.innerHTML = `<span class="led"></span>${label}<small>CTRL + ENTER</small>`;
}

export function setMode(mode) {
  const prevMode = S.mode;
  if (prevMode && prevMode !== mode && !TOOL_MODES.has(prevMode)) {
    saveModeForm(prevMode);
  }
  S.mode = mode;
  $$("#modeSeg button").forEach((b) => b.classList.toggle("on", b.dataset.mode === mode));
  if (!TOOL_MODES.has(mode)) {
    const savedMf = getModeForms()[mode];
    if (mode === "multiref" && savedMf?.refEngine) setRefEngine(savedMf.refEngine);
    refreshModelSelect(true);
    loadModeForm(mode);
    refreshModelSelect(true);
  }
  const isTagger = mode === "tagger";
  const isRembg = mode === "rembg";
  const needInit = mode !== "txt2img" && mode !== "multiref" && mode !== "booru" && mode !== "krea2_hybrid";
  if (F("refEngineBox")) F("refEngineBox").hidden = mode !== "multiref";
  if (F("modelBox")) F("modelBox").hidden = mode === "krea2_hybrid" || isTagger || isRembg;
  if (F("krea2HybridBox")) F("krea2HybridBox").hidden = mode !== "krea2_hybrid";
  F("refBox").hidden = mode !== "multiref";
  F("initBox").hidden = !needInit;
  F("maskEdit").hidden = mode !== "inpaint";
  F("sizeBox").hidden = mode === "inpaint" || mode === "upscale" || mode === "strip" || mode === "sheet" || mode === "outpaint" || isTagger || isRembg;
  F("autoSizeRow").hidden = !(mode === "img2img" || (mode === "multiref" && refEngine() === "edit_lora"));
  F("autoSizeRow").lastChild.textContent = " " + (SIZE_AUTO_TEXT[mode] || SIZE_AUTO_TEXT.img2img);
  F("denoiseBox").hidden = !(mode === "img2img" || mode === "inpaint");
  F("denoiseHint").textContent = MODE_HINT[mode] || "";
  F("inpaintBox").hidden = mode !== "inpaint";
  F("upscaleBox").hidden = mode !== "upscale";
  F("outpaintBox").hidden = mode !== "outpaint";
  F("stripBox").hidden = mode !== "strip";
  F("sheetBox").hidden = mode !== "sheet";
  if (F("taggerSideBox")) F("taggerSideBox").hidden = !isTagger;
  if (F("rembgBox")) F("rembgBox").hidden = !isRembg;
  if (F("taggerPanel")) F("taggerPanel").hidden = !isTagger;
  if (F("genStage")) F("genStage").hidden = isTagger;
  const isBooru = mode === "booru";
  const bp = F("booruPanel"), bs = F("booruSplitter");
  if (bp) bp.hidden = !isBooru;
  if (bs) bs.hidden = !isBooru;
  if (isBooru) booru.onModeActive?.();
  if (isTagger) taggerMode.onTaggerActive();
  if (isRembg) taggerMode.refreshRembgStatus();
  syncGenBtnLabel(mode);
  F("controlBox").hidden = !(mode === "txt2img" || mode === "img2img");
  if (false && mode === "img2img" && app.state) {
    if (fam() === "qwen21") F("denoise").value = 1;
    else if (!(num("denoise") < 1)) F("denoise").value = 0.6;
  }
  // 模式專屬重繪幅度已由 loadModeForm 或 initModeDefaults 設定
  F("denoiseOut").textContent = F("denoise").value;
  familyUI();
  syncUpscaleUI();
  syncSize();
  showInit();
  opPreview();
  save();
  syncWf();  // 選了工作流組：這個模式它沒有就切走；更新工作流參數面板
}

// ---------------------------------------------------------------- 擴圖（graphs.rs 的 outpaint：ImagePadForOutpaint＋局部重繪那條路）
const OP_SIDES = ["opTop", "opBottom", "opLeft", "opRight"];
const opVals = () => Object.fromEntries(OP_SIDES.map((id) => [id, Math.max(0, Math.round(+F(id).value || 0))]));
function opQuick(kind) {
  const w = S.init?.width, h = S.init?.height;
  if (!w && kind !== "clear") return toast("先放一張輸入圖", "err");
  const r8 = (v) => Math.ceil(Math.max(0, v) / 8) * 8;
  const set = (t, b, l, r) => { [F("opTop").value, F("opBottom").value, F("opLeft").value, F("opRight").value] = [t, b, l, r].map(r8); };
  if (kind === "clear") set(0, 0, 0, 0);
  else if (kind === "all") set(h / 4, h / 4, w / 4, w / 4);
  else if (kind === "wide") set(0, 0, w / 4, w / 4);
  else if (kind === "tall") set(h / 4, h / 4, 0, 0);
  else if (kind === "down") set(0, h / 2, 0, 0);
  else {
    // 變成某個比例：只往短的那個方向補，兩邊平均
    const [a, b] = kind.split(":").map(Number), want = a / b;
    if (w / h < want) { const add = h * want - w; set(0, 0, add / 2, add / 2); }
    else { const add = w / want - h; set(add / 2, add / 2, 0, 0); }
  }
  opPreview();
  save();
}
function opPreview() {
  const w = S.init?.width, h = S.init?.height;
  const v = opVals();
  const W = (w || 0) + v.opLeft + v.opRight, H = (h || 0) + v.opTop + v.opBottom;
  F("opSize").textContent = w ? `${W}×${H}` : "";
  const box = F("opPreview"), o = F("opOrig");
  if (!w) { box.style.aspectRatio = "3 / 2"; o.hidden = true; F("opInfo").textContent = "先放輸入圖"; return; }
  o.hidden = false;
  box.style.aspectRatio = `${W} / ${H}`;
  Object.assign(o.style, { left: `${(100 * v.opLeft) / W}%`, top: `${(100 * v.opTop) / H}%`, width: `${(100 * w) / W}%`, height: `${(100 * h) / H}%`,
    backgroundImage: `url("/input/${encodeURIComponent(S.init.name)}")` });
  F("opInfo").textContent = W * H > 4096 * 4096 ? "太大了（上限 4096×4096）" : `${w}×${h} → ${W}×${H}`;
}

function syncSize(opts = {}) {
  const isI2i = S.mode === "img2img";
  const auto = (isI2i || (S.mode === "multiref" && refEngine() === "edit_lora")) && F("autoSize").checked;
  F("sizeInputs").hidden = auto;
  F("sizeChips").hidden = auto;
  if (F("sizeTierTabs")) F("sizeTierTabs").hidden = auto;
  const wStr = String(F("width").value ?? "").trim(), hStr = String(F("height").value ?? "").trim();
  const w = +wStr, h = +hStr;
  const hasManual = w > 0 && h > 0;
  if (!opts.keepTier && hasManual) {
    const matched = tierForSize(w, h);
    if (matched && matched !== sizeTier) renderSizeChips(matched);
  }
  F("width").placeholder = isI2i ? (S.init?.width ? String(S.init.width) : "原圖寬") : "";
  F("height").placeholder = isI2i ? (S.init?.height ? String(S.init.height) : "原圖高") : "";
  if (F("clearSize")) F("clearSize").hidden = !(isI2i && !auto && (wStr !== "" || hStr !== ""));
  $$("#sizeChips .chip").forEach((c) => c.classList.toggle("on", hasManual && +c.dataset.w === w && +c.dataset.h === h));
  if (auto) {
    F("sizeInfo").textContent = S.mode === "multiref" ? "跟底圖一樣" : "依輸入圖比例縮放";
  } else if (isI2i && !hasManual) {
    if (S.init?.width && S.init?.height) {
      const step = fam() === "qwen21" ? 32 : 16;
      const roundEven = (x) => { const f = Math.floor(x), d = x - f; return d === 0.5 ? (f % 2 === 0 ? f : f + 1) : Math.round(x); };
      const snap = (v) => Math.max(256, roundEven(v / step) * step);
      const sw = snap(S.init.width), sh = snap(S.init.height);
      const align = sw !== S.init.width || sh !== S.init.height ? ` → ${sw}×${sh}` : "";
      const partial = wStr !== "" || hStr !== "" ? "（未填完整，用原圖）" : "";
      F("sizeInfo").textContent = `原圖 ${S.init.width}×${S.init.height}${align}${partial}`;
    } else {
      F("sizeInfo").textContent = "跟原圖一樣（可選）";
    }
  } else {
    F("sizeInfo").textContent = `${((w * h) / 1e6).toFixed(2)} MP`;
  }
  layAspect();
}

// ---------------------------------------------------------------- 輸入圖、控制圖
export function setInit(r) {
  S.init = r;
  S.mask = null;
  if (S.mode === "txt2img") setMode("img2img");
  showInit();
  taggerMode.onInitChanged(S.mode === "tagger");
  save();
}

function showInit() {
  const d = F("initDrop"), img = F("initImg");
  d.querySelector(".mask-overlay")?.remove();
  if (S.init) {
    img.src = `/input/${encodeURIComponent(S.init.name)}`;
    d.classList.add("has");
    F("initInfo").textContent = `${S.init.width}×${S.init.height}` + (S.mode === "inpaint" ? (S.mask ? "・已畫遮罩" : "・尚未畫遮罩") : "");
    if (S.mask && S.mode === "inpaint") d.append(el("img", { class: "mask-overlay", src: `/input/${encodeURIComponent(S.mask.name)}` }));
  } else {
    img.removeAttribute("src");
    d.classList.remove("has");
    F("initInfo").textContent = "";
  }
  if (F("maskEdit")) F("maskEdit").textContent = S.mask ? "編輯遮罩" : "畫遮罩";
  F("initParams").hidden = !S.init?.params;
  syncSize();
  layAspect();
  opPreview();
}

function showSheetRef() {
  const d = F("sheetRefDrop"), img = F("sheetRefImg");
  if (S.sheetRef) { img.src = `/input/${encodeURIComponent(S.sheetRef.name)}`; img.title = "點一下移除"; d.classList.add("has"); }
  else { img.removeAttribute("src"); d.classList.remove("has"); }
}

function showCtrl() {
  const d = F("ctrlDrop");
  if (S.ctrl) { F("ctrlImg").src = `/input/${encodeURIComponent(S.ctrl.name)}`; F("ctrlImg").title = "點一下移除"; d.classList.add("has"); }
  else { F("ctrlImg").removeAttribute("src"); d.classList.remove("has"); }
}

/** 塗鴉畫布畫好的草圖當構圖控制（play.js）：開構圖控制、類型、前處理、反轉照 o 設好 */
export function setCtrl(r, o = {}) {
  S.ctrl = r;
  F("ctrlOn").checked = true;
  if (o.type) F("ctrlType").value = o.type;
  if (o.preprocess) F("ctrlPre").value = o.preprocess;
  if (o.invert !== undefined) F("ctrlInvert").checked = !!o.invert;
  F("controlBox").open = true;
  if (S.mode !== "txt2img" && S.mode !== "img2img") setMode("txt2img");
  app.showPage("gen");
  showCtrl();
  save();
}

const baseName = (name) => (name || "").replace(/\\/g, "/").split("/").pop().replace(/\.(safetensors|pt|bin|ckpt)$/i, "");
const isPathTitle = (t, name) => !t || t === name || /\.(safetensors|pt|bin|ckpt)$/i.test(t);

const loraDisplayTitle = (l) => {
  const meta = (app.state?.models?.loras || []).find((x) => x.name === l.name);
  const t = String(meta?.title || l.title || "").trim();
  return isPathTitle(t, l.name) ? baseName(t || l.name) : t;
};

// ---------------------------------------------------------------- LoRA 疊加
const parseLoraStrength = (v) => {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return null;
};

export function addLora(l) {
  const t = l.title || baseName(l.name);
  const existing = S.loras.find((x) => x.name === l.name);
  const meta = (app.state?.models?.loras || []).find((x) => x.name === l.name);
  const info = loras.getLoraInfo?.(l.name);
  const presetStrength =
    parseLoraStrength(l.lm_strength) ??
    parseLoraStrength(l.strength) ??
    parseLoraStrength(info?.lm_strength) ??
    parseLoraStrength(info?.strength) ??
    parseLoraStrength(meta?.strength);

  const rawTrigs = [
    ...(Array.isArray(l.triggers) ? l.triggers : (l.triggers ? [l.triggers] : [])),
    ...(Array.isArray(meta?.triggers) ? meta.triggers : (meta?.triggers ? [meta.triggers] : [])),
    ...(Array.isArray(info?.triggers) ? info.triggers : (info?.triggers ? [info.triggers] : []))
  ];
  const trigs = rawTrigs
    .flatMap((x) => (typeof x === "string" ? x.split(",") : []))
    .map((s) => s.trim())
    .filter(Boolean);
  const uniqueTrigs = [...new Set(trigs)];

  if (existing) {
    existing.enabled = true;
    if (presetStrength !== null) existing.strength = presetStrength;
    if (uniqueTrigs.length) existing.triggers = uniqueTrigs;
    if (t) existing.title = t;
  } else {
    S.loras.push({
      name: l.name,
      strength: presetStrength ?? 1,
      enabled: true,
      title: t,
      min: l.min,
      max: l.max,
      slider: l.slider,
      triggers: uniqueTrigs
    });
  }

  renderLoras();
  save();
}

export function applyLoraRecipe(recipe) {
  if (!recipe || !Array.isArray(recipe.loras)) return;
  let added = 0;
  for (const item of recipe.loras) {
    if (!item.name) continue;
    const existing = S.loras.find((x) => x.name === item.name);
    const meta = (app.state?.models?.loras || []).find((x) => x.name === item.name);
    const info = loras.getLoraInfo?.(item.name);
    const rawTrigs = [
      ...(Array.isArray(item.triggers) ? item.triggers : (item.triggers ? [item.triggers] : [])),
      ...(Array.isArray(meta?.triggers) ? meta.triggers : (meta?.triggers ? [meta.triggers] : [])),
      ...(Array.isArray(info?.triggers) ? info.triggers : (info?.triggers ? [info.triggers] : []))
    ];
    const trigs = rawTrigs
      .flatMap((x) => (typeof x === "string" ? x.split(",") : []))
      .map((s) => s.trim())
      .filter(Boolean);
    const uniqueTrigs = [...new Set(trigs)];

    if (!existing) {
      S.loras.push({
        name: item.name,
        strength: item.strength ?? 1,
        enabled: true,
        title: item.title || baseName(item.name),
        triggers: uniqueTrigs
      });
      added++;
    } else {
      existing.strength = item.strength ?? existing.strength;
      existing.enabled = true;
      if (uniqueTrigs.length) existing.triggers = uniqueTrigs;
    }
  }
  renderLoras();
  save();
  toast(`已套用配方「${recipe.name || 'LoRA 配方'}」（共 ${added} 個 LoRA）`, "ok");
}

export function removeLora(index) {
  const l = S.loras[index];
  if (!l) return;
  S.loras.splice(index, 1);
  renderLoras();
  save();
  toast(`已移除「${l.title || l.name}」`, "ok");
}

export function moveLora(from, to, after = false) {
  if (!Number.isInteger(from) || !Number.isInteger(to)) return false;
  if (from < 0 || from >= S.loras.length || to < 0 || to >= S.loras.length) return false;
  let dest = after ? to + 1 : to;
  if (from < dest) dest -= 1;
  if (from === dest) return false;
  const [item] = S.loras.splice(from, 1);
  S.loras.splice(dest, 0, item);
  renderLoras();
  save();
  return true;
}

let loraDrag = null;

function clearLoraDragMarks(box) {
  if (!box) return;
  for (const x of box.querySelectorAll(".lora-item.before, .lora-item.after")) {
    x.classList.remove("before", "after");
  }
}

function stopLoraDrag() {
  const d = loraDrag;
  loraDrag = null;
  if (!d) return null;
  if (typeof document !== "undefined") {
    document.removeEventListener("pointermove", d.onMove);
    document.removeEventListener("pointerup", d.onUp);
    document.removeEventListener("pointercancel", d.onCancel);
    document.removeEventListener("keydown", d.onKey, true);
    document.body?.classList?.remove("lora-dragging");
  }
  d.ghost?.remove?.();
  d.row?.classList?.remove("dragging");
  clearLoraDragMarks(d.box);
  return d;
}

function findLoraDropTarget(box, fromIndex, clientY) {
  const rows = [...box.querySelectorAll(".lora-item")];
  let best = null;
  let bestDist = Infinity;
  rows.forEach((r, idx) => {
    if (idx === fromIndex || typeof r.getBoundingClientRect !== "function") return;
    const rect = r.getBoundingClientRect();
    const mid = rect.top + rect.height / 2;
    const dist = Math.abs(clientY - mid);
    if (dist < bestDist) {
      bestDist = dist;
      best = { row: r, index: idx, after: clientY > mid };
    }
  });
  return best;
}

function startLoraPointerDrag(e, box, row, index, label) {
  if ((e.button != null && e.button !== 0) || S.loras.length <= 1) return;
  if (e.target?.closest?.("input, button, .lora-note")) return;
  e.preventDefault();
  stopLoraDrag();
  const state = {
    box,
    row,
    from: index,
    label,
    startX: e.clientX ?? 0,
    startY: e.clientY ?? 0,
    moving: false,
    ghost: null,
    target: null,
    onMove(ev) {
      const cx = ev.clientX ?? 0;
      const cy = ev.clientY ?? 0;
      if (!state.moving) {
        if (Math.hypot(cx - state.startX, cy - state.startY) < 4) return;
        state.moving = true;
        row.classList.add("dragging");
        if (typeof document !== "undefined" && document.body) {
          document.body.classList.add("lora-dragging");
          state.ghost = el("div", { class: "lora-drag-ghost" }, state.label);
          document.body.append(state.ghost);
        }
      }
      if (state.ghost?.style) {
        state.ghost.style.transform = `translate(${cx + 12}px, ${cy + 10}px)`;
      }
      clearLoraDragMarks(box);
      const t = findLoraDropTarget(box, state.from, cy);
      state.target = t;
      if (t) t.row.classList.add(t.after ? "after" : "before");
    },
    onUp() {
      const d = stopLoraDrag();
      if (d?.moving && d.target) moveLora(d.from, d.target.index, d.target.after);
    },
    onCancel() {
      stopLoraDrag();
    },
    onKey(ev) {
      if (ev.key === "Escape") {
        ev.preventDefault();
        ev.stopPropagation();
        stopLoraDrag();
      }
    },
  };
  loraDrag = state;
  if (typeof document !== "undefined") {
    document.addEventListener("pointermove", state.onMove);
    document.addEventListener("pointerup", state.onUp);
    document.addEventListener("pointercancel", state.onCancel);
    document.addEventListener("keydown", state.onKey, true);
  }
}

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// 強度對照：其他設定與種子都固定，只改這個 LoRA 的強度，各生成一張
async function sweep(l) {
  if (!app.state?.online) return toast("ComfyUI 沒有連線", "err");
  if (S.mode === "upscale") return toast("放大模式不能做強度對照", "err");
  if (mismatch(l)) return toast("這個 LoRA 跟目前的模型不同家族，生成時會被略過，沒辦法比較強度", "err");
  const lo = l.min ?? -2, hi = l.max ?? 3;
  // 範圍很大的滑桿（例如 ±20 的胸部滑桿）按比例取點，否則 -1～2 根本看不出差別
  const span = Math.max(Math.abs(lo), Math.abs(hi));
  const vals = (span > 4 ? [-span / 2, -span / 4, 0, span / 4, span / 2] : lo < 0 ? [-1, 0, 1, 2] : [0, 0.5, 1, 1.5, 2])
    .filter((v) => v >= lo && v <= hi);
  const p = collectParams();
  if (S.mode === "multiref" ? !p.refs.length : S.mode !== "txt2img" && !p.init_image) return toast("請先放入圖片", "err");
  p.seed = p.seed ?? Math.floor(Math.random() * 2 ** 40);
  F("seed").value = p.seed;
  const others = S.loras.filter((x) => x.enabled && x.name !== l.name && !mismatch(x)).map((x) => ({ name: x.name, strength: x.strength }));
  try {
    for (const v of vals) {
      const activeLoras = v ? [...others, { name: l.name, strength: v }] : others;
      const r = await api("/api/generate", { json: { params: { ...p, prompt: fullPrompt(p.prompt, activeLoras), loras: activeLoras }, count: 1 } });
      for (const j of r.jobs) S.pending.set(j.job, { seed: j.seed, autoDetail: false, detailDenoise: +F("detailDenoise")?.value, mode: S.mode });
    }
    S.lastSeed = p.seed;
    renderStrip();
    save();
    toast(`已送出 ${vals.length} 張：「${l.title || l.name}」強度 ${vals.join("／")}，種子固定 ${p.seed}`, "ok");
  } catch (e) {
    toast("無法開始：" + e.message, "err");
  }
}

export function renderLoras() {
  // 開關官方 Turbo LoRA 會換排程：步數、CFG 跟著改（第一次只記下狀態，不蓋掉存檔裡的設定）
  const ot = isOfficialTurbo();
  if (S.officialTurbo !== undefined && ot !== S.officialTurbo) { S.officialTurbo = ot; modelDefaults(); }
  S.officialTurbo = ot;
  const box = F("loraStack");
  stopLoraDrag();
  box.innerHTML = "";
  renderTrig();
  if (!S.loras.length) return box.append(el("div", { class: "muted sm" }, "沒有使用 LoRA"));
  const meta = Object.fromEntries((app.state?.models?.loras || []).map((x) => [x.name, x]));
  const canDrag = S.loras.length > 1;
  S.loras.forEach((l, i) => {
    const bad = mismatch(l);
    const note = bad
      ? (fam() === "custom"
        ? `這個 LoRA 是 ${famShort(loraFam(l))} 用的，工作流「${wfSet()?.name || ""}」是 ${famShort(wfFam())} 的，用不了，生成時會略過。`
        : `這個 LoRA 是 ${famLabel(loraFam(l))} 用的，目前的模型用不了，生成時會略過。`)
      : meta[l.name]?.note || "";
    const dispName = loraDisplayTitle(l);
    const grip = el("span", { class: "lora-grip", title: canDrag ? "拖曳調整 LoRA 先後順序" : "加入多個 LoRA 後可拖曳排序", "aria-label": "拖曳排序" }, "⠿");
    const row = el("div", { class: "lora-item" + (canDrag ? " can-drag" : "") + (l.enabled && !bad ? "" : " off") + (bad ? " mismatch" : ""), "data-idx": String(i) },
      grip,
      el("input", { type: "checkbox", checked: l.enabled, title: "暫時停用", onchange: (e) => { l.enabled = e.target.checked; renderLoras(); save(); } }),
      el("span", { class: "nm", title: (note ? note + "\n\n" : "") + l.name }, dispName),
      el("input", { type: "range", min: l.min ?? -1, max: l.max ?? 2, step: 0.05, value: l.strength ?? 1, title: "左右拖曳調整強度",
        oninput: (e) => { l.strength = +e.target.value; row.querySelector("input[type=number]").value = l.strength; save(); } }),
      el("input", { type: "number", min: l.min ?? -2, max: l.max ?? 3, step: 0.05, value: l.strength ?? 1,
        onchange: (e) => { l.strength = clamp(+e.target.value, l.min ?? -2, l.max ?? 3); renderLoras(); save(); } }),
      el("button", { class: "icon", title: "強度對照：同一個種子，用幾種強度各畫一張", onclick: () => sweep(l) }, "⇆"),
      el("button", { class: "icon", title: "移除", onclick: () => removeLora(i) }, "✕"),
      note ? el("div", { class: "lora-note" + (S.openNotes.has(l.name) ? " open" : ""), title: "點一下展開／收合",
        onclick: (e) => { S.openNotes.has(l.name) ? S.openNotes.delete(l.name) : S.openNotes.add(l.name); e.currentTarget.classList.toggle("open"); } }, note) : null);
    if (canDrag) {
      row.addEventListener("pointerdown", (e) => startLoraPointerDrag(e, box, row, i, dispName));
    }
    box.append(row);
  });
}

// ---------------------------------------------------------------- 提示詞工具
function fillSnippets() {
  const sel = F("snippetSel");
  sel.innerHTML = '<option value="">＋ 插入片段</option>';
  sel.append(...library.snippetGroups());
  for (const [g, items] of Object.entries(SNIPPETS)) {
    const o = el("optgroup", { label: g });
    items.forEach((t) => o.append(el("option", { value: t }, t)));
    sel.append(o);
  }
}

// 已加入（而且有啟用）的 LoRA 的預設提示詞／觸發詞（依卡匣順序，優先取 LoRA 管理器最新同步值）
export function triggerWords(loraList = S.loras) {
  const meta = Object.fromEntries((app.state?.models?.loras || []).map((x) => [x.name, x]));
  const words = [];
  const seen = new Set();
  for (const l of loraList || []) {
    if (l.enabled !== false && !mismatch(l)) {
      const info = loras.getLoraInfo?.(l.name);
      const lmTrigs = Array.isArray(info?.lm_triggers) ? info.lm_triggers : null;
      const src = lmTrigs !== null
        ? (lmTrigs.length ? lmTrigs : (meta[l.name]?.triggers || []))
        : [
            ...(l.triggers || []),
            ...(meta[l.name]?.triggers || []),
            ...(info?.triggers || [])
          ];
      const trigs = src
        .flatMap((x) => (typeof x === "string" ? x.split(/[,，]/) : []))
        .map((s) => s.trim())
        .filter(Boolean);
      for (const t of trigs) {
        const k = normTag(t);
        if (k && !seen.has(k)) {
          seen.add(k);
          words.push(t);
        }
      }
    }
  }
  return words;
}

export function getRawPrompt() {
  const parts = [
    fam() === "krea2" ? "" : (F("promptPrefix")?.value?.trim() || ""),
    F("prompt")?.value?.trim() || "",
    F("promptSuffix")?.value?.trim() || ""
  ].filter(Boolean);
  return parts.join(", ");
}

let activePromptId = "prompt";

export function getActivePromptEl() {
  return F(activePromptId) || F("prompt");
}

export function setActivePrompt(id) {
  if (!["promptPrefix", "prompt", "promptSuffix"].includes(id)) return;
  activePromptId = id;
  for (const pid of ["promptPrefix", "prompt", "promptSuffix"]) {
    const sec = F(pid === "prompt" ? "secPrompt" : pid === "promptPrefix" ? "secPromptPrefix" : "secPromptSuffix");
    if (sec) sec.classList.toggle("active", pid === id);
  }
}

const TAG_SEP = /[,，\n]/;
function splitTags(s) {
  return String(s ?? "").split(TAG_SEP).map((x) => x.trim()).filter(Boolean);
}
function normTag(s) {
  let t = String(s ?? "").trim();
  for (let guard = 0; guard < 8; guard++) {
    const m = t.match(/^\((.*)\)$/s) || t.match(/^\[(.*)\]$/s);
    if (!m) break;
    t = m[1].replace(/:\s*-?\d*\.?\d+\s*$/, "").trim();
  }
  return t.replace(/\\/g, "").replace(/_/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
}
const stripTag = (s) => (s || "").trim().replace(/^[\(\[\{]+|[\)\]\}]+$/g, "").replace(/:[0-9.]+\s*$/, "").trim().toLowerCase();

const promptTagSet = () => new Set(splitTags(F("prompt").value).map(normTag));
function removeTags(text, targets) {
  const tok = String(text).split(/([,，\n])/);
  const kept = [];
  let dropped = false;
  for (let i = 0; i < tok.length; i += 2) {
    let t = tok[i];
    const sep = tok[i + 1] ?? "";
    if (t.trim() && targets.has(normTag(t))) { dropped = true; continue; }
    if (dropped && (!kept.length || kept[kept.length - 1].endsWith("\n"))) t = t.replace(/^[ \t]+/, "");
    dropped = false;
    kept.push(t + sep);
  }
  return kept.join("").replace(/^[\s,，]+/, "").replace(/[\s,，]+$/, "").replace(/([,，])(\s*[,，])+/g, "$1");
}

const QUALITY = /^(masterpiece|best quality|amazing quality|high quality|very aesthetic|aesthetic|absurdres|highres|newest|recent|score[_ ]\d+([_ ]up)?|year \d{4}|safe|sensitive|nsfw|explicit)$/i;
export function insertAfterQuality(cur, words) {
  const parts = cur.trim().replace(/,\s*$/, "").split(",").filter(Boolean);
  const have = new Set(splitTags(cur).map(normTag));
  const add = [];
  for (const w of words.flatMap(splitTags)) {
    const k = normTag(w);
    if (!have.has(k)) { have.add(k); add.push(w); }
  }
  if (!add.length) return cur.trim();
  let i = 0;
  while (i < parts.length && QUALITY.test(normTag(parts[i]))) i++;
  const rest = parts.slice(i).join(",").trim();
  return [...parts.slice(0, i).map((s) => s.trim()), ...add, ...(rest ? [rest] : [])].join(", ");
}

function insertTriggers(words) {
  const ta = F("prompt");
  ta.value = insertAfterQuality(ta.value, words);
}

function toggleTrigger(w) {
  const ta = F("prompt");
  const parts = new Set(splitTags(w).map(normTag));
  const have = promptTagSet();
  if (parts.size && [...parts].every((p) => have.has(p))) ta.value = removeTags(ta.value, parts);
  else insertTriggers([w]);
  save();
  promptx.refresh?.();
  renderTrig();
  assetDrawer?.refresh?.();
  return true;
}

function renderTrig() {
  const wrap = F("trigChips");
  if (wrap) wrap.hidden = true;
}

export function hasPrompt(text) {
  if (!text) return false;
  const cur = getRawPrompt();
  const haveSet = new Set(cur.split(",").map(normTag).filter(Boolean));
  const strippedHaveSet = new Set(cur.split(",").map(stripTag).filter(Boolean));
  const words = (Array.isArray(text) ? text : [text])
    .flatMap((x) => (typeof x === "string" ? x.split(",") : []))
    .map((s) => s.trim())
    .filter(Boolean);
  if (!words.length) return false;
  return words.every((w) => haveSet.has(normTag(w)) || strippedHaveSet.has(stripTag(w)));
}

export function removePrompt(text) {
  if (!text) return false;
  const rawToRemove = (Array.isArray(text) ? text : [text])
    .flatMap((x) => (typeof x === "string" ? x.split(",") : []))
    .map((s) => s.trim())
    .filter(Boolean);
  if (!rawToRemove.length) return false;

  const wordsToRemove = new Set(rawToRemove.map(normTag));
  const strippedToRemove = new Set(rawToRemove.map(stripTag));

  let changed = false;
  for (const id of ["promptPrefix", "prompt", "promptSuffix"]) {
    const t = F(id);
    if (!t || !t.value) continue;
    const curParts = t.value.split(",").map((s) => s.trim()).filter(Boolean);
    const remaining = curParts.filter((s) => {
      const n = normTag(s);
      const st = stripTag(s);
      return !wordsToRemove.has(n) && !strippedToRemove.has(st);
    });
    if (remaining.length !== curParts.length) {
      t.value = remaining.join(", ");
      changed = true;
    }
  }

  if (!changed) return false;
  save();
  promptx.refresh?.();
  renderTrig();
  assetDrawer?.refresh?.();
  return true;
}

export function withLoraTriggers(prompt, loraList = S.loras) {
  const words = triggerWords(loraList);
  const body = (prompt || "").trim();
  if (!words.length) return body;
  const tokens = splitTags(body);
  const have = new Set(tokens.map(normTag).filter(Boolean));
  const strippedHave = new Set(tokens.map(stripTag).filter(Boolean));
  const toAdd = words.filter((w) => {
    const n = normTag(w);
    const st = stripTag(w);
    return n && !have.has(n) && !strippedHave.has(st);
  });
  if (!toAdd.length) return body;
  const head = toAdd.join(", ");
  if (!body) return head;
  return `${head}, ${body.replace(/^,\s*/, "")}`;
}

export function fullPrompt(text, loraList = S.loras) {
  if (F("promptBox")?.hidden) return text;
  const refNames = () => (S.mode === "multiref" ? refs.get().map((r) => r.name) : []);
  const lockedText = lk.withLocked(text, S.locked, fam(), refNames());
  return withLoraTriggers(lockedText, loraList);
}
// 提示詞被程式改掉（不會觸發 input 事件）也要重畫觸發詞標籤；保留別人先包過的 value（跟 deck.js 的 watchValue 同招）
function watchPromptValue(ta, cb) {
  const desc = Object.getOwnPropertyDescriptor(ta, "value") || Object.getOwnPropertyDescriptor(Object.getPrototypeOf(ta), "value");
  Object.defineProperty(ta, "value", {
    configurable: true,
    get() { return desc.get.call(this); },
    set(v) { desc.set.call(this, v); cb(); },
  });
  ta.addEventListener("input", cb);
}

export function appendPrompt(text, targetTa = null) {
  const ta = targetTa || getActivePromptEl();
  if (!ta) return false;

  const raw = (Array.isArray(text) ? text : [text])
    .flatMap((x) => (typeof x === "string" ? x.split(",") : []))
    .map((s) => s.trim())
    .filter(Boolean);
  if (!raw.length) return false;

  const v = ta.value;
  const s = ta.selectionStart ?? v.length;
  const e = ta.selectionEnd ?? s;

  const before = v.slice(0, s);
  const after = v.slice(e);

  let prefix = "";
  let suffix = "";

  if (before.length > 0 && !/[,\n\s]$/.test(before)) {
    prefix = ", ";
  } else if (before.length > 0 && /[,]$/.test(before)) {
    prefix = " ";
  }

  const addText = raw.join(", ");

  if (after.length > 0 && !/^[\s,]/.test(after)) {
    suffix = ", ";
  } else if (!after.length && !v.endsWith(", ")) {
    suffix = ", ";
  }

  const ins = prefix + addText + suffix;
  ta.value = before + ins + after;
  const caret = before.length + ins.length;
  ta.setSelectionRange(caret, caret);
  ta.focus();
  ta.dispatchEvent(new Event("input", { bubbles: true }));
  save();
  promptx.refresh?.();
  renderTrig();
  assetDrawer?.refresh?.();
  return true;
}

export function togglePrompt(text) {
  if (hasPrompt(text)) {
    removePrompt(text);
    return false;
  } else {
    appendPrompt(text);
    return true;
  }
}

function applyTags(text, replace) {
  if (replace) {
    const ta = getActivePromptEl();
    ta.value = text;
  } else {
    appendPrompt(text);
  }
  save();
  promptx.refresh?.();
}

// ---------------------------------------------------------------- 收集／套用參數
export function collectParams() {
  const isKrea2 = fam() === "krea2";
  const p = {
    mode: S.mode === "booru" ? (S.init ? "img2img" : "txt2img") : S.mode, model: F("model").value, turbo_lora: (!isTurboModel() && F("turboLora").value) || false,
    prompt: [isKrea2 ? "" : (F("promptPrefix")?.value?.trim() || ""), promptsec.forModel(F("prompt").value).trim(), F("promptSuffix")?.value?.trim() || ""].filter(Boolean).join(", "),
    promptPrefix: isKrea2 ? "" : (F("promptPrefix")?.value || ""),
    promptSuffix: F("promptSuffix")?.value || "",
    negative: isKrea2 ? "" : F("negative").value.trim(),
    steps: +F("steps").value, cfg: +F("cfg").value, sampler: F("sampler").value, scheduler: F("scheduler").value,
    seed: F("seed").value.trim() === "" ? null : +F("seed").value,
    width: +F("width").value, height: +F("height").value,
    loras: S.loras.filter((l) => l.enabled && !mismatch(l)).map((l) => ({ name: l.name, strength: l.strength })),
  };
  Object.assign(p, pe.paramsFor(p.prompt));  // AI 改寫：原始想法與改寫結果一起存進圖庫
  if (S.mode !== "txt2img" && S.mode !== "multiref" && S.mode !== "krea2_hybrid") p.init_image = S.init?.name;
  if (S.mode === "krea2_hybrid") {
    const rawModel = F("khRawModel")?.value || "";
    const turboModel = F("khTurboModel")?.value || "";
    const steps = +(F("khSteps")?.value || 8);
    const rawCfg = +(F("khRawCfg")?.value || 2.5);
    p.model = turboModel || rawModel || p.model;
    p.steps = steps;
    p.cfg = rawCfg;
    p.krea2_hybrid = {
      raw_model: rawModel,
      turbo_model: turboModel,
      steps,
      split_step: +(F("khSplit")?.value || 2),
      raw_cfg: rawCfg,
      turbo_cfg: +(F("khTurboCfg")?.value ?? 1.0),
      shift: +(F("khShift")?.value ?? 1.15),
    };
  }
  if (S.mode === "multiref") {
    const eng = refEngine();
    p.ref_engine = eng;
    p.refs = refs.get().map((r) => ({ image: r.name, width: r.width, height: r.height }));
    if (eng === "snapref") {
      p.size_mode = "fixed";
      const str = parseFloat(F("refSnapStr")?.value ?? "1.0");
      const fid = parseFloat(F("refSnapFid")?.value ?? "1.0");
      p.snapref = {
        strength: Number.isFinite(str) ? Math.min(2, Math.max(0, str)) : 1.0,
        fidelity: Number.isFinite(fid) ? Math.min(1, Math.max(0, fid)) : 1.0,
        rembg: F("refSnapRembg") ? !!F("refSnapRembg").checked : true,
      };
    } else {
      p.size_mode = F("autoSize").checked ? "auto" : "fixed";
      p.pixels = 1024 * 1024;
      p.ref_pixels = +(F("refPixels")?.value || 524288);
    }
  }
  if (S.mode === "img2img") {
    p.denoise = num("denoise");
    p.pixels = fam() === "anima" ? 1024 * 1536 : 1024 * 1024;
    const w = +F("width").value, h = +F("height").value;
    if (F("autoSize").checked) {
      p.size_mode = "auto";
    } else if (w > 0 && h > 0) {
      p.size_mode = "fixed";
      p.width = w;
      p.height = h;
    } else {
      p.size_mode = "original";
      delete p.width;
      delete p.height;
    }
  }
  if (S.mode === "inpaint") {
    const spec = fam() === "custom" ? null : (INPAINT_DEDICATED[fam()] || null);
    const isDed = !!spec && F("ipMethod")?.value !== "latent";
    const method = isDed ? spec.backend : "latent";
    p.denoise = isDed ? 1 : num("denoise");
    p.mask = S.mask?.name;
    p.inpaint = {
      method,
      area: isDed ? "full" : F("ipArea").value,
      grow: +F("ipGrow").value,
      blur: +F("ipBlur").value,
      padding: +F("ipPad").value,
      boundary_redraw_px: +(F("ipAnyBoundary")?.value ?? 0),
    };
  }
  if (S.mode === "outpaint") {
    const v = opVals();
    p.outpaint = { top: v.opTop, bottom: v.opBottom, left: v.opLeft, right: v.opRight, feather: num("opFeather") };
    p.inpaint = { grow: 8, blur: 16 };
  }
  if (S.mode === "upscale") {
    p.upscale = {
      model_on: F("upModelOn") ? F("upModelOn").checked : true,
      upscaler: F("upModel").value,
      scale: +F("upScale").value,
      nv_on: F("upNvOn") ? F("upNvOn").checked : false,
      nv_scale: +(F("upNvScale")?.value || 2),
      nv_quality: F("upNvQuality")?.value || "ULTRA",
      nv_style: F("upNvStyle")?.value || "none",
      nv_intensity: +(F("upNvIntensity")?.value ?? 1),
      nv_local_tone: +(F("upNvLocalTone")?.value ?? 1),
      nv_local_struct: +(F("upNvLocalStruct")?.value ?? 1),
      nv_output_mix: +(F("upNvOutputMix")?.value ?? 1),
      refine: !!F("upRefine")?.checked,
      denoise: +(F("upDenoise")?.value || 0.3),
    };
    p.prompt = "";
    p.negative = "";
  }
  if (S.mode === "strip") p.strip = { target: F("stripTarget").value, keep: F("stripKeep").value, refine: F("stripRefine").checked,
    refine_denoise: num("stripDenoise"), merge: F("stripMerge").checked, extra: F("stripExtra").value.trim(), tags: F("stripTags").value.trim() };
  if (S.mode === "sheet") p.sheet = { req: F("sheetReq").value.trim(), ref: S.sheetRef?.name || null };
  if (S.mode === "txt2img" || S.mode === "img2img") {
    p.hires = { enabled: false, scale: num("hiresScale"), denoise: num("hiresDenoise"), upscaler: F("hiresUpscaler").value };
    const ctrlPre = F("ctrlPre").value;
    p.control = { enabled: F("ctrlOn").checked, type: F("ctrlType").value, preprocess: ctrlPre, invert: F("ctrlInvert").checked,
      strength: num("ctrlStr"), start: 0, end: num("ctrlEnd"), image: S.ctrl?.name || (S.mode === "img2img" ? S.init?.name : null) };
    if (F("ctrlModel")?.value) p.control.model = F("ctrlModel").value;
    if (CTRL_PRE_MODEL[ctrlPre] && F("ctrlPreModel")?.value) p.control.preprocess_model = F("ctrlPreModel").value;
    if (fam() === "moss") {
      delete p.control;
    }
  }
  // 姿勢參考圖（MOSS）：有色彩／深度控制轉接器就改用它（深度圖當控制、從空白畫），沒有照舊從深度圖重繪
  if (fam() === "moss" && p.pose_control && controlLora()) p.pose_control = { ...p.pose_control, adapter: controlLora().name };
  if (layOn() && !editOn() && !(fam() === "moss" && S.mode === "multiref")) { const boxes = lay.usable(); if (boxes.length) p.layout = boxes; }
  if (editOn()) p.moss_edit = "auto";
  if (fam() === "moss" && S.mode === "multiref" && refEngine() === "edit_lora") p.moss_edit = F("refMossFormat")?.value || "auto";
  if (fam() === "krea2" && S.mode === "multiref" && refEngine() === "edit_lora") {
    p.krea2_style = {
      mode: F("refKrea2Mode")?.value || "recommended",
      fit: F("refKrea2Fit")?.value || "crop",
      style_strength: parseFloat(F("refKrea2Str")?.value ?? "1.0") || 1.0,
      ref_k_strength: parseFloat(F("refKrea2RefK")?.value ?? "1.06") || 1.06,
      primary_reference: F("refKrea2Primary")?.value || "1",
      first_phase_ratio: parseFloat(F("refKrea2Ratio")?.value ?? "0.75") || 0.75,
    };
  }
  if (fam() === "moss" && F("mossTe").value === "4b") p.moss_te = "4b";
  if (isMossModel()) {
    const artists = (F("mossTardArtists")?.value || "").trim();
    const mix_mode = F("mossTardMix")?.value === "blend" ? "blend" : "concat";
    const defStr = isMossTard() ? 1.0 : 1.5;
    const strVal = parseFloat(F("mossTardStr")?.value ?? String(defStr));
    const strength = Number.isFinite(strVal) ? Math.min(2.5, Math.max(0, strVal)) : defStr;
    if (isMossTard() || artists) {
      p.mosstard = { artists, mix_mode, strength };
    }
    // 匯入的自訂工作流（wf:）若屬於 MOSS 家族且填了畫師，將畫師串自動併到正向提示詞最前
    if (fam() === "custom" && artists && !p.prompt.startsWith(artists)) {
      p.prompt = p.prompt ? `${artists},\n${p.prompt}` : artists;
    }
  }
  if (fam() === "custom") {
    // 工作流組：「工作流參數」面板改過的值（鍵是「節點編號.欄位」，後端最後套上）
    const ov = wfpanel.overrides(F("model").value.slice(3), S.mode);
    if (ov) p.wf_overrides = ov;
  }
  return p;
}

/** 導演台「用生成頁目前的設定」畫每段第一格：模型、加速 LoRA、負面詞、步數、CFG、取樣器、LoRA */
export function baseParams() {
  const p = collectParams();
  return { model: p.model, turbo_lora: p.turbo_lora, negative: p.negative, steps: p.steps, cfg: p.cfg,
    sampler: p.sampler, scheduler: p.scheduler, loras: p.loras, family: fam() };
}

const FORM_IDS = ["promptPrefix", "prompt", "promptSuffix", "mossTardArtists", "mossTardMix", "mossTardStr", "negative", "width", "height", "autoSize", "denoise", "ipMethod", "ipArea", "ipGrow", "ipBlur", "ipAnyBoundary", "ipPad", "upModelOn", "upModel", "upScale", "upSamOn", "upSamDenoise", "upSamHandOn", "upSamHandDenoise", "upNvOn", "upNvScale", "upNvQuality", "upNvStyle", "upNvIntensity", "upNvLocalTone", "upNvLocalStruct", "upNvOutputMix", "upRefine", "upDenoise",
  "khRawModel", "khTurboModel", "khSteps", "khSplit", "khRawCfg", "khTurboCfg", "khShift",
  "hiresOn", "hiresScale", "hiresDenoise", "hiresUpscaler", "ctrlOn", "ctrlType", "ctrlPre", "ctrlStr", "ctrlEnd", "ctrlInvert", "ctrlMossDepth", "ctrlMossColor", "mossTe", "refMossFormat", "refKrea2Mode", "refKrea2Fit", "refKrea2Str", "refKrea2RefK", "refKrea2Primary", "refKrea2Ratio", "refSnapStr", "refSnapFid", "refSnapRembg", "model", "steps", "cfg", "sampler", "scheduler", "turboLora", "seed", "count", "refPixels",
  "stripTarget", "stripKeep", "stripRefine", "stripDenoise", "stripMerge", "stripExtra", "stripTags", "sheetReq",
  "opTop", "opBottom", "opLeft", "opRight", "opFeather", "autoDetail", "detailDenoise"];

// 網頁剛打開時，模型、取樣器這些下拉選單還沒有選項（要等 onState 讀到清單）。
// 這時套進去的值先記在這裡，存表單時照用；不然會存成空字串，重新整理後模型被換回預設、步數卻留著
const pendingSel = {};

function collectForm() {
  rememberControlModels();
  const f = {
    mode: S.mode, refEngine: refEngine(), loras: S.loras, init: S.init, mask: S.mask, ctrl: S.ctrl, refs: refs.get(), sheetRef: S.sheetRef, layout: lay?.get() || [], locked: S.locked,
    controlModels: { ...S.controlModels }, controlPreModels: { ...S.controlPreModels },
  };
  for (const id of FORM_IDS) { const e = F(id); if (e) f[id] = e.type === "checkbox" ? e.checked : (id in pendingSel ? pendingSel[id] : e.value); }
  return f;
}

export function applyModeForm(f) {
  if (!f) return;
  for (const id of FORM_IDS) {
    if (!(id in f)) continue;
    const e = F(id);
    if (!e) continue;
    const val = id === "ipMethod" ? normalizeIpMethod(f[id]) : f[id];
    if (e.type === "checkbox") e.checked = !!val;
    else if (e.tagName === "SELECT" && val !== "" && val != null && ![...e.options].some((o) => o.value === String(val))) pendingSel[id] = val;
    else if (e.tagName === "SELECT" && (val === "" || val == null) && e.options.length > 0 && ![...e.options].some((o) => o.value === "")) { delete pendingSel[id]; }
    else { e.value = val; delete pendingSel[id]; }
  }
  if (!("promptPrefix" in f) && F("promptPrefix")) F("promptPrefix").value = "";
  if (!("promptSuffix" in f) && F("promptSuffix")) F("promptSuffix").value = "";
  S.loras = (f.loras || []).map((l) => ({ ...l }));
  if (f.ctrl !== undefined) S.ctrl = f.ctrl;
  if (f.controlModels && typeof f.controlModels === "object") S.controlModels = { ...f.controlModels };
  if (f.controlPreModels && typeof f.controlPreModels === "object") S.controlPreModels = { ...f.controlPreModels };
  if (f.init !== undefined) S.init = f.init;
  if (f.mask !== undefined) S.mask = f.mask;
  if (f.refEngine !== undefined) setRefEngine(f.refEngine);
  if (f.refs !== undefined) refs.set(f.refs);
  if (f.sheetRef !== undefined) { S.sheetRef = f.sheetRef; showSheetRef(); }
  if (f.layout !== undefined) { lay.set(f.layout); layCount(); }
  if (f.locked !== undefined) { S.locked = Array.isArray(f.locked) ? f.locked : []; renderLocked(); }
  for (const o of $$("#page-gen output, #page-taglib output")) { const inp = o.closest("div, section")?.querySelector("input[type=range]"); if (inp) o.textContent = inp.value; }
  if (F("upRefineRow") && F("upRefine")) F("upRefineRow").hidden = !F("upRefine").checked;
  if (F("stripRefineRow") && F("stripRefine")) F("stripRefineRow").hidden = !F("stripRefine").checked;
  if (F("ipPadRow") && F("ipArea")) F("ipPadRow").hidden = F("ipArea").value !== "masked";
  if (app.state) S.family = fam();
  fillControlModels();
  renderLoras(); showCtrl(); modelHint();
  if (F("hiresBox")) F("hiresBox").hidden = true;
  if (F("controlBox") && f.ctrlOn !== undefined) F("controlBox").open = !!f.ctrlOn;
  if (F("detailBox")) F("detailBox").hidden = true;
  syncUpscaleUI();
}

function applyForm(f) {
  const target = f.mode || "txt2img";
  S.mode = target;
  applyModeForm(f);
  if (app.state) S.family = fam();
  setMode(target);
}

const save = () => {
  const currentForm = collectForm();
  store.set("form", currentForm);
  if (S.mode) {
    const mf = getModeForms();
    mf[S.mode] = currentForm;
    store.set("modeForms", mf);
  }
  promptx.refresh?.();
};

// 鎖定角色標籤列：換模型、動參考圖時滑過去看的全文跟著變
function renderLocked() {
  lk.render(F("lkRow"), S.locked, { fam: fam(), refNames: S.mode === "multiref" ? refs.get().map((r) => r.name) : [],
    onRemove: (id) => { S.locked = S.locked.filter((c) => c.id !== id); renderLocked(); save(); } });
}

function restore() {
  const hadPromptMig = store.get("modelPromptsVer", 0) >= MODEL_PROMPTS_VER;
  migrateModelPrompts();
  const d = {
    promptPrefix: MODEL_PROMPTS.anima.promptPrefix,
    prompt: "1girl, solo, ",
    promptSuffix: "",
    mossTardArtists: "", mossTardMix: "concat", mossTardStr: 1.0,
    negative: MODEL_PROMPTS.anima.negative,
    width: 1024, height: 1536, autoSize: true, denoise: 0.6,
    ipMethod: "dedicated", ipArea: "full", ipGrow: 8, ipBlur: 10, ipAnyBoundary: 0, ipPad: 128, upScale: "2", upSamHandOn: false, upSamHandDenoise: 0.4, upDenoise: 0.3,
    hiresScale: 1.5, hiresDenoise: 0.4, ctrlType: "any", ctrlPre: "canny", ctrlStr: 1, ctrlEnd: 1, ctrlInvert: true, ctrlMossDepth: true, ctrlMossColor: true, mossTe: "9b",
    stripTarget: "female", stripKeep: "all", stripRefine: true, stripDenoise: 0.35, stripMerge: true, stripExtra: "", stripTags: "", sheetReq: "",
    opTop: 0, opBottom: 0, opLeft: 0, opRight: 0, opFeather: 40, autoDetail: false, detailDenoise: 0.4,
    steps: 8, cfg: 1, count: "4", mode: "txt2img",
    khSteps: 8, khSplit: 2, khRawCfg: 2.5, khTurboCfg: 1, khShift: 1.15,
  };
  const saved = store.get("form", {});
  const activeMode = saved.mode || d.mode;
  const mf = getModeForms();
  if (!mf[activeMode] && Object.keys(saved).length > 0) {
    mf[activeMode] = { ...d, ...saved };
    store.set("modeForms", mf);
  }
  if (!hadPromptMig) {
    let mfChanged = false;
    for (const m of Object.keys(mf)) {
      if (mf[m]?.negative?.trim?.() === LEGACY_ANIMA_NEG) {
        mf[m] = { ...mf[m], negative: MODEL_PROMPTS.anima.negative };
        mfChanged = true;
      }
    }
    if (mfChanged) store.set("modeForms", mf);
    if (saved.negative?.trim?.() === LEGACY_ANIMA_NEG) saved.negative = MODEL_PROMPTS.anima.negative;
  }
  // 一次性溫和遷移：舊版圖生圖預設 autoSize=true（強行縮到 1.5MP），新版改為預設不選尺寸、按原圖尺寸
  if (!store.get("img2imgOrigSizeMigrated", false)) {
    store.set("img2imgOrigSizeMigrated", true);
    if (mf.img2img && mf.img2img.autoSize === true) {
      mf.img2img = { ...mf.img2img, autoSize: false, width: "", height: "" };
      store.set("modeForms", mf);
    }
    if (saved.mode === "img2img" && saved.autoSize === true) {
      saved.autoSize = false;
      saved.width = "";
      saved.height = "";
    }
  }
  // 一次性溫和遷移：更新局部重繪兩檔預設參數（專用重繪 8 / 0，一般重繪 4 / 10 / 128）
  if (!store.get("inpaintDefaultsV2Migrated", false)) {
    store.set("inpaintDefaultsV2Migrated", true);
    const patchIp = (obj) => {
      if (!obj) return obj;
      const m = normalizeIpMethod(obj.ipMethod);
      return { ...obj, ipBlur: 10, ipPad: 128, ipAnyBoundary: 0, ipGrow: INPAINT_DEFAULTS[m].ipGrow };
    };
    if (mf.inpaint) {
      mf.inpaint = patchIp(mf.inpaint);
      store.set("modeForms", mf);
    }
    if (saved.mode === "inpaint") {
      Object.assign(saved, patchIp(saved));
    }
  }
  const modeData = mf[activeMode] || saved;
  applyForm({ ...d, ...modeData, mode: activeMode });
}

// 從圖庫或圖片讀到的參數套回表單
// 舊圖、API 送的 turbo_lora: true（＝「用預設的加速 LoRA」）→ 這台電腦上實際有的那一顆：官方的優先，沒有就清單第一顆，都沒有就空白。
// 2026-11-10 以前寫死 v0.2 的檔名，這台沒有那顆檔時選單默默落回「不使用」
function defTurbo() {
  const list = app.state?.models?.turbo_loras || [];
  return (list.find((t) => /anima-turbo-lora/i.test(t.name)) || list[0])?.name || "";
}

export function applyParams(p, withMode = true) {
  if (!p) return toast("這張圖沒有可用的生成參數", "err");
  const targetMode = ["img2img", "inpaint", "outpaint", "upscale", "strip", "sheet", "multiref", "krea2_hybrid"].includes(p.mode) ? p.mode : "txt2img";
  if (withMode && S.mode !== targetMode) setMode(targetMode);
  const set = (id, v) => {
    const e = F(id);
    if (v === undefined || v === null || !e) return;
    if (e.tagName === "SELECT" && ![...e.options].some((o) => o.value === String(v))) return;
    e.value = v;
  };
  set("promptPrefix", p.promptPrefix || "");
  set("prompt", p.prompt || "");
  set("promptSuffix", p.promptSuffix || "");
  if (p.mosstard && typeof p.mosstard === "object") {
    set("mossTardArtists", p.mosstard.artists || "");
    set("mossTardMix", p.mosstard.mix_mode === "blend" ? "blend" : "concat");
    if (p.mosstard.strength != null) set("mossTardStr", p.mosstard.strength);
  }
  set("negative", p.negative); set("steps", p.steps); set("cfg", p.cfg);
  set("sampler", p.sampler); set("scheduler", p.scheduler); set("seed", p.seed);
  if (targetMode === "img2img") {
    if (p.size_mode === "original") {
      if (F("autoSize")) F("autoSize").checked = false;
      set("width", ""); set("height", "");
    } else if (p.size_mode === "auto") {
      if (F("autoSize")) F("autoSize").checked = true;
    } else if (p.width && p.height) {
      if (F("autoSize")) F("autoSize").checked = false;
      set("width", p.width); set("height", p.height);
    }
  } else if (p.width && p.height && p.mode !== "upscale") {
    set("width", p.width); set("height", p.height);
  }
  const modelMissing = p.model && ![...F("model").options].some((o) => o.value === p.model);
  if (p.model && !modelMissing) F("model").value = p.model;
  // 工作流組做的圖：「工作流參數」面板改過的值也帶回來
  if (p.wf_overrides && (p.model || "").startsWith("wf:")) wfpanel.setOverrides(p.model.slice(3), p.mode || "txt2img", p.wf_overrides);
  F("turboLora").value = p.turbo_lora === true ? defTurbo() : (p.turbo_lora || "");
  S.family = fam();
  S.loras = (p.loras || []).map((l) => ({ ...l, enabled: true }));
  if (p.hires) { F("hiresOn").checked = !!p.hires.enabled; set("hiresScale", p.hires.scale); set("hiresDenoise", p.hires.denoise); }
  if (p.denoise != null) set("denoise", p.denoise);
  // 局部重繪、放大、多圖參考、構圖控制的細項也照那張圖還原（以前只還原重繪幅度：遮罩擴張／柔化／內距回到表單預設，重畫範圍跟原圖不一樣）
  if (p.inpaint && typeof p.inpaint === "object") {
    set("ipMethod", normalizeIpMethod(p.inpaint.method)); set("ipArea", p.inpaint.area); set("ipGrow", p.inpaint.grow); set("ipBlur", p.inpaint.blur); set("ipPad", p.inpaint.padding);
    if (p.inpaint.boundary_redraw_px != null) set("ipAnyBoundary", p.inpaint.boundary_redraw_px);
    syncInpaintUI();
  }
  if (p.upscale && typeof p.upscale === "object") {
    set("upModel", p.upscale.upscaler); set("upScale", p.upscale.scale); set("upDenoise", p.upscale.denoise);
    if (p.upscale.refine != null) F("upRefine").checked = !!p.upscale.refine;
  }
  if (p.ref_pixels) set("refPixels", p.ref_pixels);
  if (p.mode === "multiref") {
    setRefEngine(p.ref_engine === "snapref" ? "snapref" : "edit_lora");
    if (p.snapref && typeof p.snapref === "object") {
      if (p.snapref.strength != null) set("refSnapStr", p.snapref.strength);
      if (p.snapref.fidelity != null) set("refSnapFid", p.snapref.fidelity);
      if (p.snapref.rembg != null && F("refSnapRembg")) F("refSnapRembg").checked = !!p.snapref.rembg;
    }
  }
  if (p.control && !Array.isArray(p.control) && p.control.enabled) {
    set("ctrlType", p.control.type); set("ctrlPre", p.control.preprocess); set("ctrlStr", p.control.strength); set("ctrlEnd", p.control.end);
    if (p.control.invert != null) F("ctrlInvert").checked = !!p.control.invert;
    if (p.control.type && p.control.model) S.controlModels[p.control.type] = p.control.model;
    if (p.control.preprocess && p.control.preprocess_model) S.controlPreModels[p.control.preprocess] = p.control.preprocess_model;
    fillControlModels();
  }
  if (p.strip) {
    set("stripTarget", p.strip.target); set("stripKeep", p.strip.keep); set("stripDenoise", p.strip.refine_denoise);
    set("stripExtra", p.strip.extra); set("stripTags", p.strip.tags);
    F("stripRefine").checked = p.strip.refine !== false; F("stripMerge").checked = p.strip.merge !== false;
    if (F("stripRefineRow") && F("stripRefine")) F("stripRefineRow").hidden = !F("stripRefine").checked;
  }
  if (p.sheet) set("sheetReq", p.sheet.req);
  if (p.outpaint) { set("opTop", p.outpaint.top); set("opBottom", p.outpaint.bottom); set("opLeft", p.outpaint.left); set("opRight", p.outpaint.right); set("opFeather", p.outpaint.feather); }
  if (p.krea2_hybrid) {
    set("khRawModel", p.krea2_hybrid.raw_model); set("khTurboModel", p.krea2_hybrid.turbo_model);
    set("khSteps", p.krea2_hybrid.steps); set("khSplit", p.krea2_hybrid.split_step);
    set("khRawCfg", p.krea2_hybrid.raw_cfg); set("khTurboCfg", p.krea2_hybrid.turbo_cfg);
    set("khShift", p.krea2_hybrid.shift);
  }
  lay.set(p.layout || []); layCount();  // 重用參數＝重現那張圖：沒有框的圖會把框清掉
  if (p.layout?.length) F("layBox").open = true;
  renderLoras(); modelHint(); syncSize();
  for (const o of $$("#page-gen output, #page-taglib output")) { const inp = o.closest("div, section")?.querySelector("input[type=range]"); if (inp) o.textContent = inp.value; }
  if (p.mode === "multiref" && p.refs) refs.set(p.refs.map((r) => ({ name: r.image, width: r.width, height: r.height, role: r.role || "person" })));
  // 文生圖、ComfyUI 匯入的、沒標模式的 → 文生圖；其餘（圖生圖、局部重繪、放大、一鍵脫衣、四視圖、多圖參考）照原模式還原（輸入圖要自己再放一次）

  pe.restore(p);
  save();
  if (modelMissing) toast(`已套用參數，但模型「${String(p.model).replace(/\.safetensors$/, "")}」不在這台電腦：維持目前的模型，步數和 CFG 是那顆模型的，可能不合`, "err");
  else toast("已套用參數（種子也一併帶入，要換構圖請按「隨機」）", "ok");
}

// ---------------------------------------------------------------- 提示詞庫的整套設定
// 存：目前表單（不含輸入圖、控制圖、種子）
function libSnapshot() {
  const f = collectForm();
  delete f.init; delete f.ctrl; delete f.seed;
  return JSON.parse(JSON.stringify(f));
}

// 套用：整套換掉；這台電腦沒有的模型、取樣器之類維持目前的，回傳提醒
function applyLibSet(data) {
  const f = { ...data }, warn = [];
  for (const id of FORM_IDS) {
    const e = F(id);
    if (!e) continue;
    if (!(id in f) || e.tagName !== "SELECT" || [...e.options].some((o) => o.value === String(f[id]))) continue;
    if (id === "model") warn.push(`模型「${f[id]}」不在這台電腦上，模型維持目前的`);
    else if (id === "turboLora" && f[id]) warn.push(`加速 LoRA「${f[id]}」不在這台電腦上，改成不使用`);
    if (id === "turboLora") f[id] = ""; else delete f[id];
  }
  const have = new Set((app.state?.models?.loras || []).map((l) => l.name));
  const miss = have.size ? (f.loras || []).filter((l) => !have.has(l.name)).map((l) => l.name.replace(/\.safetensors$/, "")) : [];
  if (miss.length) warn.push(`找不到這些 LoRA：${miss.join("、")}`);
  applyForm(f);
  save();
  library.fillPickers();
  return warn;
}

// 圖片的生成參數 → 表單格式（「存到提示詞庫」用，不會動到目前的表單）
function paramsToForm(p) {
  const keepMode = ["multiref", "img2img", "inpaint", "outpaint", "upscale", "strip", "sheet", "krea2_hybrid"].includes(p.mode);
  const f = { mode: keepMode ? p.mode : "txt2img", loras: (p.loras || []).map((l) => ({ ...l, enabled: true })) };
  const put = (k, v) => { if (v !== undefined && v !== null) f[k] = v; };
  put("promptPrefix", p.promptPrefix);
  put("prompt", p.prompt);
  put("promptSuffix", p.promptSuffix);
  put("negative", p.negative); put("steps", p.steps); put("cfg", p.cfg);
  put("sampler", p.sampler); put("scheduler", p.scheduler); put("model", p.model);
  if (p.mode === "img2img") {
    if (p.size_mode === "original") { f.autoSize = false; f.width = ""; f.height = ""; }
    else if (p.size_mode === "auto") { f.autoSize = true; }
    else if (p.width && p.height) { f.autoSize = false; f.width = p.width; f.height = p.height; }
  } else if (p.width && p.height && p.mode !== "upscale") { f.width = p.width; f.height = p.height; }
  f.turboLora = p.turbo_lora === true ? defTurbo() : (p.turbo_lora || "");
  if (p.hires) { f.hiresOn = !!p.hires.enabled; put("hiresScale", p.hires.scale); put("hiresDenoise", p.hires.denoise); }
  if (p.mode === "img2img" && p.denoise != null) f.denoise = p.denoise;
  if (p.strip) {
    put("stripTarget", p.strip.target); put("stripKeep", p.strip.keep); put("stripDenoise", p.strip.refine_denoise);
    put("stripExtra", p.strip.extra); put("stripTags", p.strip.tags);
    f.stripRefine = p.strip.refine !== false; f.stripMerge = p.strip.merge !== false;
  }
  if (p.sheet) put("sheetReq", p.sheet.req);
  if (p.outpaint) Object.assign(f, { opTop: p.outpaint.top, opBottom: p.outpaint.bottom, opLeft: p.outpaint.left, opRight: p.outpaint.right, opFeather: p.outpaint.feather });
  if (p.control && !Array.isArray(p.control) && p.control.enabled) {
    f.ctrlOn = true;
    put("ctrlType", p.control.type); put("ctrlPre", p.control.preprocess);
    put("ctrlStr", p.control.strength); put("ctrlEnd", p.control.end);
    if (p.control.invert != null) f.ctrlInvert = !!p.control.invert;
    if (p.control.type && p.control.model) f.controlModels = { [p.control.type]: p.control.model };
    if (p.control.preprocess && p.control.preprocess_model) f.controlPreModels = { [p.control.preprocess]: p.control.preprocess_model };
  }
  if (p.layout?.length) f.layout = p.layout;
  if (p.mode === "multiref" && p.refs) f.refs = p.refs.map((r) => ({ name: r.image, width: r.width, height: r.height }));
  if (p.mode === "multiref" && p.ref_engine) f.refEngine = p.ref_engine;
  if (p.mode === "multiref" && p.snapref) {
    put("refSnapStr", p.snapref.strength); put("refSnapFid", p.snapref.fidelity);
    if (p.snapref.rembg != null) f.refSnapRembg = !!p.snapref.rembg;
  }
  if (p.mode === "multiref" && p.moss_edit) f.refMossFormat = p.moss_edit;
  if (p.mode === "multiref" && p.krea2_style) {
    put("refKrea2Mode", p.krea2_style.mode); put("refKrea2Fit", p.krea2_style.fit);
    put("refKrea2Str", p.krea2_style.style_strength); put("refKrea2RefK", p.krea2_style.ref_k_strength);
    put("refKrea2Primary", p.krea2_style.primary_reference); put("refKrea2Ratio", p.krea2_style.first_phase_ratio);
  }
  if (p.mode === "krea2_hybrid" && p.krea2_hybrid) {
    put("khRawModel", p.krea2_hybrid.raw_model); put("khTurboModel", p.krea2_hybrid.turbo_model);
    put("khSteps", p.krea2_hybrid.steps); put("khSplit", p.krea2_hybrid.split_step);
    put("khRawCfg", p.krea2_hybrid.raw_cfg); put("khTurboCfg", p.krea2_hybrid.turbo_cfg);
    put("khShift", p.krea2_hybrid.shift);
  }
  return f;
}

// ---------------------------------------------------------------- 生成
async function generate() {
  if (S.mode === "tagger") {
    if (!S.init?.name) return toast("請先放入一張圖片", "err");
    await taggerMode.runTagger(true);
    return;
  }
  refreshGenNode();  // 排隊數隨時在變：按生成前先更新一次（不用等）
  if (F("genBtn").disabled) return;  // 連按兩下：第一下還在等狀態、等 AI 改寫
  if (!app.state) {  // 剛打開網頁、狀態還沒讀到
    F("genBtn").disabled = true;
    try { await app.refreshState(); } finally { F("genBtn").disabled = false; }
  }
  if (!app.state?.online) return toast("ComfyUI 沒有連線：點狀態列的系統狀態，按「重開 ComfyUI」", "err");
  if (F("genBtn").disabled) return;
  if (S.mode === "rembg") {
    if (!S.init?.name) return toast("請先放入一張圖片", "err");
    const btn = F("genBtn");
    btn.disabled = true;
    try {
      const m = await taggerMode.refreshRembgStatus(true);
      if (!m?.bg) return toast(`缺少去背模型 ${m?.bg_name || "birefnet.safetensors"}`, "err");
      const q = { mode: "rembg", model: F("model")?.value || "", init_image: S.init.name, prompt: "", negative: "", seed: 0 };
      const nodeWrap = F("genNodeWrap");
      if (nodeWrap && !nodeWrap.hidden && F("genNode").value) q.node = F("genNode").value;
      const r = await api("/api/generate", { json: { count: 1, params: q } });
      for (const j of r.jobs) {
        S.pending.set(j.job, { seed: j.seed, autoDetail: false, detailDenoise: 0, mode: "rembg" });
      }
      S.lastSeed = r.jobs[0]?.seed;
      renderStrip();
    } catch (e) {
      toast("去背失敗：" + e.message, "err");
    } finally {
      btn.disabled = false;
    }
    return;
  }
  F("genBtn").disabled = true;
  let ok;
  // 一鍵脫衣、四視圖、放大不用提示詞框，也就不跑 AI 改寫
  try {
    await loras.waitLmSync?.(500);
    // 隨機頁的隨機產生器勾了「每次生成前重抽」：先抽一組套進提示詞，再照常跑 AI 改寫（只在隨機頁按生成時）
    if (app.page === "taglib" && S.mode !== "strip" && S.mode !== "sheet" && S.mode !== "upscale") {
      await taglibPage.beforeGenerate();
    }
    ok = S.mode === "strip" || S.mode === "sheet" || S.mode === "upscale" || await pe.beforeGenerate();
  } finally { F("genBtn").disabled = false; }
  if (!ok) return;
  const p = collectParams();
  if (fam() === "custom") {
    const w = wfSet();
    if (!w) return toast("找不到這組工作流（可能在設定頁被刪掉了）：請在模型選單重新選一個", "err");
    if (!w.modes.includes(S.mode))
      return toast(`「${w.name}」沒有${modeName[S.mode] || S.mode}的工作流：換一個模式，或到「設定 → 模型與工作流」補匯入一個`, "err");
  }
  if (S.mode === "outpaint" && !Object.values(opVals()).some((v) => v > 0)) return toast("擴圖：至少填一邊要往外擴幾像素（或按下面的快捷鈕）", "err");
  const refNames = () => (S.mode === "multiref" ? refs.get().map((r) => r.name) : []);
  // 一鍵脫衣、四視圖沒有提示詞框，不接
  const full = (text) => fullPrompt(text);
  if (S.mode === "multiref") {
    if (fam() === "custom") {
      if (!refs.get().length) return toast("請先加入至少一張參考圖", "err");
    } else if (refEngine() === "snapref") {
      if (fam() !== "moss") return toast("SnapRef 多圖參考僅支援 MOSS-Image 模型", "err");
      const n = refs.get().length;
      if (!n) return toast("請先加入至少一張參考圖", "err");
      if (n > 4) return toast("SnapRef 多圖參考最多支援 4 張參考圖，請先移除多餘參考圖", "err");
    } else {
      if (fam() !== "moss" && fam() !== "krea2") return toast("編輯 LoRA 多圖參考僅支援 MOSS-Image 與 Krea 2 模型", "err");
      if (fam() === "krea2") {
        const n = refs.get().length;
        if (!n) return toast("請先加入至少一張參考圖", "err");
        if (n > 2) return toast("Krea 2 風格參考最多支援 2 張參考圖，請先移除多餘參考圖", "err");
      } else {
        const bad = refs.check(full(p.prompt));
        if (bad) return toast(bad, "err");
        if (!hasMossEditLora()) {
          if (mossEditLoraInList()) {
            mountMossEditLora();
            p.loras = collectParams().loras;
            toast("已自動掛載 MOSS 編輯 LoRA", "ok");
          } else if (typeof confirm === "function" && confirm("尚未掛載 MOSS 編輯 LoRA（chinoll/Moss-Image-Edit），按「確定」自動下載（約 297 MB），或按「取消」仍照目前設定送出。")) {
            mountMossEditLora(() => toast("下載好了，再按一次生成", "ok"));
            return;
          }
        }
      }
    }
  } else if (S.mode === "krea2_hybrid") {
    if (!p.krea2_hybrid?.raw_model || !p.krea2_hybrid?.turbo_model) return toast("Krea 2 Hybrid 需要同時選擇 Raw 模型與 Turbo 模型（請確認 diffusion_models 資料夾裡有 Krea 2 模型）", "err");
  } else if (S.mode === "booru") {
    if (!p.init_image && !p.prompt) return toast("畫廊模式：請先在畫廊點選圖片設為輸入圖，或選取標籤填入提示詞", "err");
  } else if (S.mode !== "txt2img" && !p.init_image) return toast("請先放入一張圖片", "err");
  if (S.mode === "inpaint" && !p.mask) return toast("請先按「畫遮罩」塗出要重繪的區域", "err");
  if (p.control?.enabled && !p.control.image) return toast("構圖控制需要一張控制圖", "err");
  if (fam() === "moss" && F("mossTe").value === "4b" && !(await have4b())) return;
  if (S.mode === "sheet") {
    if (!p.sheet.req) return toast("請先寫「修改要求」，或從常用要求挑一個", "err");
    if (/[图圖]\s*2/.test(p.sheet.req) && !p.sheet.ref) return toast("要求裡提到圖2，請先放服裝參考圖", "err");
  }
  // 模型清單的名稱可能帶子資料夾（qwen/xxx.safetensors）：比檔名
  const hasQwenTurbo = Object.keys(app.state?.models?.unet_family || {}).some((k) => k.split(/[\\/]/).pop() === "qwen_image_2.1_turbo_int8_convrot.safetensors");
  if ((S.mode === "strip" || S.mode === "sheet") && !hasQwenTurbo && fam() !== "qwen21")
    return toast(modeName[S.mode] + "要用 Qwen 2.1 官方 Turbo（qwen_image_2.1_turbo_int8_convrot），模型清單裡找不到", "err");
  if (S.mode === "upscale") {
    const samFaceOn = !!F("upSamOn")?.checked;
    const samHandOn = !!F("upSamHandOn")?.checked;
    const refineOn = !!F("upRefine")?.checked;
    const modelOn = F("upModelOn") ? F("upModelOn").checked : true;
    const nvOn = !!F("upNvOn")?.checked;
    if (!samFaceOn && !samHandOn && !refineOn && !modelOn && !nvOn) {
      return toast("請至少開啟「SAM 修臉」、「SAM 修手」、「AI 精修細節」、「模型放大」或「N 卡放大」其中一項", "err");
    }
    const samFaceDenoise = +(F("upSamDenoise")?.value || 0.4);
    const samHandDenoise = +(F("upSamHandDenoise")?.value || 0.4);
    const refineDenoise = +(F("upDenoise")?.value || 0.3);
    const upscaleCfg = { ...p.upscale, refine: refineOn, denoise: refineDenoise, model_on: modelOn, nv_on: nvOn };
    const nodeWrap = F("genNodeWrap");
    const nodeName = nodeWrap && !nodeWrap.hidden && F("genNode").value ? F("genNode").value : null;
    if (samFaceOn || samHandOn) {
      const pipeline = [];
      if (samFaceOn) pipeline.push({ kind: "detail", what: "face", denoise: samFaceDenoise });
      if (samHandOn) pipeline.push({ kind: "detail", what: "hand", denoise: samHandDenoise });
      if (refineOn || modelOn || nvOn) pipeline.push({ kind: "upscale", upscale: upscaleCfg });
      const [first, ...rest] = pipeline;
      await play.detailFromInput(S.init, first.what, first.denoise, rest, nodeName);
      return;
    }
    const q = play.buildUpscaleParams(S.init?.params || null, baseParams(), p.init_image, upscaleCfg);
    if (nodeName) q.node = nodeName;
    const btn = F("genBtn");
    btn.disabled = true;
    try {
      const r = await api("/api/generate", { json: { params: q, count: 1 } });
      for (const j of r.jobs) {
        S.pending.set(j.job, {
          seed: j.seed,
          autoDetail: false,
          detailDenoise: samFaceDenoise,
          sourceParams: S.init?.params || null,
          mode: "upscale",
        });
      }
      S.lastSeed = r.jobs[0]?.seed;
      renderStrip();
    } catch (e) {
      toast("無法開始放大：" + e.message, "err");
    } finally {
      btn.disabled = false;
    }
    return;
  }
  const count = S.mode === "upscale" ? 1 : +F("count").value;
  const btn = F("genBtn");
  btn.disabled = true;
  try {
    const q = { ...p, prompt: full(p.prompt) };
    // 「送到」下拉在看的節點（顯示中才有值）：沒給＝後端自動分配
    const nodeWrap = F("genNodeWrap");
    if (nodeWrap && !nodeWrap.hidden && F("genNode").value) q.node = F("genNode").value;
    const r = await api("/api/generate", { json: { params: q, count } });
    for (const j of r.jobs) S.pending.set(j.job, { seed: j.seed, autoDetail: false, detailDenoise: +F("detailDenoise")?.value, mode: S.mode });
    S.lastSeed = r.jobs[0]?.seed;
    renderStrip();
    if (r.jobs[0]?.skipped_loras?.length) skippedToast(r.jobs[0].skipped_loras);
    // 開了卻不會生效的設定（後端 ignored_notes）：照樣會畫，但要講
    if (r.jobs[0]?.notes?.length) toast(r.jobs[0].notes.join("\n"), "err");
    promptx.remember(p.prompt, p.model);
  } catch (e) {
    toast("無法開始生成：" + e.message, "err");
  } finally {
    btn.disabled = false;
  }
}

// 後端因為模型家族不合而略過的 LoRA（生成頁的清單已經先擋掉大部分，這裡是兩邊判斷不一樣的時候）
function skippedToast(names) {
  const list = names.map((n) => n.replace(/\.(safetensors|pt|ckpt)$/i, "")).join("、");
  const w = fam() === "custom" ? wfSet() : null;
  const target = w ? `工作流「${w.name}」${wfFam() ? `（${famShort(wfFam())}）` : ""}` : "目前的模型";
  toast(`這些 LoRA 的模型家族跟${target}不合，這次沒有用上：${list}`, "err");
}

export function onStart(job) {
  // 自己的任務正在跑時，別頁（助手、導演台、漫畫台，或另一台工作節點）的任務開始不要蓋掉它：
  // 蓋掉的話自己那張畫完時對不上，「生成中」收不掉。自己的任務可能比送出的回應早一步開始，所以沒在跑自己的就照記
  if (!S.pending.has(job) && S.pending.has(S.running)) return;
  S.running = job;
  if (S.pending.has(job)) { F("liveBadge").hidden = false; F("liveStep").textContent = ""; }
}

export function onProgress(m) {
  if (S.pending.has(m.job)) F("liveStep").textContent = `${m.value}/${m.max}`;
}

export function onPreview(blob) {
  if (!S.pending.has(S.running)) return;
  if (S.previewUrl) URL.revokeObjectURL(S.previewUrl);
  S.previewUrl = URL.createObjectURL(blob);
  const img = F("viewImg");
  img.src = S.previewUrl;
  img.classList.add("on");
  F("viewEmpty").hidden = true;
}

export function onImage(job, rec) {
  if (!S.pending.has(job)) return;  // 只收從生成頁送出的圖；助手、導演台、漫畫台的圖不要混進幻燈片
  S.results.unshift(rec);
  if (S.results.length > 200) S.results.pop();
  show(rec);
  renderStrip();
}

/** ws 斷線重連後跟後端的任務清單對帳：斷線那段時間跑完的任務，finish／image 事件收不到，
 *  「等待中」的格子和「生成中」標記會永遠卡著（2026-11-10 以前只能按「全停」，那會真的清掉佇列） */
export async function reconcile() {
  if (!S.pending.size) return;
  let jobs;
  try { jobs = (await api("/api/jobs?limit=300")).jobs; } catch { return; }
  const by = new Map(jobs.map((j) => [j.id, j]));
  let gone = 0;
  for (const id of [...S.pending.keys()]) {
    const j = by.get(id);
    if (j && (j.status === "queued" || j.status === "running")) continue;
    S.pending.delete(id);
    gone++;
    if (id === S.running) S.running = null;
  }
  if (!gone) return;
  if (!S.running) F("liveBadge").hidden = true;
  renderStrip();
  toast("連線中斷的那段時間有任務結束了：畫好的圖在圖庫", "ok");
}

export function onFinish(m) {
  if (!S.pending.has(m.job)) return;
  S.pending.delete(m.job);
  if (m.job === S.running) { S.running = null; F("liveBadge").hidden = true; }
  if (m.status === "error") toast("生成失敗：" + (m.error || "沒有收到原因：點狀態列的系統狀態看看，或看資料夾裡的 data\\logs\\comfyui.log 最後幾行"), "err");
  renderStrip();
}

function show(rec) {
  S.current = rec;
  const img = F("viewImg"), vid = F("viewVid"), isVid = isVideo(rec);
  img.classList.toggle("on", !isVid);
  vid.hidden = !isVid;
  if (isVid) { img.removeAttribute("src"); vid.src = `/img/${rec.id}`; vid.play().catch(() => {}); }
  else { vid.pause(); vid.removeAttribute("src"); img.src = `/img/${rec.id}`; }
  img.classList.toggle("alpha", rec.mode === "rembg");  // 去背的透明圖墊棋盤格（play.css）
  for (const a of IMAGE_ONLY_ACTS) $$(`#viewActions [data-act="${a}"]`).forEach((b) => (b.hidden = isVid));
  for (const a of VIDEO_ONLY_ACTS) $$(`#viewActions [data-act="${a}"]`).forEach((b) => (b.hidden = !isVid));
  F("viewEmpty").hidden = true;
  F("viewActions").hidden = false;
  const ls = (rec.params?.loras || []).map((x) => `${(x.name || "").replace(/\.safetensors$/, "")} ${x.strength}`);
  F("viewMeta").textContent = `${modeName[rec.mode] || rec.mode}・${rec.width}×${rec.height}・種子 ${rec.seed ?? "-"}` + (ls.length ? `・LoRA：${ls.join("、")}` : "・未用 LoRA") + (rec.gen_seconds != null ? `・花了 ${fmtSecs(rec.gen_seconds)}` : "");
  deck.showImage(rec);
  const dl = $("#viewActions [data-act=download]");
  dl.href = `/img/${rec.id}`;
  dl.download = rec.filename;
  $("#viewActions [data-act=fav]").textContent = rec.fav ? "★ 已收藏" : "☆ 收藏";
  $$("#strip img").forEach((i) => i.classList.toggle("sel", +i.dataset.id === rec.id));
}

// ---------------------------------------------------------------- 本機檔案路徑與開啟資料夾
let cachedOutputDir = "E:\\AI\\ComfyUI-aki\\ComfyUI-aki-v1.6\\ComfyUI\\output";

export async function getComfyOutputDir() {
  if (cachedOutputDir) return cachedOutputDir;
  const comfyOrigin = (window.app?.state?.comfy_url || "http://127.0.0.1:8188").replace(/\/+$/, "");
  try {
    const stats = await fetch(`${comfyOrigin}/system_stats`, { signal: AbortSignal.timeout(2000) }).then((r) => r.json());
    const argv = stats?.system?.argv || [];
    const outIdx = argv.indexOf("--output-directory");
    if (outIdx !== -1 && argv[outIdx + 1]) {
      cachedOutputDir = argv[outIdx + 1].replace(/[\\/]+$/, "");
      return cachedOutputDir;
    }
    if (argv[0]) {
      const mainPath = argv[0].replace(/\\/g, "/");
      const dir = mainPath.substring(0, mainPath.lastIndexOf("/"));
      cachedOutputDir = (dir + "/output").replace(/\//g, "\\");
      return cachedOutputDir;
    }
  } catch (_) {}

  try {
    const d = await api("/api/models/dirs");
    if (d?.comfy_models) {
      const norm = d.comfy_models.replace(/\\/g, "/").replace(/\/models\/?$/, "");
      cachedOutputDir = (norm + "/output").replace(/\//g, "\\");
      return cachedOutputDir;
    }
  } catch (_) {}

  return "E:\\AI\\ComfyUI-aki\\ComfyUI-aki-v1.6\\ComfyUI\\output";
}

export async function resolveImageFilePath(rec) {
  if (!rec) return null;
  let filename = rec.filename;
  let subfolder = rec.subfolder;
  let isTrashed = rec.deleted === 1 || rec.trashed != null;
  if (!filename || (rec.id != null && rec.deleted === undefined && rec.trashed === undefined)) {
    try {
      const full = await api(`/api/image/${rec.id}`);
      if (!filename) filename = full?.filename;
      if (subfolder == null) subfolder = full?.subfolder;
      if (full) isTrashed = full.deleted === 1 || full.trashed != null;
    } catch (_) {}
  }
  if (!filename) return null;

  const outputDir = await getComfyOutputDir();
  if (isTrashed && rec.id != null) {
    return `${outputDir}\\AnimaWeb\\_trash\\${rec.id}_${filename}`.replace(/\\+/g, "\\");
  }
  const sub = subfolder ? `${subfolder}\\` : "";
  const fullPath = `${outputDir}\\${sub}${filename}`.replace(/\\+/g, "\\");
  return fullPath;
}

export async function openImageFolder(rec) {
  if (!rec) return;
  try {
    // 軌道 1 (主通道)：PaintDeck 原生 /api/image/{id}/reveal（獨立於 ComfyUI，自動區分正常圖庫與回收區 _trash 並精準選中圖檔）
    if (rec.id != null) {
      try {
        const r = await api(`/api/image/${rec.id}/reveal`, { method: "POST" }).catch(() => null);
        if (r && r.ok) {
          return;
        }
      } catch (_) {}
    }

    const fullPath = await resolveImageFilePath(rec);
    if (!fullPath) {
      toast("無法取得圖片路徑", "err");
      return;
    }

    // 軌道 2 (輔助通道)：嘗試呼叫本機端點精確高亮選中該圖檔
    try {
      const comfyOrigin = (window.app?.state?.comfy_url || "http://127.0.0.1:8188").replace(/\/+$/, "");
      const res = await fetch(`${comfyOrigin}/api/lm/open-file-location`, {
        method: "POST",
        headers: { "Content-Type": "text/plain" },
        body: JSON.stringify({ file_path: fullPath }),
        signal: AbortSignal.timeout(2000),
      });

      if (res.ok) {
        const data = await res.json().catch(() => ({}));
        if (data.success !== false) {
          return;
        }
      }
    } catch (_) {}

    // 軌道 3：終極保底，複製路徑至剪貼簿
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(fullPath).catch(() => {});
    }
    toast(`已複製圖片檔案路徑：${fullPath}`, "ok");
  } catch (err) {
    toast("開啟資料夾失敗：" + (err?.message || err), "err");
  }
}

let imageMenuEl = null;

export function closeImageMenu() {
  imageMenuEl?.remove();
  imageMenuEl = null;
}

if (typeof document !== "undefined") {
  document.addEventListener("pointerdown", (e) => {
    if (imageMenuEl && !imageMenuEl.contains(e.target)) closeImageMenu();
  }, true);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeImageMenu();
  });
}
if (typeof window !== "undefined") {
  window.addEventListener("scroll", closeImageMenu, true);
}

export function openImageContextMenu(e, rec) {
  closeImageMenu();
  if (!rec) return;

  const item = (label, fn, isPrimary = false) =>
    el("button", {
      type: "button",
      role: "menuitem",
      class: isPrimary ? "primary" : "",
      onclick: (ev) => {
        ev.stopPropagation();
        closeImageMenu();
        fn();
      },
    }, label);

  const dispName = rec.filename || `圖片 #${rec.id}`;

  const m = el(
    "div",
    {
      class: "play-menu image-context-menu",
      role: "menu",
      style: "z-index: 99999; min-width: 200px; box-shadow: 0 8px 28px rgba(0,0,0,.65), 0 0 0 1px var(--case-hi);",
    },
    el(
      "div",
      {
        class: "muted sm",
        style: "padding: 5px 9px 4px; font-weight: bold; border-bottom: 1px solid var(--edge, rgba(128,128,128,.2)); margin-bottom: 3px; max-width: 240px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;",
      },
      dispName
    ),
    item("📂 開啟儲存資料夾", () => openImageFolder(rec), true),
    item("📋 複製檔案路徑", async () => {
      const p = await resolveImageFilePath(rec);
      if (p) {
        navigator.clipboard?.writeText(p);
        toast(`已複製路徑：${p}`, "ok");
      }
    }),
    item("📋 複製提示詞", async () => {
      const full = await api(`/api/image/${rec.id}`).catch(() => rec);
      if (full?.prompt) {
        navigator.clipboard?.writeText(full.prompt);
        toast("已複製提示詞", "ok");
      } else {
        toast("無提示詞資料", "warn");
      }
    }),
    item("🔍 放大檢視", () => openLightboxRecord(rec, S.results)),
    item(rec.fav ? "★ 取消收藏" : "☆ 設為收藏", () => imageAction("fav", rec)),
    item("🗑️ 移到回收區", () => imageAction("delete", rec))
  );

  document.body.append(m);
  imageMenuEl = m;
  const mw = m.offsetWidth || 200, mh = m.offsetHeight || 220;
  const x = Math.max(8, Math.min(innerWidth - mw - 8, e.clientX));
  const y = Math.max(8, Math.min(innerHeight - mh - 8, e.clientY));
  m.style.left = `${x}px`;
  m.style.top = `${y}px`;
  m.querySelector("button")?.focus();
}

export function renderStrip() {
  const s = F("strip");
  s.innerHTML = "";
  for (let i = 0; i < S.pending.size; i++) s.append(el("div", { class: "pending" }, "等待中"));
  for (const r of S.results) {
    const cls = [S.current?.id === r.id && "sel", !stripSeen.has(r.id) && "new"].filter(Boolean).join(" ");
    s.append(el("img", {
      src: `/thumb/${r.id}`,
      "data-id": r.id,
      class: cls,
      title: `${r.filename || "圖片"}\n【點擊：在預覽區顯示】\n【右鍵：選單 / 開啟資料夾】\n【Shift+右鍵：直接在檔案總管開啟】`,
      onclick: () => show(r),
      oncontextmenu: (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (e.shiftKey || e.ctrlKey) openImageFolder(r);
        else openImageContextMenu(e, r);
      }
    }));
    stripSeen.add(r.id);
  }
}
// 幻燈片匣已經出現過的圖（只有新的一張播掉進來的動畫）
const stripSeen = new Set();

// ---------------------------------------------------------------- 圖片動作（預覽區與圖庫共用）
// r＝{name, width, height}（ComfyUI input 裡的檔名）：切到生成頁、換模式、放進輸入圖；局部重繪直接打開遮罩畫布
async function toInputWithParams(rec) {
  const r = await api("/api/to_input", { json: { id: rec.id } });
  if (!r.params && rec?.id != null) {
    try {
      const full = await api(`/api/image/${rec.id}`);
      if (full?.params && typeof full.params === "object") {
        r.params = { ...full.params, family: full.params.family || full.family || rec.family };
      }
    } catch { /* ignore */ }
  }
  return r;
}

export function useInput(act, r) {
  app.showPage("gen");
  setMode(act);
  setInit(r);
  if (act === "inpaint") mask.open(S.init, (m) => { S.mask = m; showInit(); });
}

export async function imageAction(act, rec, btn, quiet = false) {
  try {
    if (act === "reuse") {
      const full = await api(`/api/image/${rec.id}`);
      app.showPage("gen");
      applyParams(full.params);
    } else if (act === "img2img" || act === "inpaint" || act === "outpaint" || act === "upscale" || act === "strip" || act === "sheet") {
      useInput(act, await toInputWithParams(rec));
    } else if (act === "charsheet") {
      (await import("./charsheet.js")).open({ gallery: rec });
    } else if (act === "play") {
      play.menu(rec, btn);  // 擴圖、變體、修臉修手、差分、去背（play.js）
    } else if (act === "studio") {
      // 圖或影片放進剪輯台的素材區（剪輯台沒開會自動開）
      if (btn) btn.disabled = true;
      try { await api("/api/studio/import", { json: { id: rec.id } }); } finally { if (btn) btn.disabled = false; }
      toast("已放進剪輯台的素材區（導演 → 剪輯台，左上 Project）", "ok");
    } else if (act === "asset") {
      (await import("./assets.js")).saveFromGallery(rec);
    } else if (act === "lorapreview") {
      (await import("./loras.js")).previewFromImage(rec);
    } else if (act === "frames") {
      const studio = await import("./studio.js");
      studio.openFrames(rec);
    } else if (act === "multiref") {
      const r = await api("/api/to_input", { json: { id: rec.id } });
      if (S.mode !== "multiref") setMode("multiref");
      refs.add(r);
      if (!quiet) { app.showPage("gen"); toast(`已加入多圖參考（第 ${refs.get().length} 張）`, "ok"); }
    } else if (act === "video") {
      openVideo(rec);
    } else if (act === "lib") {
      const full = await api(`/api/image/${rec.id}`);
      if (!full.params || !Object.keys(full.params).length) return toast("這張圖沒有生成參數，沒辦法存成整套設定", "err");
      library.saveDialog({ kind: "set", data: paramsToForm(full.params), imageId: rec.id });
    } else if (act === "tagger") {
      tagger.open({ id: rec.id }, (text, replace) => { app.showPage("gen"); applyTags(text, replace); }, fam(), triggerWords);
    } else if (act === "fav") {
      rec.fav = rec.fav ? 0 : 1;
      await api(`/api/image/${rec.id}`, { json: { fav: !!rec.fav } });
      if (btn) btn.textContent = rec.fav ? "★ 已收藏" : "☆ 收藏";
      if (S.current?.id === rec.id) $("#viewActions [data-act=fav]").textContent = rec.fav ? "★ 已收藏" : "☆ 收藏";
    } else if (act === "open_folder") {
      await openImageFolder(rec);
    } else if (act === "delete") {
      if (!confirm("把這張圖移到回收區？（圖庫的「回收區」可以還原）")) return false;
      await api(`/api/image/${rec.id}`, { method: "DELETE" });
      forget([rec.id]);
      toast("已移到回收區", "ok");
      return "deleted";
    }
  } catch (e) {
    toast(e.message, "err");
  }
}

// ---------------------------------------------------------------- 讓圖動起來（內建 MiniMax H3，或設定裡匯入的 ComfyUI 影片工作流）
// 2026-10-30 LTX-2.3 退場：內建影片就是 H3（server\api_h3.rs 的 from_gen／submit_from_gen）
/** 內建影片模型的名字（寫在網頁這邊才會進英文字典） */
export const H3_NAME = "MiniMax H3（內建）";
/** 現在用的影片模型：{id, name, builtin, info, error}（info＝自訂工作流看懂的摘要，見 video_wf.rs） */
export async function videoEngine() {
  return (await videoEngines()).cur;
}
/** 全部的影片模型：{cur＝設定裡選的, builtin＝內建 H3, flows＝匯入的影片工作流（每筆跟 cur 同格式）} */
async function videoEngines() {
  const r = await api("/api/video/workflows");
  const builtin = { id: r.builtin.id, name: H3_NAME, builtin: true, info: null, error: "" };
  const flow = (w) => ({ id: w.id, name: w.name || w.id, builtin: false, info: w.info || null, pins: w.pins || [], media_slots: w.media_slots || w.info?.media_slots || [], error: w.error || "" });
  const flows = r.workflows.map(flow);
  const cur = r.engine === r.builtin.id ? builtin : flows.find((x) => x.id === r.engine) || { ...flow({ id: r.engine }), error: "找不到這個工作流" };
  return { cur, builtin, flows };
}

// vidSet＝設定裡選的影片模型；vidEng＝這次要用的（下拉可以臨時換成別的匯入工作流或內建 H3，不動設定）
let vidRec = null, vidEng = null, vidSet = null, vidAll = null, vidH3 = [];
let vidMedia = null, vidMediaEpoch = 0;
function paintVidMedia() {
  const epoch = ++vidMediaEpoch;
  F("vidMediaSlots")?.remove();
  vidMedia = null;
  if (!vidEng || vidEng.builtin || vidH3Model()) return;
  const all = store.get("vidMediaSlots", {}), id = vidEng.id;
  vidMedia = mediaSlotsControl({ engine: vidEng, values: all[id] || {},
    isCurrent: () => epoch === vidMediaEpoch && vidEng?.id === id && !vidH3Model(),
    onchange: (values) => { if (epoch !== vidMediaEpoch) return; const saved = store.get("vidMediaSlots", {}); saved[id] = values; store.set("vidMediaSlots", saved); } });
  vidMedia.element.id = "vidMediaSlots";
  F("vidParams").after(vidMedia.element);
}
/** 「動起來」指定了 H3 本機的哪顆模型：回傳模型檔名（空字串＝內建的自動挑，或設定裡的匯入工作流） */
const vidH3Model = () => (F("vidModel").value.startsWith("h3:") ? F("vidModel").value.slice(3) : "");
/** 這次走 H3（內建、或下拉指定了 H3 模型） */
const vidIsH3 = () => !!vidEng?.builtin || !!vidH3Model();

// 影片模型下拉：設定裡的（H3 自動挑或自訂工作流）＋其他匯入的影片工作流＋本機裝了的 H3 模型（GGUF 量化版排前面）。
// 2026-11-10：以前只列設定裡那一個和 H3，匯入了別的影片工作流（Wan、LTX…）在這裡看不到，要先去設定頁換才用得到
function fillVidModel() {
  const sel = F("vidModel"), keep = store.get("vidModel", "");
  const h3 = [...vidH3].sort((a, b) => b.toLowerCase().endsWith(".gguf") - a.toLowerCase().endsWith(".gguf"));
  const others = (vidAll?.flows || []).filter((w) => w.id !== vidSet?.id);
  sel.replaceChildren(el("option", { value: "" }, vidSet ? vidSet.name : H3_NAME),
    ...(vidSet && !vidSet.builtin ? [el("option", { value: "eng:h3" }, H3_NAME)] : []),
    ...others.map((w) => el("option", { value: "wf:" + w.id }, `工作流：${w.name}`)),
    ...h3.map((m) => el("option", { value: "h3:" + m }, m.toLowerCase().endsWith(".gguf") ? `MiniMax H3 本機量化版（${m}）` : `MiniMax H3 本機（${m}）`)));
  sel.value = [...sel.options].some((o) => o.value === keep) ? keep : "";
  pickVidEng();
  paintVidModel();
}

/** 照下拉決定這次用哪個影片模型（wf:＝別的匯入工作流、eng:h3＝內建 H3、其他＝設定裡的） */
function pickVidEng() {
  const v = F("vidModel").value;
  vidEng = v === "eng:h3" ? vidAll?.builtin || vidSet
    : v.startsWith("wf:") ? vidAll?.flows.find((w) => w.id === v.slice(3)) || vidSet
      : vidSet;
}

// 自訂工作流釘到「動起來」的欄位（設定 → 影片模型 → 對應與參數…）：每次可以調，記在這個瀏覽器（每個工作流一份）
const pinStore = () => store.get("vidPins", {});
function paintPins() {
  const box = F("vidParams"), pins = !vidH3Model() && vidEng?.pins?.length ? vidEng.pins : [];
  box.hidden = !pins.length;
  const mine = pinStore()[vidEng?.id] || {};
  box.replaceChildren(...pins.map((p) => {
    const v = p.key in mine ? mine[p.key] : p.value;
    const put = (x) => {
      const all = pinStore(), o = { ...(all[vidEng.id] || {}) };
      if (x === p.value) delete o[p.key]; else o[p.key] = x;
      all[vidEng.id] = o;
      store.set("vidPins", all);
    };
    let c;
    if (typeof p.value === "boolean") { c = el("input", { type: "checkbox", checked: !!v }); c.onchange = () => put(c.checked); }
    else if (typeof p.value === "number") {
      c = el("input", { type: "number", step: "any", value: v });
      c.onchange = () => { const n = c.value === "" ? p.value : +c.value; c.value = n; put(Number.isInteger(p.value) ? Math.round(n) : n); };
    } else { c = el("input", { type: "text", spellcheck: "false", value: v ?? "" }); c.onchange = () => put(c.value); }
    return el("div", { class: "wf-f" }, el("span", { class: "sub", title: `${p.title} #${p.node} · ${p.input}`, translate: "no" }, p.label), c);
  }));
}

/** 「動起來」這次調過的欄位（跟工作流設定的值不一樣的才送） */
function pinOverrides() {
  if (vidH3Model() || !vidEng?.pins?.length) return undefined;
  const mine = pinStore()[vidEng.id] || {}, keys = new Set(vidEng.pins.map((p) => p.key));
  const o = Object.fromEntries(Object.entries(mine).filter(([k]) => keys.has(k)));
  return Object.keys(o).length ? o : undefined;
}

// H3 可以選本機或雲端（記在這個瀏覽器，預設本機）；雲端走 H3 影片台同一條路（/api/h3/generate），影片做好進圖庫
const vidCloud = () => vidIsH3() && F("vidWhere").value === "cloud";
F("vidWhere").value = store.get("h3Where", "local") === "cloud" ? "cloud" : "local";
F("vidWhere").onchange = () => { store.set("h3Where", F("vidWhere").value); paintVidModel(); };

// 下拉指定了 H3 模型：說明換成那顆的
function paintVidModel() {
  paintPins();
  paintVidMedia();
  F("vidWhereBox").hidden = !vidIsH3();
  // 只有一個選項就不用顯示；選了雲端也照樣留著（不然換不回匯入的工作流），只是本機的 H3 模型檔雲端用不到（送出時不帶）
  F("vidModelBox").hidden = F("vidModel").options.length < 2;
  if (vidCloud()) {
    F("vidResBox").hidden = F("vidSecsBox").hidden = false;
    F("vidEngine").textContent = "MiniMax H3 雲端：要先在「導演 → H3 影片」開好雲端（勾 H3 影片包），做好的影片會進圖庫";
    return;
  }
  const m = vidH3Model();
  if (!m) return paintVidEngine();
  F("vidResBox").hidden = F("vidSecsBox").hidden = false;
  F("vidEngine").textContent = m.toLowerCase().endsWith(".gguf")
    ? "MiniMax H3 本機量化版：有聲音。8GB 顯卡很慢（實測 480p 3 秒約 15 分鐘），720p、長一點的可能要一兩個小時或記憶體不夠"
    : /w4a8/i.test(m)
      ? "MiniMax H3 本機 w4a8：有聲音，8GB 顯卡跑得動（實測 512×768 5 秒約 3～4 分鐘）"
      : "MiniMax H3 本機：有聲音。這個模型很大，顯卡小的話選 w4a8 版";
}

async function openVideo(rec) {
  vidRec = rec;
  vidMediaEpoch++; vidMedia = null; F("vidMediaSlots")?.remove();
  F("vidSrc").src = `/img/${rec.id}`;
  openModal("#vidModal");
  F("vidPrompt").focus();
  vidEng = vidSet = vidAll = null;
  F("vidEngine").textContent = "";
  if (F("vidRewriteMsg")) F("vidRewriteMsg").textContent = "";
  try { vidAll = await videoEngines(); vidEng = vidSet = vidAll.cur; } catch (e) { F("vidEngine").textContent = "讀不到影片模型的設定：" + e.message; return; }
  paintVidEngine();
  // 本機有 H3 模型就列出來可以指定（讀不到就只有設定裡的）
  try { vidH3 = ((await api("/api/h3/info")).local?.models) || []; } catch { vidH3 = []; }
  fillVidModel();
}

// 設定裡的影片模型（內建 H3 或自訂工作流）的說明和選項
function paintVidEngine() {
  if (!vidEng) return;
  // 自訂工作流：解析度照工作流；讀得到每秒幾格才能選秒數
  const custom = !vidEng.builtin, i = vidEng.info;
  const notes = [];
  if (vidEng.error) notes.push("這個工作流讀不懂：" + vidEng.error);
  else if (custom) {
    if (!i.image) notes.push("這個工作流沒有 Load Image，不能從圖生影片");
    notes.push(i.seconds ? "解析度照工作流" : "長度、解析度照工作流");
  } else notes.push("本機自動挑最省顯存的 H3 模型（8GB 顯卡用 w4a8）");
  F("vidEngine").textContent = `影片模型：${vidEng.name}${notes.length ? "・" + notes.join("・") : ""}・到「設定」可以換`;
  F("vidResBox").hidden = custom;
  F("vidSecsBox").hidden = custom && !i?.seconds;
}
F("vidModel").onchange = () => { store.set("vidModel", F("vidModel").value); pickVidEng(); paintVidModel(); };
if (F("vidRewrite")) {
  F("vidRewrite").onclick = async () => {
    const idea = F("vidPrompt").value.trim();
    if (!idea) return toast("請先輸入想讓畫面怎麼動的中文想法", "err");
    if (!vidRec?.id) return toast("找不到目前預覽的圖片", "err");
    const btn = F("vidRewrite"), msg = F("vidRewriteMsg");
    btn.disabled = true;
    if (msg) msg.textContent = "本機 9B 看圖改寫中…";
    try {
      const inp = await api("/api/to_input", { json: { id: vidRec.id } });
      const res = await api("/api/h3/write", {
        json: {
          idea,
          mode: "i2v",
          seconds: +F("vidSecs").value || 5,
          media: [{ name: inp.name, label: "First frame" }],
          brain: "9b",
        },
        timeout: 180000,
      });
      if (res?.prompt) {
        F("vidPrompt").value = res.prompt;
        F("vidPrompt").focus();
        if (msg) msg.textContent = "已由本機 9B 改寫完成";
        toast("已用本機 9B 改寫動作提示詞", "ok");
      } else {
        if (msg) msg.textContent = "";
      }
    } catch (e) {
      if (msg) msg.textContent = "";
      toast("AI 改寫失敗：" + e.message, "err");
    } finally {
      btn.disabled = false;
    }
  };
}
F("vidGo").onclick = async () => {
  const prompt = F("vidPrompt").value.trim();
  if (!prompt) return toast("請寫動作和聲音的描述", "err");
  const b = F("vidGo");
  b.disabled = true;
  try {
    const media = vidMedia?.read() || {};
    const r = await api("/api/to_input", { json: { id: vidRec.id } });
    // 雲端跑的是雲端機器上的模型：本機選的 H3 模型檔不帶過去（雲端沒有那個檔會報「不在清單裡」）
    const h3 = vidIsH3(), m = vidCloud() ? "" : vidH3Model(), ov = pinOverrides();
    const params = {
      mode: "video", init_image: r.name, prompt, seed: -1, video_seconds: +F("vidSecs").value, video_res: F("vidRes").value,
      idea: vidRec.idea || "", model: "", ...(h3 ? { video_engine: "h3" } : vidEng ? { video_engine: vidEng.id } : {}), ...(m ? { h3_model: m } : {}), ...(ov ? { wf_overrides: ov } : {}),
      ...(Object.keys(media).length ? { media_slots: media } : {}) };
    if (vidCloud()) {
      await api("/api/h3/generate", { json: { gen: params, where: "cloud", count: 1 } });
      closeModal("#vidModal");
      return toast("已送到雲端：H3 影片做好會進圖庫（進度在「導演 → H3 影片」）", "ok");
    }
    const res = await api("/api/generate", { json: { count: 1, params } });
    for (const j of res.jobs) S.pending.set(j.job, { seed: j.seed });
    renderStrip();
    closeModal("#vidModal");
    toast(h3 ? "H3 影片已排入：本機要跑幾分鐘，進度看右上角的任務面板" : "影片已排入", "ok");
  } catch (e) { toast(e.message, "err"); }
  finally { b.disabled = false; }
};

// 圖被移到回收區：從預覽列拿掉
export function forget(ids) {
  const s = new Set(ids);
  S.results = S.results.filter((r) => !s.has(r.id));
  if (S.current && s.has(S.current.id)) {
    S.current = null;
    if (S.results[0]) show(S.results[0]);
    else { F("viewImg").classList.remove("on"); F("viewActions").hidden = true; F("viewEmpty").hidden = false; }
  }
  renderStrip();
}

// 供 ComfyUI-RefStyleLoRA 畫風工作台讀取目前生成頁狀態（提示詞、LoRA 卡匣、尺寸）
export function getRefStyleSnapshot() {
  return {
    prompt: F("prompt")?.value || "",
    negative: F("negative")?.value || "",
    width: +(F("width")?.value || 0) || 1024,
    height: +(F("height")?.value || 0) || 1536,
    loras: (S.loras || []).map((l) => ({ name: l.name, strength: l.strength, enabled: l.enabled !== false })),
    availableLoras: (app.state?.models?.loras || []).map((l) => l.name),
  };
}

// 供 ComfyUI-RefStyleLoRA 畫風工作台「寫入畫布」時雙向同步至繪匣生成頁
export function applyFromRefStyle(msg) {
  if (!msg || typeof msg !== "object") return "";
  const parts = [];
  if (Array.isArray(msg.loras)) {
    const avail = (app.state?.models?.loras || []).map((x) => x.name);
    const normPath = (p) => String(p || "").replace(/\\/g, "/").toLowerCase();
    const baseName = (p) => normPath(p).split("/").pop() || "";
    const resolved = [];
    for (const item of msg.loras) {
      const raw = String(item?.name || "").trim();
      if (!raw || raw === "None") continue;
      const nRaw = normPath(raw), bRaw = baseName(raw);
      const hit = avail.find((a) => normPath(a) === nRaw)
        || avail.find((a) => baseName(a) === bRaw)
        || raw;
      const st = Number(item?.strength);
      resolved.push({ name: hit, strength: Number.isFinite(st) ? st : 0.8, enabled: true });
    }
    S.loras = resolved;
    renderLoras();
    parts.push(`LoRA（${resolved.length} 個）`);
  }
  if (typeof msg.prompt === "string") {
    if (F("prompt")) {
      F("prompt").value = msg.prompt;
      promptx.refresh?.();
    }
    parts.push("正面提示詞");
  }
  if (typeof msg.negative === "string") {
    if (F("negative")) F("negative").value = msg.negative;
    parts.push("負面提示詞");
  }
  if (Number(msg.width) > 0 && Number(msg.height) > 0) {
    if (F("width")) F("width").value = Math.round(Number(msg.width));
    if (F("height")) F("height").value = Math.round(Number(msg.height));
    syncSize();
    parts.push(`尺寸 ${Math.round(Number(msg.width))}×${Math.round(Number(msg.height))}`);
  }
  if (parts.length) {
    save();
    return `已從畫風工作台同步至生成頁：${parts.join("、")}`;
  }
  return "";
}
