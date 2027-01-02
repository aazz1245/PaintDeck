<div align="center">
  <img src="src-tauri/icons/icon.png" alt="繪匣 PaintDeck 图标" width="112" height="112">
  <br>
  <img src="ui/ba/brand-logo/paintdeck-title.png" alt="繪匣 PaintDeck" height="64">
  <p><strong>v1.2.6 独立版 · 面向二次元与插画创作的本地 ComfyUI 桌面工作站</strong></p>
  <p>
    <img src="https://img.shields.io/badge/Version-v1.2.6-128AFA?style=flat-square" alt="Version v1.2.6">
    <img src="https://img.shields.io/badge/Stack-Rust%20%2B%20Tauri%202%20%2B%20ES%20Modules-2B3A55?style=flat-square" alt="Stack">
    <img src="https://img.shields.io/badge/Theme-Blue%20Archive%20Light%20%2F%20Dark-38BDF8?style=flat-square" alt="Blue Archive UI">
    <img src="https://img.shields.io/badge/License-GPL--3.0-16A34A?style=flat-square" alt="GPL-3.0">
    <a href="ASSETS_CATALOG.md"><img src="https://img.shields.io/badge/Assets%20Catalog-257%20Models%20%26%20Plugins-F59E0B?style=flat-square" alt="Assets Catalog"></a>
  </p>
  <p>
    <a href="#核心能力">核心能力</a> ·
    <a href="#生成模式与工作台全景">功能全景</a> ·
    <a href="#配套模型lora-与插件目录">模型与插件目录</a> ·
    <a href="#架构与快速开始">架构与运行</a> ·
    <a href="#开发与测试">开发与测试</a> ·
    <a href="#版本演进">版本记录</a>
  </p>
</div>

---

## 简介

