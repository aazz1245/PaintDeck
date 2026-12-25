const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function loadLoras(fetchMock) {
  const controls = new Map();
  for (const id of [
    "loraQ", "loraFamily", "loraCategory", "loraTag", "loraFav", "loraTotal", "loraMore", "loraGrid", "loraView",
    "loraLibrary", "lmTools", "loraPicker", "lpQ", "lpFolder", "lpTitle", "lpGrid", "lpView", "lpTabs",
  ]) {
    const classes = new Set();
    controls.set("#" + id, {
      value: "", checked: false, options: [], children: [], hidden: id === "loraPicker", textContent: "", innerHTML: "",
      style: {}, classes,
      classList: { toggle(c, on) { if (on) classes.add(c); else classes.delete(c); } },
      replaceChildren(...children) { this.children = children; this.options = children; },
      append(child) { this.children.push(child); },
      addEventListener() {},
      focus() {},
      querySelectorAll: () => [],
    });
  }
  const el = (tag, attrs = {}, ...kids) => {
    const listeners = {};
    const node = {
      tag, attrs, kids, listeners,
      classes: new Set(String(attrs.class || "").split(" ").filter(Boolean)),
      get value() { return attrs.value || ""; },
      get dataset() { return { lora: attrs["data-lora"] }; },
      classList: { toggle(c, on) { if (on) node.classes.add(c); else node.classes.delete(c); } },
      replaceChildren(...c) { node.kids = c; },
      addEventListener(ev, fn) { listeners[ev] = fn; },
    };
    return node;
  };
  const winListeners = {};
  const window = { addEventListener(ev, fn) { winListeners[ev] = fn; } };
  const document = { querySelectorAll: () => [], addEventListener() {}, body: { append() {} } };
  const app = { page: "gen", state: { online: true, models: { loras: [], family_names: {} } }, showPage() {} };
  const source = fs.readFileSync(path.join(__dirname, "../ui/js/loras.js"), "utf8")
    .replace(/^import .*;\r?\n/gm, "")
    .replace(/^export /gm, "");
  const saved = {};
  const store = { get: (k, d) => (k in saved ? saved[k] : d), set: (k, v) => { saved[k] = v; } };
  const context = vm.createContext({
    $, el, app, document, window, store, fetch: fetchMock, AbortController,
    setTimeout, clearTimeout, console, Promise, Map, Set, Number, JSON, Array, Object,
    api: async () => ({}), toast() {}, openModal(id) { const x = controls.get(id); if (x) x.hidden = false; },
    closeModal(id) { const x = controls.get(id); if (x) x.hidden = true; },
    debounce: (f) => f, makeDrop() {}, pickFile: async () => null,
  });
  function $(id) { return controls.get(id); }
  vm.runInContext(
    source + "\nglobalThis.subject = { onState, syncLmData, openPicker, parseUsageTipsStrength, resolveLoraStrength, getLoraInfo, resolveCanonicalLora };",
    context,
    { filename: "loras.js" }
  );
  return { ...context.subject, app, controls, winListeners };
}

function loadGenAddLora(loraInfoMap = {}) {
  const S = { loras: [], openNotes: new Set() };
  let renderCalls = 0;
  let saveCalls = 0;
  const app = { state: { models: { loras: Object.values(loraInfoMap) } } };
  const loras = { getLoraInfo: (name) => loraInfoMap[name] || null };
  const source = fs.readFileSync(path.join(__dirname, "../ui/js/gen.js"), "utf8");
  const start = source.indexOf("const parseLoraStrength");
  const end = source.indexOf("export function applyLoraRecipe");
  assert.notEqual(start, -1, "missing parseLoraStrength in gen.js");
  assert.notEqual(end, -1, "missing applyLoraRecipe in gen.js");
  const snippet = source.slice(start, end).replace(/^export /gm, "");
  const ctx = vm.createContext({
    S, app, loras, Array, Set, Number,
    baseName: (n) => (n || "").replace(/\\/g, "/").split("/").pop().replace(/\.(safetensors|pt|bin|ckpt)$/i, ""),
    renderLoras: () => { renderCalls++; },
    save: () => { saveCalls++; },
  });
  vm.runInContext(snippet + "\nglobalThis.addLora = addLora;", ctx, { filename: "gen_addLora.js" });
  return { addLora: ctx.addLora, S, getStats: () => ({ renderCalls, saveCalls }) };
}

