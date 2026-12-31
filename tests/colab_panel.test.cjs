// node --test tests/colab_panel.test.cjs
// 內建 Colab L4 雲端算力控制台（ui/js/colab.js）與頂欄 4070 ↔ L4 熱切換回歸測試
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");

function loadColab() {
  const source = fs.readFileSync(path.join(root, "ui", "js", "colab.js"), "utf8")
    .replace(/^import .*;\r?\n/gm, "")
    .replace(/^export /gm, "");
  const context = vm.createContext({
    console,
    $: () => null,
    api: async () => ({}),
    toast() {},
    refreshGenNode: async () => {},
    document: { hidden: true, createElement: () => ({}) },
    window: { confirm: () => false, open() {} },
    setInterval() { return 1; },
    clearInterval() {},
  });
  vm.runInContext(source + "\nglobalThis.subject = { parseColabInput, formatColabSummary };", context, { filename: "colab.js" });
  return context.subject;
}

const plain = (x) => JSON.parse(JSON.stringify(x));

test("parseColabInput：能從整行 pwsh 連線命令提取 trycloudflare 網址與 pd_colab_ Token", () => {
  const { parseColabInput } = loadColab();
  const cmd = `pwsh -NoProfile -ExecutionPolicy Bypass -File "E:\\AI\\connect-colab-node.ps1" -Url "https://alpha-beta-99.trycloudflare.com/" -Token "pd_colab_abcdef1234567890"`;
  assert.deepEqual(plain(parseColabInput(cmd)), {
    url: "https://alpha-beta-99.trycloudflare.com",
    token: "pd_colab_abcdef1234567890",
  });
});

test("parseColabInput：支援多行輸出與自訂非 pd_colab_ Token", () => {
  const { parseColabInput } = loadColab();
  const text = "📌 URL   : https://custom-l4.trycloudflare.com\n🔑 TOKEN : my_custom_secret_2026";
  assert.deepEqual(plain(parseColabInput(text)), {
    url: "https://custom-l4.trycloudflare.com",
    token: "my_custom_secret_2026",
  });
});

test("parseColabInput：無效文字回傳空字串不拋錯", () => {
  const { parseColabInput } = loadColab();
  assert.deepEqual(plain(parseColabInput("random text without url")), { url: "", token: "" });
  assert.deepEqual(plain(parseColabInput("")), { url: "", token: "" });
});

test("formatColabSummary：關機狀態預設路由為 local 且顯示 0 扣點", () => {
  const { formatColabSummary } = loadColab();
  const s = plain(formatColabSummary({ online: false, route: "colab", colab: null }));
  assert.equal(s.online, false);
  assert.equal(s.route, "local");
  assert.equal(s.chipState, "已關機");
  assert.equal(s.vramPct, 0);
  assert.equal(s.idleText, "0 扣點");
});

test("formatColabSummary：在線狀態正確計算顯存百分比、佇列與閒置倒數", () => {
  const { formatColabSummary } = loadColab();
  const s = plain(formatColabSummary({
    online: true,
    route: "colab",
    colab: {
      vram_used_mb: 11517,
      vram_total_mb: 23034,
      gpu_util: 72,
      queue_running: 1,
      queue_pending: 2,
      idle_limit_minutes: 20,
      idle_seconds: 125,
      staged_unets: ["MossTard_v1_int8_convrot.safetensors"],
      staged_loras: [],
      staging: ["loras/krea2/游戏风格/BArtstyle-KREA2-V2-1024.safetensors"],
      current_job: { prompt_id: "abc12345", started_at: "21:05:10", elapsed_sec: 32.5 },
      drive_unets: ["MossTard_v1_int8_convrot.safetensors", "krea2_anime_tuned_raw_fp8_scaled.safetensors"],
      drive_loras: ["moss/a.safetensors"],
    },
  }));
  assert.equal(s.online, true);
  assert.equal(s.route, "colab");
  assert.equal(s.vramPct, 50);
  assert.match(s.chipState, /^L4 11\.2\/22\.5G$/);
  assert.match(s.queueText, /72%.*執行 1 \/ 排隊 2.*始於 21:05:10/);
  assert.equal(s.idleText, "剩餘 17分55秒");
  assert.deepEqual(s.stagedUnets, ["MossTard_v1_int8_convrot.safetensors"]);
  assert.deepEqual(s.staging, ["loras/krea2/游戏风格/BArtstyle-KREA2-V2-1024.safetensors"]);
  assert.equal(s.currentJob.started_at, "21:05:10");
  assert.equal(s.driveLoras.length, 1);
});

test("ui/index.html、ui/js/main.js 與 ba-theme.css 完整掛載 Colab 頂欄切換與彈窗鉤子", () => {
  const html = fs.readFileSync(path.join(root, "ui", "index.html"), "utf8");
  const mainJs = fs.readFileSync(path.join(root, "ui", "js", "main.js"), "utf8");
  const baCss = fs.readFileSync(path.join(root, "ui", "css", "ba-theme.css"), "utf8");

  for (const id of [
    'id="gpuRouteSeg"',
    'id="gpuRouteLocal"',
    'id="gpuRouteColab"',
    'id="colabBtn"',
    'id="colabState"',
    'id="colabDlg"',
    'id="colabDlgStatus"',
    'id="colabRouteLocal"',
    'id="colabRouteColab"',
    'id="colabPaste"',
    'id="colabConnectBtn"',
    'id="colabFreeBtn"',
    'id="colabShutdownBtn"',
    'id="colabOpenComfy"',
    'id="colabOpenNotebook"',
    'id="colabSelUnet"',
    'id="colabSelLora"',
    'id="colabStaging"',
  ]) {
    assert.ok(html.includes(id), `index.html 缺少必要掛點: ${id}`);
  }
  assert.match(mainJs, /import \* as colab from "\.\/colab\.js"/);
  assert.match(mainJs, /colab\.init\(\)/);
  assert.match(baCss, /\.ba-theme \.gpu-route-seg/);
  assert.match(baCss, /\.ba-theme \.colab-dlg/);
});
