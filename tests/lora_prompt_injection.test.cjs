const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
const section = (source, start, end) => {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from);
  assert.notEqual(from, -1, `missing ${start}`);
  assert.notEqual(to, -1, `missing ${end}`);
  return source.slice(from, to);
};

function makeGenHarness({ model = "krea2_anime_tuned_turbo_fp8_scaled.safetensors", family = "krea2", metaLoras = [], lmInfo = {}, promptBoxHidden = false } = {}) {
  const els = new Map();
  const get = (id) => {
    if (!els.has(id)) {
      els.set(id, {
        id,
        value: "",
        checked: false,
        hidden: id === "promptBox" ? promptBoxHidden : false,
        textContent: "",
        innerHTML: "",
        options: [],
        style: {},
        classList: { toggle() {}, add() {}, remove() {} },
        addEventListener() {},
        querySelectorAll: () => [],
        querySelector: () => null,
        append() {},
        replaceChildren() {},
      });
    }
    return els.get(id);
  };
  get("model").value = model;
  get("steps").value = "8";
  get("cfg").value = "1";
  get("width").value = "1024";
  get("height").value = "1536";
  get("sampler").value = "euler";
  get("scheduler").value = "simple";
  get("seed").value = "";

  const lockedSrc = read("ui/js/lockedchips.js")
    .replace(/^import .*;\r?\n/gm, "")
    .replace(/^export /gm, "");
  const lkCtx = vm.createContext({ el: () => ({}) });
  vm.runInContext(lockedSrc + "\nglobalThis.lk = { withLocked, chipText, lockedPrefix };", lkCtx);

  const ctx = vm.createContext({
    console,
    Math,
    Number,
    String,
    Array,
    Object,
    Set,
    Map,
    JSON,
    Promise,
    setTimeout,
    clearTimeout,
    document: { getElementById: (id) => get(id), querySelectorAll: () => [], addEventListener() {}, body: { append() {}, classList: { add() {}, remove() {} } } },
    window: { addEventListener() {} },
    $: (sel) => (sel.startsWith("#") ? get(sel.slice(1)) : null),
    $$: () => [],
    el: () => ({}),
    api: async () => ({}),
    toast() {},
    debounce: (f) => f,
    store: { get: (_k, d) => d, set() {} },
    uploadFile: async () => ({}),
    pickFile: async () => null,
    makeDrop() {},
    openModal() {},
    closeModal() {},
    modeName: {},
    isVideo: () => false,
    IMAGE_ONLY_ACTS: [],
    VIDEO_ONLY_ACTS: [],
    fmtSecs: () => "",
    mediaSlotsControl: () => ({ element: {}, read: () => ({}) }),
    attachAutocomplete() {},
    punctFixOn: () => false,
    mask: { open() {} },
    loras: { getLoraInfo: (name) => lmInfo[name] || null },
    tagger: { open() {} },
    refs: { get: () => [], set() {}, check: () => null },
    pe: { paramsFor: () => ({}), restore() {}, beforeGenerate: async () => true },
    promptx: { refresh() {}, remember() {} },
    promptsec: { forModel: (v) => v },
    taglib: {},
    taglibPage: { beforeGenerate: async () => {} },
    library: { fillPickers() {}, snippetGroups: () => [] },
    pickFromGallery() {},
    openLightboxRecord() {},
    deck: { showImage() {} },
    layoutEditor: () => ({ get: () => [], set() {}, usable: () => [] }),
    play: {},
    wfpanel: { overrides: () => null, setOverrides() {} },
    models: {},
    drawer: {},
    attachArtistAutocomplete() {},
    lk: lkCtx.lk,
    booru: {},
    imgmeta: {},
    refreshGenNode() {},
    app: {
      state: {
        settings: {},
        models: {
          loras: metaLoras,
          unet_family: { [model]: family },
        },
      },
    },
  });

  const raw = read("ui/js/gen.js")
    .replace(/^import .*;\r?\n/gm, "")
    .replace(/^export \{.*\};\r?\n/gm, "")
    .replace(/^export /gm, "");
  vm.runInContext(raw + "\nglobalThis.subject = { S, collectParams, fullPrompt, withLoraTriggers, triggerWords, moveLora };", ctx, { filename: "gen.js" });
  return { ...ctx.subject, get };
}