**繪匣 PaintDeck** 是一套专为本地 **ComfyUI** 打造的独立桌面端 AI 创作工作站（仓库：[aazz1245/PaintDeck](https://github.com/aazz1245/PaintDeck)）。项目以 **Rust + Tauri 2** 为核心后端，搭配**零构建原生 ES Module 前端**与**蔚蓝档案（Blue Archive）浅／深双主题界面**，围绕 **Anima / MOSS-Image / Krea 2** 三大二次元主力生态，将生图、参考图一致性、智能选区重绘、4 阶段放大修图、反推去背、图库资产管理与云端 Colab 算力整合为统一工作流。

- **本地优先**：所有生图、修脸、放大、反推与图库数据默认留存本地（独立发行通道，关闭上游自动更新推送）。
- **云端可扩展**：原生内置 **Colab L4 / G4 云端算力控制台**，顶栏一键在本地显卡与云端显卡之间无感热切换。
- **AI 可操控**：内置标准 **MCP Server** 与独立「✦ 助手」窗口，可直接接入外部 AI 编程／对话客户端自动生图与看图。

---

## 核心能力

### 1. 三大主力模型家族深度适配

| 家族 | 核心支持与工作流特性 |
|---|---|
| **MOSS-Image 全生态** | 原生支持 **MOSS-Image-Base Turbo**（10 步蒸馏）与常规 MOSS 底模；**全线接入 MOSS-T.A.R.D 5,002 画师 Engram 填写框**（原生 `MossTard` 与 `OneObsession`／`Turbo` 等非 MossTard 模型均自动外挂 `external_table`，支持离线模糊／别名补全与 `concat`/`blend` 混搭）；默认自动挂载 5 LoRA 推荐组合；支持 **Spatial JSON 版面框**与 **9B / 4B 文字编码器**切换。 |
| **Krea 2 & `Krea2 Hybrid`** | 支持单模型与独立 **`Krea2 Hybrid` 双模型接力采样**（前段 Raw 带 CFG 定构图 → 后段 Turbo 免 CFG 精修，固定 `ModelSamplingFlux` shift）；原生提供 **`1MP / 2MP / 4MP`** 三档分辨率、自动省去冗余前／负向提示词并默认挂载「极光旧梦」LoRA。 |
| **Anima（2B / 2.9B / Turbo）** | 内置模型独立默认参数（如 `silvermoonmixAnimaEvolved_v2329B_bf16` 自动预设 `Euler a / CFG 3 / 28 步`）、LLLite 控制网（支持 **2.9B Depth Auto-Remap** 与 `DepthAnything`）及专用局部重绘。 |

> 同时兼容 **Qwen-Image 2.1**（四视图设定稿）、**SDXL**（Illustrious / NoobAI / Pony）、**MiniMax H3 视频**以及**自定义导入的 ComfyUI 图像／视频工作流**。

---

### 2. 并行双引擎多图参考 & 三家族统一局部重绘

- **多图参考并行双引擎（`編輯 LoRA` / `SnapRef`）**：
  - 模式切换位于模型选择正上方并自动动态过滤可选模型家族，彻底精简无关选项。
  - **`編輯 LoRA`（限定 MOSS / Krea 2）**：支持 MOSS 原生多图编辑指令（最多 10 张）与 Krea 2 风格参考（最多 2 张）。
  - **`SnapRef`（限定 MOSS）**：内置精简节点 `AnimaMossSnapRef`（整合 [ZUQAQ/ComfyUI-MOSS-MultiImage-Reference](https://github.com/ZUQAQ/ComfyUI-MOSS-MultiImage-Reference) Apache-2.0 核心），支持 **1–4 张单／多图角色直出**、原生 **BiRefNet 自动去背与 15% 上下文紧裁切**、以及按内容哈希缓存免重复编码。
- **三家族统一局部重绘 + 双引擎智能选区**：
  - 将 **Anima（LLLite）／Krea 2（AnyPaint）／MOSS（AnyPaint）** 统一为「专用重绘（推荐）／一般遮罩重绘」两档精简面板，后端自动挂载对应 AnyPaint LoRA。
  - 遮罩编辑器支持**滚轮中心缩放（50%–800%）与空格／右键／抓手平移**，内置 **SAM 3.1 快速选区** 与 **Qwen3-VL 4B（INT8）中英文长句精准选区**双模式（复用本地 `llama-server`，定位后自动释放显存再交由 SAM 3.1 局部裁切精抠）。

---

### 3. 4 阶段放大流水线、无损二采与独立工具模式

- **4 阶段自由组合放大流水线**：按固定顺序自由开关组合：
  `1.1 SAM 修脸` → `1.2 SAM 修手` → `2. AI 精修细节（整图重绘）` → `3. 模型放大（默认 4x-AnimeSharp）` → `4. NVIDIA RTX VSR Pro / DLSS5 放大`
  - 动漫专用人臉检测框（`99coins_anime_girl_face_box.pt`）+ 局部裁切 SAM 3 分割 + 双向扫描线填洞与眼部覆盖率兜底，杜绝整图压缩挖空双眼；修脸／修手统一通用局部精修词并严格沿用原图生成模型。
- **图生图无损原尺寸二采**：未指定尺寸时默认按原图对齐分辨率直接执行（手动宽高上限开放至 `4096`），避免额外缩放损失。
- **极简独立「反推」与「去背」模式**：
  - **反推**：集成 **WD EVA02-Large v3** 实体标签反推 + 本地视觉模型 AI 段落流式描述，支持阈值、格式、自动清理、中英对照与一键套用至文生图。
  - **去背**：集成原生 **BiRefNet** 一键透明去背与右侧棋盘格实时预览，维持原图分辨率输出。

---

### 4. 本地 × 云端双算力一键热切换（Colab L4 / G4）

- 顶栏集成 **`[ 4070 | L4 ]`** 算力切换胶囊与 **`Colab` 控制台**：
  - 一键粘贴 TryCloudflare 链接 + Token 自动启动本地透明桥，无需重启软件即可在本地 4070 与云端 L4 / G4（RTX PRO 6000 96GB 白名单，自动拦截高价卡）之间秒切。
  - Google Drive 大底模／LoRA **异步后台热装队列**（`.staging.part` 原子落盘，彻底消除 Cloudflare `HTTP 524` 超时）、极简生图起止播报、显存一键释放与远程一键关机停扣。

---

### 5. 蔚蓝档案（BA）视觉与全链路创作效率

- **蔚蓝档案主题系统（`ui/css/ba-theme.css`）**：浅色经典／深色夏莱夜航双主题，藏青与天蓝四色按钮体系（全界面零紫色、无点击光效），可开关 `Scenario_Bg` + `BGPoliLight` 几何呼吸背景，搭配专属 BA 图标与极简零冗余文字界面。
- **三段式提示词与三家族随机**：前／主／后缀分栏、中英对照、Danbooru 分类词库；随机页整合 **Anima Wardrobe V6 / K2 Editorial / MOSS Editorial** 三原生插件并与生成页实时联动。
- **LoRA 卡匣与 12 画风工作台**：支持 **Pointer Events 拖拽调整顺序**、自动读取 LoRA 管理器 `usage_tips` 预设强度、删除自动清理触发词；左侧内置「**12 画风**」满版工作台，无缝嵌入 `ComfyUI-RefStyleLoRA` 并与生成页双向同步。
- **实时图库 & 纯提示词片段库**：
  - 图库支持 WebSocket 全链路无闪烁实时刷新、**归档分类（`Newest` / `Anima` / `Krea 2` / `MOSS` / `放大后成图`）+ 时间区间 + 收藏**叠加筛选、回收区原生系统定位文件、大灯箱 `1×–8×` 滚轮中心缩放与拖拽平移。
  - **片段库**专精提示词片段管理（文件夹一级分类 + 标签交集筛选 + 右侧原生直编与封面拖放）。
  - 完整保留 **Booru 瀑布流画廊**（43 款检验印章）、**导演台**、**漫画台与整本上色**、**LoRA 训练精灵**、**本地 `llama.cpp` / 外部 LLM API 改写**、**独立「✦ 助手」**与 **SillyTavern（A1111 兼容）接口**。

---

## 生成模式与工作台全景

### 生成页模式列（11 个核心模式）

| 模式 | 定位与要点 |
|---|---|
| **文生圖** | 主力生图模式，支持 `1MP / 2MP / 4MP` 档位、全家族默认参数与 MOSS 5,002 画师框 |
| **圖生圖** | 支持原图尺寸无损二采与 MOSS 编辑 LoRA 指令改图 |
| **局部重繪** | Anima / Krea 2 / MOSS 统一两档重绘 + 遮罩缩放平移 + SAM 3.1 / Qwen3-VL 智能选区 |
| **擴圖** | 上下左右自由延展画面，补全构图与背景 |
| **多圖參考** | **編輯 LoRA**（MOSS / Krea 2）与 **SnapRef**（MOSS 1–4 图 + 自动去背）并行双引擎 |
| **Krea2 Hybrid** | Krea 2 Raw + Turbo 双模型接力采样，专为高画质 2K/4K 精绘打造 |
| **放大** | 4 阶段流水线（SAM 修脸 → SAM 修手 → AI 精修细节 → 模型放大 → NVIDIA 放大） |
| **四視圖** | 角色设定稿四视图同步改色／换装（Qwen 2.1） |
| **畫廊** | Danbooru / Gelbooru 瀑布流检索、分级色彩标签与 43 款检验印章 |
| **反推** | 独立极简反推工具（WD EVA02-Large v3 标签 + 本地视觉 LLM 段落描述） |
| **去背** | 独立极简透明去背工具（BiRefNet 原分辨率输出 + 棋盘格预览） |

### 左侧主导航（14 个工作台入口）

`01 生成` · `02 隨機（Wardrobe / K2 / MOSS）` · `03 圖庫` · `04 片段庫` · `05 LoRA` · `06 下載中心` · `07 導演` · `08 漫畫` · `09 助手（顶栏独立窗口）` · `10 訓練` · `11 API` · `12 畫風（RefStyleLoRA）` · `13 任務` · `14 設定`

---

## 配套模型、LoRA 与插件目录

项目不直接打包大型模型权重，所有配套本地模型、LoRA 与 ComfyUI 插件均在 **[ASSETS_CATALOG.md](ASSETS_CATALOG.md)** 中完整盘点并附官方原始下载链接（Civitai / Hugging Face / GitHub）：

| 资产类别 | 总数 | 已附原始链接 | 清单位置 |
|---|---:|---:|---|
| **LoRA 模型**（Anima / Krea 2 / MOSS） | 126 | 123 | [ASSETS_CATALOG.md · 一、LoRA 清单](ASSETS_CATALOG.md#%E4%B8%80lora-%E6%A8%A1%E5%9E%8B%E6%B8%85%E5%8D%95%E5%85%B1-126-%E4%B8%AA%E5%90%AB%E5%8E%9F%E5%A7%8B%E9%93%BE%E6%8E%A5-123-%E4%B8%AA) |
| **主模型与功能组件**（底模 / TE / VAE / SAM / 去背 / SnapRef / LLM / 放大） | 87 | 66 | [ASSETS_CATALOG.md · 二、主模型清单](ASSETS_CATALOG.md#%E4%BA%8C%E4%B8%BB%E6%A8%A1%E5%9E%8B%E4%B8%8E%E5%8A%9F%E8%83%BD%E7%BB%84%E4%BB%B6%E6%B8%85%E5%8D%95%E5%85%B1-87-%E4%B8%AA%E5%90%AB%E5%8E%9F%E5%A7%8B%E9%93%BE%E6%8E%A5-66-%E4%B8%AA) |
| **ComfyUI 插件**（含 4 套 PaintDeck 内置节点） | 44 | 44 | [ASSETS_CATALOG.md · 三、插件清单](ASSETS_CATALOG.md#%E4%B8%89comfyui-%E6%8F%92%E4%BB%B6%E6%B8%85%E5%8D%95%E5%85%B1-44-%E4%B8%AA%E5%90%AB-github-%E9%93%BE%E6%8E%A5-44-%E4%B8%AA) |
| **合计** | **257** | **233** | 查看完整文档 👉 [ASSETS_CATALOG.md](ASSETS_CATALOG.md) |

### 随仓库内置的本地 ComfyUI 节点（`resources/extras/`）

| 节点包 | 职责说明 |
|---|---|
| `anima_moss_nodes` | MOSS 4B 文字编码器加载器 + 精简版 **`AnimaMossSnapRef`** 单／多图角色参考节点（内嵌 [ComfyUI-MOSS-MultiImage-Reference](https://github.com/ZUQAQ/ComfyUI-MOSS-MultiImage-Reference) Apache-2.0 推理核心，配合 `models/snapref_moss/snapref_moss_v1_pre1.safetensors` 使用） |
| `anima_comic_nodes` | 漫画台分格排版与气泡填字辅助节点 |
| `anima_h3_nodes` | MiniMax H3 视频生成与长片续写辅助节点 |
| `anima_prompt_enhancer` | 本地提示词增强与格式化辅助节点 |

### 核心联动外部插件速览

- **画师与风格**：`ComfyUI-MossTard`（5,002 画师 Engram）、`ComfyUI-Krea2-StyleTransfer`、`ComfyUI-RefStyleLoRA`（12 画风工作台）
- **局部重绘与控制**：`moss-anypaint`、`krea2-anypaint`、`ComfyUI-Anima-Remap`（2.9B Depth Auto-Remap）、`ComfyUI-Anima-2.9B-loraPatch`
- **随机词库三件套**：`Comfyui-Anima-Wardrobe-V6`、`Comfyui-K2-Editorial`、`Comfyui-MOSS-Editorial`
- **放大与后处理**：`ComfyUI-Impact-Pack` / `Subpack`、`ComfyUI-NVIDIA-RTX-VSR-Pro`、`DLSS5-Comfyui`、`ComfyUI-WD-Timm-Tagger`、`ComfyUI-Lora-Manager`

---

## 架构与快速开始

```mermaid
flowchart LR
    UI["原生 ES Module 前端 (ui/)<br/>Blue Archive 主题"] <-->|"REST /api/* & WebSocket /ws"| Rust["Tauri 2 + Rust 后端<br/>127.0.0.1:8190"]
    MCP["外部 AI 客户端<br/>(Claude / Cursor / Codex)"] <-->|"内嵌 MCP Server"| Rust
    Rust <-->|"本地默认"| Local["本地 ComfyUI<br/>127.0.0.1:8188"]
    Rust <-->|"一键切换 L4/G4"| Bridge["Colab 透明代理桥<br/>tools/colab/"]
    Bridge <-->|"TryCloudflare"| Colab["Google Colab 云端 ComfyUI<br/>(L4 / G4 + 异步热装)"]
    Rust <--> DB[("SQLite + 本地用户数据")]
```

### 运行环境要求

- **操作系统**：Windows 10 / 11（64 位）
- **核心引擎**：本地 ComfyUI（默认 `http://127.0.0.1:8188`，PaintDeck 内建服务监听 `http://127.0.0.1:8190`）
- **硬件建议**：NVIDIA 独立显卡（建议 12GB+ 显存可流畅运行本地 Anima / MOSS / Krea 2，或配合内置 Colab L4 / G4 控制台跑云端算力）

### 目录结构速览

| 路径 | 说明 |
|---|---|
| `src-tauri/` | Rust 后端与 Tauri 2 桌面壳（`graphs.rs` 节点图构建、`server/api_*.rs` Axum API、`updater.rs` 独立版通道、`icons/` 应用图标） |
| `ui/` | 原生 HTML / CSS / ES Module 前端（免打包，刷新页面即刻生效） |
| `ui/css/ba-theme.css` | 蔚蓝档案（BA）浅／深双主题覆盖层 |
| `ui/ba/` | BA 背景纹理、透明主标题标志与应用图标资源 |
| `resources/` | 内置节点（`extras/`）、Danbooru / WeiLin 词库、姿势库、模型目录模板与规则 |
| `tools/` | Colab 冷热分离 v3 笔记本与代理桥（`tools/colab/`）、构建及维护脚本 |
| `tests/` | Node.js 原生自动化测试集（`*.test.cjs`） |
| `ASSETS_CATALOG.md` | 本地 257 项模型、LoRA 与 ComfyUI 插件完整盘点清单 |
| `docs/PROJECT_STRUCTURE.md` | 架构与后端模块详细拆解文档 |

---

## 开发与测试

### 前端热更新与后端编译

- **仅修改前端（`ui/*`）**：无需重新编译 Rust，在桌面端或浏览器直接按 `Ctrl + F5` 刷新即生效。
- **修改 Rust 后端（`src-tauri/*`）**：加载 VS 2022 `vcvars64.bat` 后使用 `trial` 配置编译并覆盖根目录可执行文件：

```bat
call "C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools\VC\Auxiliary\Build\vcvars64.bat"
cd /d src-tauri
cargo build --profile trial --bins
```

关闭运行中的 `anima-app.exe` / `anima-server.exe` 后，将 `src-tauri\target\trial\anima-app.exe` 与 `anima-server.exe` 复制覆盖至项目根目录再启动。

### 自动化测试

```powershell
# 全量前端单元测试（Node.js 内置 test runner，当前基线 406 pass / 0 fail）
$t = @(git ls-files "tests/*.test.cjs")
node --test @t

# Rust 后端节点图与回归测试（复用 trial 缓存避免膨胀 debug 目录）
cd src-tauri
cargo test --lib --profile trial -- graphs::tests
cargo test --lib --profile trial -- updater::tests
```

---

## 版本演进

| 版本 | 日期 | 核心更新摘要 |
|---|---|---|
| **v1.2.6** | 2027-01-02 | **多图参考并行重构（編輯 LoRA / SnapRef）**：切换栏移至模型选单上方并动态过滤模型家族（`編輯 LoRA` 仅 MOSS / Krea 2，`SnapRef` 仅 MOSS，移除多图参考对 Anima / Qwen 2.1 支持）；内置精简 `AnimaMossSnapRef` 节点（整合 `ZUQAQ/ComfyUI-MOSS-MultiImage-Reference` 核心，1–4 图直出 + 原生 BiRefNet 自动去背紧裁切 + 缓存）；精简生成页 12 处冗余说明文字；同步更新 `ASSETS_CATALOG.md` 与 `THIRD_PARTY_NOTICES.md`。 |
| **v1.2.5** | 2027-01-02 | 生成页新增独立极简 **「反推」**（WD EVA02-Large v3 + 本地视觉模型）与 **「去背」**（BiRefNet）模式；统一 **Anima / Krea 2 / MOSS** 三家族局部重绘与 AnyPaint 管线，遮罩编辑器支持缩放平移及 **SAM 3.1 + Qwen3-VL 4B** 双模式选区；左侧新增 **「12 画风」**（`ComfyUI-RefStyleLoRA`）满版工作台；根治 Colab 热装 `HTTP 524` 超时（异步队列 + `.staging.part` 原子落盘）并升级 Cell 1 为 L4 / G4 双白名单；新增并精简 `ASSETS_CATALOG.md` 全量资产盘点。 |
| **v1.2.4** | 2026-12-31 | 原生内置 **Colab L4 云端算力控制台**与顶栏 **`[ 4070 \| L4 ]`** 一键热切换胶囊，支持本地透明桥、按需热装、显存释放与一键远程关机停扣。 |
| **v1.2.3** | 2026-12-30 | 升级 4 阶段放大流水线为 **`SAM 修脸 → SAM 修手 → AI 精修细节 → 模型放大 → NVIDIA 放大`**，修复 SAM 3 整图压缩挖空双眼并统一修脸／修手通用精修词；接入 `MOSS Editorial` 随机插件与回收区原生定位 `/api/image/{id}/reveal`。 |
| **v1.2.2** | 2026-12-28 | 将 **MOSS-T.A.R.D 5,002 画师填写框**推广至全部 MOSS 模型，非 MossTard 底模自动外挂 `external_table` Engram。 |
| **v1.2.1** | 2026-12-28 | 完整适配画师版 MOSS（MOSS-T.A.R.D v1.0），内置 5,002 画师离线模糊／别名补全与 `concat`/`blend` 混搭。 |
| **v1.2.0** | 2026-12-26 | 适配 **MOSS-Image-Base Turbo**，移除非 Turbo 快速／去色带／MOSS 构图控制与批量每行一句；实现 LoRA 拖拽排序、图库全链路实时刷新与 `usage_tips` 预设强度自动引用。 |
| **v1.1.0** | 2026-12-13 | 图库顶栏新增归档下拉（Newest / Anima / Krea 2 / MOSS / 放大后成图）与时间区间筛选；重构资产库为纯提示词 **片段库**。 |
| **v1.0.0** | 2026-12-12 | 独立仓库首发版：蔚蓝档案（BA）双主题与新版图标、移除点击光效、Krea 2 Hybrid、2.9B Depth Auto-Remap、图生图原图二采与灯箱滚轮缩放。 |

---

## 开源协议与致谢

本项目以 **GNU General Public License v3.0（GPL-3.0）** 授权开源，详见 [LICENSE](LICENSE)。

- 项目内附带或联动的第三方开源组件（包括但不限于 `ComfyUI-MOSS-MultiImage-Reference` SnapRef 核心、`bluearchive-logo`、FableCut 剪辑台、WeiLin 词库、OpenCC、three.js 等）均各自保留原项目协议，完整声明请参阅 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
- 感谢原 PaintDeck 项目与 ComfyUI 开源社区生态。
