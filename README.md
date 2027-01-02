<div align="center">
  <img src="src-tauri/icons/icon.png" alt="繪匣 PaintDeck v1.2 圖示" width="112" height="112">
  <br>
  <img src="ui/ba/brand-logo/paintdeck-title.png" alt="繪匣 PaintDeck" height="64">
  <p><strong>v1.2 獨立版 · 基於 ComfyUI 的本機 AI 動漫繪圖與多媒體創作工作站</strong></p>
  <p>
    Rust + Tauri 2 · 原生 ES Module 前端 · 蔚藍檔案（Blue Archive）風格介面 · GPL-3.0
  </p>
</div>

---

## 關於本專案

**繪匣 PaintDeck v1.2** 是一套專為本機 ComfyUI 打造的獨立桌面端 AI 創作工作站（倉庫地址：[aazz1245/PaintDeck](https://github.com/aazz1245/PaintDeck)）。本倉庫已作為**完全獨立專案**長期維護（版本自 `v1.0` 起算，關閉上游自動更新推送），聚焦於二次元與插畫創作的極致工作流體驗。

所有生圖、修臉、放大與影片工作預設皆在本機執行、資料存於本機；可選配接外部大模型 API、本機 `llama.cpp` 改寫或雲端算力。

---

## v1.2 核心特色

### 1. 全新蔚藍檔案（Blue Archive）視覺與互動
- **獨立 BA 主題系統**（`ui/css/ba-theme.css`）：藏青文字、深藍結構、青藍／淺藍／純白／明黃四色按鈕填充系統（危險與停止按鈕改採白底語意紅描邊，全介面零紫色），提供**淺色經典**與**深色夏萊夜航**雙主題即時切換。
- **細節與動效**：唯一透明主標題標誌（`繪匣 PaintDeck`）、`Scenario_Bg` + 雙層 `BGPoliLight` 幾何反相呼吸背景（設定頁可獨立開關，並遵循系統「減少動態效果」偏好）、頂欄與彈窗漸淡三角拼片。
- **全新應用圖示**：同步更新桌面捷徑、Windows 任務列、系統匣與網頁 Favicon 專屬 BA 風格繪板與畫筆圖示。

### 2. 多家族模型與 Krea 2 深度適配
- **內建多家族支援**：Anima、Qwen-Image 2.1、MOSS-Image、Krea 2、SDXL（Illustrious / NoobAI / Pony）、MiniMax H3 影片與自訂匯入 ComfyUI 工作流。
- **Krea 2 單模型 & 獨立 `Krea2 Hybrid` 雙模型接力**：
  - 支援單模型與雙段接力採樣（前段 Raw 帶 CFG 定構圖 + 後段 Turbo 免 CFG 精修，搭配 `ModelSamplingFlux` 固定 shift 與 `KSamplerAdvanced`）。
  - 內建 2K 解析度預設，自動隱藏並省略前綴與負面提示詞，預設載入極光舊夢（Aurora Nostalgia）LoRA。
- **MOSS 多圖參考（MultiRef）**：支援多參考圖角色指派、拖曳排序與原生編輯格式自動對應。

### 3. 進階後製、控制與看圖體驗
- **4 階段放大流水線**：按固定順序自由開關組合 **1.1 SAM 修臉 → 1.2 SAM 修手 → 2. AI 精修細節（整圖擴散重繪，自動沿用原圖模型與提示詞）→ 3. 模型放大（預設 `4x-AnimeSharp`）→ 4. NVIDIA DLSS5 風格放大（RTX VSR Pro）**。
- **二次元專用人臉偵測 + 局部裁切 SAM 3 修臉／修手**：
  - 使用 `bbox/99coins_anime_girl_face_box.pt` 定位動漫人臉框後，先做局部裁切再餵入原生 `SAM3_Detect` 進行高精細輪廓分割，並加入雙向掃描線填洞與眼部覆蓋率校驗（殘缺自動退回柔和橢圓臉框保住雙眼）；同時限制過小裁切區的 `lanczos` 虛拉倍率並保障 Krea 2 Turbo 低重繪有效步數。
  - 修臉／修手統一採用「通用局部精修提示詞」邏輯（`#upSamPrompt`／`#upSamHandPrompt` 全入口共用），徹底避免原圖全身／背景長詞造成概念污染；重繪嚴格沿用原圖實際生圖使用的模型與參數（`Krea2 Hybrid` 自動沿用後段 Turbo 模型與參數）。
- **控制網路增強（2.9B Depth Auto-Remap）**：支援 `depth_remap`（`AnimaLLLiteRemapApply`）、`depth_anything`（`DepthAnythingPreprocessor`）與自訂控制／前處理模型選擇。
- **圖生圖無損原圖二採**：圖生圖尺寸改為可選項，未填寫寬高或未選預設晶片時預設按輸入圖原始尺寸執行（自動對齊 16 / 32 步進；已對齊時略過多餘縮放，直接當高保真二採使用），手動寬高上限開放至 `4096`。
- **圖庫歸檔／時間區間下拉與大圖燈箱無段縮放**：圖庫頂欄新增歸檔下拉（預設 `Newest（全部）`，支援 `Anima` / `Krea 2` / `MOSS` / `放大後成圖`）與時間區間下拉（`全部時間` / `今天` / `最近 7 天` / `最近 30 天` / `最近 3 個月` / `本月` / `自訂時間區間…`），可與 `★ 收藏` 自由疊加且保持原預覽網格與燈箱不變；燈箱支援滑鼠滾輪以游標為中心 `1×～8×` 縮放、左鍵拖曳平移、雙擊 `1× / 2×` 切換、點擊右下倍率角標或按 `0` 一鍵復位。

### 4. 全方位創作工具組
- **三段式提示詞與詞庫**：前綴／主體／後綴獨立分區、中英對照、全形標點自動轉半形、Danbooru 官方分類詞庫與權重快捷鍵。
- **隨機頁雙原生外掛**：整合 ComfyUI `Anima Wardrobe V6` 等原生詞庫隨機介面，並聯動生成頁核心參數區。
- **AI 改寫、反推與生圖助手（MCP）**：內建本機 9B/35B（`llama.cpp`）或外部 LLM API 提示詞改寫、圖生影片 9B 視覺改寫、WD Tagger 反推、獨立視窗「✦ 助手」與內建 MCP 伺服器。
- **多媒體與擴充工作台**：純粹化「**片段庫**」（重構原資產庫為專注提示詞片段管理，資料夾一級分類＋標籤交集篩選＋右側直編與封面拖放）、LoRA 庫與下載中心、導演台、漫畫台與整本上色、LoRA 訓練精靈、SillyTavern（A1111 相容）介面與圖庫自動清理。

---

## 系統需求

- **作業系統**：Windows 10 / 11（64 位元）
- **核心引擎**：本機 ComfyUI（預設連接 `http://127.0.0.1:8188`，PaintDeck 本機介面服務於 `http://127.0.0.1:8190`）
- **硬體建議**：NVIDIA 獨立顯示卡（建議 8GB+ 顯存；2K Krea2 / 影片建議 16GB+ 顯存）

---

## 開發、測試與編譯

### 目錄結構

| 路徑 | 說明 |
|---|---|
| `src-tauri/` | Rust 後端與 Tauri 2 桌面殼（`graphs.rs` 節點圖構建、`server/` Axum 本機 API、`updater.rs` 獨立版設定、`icons/` 應用圖示） |
| `ui/` | 原生 HTML / CSS / ES Module 前端（免打包，直接重新整理頁面即生效） |
| `ui/css/ba-theme.css` | 蔚藍檔案（BA）獨立視覺主題覆寫層（淺色＋深色） |
| `ui/ba/` | BA 背景紋理、主標題標誌與應用圖示 |
| `resources/` | 附帶詞庫、姿勢資源、節點範本與工具設定 |
| `tests/` | Node.js 原生測試集（`*.test.cjs`） |
| `ASSETS_CATALOG.md` | 本機 ComfyUI 模型、LoRA（附 LoRA 管理器原始 C 站連結）與全部插件（GitHub 連結）完整盤點清單 |

### 開發與熱更新
- **僅修改前端（`ui/*`）**：不需編譯 Rust，直接於瀏覽器或桌面視窗重新整理即可生效。
- **修改 Rust 後端（`src-tauri/*`）**：需先載入 Visual Studio 2022 `vcvars64.bat` 環境後編譯並替換根目錄執行檔：

```bat
call "C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools\VC\Auxiliary\Build\vcvars64.bat"
cd /d src-tauri
cargo build --profile trial --bins
```

編譯完成後停止執行中的 `anima-app.exe` / `anima-server.exe`，將 `src-tauri\target\trial\anima-app.exe` 與 `anima-server.exe` 複製覆蓋至專案根目錄，再雙擊桌面捷徑啟動。

### 執行測試

```powershell
# 前端單元測試（Node.js 內建 test runner）
$t = @(git ls-files "tests/*.test.cjs")
node --test @t

# Rust 節點圖與回歸測試
cd src-tauri
cargo test --lib graphs::tests
cargo test --lib updater::tests
cargo test --test golden_graphs
```

---

## 版本紀錄

| 版本 | 日期 | 摘要 |
|---|---|---|
| **v1.2.6** | 2027-01-02 | **多圖參考重構為「編輯 LoRA / SnapRef」並行雙引擎**：`編輯 LoRA` 嚴格限定 **MOSS / Krea 2**，`SnapRef` 嚴格限定 **MOSS**（移除多圖參考對 Anima / Qwen 2.1 的支援與冗餘入口，切換列移至模型選擇上方並採用 BA 主題分段按鈕、動態過濾可選模型清單）；內建精簡版 `AnimaMossSnapRef` 節點（整合 `ZUQAQ/ComfyUI-MOSS-MultiImage-Reference` Apache-2.0 核心，支援 1–4 張單／多圖直出、原生 BiRefNet 自動去背緊裁切與內容雜湊快取，搭配 `snapref_moss_v1_pre1.safetensors`）；全面精簡生成頁 12 處冗餘靜態／動態說明文字，同步更新 [ASSETS_CATALOG.md](ASSETS_CATALOG.md) 插件／模型目錄與 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。 |
| **v1.2.5** | 2027-01-02 | 生成頁模式列「畫廊」之後新增極簡獨立的 **「反推」**（WD EVA02-Large v3 標籤反推＋本地視覺模型 AI 段落串流，支援門檻／格式／自動清理／中文對照與一鍵套用前往文生圖）與 **「去背」**（BiRefNet `birefnet.safetensors` 一鍵透明去背與右側棋盤格預覽）模式，介面零冗餘說明文字並完整隔離保護既有生圖模式表單記憶。 |
| **v1.2.5** | 2027-01-01 | 統一 **Anima（LLLite）／Krea 2（AnyPaint）／MOSS（AnyPaint）** 三家族局部重繪前後端邏輯為「專用重繪（推薦）／一般遮罩重繪」兩檔精簡視圖（一般重繪預設 `4 / 10 / 128`，專用重繪預設 `8 / 0`），後端新增 `MOSSAnyPaint*` 與 `Krea2AnyPaint*` 統一管線並自動補掛對應 AnyPaint LoRA；遮罩編輯器新增 **滾輪中心縮放（50%–800%）與空白鍵／右鍵／抓手平移**，並內建 **SAM 3.1 快速選區**與 **Qwen3-VL 4B（INT8 + F16 mmproj）精準選區**雙模式（免裝新節點、復用內建 `llama-server` 並提供一鍵下載安裝、支援中英文長句部位定位與正負排除點、定位後自動釋放顯存再交由 SAM 3.1 局部裁切精摳）；左側導覽列 `API` 下方新增 **「12 畫風」** 滿版工作台，無縫嵌入原生 **ComfyUI-RefStyleLoRA** 並支援與繪匣生成頁提示詞、LoRA 卡匣與尺寸雙向同步，同時以跨路徑單例修正 `/scripts/*` 與 `/api/scripts/*` 的 ES Module 實例分裂問題。 |
| **v1.2.5** | 2026-12-31 | 徹底根治 Colab 按需熱裝 `HTTP 524` 超時問題：Cell 4/5 改為 `.staging.part` 原子落盤與**非同步後台熱裝佇列**（`POST /_colab/stage` 立即回傳 `HTTP 202`，永不觸發 Cloudflare 100 秒超時；`/prompt` 遇未預裝大底模自動放行並後台預熱）；Colab Cell 5 新增極簡生圖起止播報（UTC+8 北京時間僅打開始與結束/耗時各 1 行，零刷屏），同步透傳 `staging` 與 `current_job` 至繪匣內建控制台；後端 `api_colab.rs` 自動剝離 Windows `\\?\` 路徑前綴；Cell 2 `skip` 模式優化至 `<1 秒`。 |
| **v1.2.4** | 2026-12-31 | 原生內建 **Colab L4 雲端算力控制台（`⚡ Colab`）** 與頂欄 **`[ 🖥️ 4070 | ☁️ L4 ]`** 一鍵熱切換膠囊：新增後端 `/api/colab/*` 控制路由（狀態輪詢、一鍵貼上 URL+TOKEN 啟動本機透明橋、無需關機秒切本機 4070 / 雲端 L4、遠端顯存釋放、Google Drive 5TB 底模/LoRA 按需熱裝、一鍵遠端關機停扣並自動切回本機 4070、白名單開啟 Colab 筆記本與 ComfyUI 視覺畫布）；配合 `tools/colab/` 冷熱分離 v3 筆記本與按需加載代理橋，徹底免去外開命令列視窗。 |
| **v1.2.3** | 2026-12-30 | 升級放大流水線為固定順序 **1.1 SAM 修臉 → 1.2 SAM 修手 → 2. AI 精修細節 → 3. 模型放大 → 4. N 卡放大**（5 項任意開關、SAM 未偵測到目標自動略過接力下一步）；修復 SAM 3 整圖壓縮導致挖空雙眼問題（改為先局部裁切再分割 + 掃描線填洞 + 眼區覆蓋校驗與橢圓臉框兜底、限制過度 `lanczos` 虛拉、保障 Krea 2 Turbo 低重繪有效步數）；1.1 修臉與 1.2 修手統一採用通用局部精修提示詞（全入口共用）；同步收錄隨機頁 MOSS Editorial 外掛、原生 `/api/image/{id}/reveal`（支援 `_trash` 回收區定位）與模型預設參數優化。 |
| **v1.2.2** | 2026-12-28 | 將 MOSS-T.A.R.D 5,002 畫師填寫框全面推廣套用至**所有 MOSS 模型**（含 `OneObsession`、`MOSS-Image-Base Turbo`、`moss_image_sft` 與 MOSS 工作流組），全線隱藏 MOSS 片段庫；切換原生 `MossTard` 與其他 MOSS 時自動在預設推薦強度 `1.0 ↔ 1.5` 間切換；後端自動復用本機 `engrams_only` 或 `MossTard` 權重作為 `external_table` 為非 MossTard 模型無縫外掛 `MossTardPromptEncode`／`MossTardApplyConditioning`（留空時維持 100% 原生 MOSS 節點圖）。 |
| **v1.2.1** | 2026-12-28 | 完整適配畫師版 MOSS（MOSS-T.A.R.D v1.0 / 5,002 Artists）：選中 `MossTard` 模型時自動隱藏生成頁「片段庫」並原位切換為專屬「畫師填寫框」（內建 5,002 畫師離線模糊／別名自動補全、`concat`/`blend` 混搭模式與強度控制、表單獨立記憶及讀圖回填）；後端 `graphs.rs` 自動改走 `MossTardLoader` 與 `MossTardPromptEncode`（與版面框 JSON Layout 零衝突，負向保持原始 CLIP 不誤觸發畫師）。 |
| **v1.2.0** | 2026-12-26 | 完整適配 MOSS-Image-Base Turbo v1/v1.1（前後端取樣與步數參數同步）並精簡移除非 Turbo MOSS 快速、去色帶與 MOSS 構圖控制 UI；實作 LoRA 卡匣 Pointer Events 拖曳調整先後順序；實作圖庫全鏈路即時重新整理（後端 `gallery` 廣播＋`output` 目錄輕量增量巡檢＋前端零閃爍差量同步）；支援自動同步並引用 LoRA 管理器 `usage_tips` 預設強度參數；調整 3 階段放大順序為「模型 → N 卡 → SAM」、移除批量每行一句並修正模型切換預設提示詞污染。 |
| **v1.1.0** | 2026-12-13 | 新增圖庫頂欄歸檔下拉分類（預設 `Newest（全部）`，支援 `Anima` / `Krea 2` / `MOSS` / `放大後成圖`）與頂欄時間區間下拉（`全部時間` / `今天` / `最近 7 天` / `最近 30 天` / `最近 3 個月` / `本月` / `自訂時間區間…`），支援與收藏自由疊加並修正歷史匯入放大圖歸類；重構「資產庫」為純粹的「**提示詞片段庫**」（資料夾一級分類＋標籤交集篩選＋右側原生直編編輯器，生成頁抽屜同步直達）；修復 `assetdrawer.appendTo` 遺失導致初始化中斷、文生圖未自動載入模型的問題並加固空模型選單防護。 |
| **v1.0.0** | 2026-12-12 | 獨立倉庫首發版（關閉上游自動更新），完成蔚藍檔案（BA）風格主題與新版 BA 應用圖示、移除滑鼠點擊光效、3 階段放大＋二次元人臉框＋SAM 3 修臉、2.9B Depth Auto-Remap、Krea 2 Hybrid 雙模型、圖生圖原圖尺寸二採與燈箱滾輪縮放。 |

---

## 授權與致謝

本專案以 **GNU General Public License v3.0（GPL-3.0）** 授權開源，詳見 [LICENSE](LICENSE)。

- 內附之第三方元件、引擎與資料（包含但不限於 `bluearchive-logo` 演算法、FableCut 剪輯台、WeiLin 詞庫等）各自保留原專案授權與聲明，見 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) 與對應目錄內之 `LICENSE` 檔案。
- 感謝原 PaintDeck 開源專案與 ComfyUI 社群提供的基礎生態支援。