test("UI stays untouched: LoRA cards never rewrite prompt inputs or add UI controls", () => {
  const gen = read("ui/js/gen.js");
  const picker = read("ui/js/loras.js");
  const html = read("ui/index.html");

  assert.doesNotMatch(section(gen, "export function addLora", "export function applyLoraRecipe"), /prependTriggers/);
  assert.doesNotMatch(section(gen, "export function applyLoraRecipe", "export function removeLora"), /prependTriggers/);
  assert.doesNotMatch(section(gen, "export function removeLora", "const clamp"), /removePrompt/);
  assert.doesNotMatch(gen, /lora-trig-preview|prependTriggers\(/);
  assert.doesNotMatch(picker, /lpTrig|pickCb\(l\s*,/);
  assert.doesNotMatch(html, /id="lpTrig"/);
});

test("fullPrompt places LoRA default prompts ahead of locked character, prefix, main, and suffix", () => {
  const h = makeGenHarness({
    model: "anima_v2.safetensors",
    family: "anima",
    metaLoras: [
      { name: "anima\\styleA.safetensors", family: "anima", triggers: ["style_a, "] },
      { name: "anima\\styleB.safetensors", family: "anima", triggers: ["style_b"] },
      { name: "krea2\\wrong.safetensors", family: "krea2", triggers: ["wrong_fam"] },
    ],
    lmInfo: {
      "anima\\styleA.safetensors": { lm_triggers: ["@frostgloss", "porcelain skin"] },
      "anima\\styleB.safetensors": { lm_triggers: ["@softglow_anime"] },
    },
  });
  h.get("promptPrefix").value = "masterpiece, best quality";
  h.get("prompt").value = "1girl, solo";
  h.get("promptSuffix").value = "cinematic lighting";
  h.S.locked = [{ id: "c1", name: "Alice", tags: "alice_char, silver hair", en: "Alice with silver hair" }];
  h.S.loras = [
    { name: "anima\\styleA.safetensors", strength: 0.7, enabled: true },
    { name: "anima\\styleB.safetensors", strength: 0.5, enabled: true },
    { name: "krea2\\wrong.safetensors", strength: 1.0, enabled: true },
  ];

  const collected = h.collectParams();
  // UI textboxes untouched
  assert.equal(h.get("promptPrefix").value, "masterpiece, best quality");
  assert.equal(h.get("prompt").value, "1girl, solo");
  assert.equal(h.get("promptSuffix").value, "cinematic lighting");
  assert.equal(collected.prompt, "masterpiece, best quality, 1girl, solo, cinematic lighting");

  // Final generation prompt order: LoRA triggers -> locked -> prefix -> main -> suffix
  const finalPrompt = h.fullPrompt(collected.prompt);
  assert.equal(
    finalPrompt,
    "@frostgloss, porcelain skin, @softglow_anime, alice_char, silver hair, masterpiece, best quality, 1girl, solo, cinematic lighting"
  );

  // Disabled LoRA is skipped and reordered LoRAs preserve new order
  h.S.loras[0].enabled = false;
  assert.equal(
    h.fullPrompt(collected.prompt),
    "@softglow_anime, alice_char, silver hair, masterpiece, best quality, 1girl, solo, cinematic lighting"
  );
});

test("withLoraTriggers deduplicates existing, weighted, and newline-separated prompts and respects hidden promptBox", () => {
  const h = makeGenHarness({
    model: "Krea2_Anime_Key_Visual_turbo_int8_convrot.safetensors",
    family: "krea2",
    metaLoras: [
      { name: "krea2\\mp.safetensors", family: "krea2" },
      { name: "krea2\\fg.safetensors", family: "krea2" },
    ],
    lmInfo: {
      "krea2\\mp.safetensors": { lm_triggers: ["masterpiece", "best quality", "very aesthetic"] },
      "krea2\\fg.safetensors": { lm_triggers: ["@frostgloss", "smooth porcelain-like skin"] },
    },
  });
  h.S.loras = [
    { name: "krea2\\mp.safetensors", strength: 0.7, enabled: true },
    { name: "krea2\\fg.safetensors", strength: 0.65, enabled: true },
  ];

  // Already has weighted (masterpiece:1.2) and smooth porcelain-like skin -> only missing triggers prepended
  const out = h.fullPrompt("(masterpiece:1.2), A silver-haired girl standing in a hall.\nsmooth porcelain-like skin");
  assert.equal(
    out,
    "best quality, very aesthetic, @frostgloss, (masterpiece:1.2), A silver-haired girl standing in a hall.\nsmooth porcelain-like skin"
  );

  // Re-running fullPrompt on an already-assembled prompt (e.g. after gallery reuse) produces zero duplication
  assert.equal(h.fullPrompt(out), out);

  // Hidden promptBox (upscale/strip/sheet) leaves prompt untouched
  const hiddenH = makeGenHarness({ promptBoxHidden: true, lmInfo: { "krea2\\fg.safetensors": { lm_triggers: ["@frostgloss"] } } });
  hiddenH.S.loras = [{ name: "krea2\\fg.safetensors", strength: 0.65, enabled: true }];
  assert.equal(hiddenH.fullPrompt(""), "");
});

test("lm_triggers updates override stale cached triggers and fall back cleanly when cleared", () => {
  const h = makeGenHarness({
    model: "Krea2_Anime_Key_Visual_turbo_int8_convrot.safetensors",
    family: "krea2",
    metaLoras: [
      { name: "krea2\\a.safetensors", family: "krea2", triggers: ["old_meta"] },
      { name: "krea2\\b.safetensors", family: "krea2", triggers: [] },
    ],
    lmInfo: {
      "krea2\\a.safetensors": { lm_triggers: ["new_lm_word"] },
      "krea2\\b.safetensors": { lm_triggers: [] },
    },
  });
  h.S.loras = [
    { name: "krea2\\a.safetensors", strength: 0.8, enabled: true, triggers: ["stale_local"] },
    { name: "krea2\\b.safetensors", strength: 0.8, enabled: true, triggers: ["stale_deleted"] },
  ];

  // a uses latest LM trigger (ignoring stale_local & old_meta); b was cleared in LM and has no meta trigger -> omitted
  assert.deepEqual(Array.from(h.triggerWords()), ["new_lm_word"]);

  // If a is cleared in LM, it falls back to PaintDeck lora_meta.triggers ("old_meta"), not stale_local
  h.S.loras[0].triggers = ["stale_local"];
  const hFallback = makeGenHarness({
    model: "Krea2_Anime_Key_Visual_turbo_int8_convrot.safetensors",
    family: "krea2",
    metaLoras: [{ name: "krea2\\a.safetensors", family: "krea2", triggers: ["paintdeck_meta"] }],
    lmInfo: { "krea2\\a.safetensors": { lm_triggers: [] } },
  });
  hFallback.S.loras = [{ name: "krea2\\a.safetensors", strength: 0.8, enabled: true, triggers: ["stale_local"] }];
  assert.deepEqual(Array.from(hFallback.triggerWords()), ["paintdeck_meta"]);
});