test("parseUsageTipsStrength 與 resolveLoraStrength 正確解析各種數值", () => {
  const h = loadLoras(undefined);
  assert.equal(h.parseUsageTipsStrength('{"strength":0.6}'), 0.6);
  assert.equal(h.parseUsageTipsStrength('{"strength":"0.45"}'), 0.45);
  assert.equal(h.parseUsageTipsStrength('{"strength":0}'), 0);
  assert.equal(h.parseUsageTipsStrength('{"strength":-0.5}'), -0.5);
  assert.equal(h.parseUsageTipsStrength({ strength: 0.75 }), 0.75);
  assert.equal(h.parseUsageTipsStrength("{}"), null);
  assert.equal(h.parseUsageTipsStrength("invalid"), null);
  assert.equal(h.parseUsageTipsStrength(null), null);

  assert.equal(h.resolveLoraStrength({ lm_strength: 0.6, strength: 0.8 }, 1), 0.6);
  assert.equal(h.resolveLoraStrength({ lm_strength: 0, strength: 0.8 }, 1), 0);
  assert.equal(h.resolveLoraStrength({ strength: 0.7 }, 1), 0.7);
  assert.equal(h.resolveLoraStrength({}, 0.8), 0.8);
});

test("syncLmData 依相對路徑優先同步 usage_tips.strength，清空後自動還原", async () => {
  let usageA = '{"strength":0.6}';
  const fetchMock = async (url) => {
    if (url.includes("/api/lm/recipes")) {
      return { ok: true, json: async () => ({ items: [] }) };
    }
    return {
      ok: true,
      json: async () => ({
        total: 2,
        total_pages: 1,
        items: [
          {
            file_name: "liduke_c1-st4000",
            folder: "krea2/画师风格",
            model_name: "Liduke Style Krea 2",
            usage_tips: usageA,
          },
          {
            file_name: "liduke_c1-st4000",
            folder: "anima/style",
            model_name: "Liduke Anima",
            usage_tips: '{"strength":0.9}',
          },
        ],
      }),
    };
  };

  const h = loadLoras(fetchMock);
  const kreaLora = { name: "krea2\\画师风格\\liduke_c1-st4000.safetensors", family: "krea2" };
  const animaLora = { name: "anima\\style\\liduke_c1-st4000.safetensors", family: "anima" };
  h.app.state.models.loras = [kreaLora, animaLora];
  h.onState({ online: true, models: { loras: [kreaLora, animaLora] } });
  await h.syncLmData();

  assert.equal(kreaLora.lm_strength, 0.6);
  assert.equal(animaLora.lm_strength, 0.9);
  assert.equal(h.resolveLoraStrength(kreaLora, 1), 0.6);
  assert.equal(h.resolveLoraStrength(animaLora, 1), 0.9);

  // LoRA 管理器刪除預設強度後，再次同步應清除 lm_strength
  usageA = "{}";
  await h.syncLmData();
  assert.equal(kreaLora.lm_strength, undefined);
  assert.equal(h.resolveLoraStrength(kreaLora, 1), 1);
});

