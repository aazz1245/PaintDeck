# 繪匣 PaintDeck × ComfyUI 原生可视化 × Colab L4（冷热分离极速版）

## 一、零敲代码日常 3 步走
1. **打开本机可视化控制台**：双击 [Colab_L4_控制台.cmd](Colab_L4_控制台.cmd)（自动在浏览器打开 `http://127.0.0.1:18189`）。
2. **开机并连接**：
   - 在控制台点 **「🚀 打开 Colab L4 笔记本」** → Cell 4 选好本次预设（默认 `m+k: MossTard + Krea2 Turbo`）→ 按 **`Ctrl + F9`**（冷热分离约 1~1.5 分钟就绪）；
   - 复制 Cell 5 输出的整行链接粘贴到控制台 → 点 **「🔌 一键连接 Colab L4」**。
3. **自由选择两个可视化操作界面 & 一键关机**：
   - 点 **「🎨 打开 ComfyUI 原生可视化画布」**（`http://127.0.0.1:18188`）：免密码直达完整节点界面，左侧「工作流」预置 4 套开箱即用工作流，Drive 全部 5 底模 + 36 LoRA 下拉即选、点运行自动按需热装，成图与修改的工作流自动永久存入你的 5 TB Google Drive！
   - 点 **「🖥️ 打开 繪匣 PaintDeck」**（`http://127.0.0.1:8190`）：继续使用 BA 界面与全部 5 个内置 Gemini Skill。
   - 画完点控制台红色按钮 **「🛑 一键远程关机停扣」**（或双击 `一键关闭Colab_L4.cmd`），立刻释放 L4 停止扣算力点并切回本机模式（同时保留 20 分钟闲置自动关机兜底）。

## 二、冷热分离架构亮点
- **免费 CPU 阶段（0 扣点）**：新模型/LoRA 下载到 5 TB Google Drive `/MyDrive/PaintDeck_Colab/models/`。
- **L4 GPU 极速拉起**：`uv` 秒装依赖 + `cache/custom_nodes.tar` 3 秒解压插件 + `extra_model_paths.yaml` 零等待映射全部资产 + 仅拷本次 `PRESET` 1~2 个主模型到本地 SSD 防 FUSE 限流 + `user/` 与 `output/` 软链 Drive 零丢图。
- **4 套预置可视化工作流**（`workflows/`）：
  1. `01_MOSS_画师版文生图(MossTard).json`
  2. `02_Krea2_Turbo_文生图与图生图.json`
  3. `03_Krea2_Hybrid_双模型接力.json`
  4. `04_多模型二采_MOSS一采+Krea2Turbo精绘.json`
