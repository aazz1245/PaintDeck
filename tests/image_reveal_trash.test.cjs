const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function loadRevealHelpers({ apiImpl, fetchImpl } = {}) {
  const source = fs.readFileSync(path.join(__dirname, "../ui/js/gen.js"), "utf8");
  const start = source.indexOf("export async function getComfyOutputDir()");
  const end = source.indexOf("let imageMenuEl = null;");
  assert.notEqual(start, -1, "missing getComfyOutputDir");
  assert.notEqual(end, -1, "missing imageMenuEl");
  const snippet = "let cachedOutputDir = 'E:\\\\ComfyUI\\\\output';\n" + source.slice(start, end).replace(/^export /gm, "");

  const toasts = [];
  const copied = [];
  const apiCalls = [];
  const fetchCalls = [];
  const ctx = vm.createContext({
    window: { app: { state: { comfy_url: "http://127.0.0.1:8188" } } },
    navigator: { clipboard: { writeText: async (t) => { copied.push(t); } } },
    AbortSignal: { timeout: () => undefined },
    toast: (msg, kind) => toasts.push({ msg, kind }),
    api: async (url, opts) => {
      apiCalls.push({ url, opts });
      return apiImpl ? apiImpl(url, opts) : null;
    },
    fetch: async (url, opts) => {
      fetchCalls.push({ url, opts });
      return fetchImpl ? fetchImpl(url, opts) : { ok: false };
    },
  });
  vm.runInContext(
    snippet + "\nglobalThis.subject = { resolveImageFilePath, openImageFolder };",
    ctx,
    { filename: "gen_reveal.js" }
  );
  return { ...ctx.subject, toasts, copied, apiCalls, fetchCalls };
}

test("resolveImageFilePath 正確區分普通圖庫與回收區 _trash 路徑", async () => {
  const h = loadRevealHelpers({
    apiImpl: async (url) => {
      if (url === "/api/image/99") {
        return { id: 99, filename: "fetched.png", subfolder: "AnimaWeb", deleted: 1, trashed: 1798000000 };
      }
      return null;
    },
  });

  // 1. 普通圖庫紀錄（trashed 為 null）
  const pNormal = await h.resolveImageFilePath({
    id: 12,
    filename: "krea2_00012_.png",
    subfolder: "AnimaWeb",
    trashed: null,
  });
  assert.equal(pNormal, "E:\\ComfyUI\\output\\AnimaWeb\\krea2_00012_.png");

  // 2. 回收區紀錄（帶有 trashed 時間戳）
  const pTrash = await h.resolveImageFilePath({
    id: 80,
    filename: "krea2_hybrid_00080_.png",
    subfolder: "AnimaWeb",
    trashed: 1798123456,
  });
  assert.equal(pTrash, "E:\\ComfyUI\\output\\AnimaWeb\\_trash\\80_krea2_hybrid_00080_.png");

  // 3. 僅帶 id（缺少 deleted/trashed）時透過 /api/image/{id} 補查回收區狀態
  const pFetched = await h.resolveImageFilePath({ id: 99 });
  assert.equal(pFetched, "E:\\ComfyUI\\output\\AnimaWeb\\_trash\\99_fetched.png");
});

test("openImageFolder 優先呼叫原生 /api/image/{id}/reveal，不落入複製剪貼簿", async () => {
  const h = loadRevealHelpers({
    apiImpl: async (url, opts) => {
      if (url === "/api/image/80/reveal" && opts?.method === "POST") {
        return { ok: true, path: "E:\\ComfyUI\\output\\AnimaWeb\\_trash\\80_krea2_hybrid_00080_.png" };
      }
      return null;
    },
  });

  await h.openImageFolder({
    id: 80,
    filename: "krea2_hybrid_00080_.png",
    subfolder: "AnimaWeb",
    trashed: 1798123456,
  });

  assert.equal(h.apiCalls.length, 1);
  assert.equal(h.apiCalls[0].url, "/api/image/80/reveal");
  assert.equal(h.apiCalls[0].opts.method, "POST");
  assert.equal(h.fetchCalls.length, 0);
  assert.equal(h.copied.length, 0);
  assert.equal(h.toasts.length, 0);
});

test("openImageFolder 原生接口失敗時，兜底複製與提示仍為回收區真實路徑", async () => {
  const h = loadRevealHelpers({
    apiImpl: async () => { throw new Error("offline"); },
    fetchImpl: async () => ({ ok: false }),
  });

  await h.openImageFolder({
    id: 80,
    filename: "krea2_hybrid_00080_.png",
    subfolder: "AnimaWeb",
    trashed: 1798123456,
  });

  assert.deepEqual(h.copied, ["E:\\ComfyUI\\output\\AnimaWeb\\_trash\\80_krea2_hybrid_00080_.png"]);
  assert.match(h.toasts[0].msg, /_trash\\80_krea2_hybrid_00080_\.png/);
});