test("openPicker 點選插入會等待進行中的 syncLmData 完成並帶入最新預設強度", async () => {
  let releaseFetch;
  const fetchGate = new Promise((r) => { releaseFetch = r; });
  const fetchMock = async (url) => {
    if (url.includes("/api/lm/recipes")) {
      return { ok: true, json: async () => ({ items: [] }) };
    }
    await fetchGate;
    return {
      ok: true,
      json: async () => ({
        total: 1,
        total_pages: 1,
        items: [{
          file_name: "liduke_c1-st4000",
          folder: "krea2/画师风格",
          usage_tips: '{"strength":0.6}',
        }],
      }),
    };
  };

  const h = loadLoras(fetchMock);
  const kreaLora = { name: "krea2\\画师风格\\liduke_c1-st4000.safetensors", family: "krea2", title: "Liduke Style Krea 2" };
  h.app.state.models.loras = [kreaLora];
  // 離線初始化避免 onState 先觸發 fetch
  h.onState({ online: false, models: { loras: [kreaLora] } });

  let picked = null;
  h.openPicker((l) => { picked = l; }, "krea2");
  const card = h.controls.get("#lpGrid").children[0];
  assert.ok(card, "picker card should render");

  // 尚未完成同步時立刻點擊卡片
  const clickPromise = card.attrs.onclick();
  assert.equal(picked, null, "should wait for in-flight syncLmData before firing pickCb");
  releaseFetch();
  await clickPromise;

  assert.equal(picked, kreaLora);
  assert.equal(picked.lm_strength, 0.6);
  assert.equal(h.resolveLoraStrength(picked, 1), 0.6);
});

test("gen.addLora 自動引用 lm_strength、info.lm_strength 與 0 強度", () => {
  const lidukeName = "krea2\\画师风格\\liduke_c1-st4000.safetensors";
  const otherName = "krea2\\zero.safetensors";
  const metaOnlyName = "krea2\\meta_only.safetensors";
  const plainName = "krea2\\plain.safetensors";

  const { addLora, S } = loadGenAddLora({
    [lidukeName]: { name: lidukeName, lm_strength: 0.6, strength: 0.8 },
    [otherName]: { name: otherName, lm_strength: 0 },
    [metaOnlyName]: { name: metaOnlyName, strength: 0.55 },
  });

  // 1. 透過 openPicker 傳入同時含 lm_strength 與舊 strength 的物件 → 採用 lm_strength 0.6
  addLora({ name: lidukeName, title: "Liduke Style Krea 2", lm_strength: 0.6, strength: 0.8 });
  assert.equal(S.loras[0].strength, 0.6);

  // 2. 預設強度為 0 不會被回落成 1
  addLora({ name: otherName, title: "Zero" });
  assert.equal(S.loras[1].strength, 0);

  // 3. 僅在 PaintDeck lora_meta 設定過預設強度 → 採用 0.55
  addLora({ name: metaOnlyName, title: "MetaOnly" });
  assert.equal(S.loras[2].strength, 0.55);

  // 4. 未設定任何預設強度 → 回落 1
  addLora({ name: plainName, title: "Plain" });
  assert.equal(S.loras[3].strength, 1);

  // 5. 從 Bridge 明確傳入新強度（無 lm_strength）→ 直接採用新值
  addLora({ name: lidukeName, title: "Liduke Style Krea 2", strength: 0.4 });
  assert.equal(S.loras[0].strength, 0.4);
});

test("loras.js / comic.js / agent.js 不再硬編碼覆蓋預設強度", () => {
  const lorasJs = fs.readFileSync(path.join(__dirname, "../ui/js/loras.js"), "utf8");
  const comicJs = fs.readFileSync(path.join(__dirname, "../ui/js/comic.js"), "utf8");
  const agentJs = fs.readFileSync(path.join(__dirname, "../ui/js/agent.js"), "utf8");

  assert.doesNotMatch(lorasJs, /PAINTDECK_INSERT_LORA[\s\S]{0,700}strength:\s*1\.0/);
  assert.doesNotMatch(lorasJs, /PAINTDECK_APPLY_RECIPE[\s\S]{0,600}strength:\s*1\.0/);
  assert.match(comicJs, /resolveLoraStrength\(l,\s*0\.8\)/);
  assert.match(agentJs, /resolveLoraStrength\(l,\s*0\.8\)/);
});
