#!/usr/bin/env python3
"""
构建 L4 专用 PaintDeck_Colab_Server.ipynb（冷热分离 · 算力分级 · 全可视化版）。
融合特性：
1. 冷热分离极速启动：uv 秒装依赖 + custom_nodes.tar 单文件缓存 + extra_model_paths.yaml 零等待映射
   + user/ & output/ 软链接到 5TB Google Drive（断线零丢图、零丢工作流）+ 仅拷本次 1~2 个主模型到本地 SSD；
2. 全兼容 ComfyUI 原生浏览器可视化界面（/api/prompt、/api/object_info、/api/models/* 全量透传与热装）
   + 自动预置 4 套开箱即用工作流到 user/default/workflows/；
3. 严格锁定仅使用 L4 GPU + Bearer Token 强鉴权 + 实时 L4 显存监控 + 本机一键远程关机 + 20 分钟闲置自动关机。
"""
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
MANIFEST_PATH = HERE / "colab_manifest.json"
WF_DIR = HERE / "workflows"
OUT_IPYNB = HERE / "PaintDeck_Colab_Server.ipynb"

manifest_data = json.loads(MANIFEST_PATH.read_text(encoding="utf-8-sig"))
manifest_json_str = json.dumps(manifest_data, ensure_ascii=False, indent=2)

preset_workflows = {}
if WF_DIR.is_dir():
    for wf_file in sorted(WF_DIR.glob("*.json")):
        preset_workflows[wf_file.name] = json.loads(wf_file.read_text(encoding="utf-8-sig"))
workflows_json_str = json.dumps(preset_workflows, ensure_ascii=False)


def md_cell(text: str) -> dict:
    return {
        "cell_type": "markdown",
        "metadata": {},
        "source": [line + "\n" for line in text.strip("\n").splitlines()],
    }


def code_cell(code: str, collapsed: bool = False) -> dict:
    meta = {"cellView": "form"} if "#@title" in code else {}
    if collapsed:
        meta["collapsed"] = True
    return {
        "cell_type": "code",
        "execution_count": None,
        "metadata": meta,
        "outputs": [],
        "source": [line + "\n" for line in code.strip("\n").splitlines()],
    }


# ---------------- Cell 0: 说明 ----------------
cell_intro = md_cell("""
# 🎨 繪匣 PaintDeck × ComfyUI 原生可视化 × Colab L4（冷热分离极速版）

核心架构：**「冷热分离，算力分级，全可视化零代码操作」**
- **免费 CPU 阶段（0 算力点）**：新增模型/LoRA 下载到 5 TB Google Drive（`/MyDrive/PaintDeck_Colab/models/`）。
- **L4 GPU 冷启动（~1–1.5 分钟进界面）**：
  - `uv` 极速装依赖 + `custom_nodes.tar` 3 秒解压插件 + `extra_model_paths.yaml` 零等待挂接 Drive 全部资产；
  - `user/`（内置 4 套预置工作流）与 `output/`（原图自动保存）直接软链接到 Google Drive，断线零丢图；
  - **精细按需加载**：默认 `m+k` 只拷 `MossTard_v1_int8_convrot` + `krea2_anime_tuned_turbo_fp8_scaled` 到本地 SSD，LoRA 零拷贝按需热装。
- **双可视化界面 + 本机图形控制台**：
  - 双击本机 `Colab_L4_控制台.cmd` 粘贴 Cell 5 链接即可**一键直达 ComfyUI 原生可视化画布 (`:18188`)** 或 **繪匣 PaintDeck (`:8190`)**，实时看 L4 显存并在控制台一键远程关机停扣（公网仍强制 Bearer Token `401` 防白嫖）。
""")

# ---------------- Cell 1: 挂载 Drive & 校验 L4 / G4 GPU ----------------
cell_1 = code_cell("""
#@title 1️⃣ 挂载 5 TB Google Drive & 校验 GPU（默认白名单 L4 / G4，拦截 A100/H100）
ALLOW_GPU_TIER = "L4_OR_G4" #@param ["L4_OR_G4", "L4_ONLY", "G4_ONLY", "ANY"]
ALLOW_CPU_FOR_SYNC_ONLY = False #@param {type:"boolean"}
DRIVE_BASE_DIR = "/content/drive/MyDrive/PaintDeck_Colab" #@param {type:"string"}

import os, subprocess, shutil
from google.colab import drive

gpu_out = ""
if shutil.which("nvidia-smi"):
    gpu_info = subprocess.run(
        ["nvidia-smi", "--query-gpu=name,memory.total", "--format=csv,noheader"],
        capture_output=True, text=True
    )
    if gpu_info.returncode == 0:
        gpu_out = gpu_info.stdout.strip()

if not gpu_out:
    if ALLOW_CPU_FOR_SYNC_ONLY:
        print("🆓 当前为免费 CPU 运行时（0 算力点消耗），仅用于执行 Cell 2 同步模型到 Google Drive。")
    else:
        raise RuntimeError("❌ 未检测到 GPU！请在菜单「代码执行程序 → 更改运行时类型」选择 L4 或 G4 GPU（若仅首次同步模型到 Drive 可勾选 ALLOW_CPU_FOR_SYNC_ONLY）。")
else:
    gpu_line = gpu_out.splitlines()[0]
    gpu_up = gpu_line.upper()
    is_l4 = "L4" in gpu_up
    is_g4 = any(k in gpu_up for k in ("RTX PRO 6000", "PRO 6000", "BLACKWELL", "G4"))
    print(f"🖥️ 当前分配 GPU: {gpu_line}")
    if ALLOW_GPU_TIER == "L4_ONLY" and not is_l4:
        raise RuntimeError(f"⛔ 当前 GPU 为 [{gpu_line}]，不符合 L4_ONLY 规定！请释放运行时避免多扣算力点。")
    elif ALLOW_GPU_TIER == "G4_ONLY" and not is_g4:
        raise RuntimeError(f"⛔ 当前 GPU 为 [{gpu_line}]，不符合 G4_ONLY 规定！请释放运行时避免误用 A100/H100。")
    elif ALLOW_GPU_TIER == "L4_OR_G4" and not (is_l4 or is_g4):
        raise RuntimeError(
            f"⛔ 当前 GPU 为 [{gpu_line}]，不在『L4 / G4』允许白名单内（疑似回退到了 A100/H100）！\\n"
            f"请立刻点击「代码执行程序 → 断开连接并删除运行时」防止高倍扣点。"
        )

if not os.path.exists("/content/drive/MyDrive"):
    drive.mount("/content/drive")

for sub in ("models/diffusion_models", "models/loras", "cache", "user/default/workflows", "output"):
    os.makedirs(f"{DRIVE_BASE_DIR}/{sub}", exist_ok=True)

total, used, free = shutil.disk_usage("/content")
print(f"💾 /content 本地高速盘可用: {free / (1024**3):.1f} GB / {total / (1024**3):.1f} GB")
print(f"☁️ Google Drive 冷存储目录: {DRIVE_BASE_DIR}")
print("✅ 步骤 1 完成")
""")

# ---------------- Cell 2: 清单 & 首次同步到 Drive ----------------
cell_2 = code_cell(f"""
#@title 2️⃣ 资产清单 & 免费 CPU 同步新模型到 5 TB Drive（日常开机设为 skip）
SYNC_MODE = "skip" #@param ["skip", "auto", "force"]
SYNC_WORKERS = 3 #@param {{type:"slider", min:1, max:6, step:1}}

import json, os, struct, subprocess, sys
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor, as_completed

EMBEDDED_MANIFEST = json.loads(r'''{manifest_json_str}''')

drive_manifest_path = Path(DRIVE_BASE_DIR) / "colab_manifest.json"
if drive_manifest_path.is_file():
    print(f"📄 检测到 Drive 中的自定义清单，优先加载: {{drive_manifest_path}}")
    MANIFEST = json.loads(drive_manifest_path.read_text(encoding="utf-8-sig"))
else:
    MANIFEST = EMBEDDED_MANIFEST
    drive_manifest_path.write_text(json.dumps(MANIFEST, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"📄 已将内置清单写入 Drive: {{drive_manifest_path}}")

def is_valid_safetensors(path: Path, expected_bytes: int | None) -> bool:
    if not path.is_file():
        return False
    sz = path.stat().st_size
    if sz < 1024 * 1024:
        return False
    if expected_bytes and abs(sz - expected_bytes) > max(int(expected_bytes * 0.05), 5 * 1024 * 1024):
        return False
    try:
        with path.open("rb") as f:
            hdr_len = struct.unpack("<Q", f.read(8))[0]
            if hdr_len <= 0 or hdr_len > 100 * 1024 * 1024:
                return False
            head = f.read(min(hdr_len, 64))
            if not head.lstrip().startswith(b"{{"):
                return False
    except Exception:
        return False
    return True

drive_items = [it for it in MANIFEST["items"] if it["source"] in ("civitai", "local_manual")]

if SYNC_MODE == "skip":
    print("⏭️ 已设为 skip，秒速跳过 Drive 文件巡检（直接使用已有 50 GB 资产）。")
else:
    missing_civitai = []
    missing_manual = []
    for it in drive_items:
        dest = Path(DRIVE_BASE_DIR) / "models" / it["category"] / it["rel_path"]
        if not is_valid_safetensors(dest, it.get("expected_bytes")):
            if it["source"] == "civitai":
                missing_civitai.append((it, dest))
            else:
                missing_manual.append((it, dest))
    print(f"📊 Drive 资产体检: 需同步 Civitai 文件 {{len(missing_civitai)}} 个，纯本地手工文件缺失 {{len(missing_manual)}} 个")

    if SYNC_MODE == "auto" and not missing_civitai:
        print("✅ Drive 中全部 Civitai 资产已完整就绪，自动跳过下载！")
    else:
        if SYNC_MODE == "force":
            missing_civitai = [
                (it, Path(DRIVE_BASE_DIR) / "models" / it["category"] / it["rel_path"])
                for it in drive_items if it["source"] == "civitai"
            ]
        civitai_key = ""
        try:
            from google.colab import userdata
            civitai_key = (userdata.get("CIVITAI_API_KEY") or "").strip()
            if civitai_key:
                print("🔑 已从 Colab Secrets 读取 CIVITAI_API_KEY")
        except Exception:
            pass
        if not civitai_key:
            from getpass import getpass
            civitai_key = getpass("请输入 Civitai API Key（可留空回车）: ").strip()

        def build_urls(item):
            urls = []
            for u in (item.get("url"), item.get("fallback_url")):
                if u and u not in urls:
                    urls.append(u)
            return urls

        def download_one(item, dest: Path):
            dest.parent.mkdir(parents=True, exist_ok=True)
            tmp = dest.with_suffix(dest.suffix + ".part")
            last_err = "unknown"
            for base_url in build_urls(item):
                url = base_url
                if civitai_key:
                    sep = "&" if "?" in url else "?"
                    url = f"{{url}}{{sep}}token={{civitai_key}}"
                cmd = [
                    "curl", "-fSL", "--retry", "3", "--retry-delay", "3",
                    "--connect-timeout", "20", "-C", "-",
                    "-A", "Mozilla/5.0",
                    "-o", str(tmp), url
                ]
                if civitai_key:
                    cmd.extend(["-H", f"Authorization: Bearer {{civitai_key}}"])
                r = subprocess.run(cmd, capture_output=True, text=True)
                if r.returncode == 0 and is_valid_safetensors(tmp, item.get("expected_bytes")):
                    tmp.replace(dest)
                    return True, f"✅ {{item['category']}}/{{item['rel_path']}} ({{dest.stat().st_size/(1024**2):.1f}} MB)"
                else:
                    last_err = (r.stderr or "校验失败").strip().splitlines()[-1] if r.stderr else "校验失败"
                    if tmp.exists():
                        tmp.unlink()
            return False, f"❌ {{item['category']}}/{{item['rel_path']}} -> {{last_err}}"

        failed = []
        with ThreadPoolExecutor(max_workers=SYNC_WORKERS) as ex:
            futs = {{ex.submit(download_one, it, dst): (it, dst) for it, dst in missing_civitai}}
            for fut in as_completed(futs):
                ok, msg = fut.result()
                print(msg)
                if not ok:
                    failed.append(futs[fut])
        if failed:
            print(f"\\n⚠️ 有 {{len(failed)}} 个文件下载失败：")
            for it, dst in failed:
                print(f"   - {{dst}}")
""")

# ---------------- Cell 3: uv 极速安装 ComfyUI + custom_nodes.tar 缓存 + user/output 软链 + 预置 4 套工作流 ----------------
cell_3 = code_cell(f"""
#@title 3️⃣ 每次开机：uv 极速拉起 ComfyUI + 3 秒解压插件包 + 挂载 Drive 工作流与出图目录
COMFY_DIR = "/content/ComfyUI"
COMFY_TAG = "v0.43.2" #@param {{type:"string"}}
INSTALL_LORA_MANAGER = False #@param {{type:"boolean"}}

import json, os, re, shutil, subprocess, time
from pathlib import Path

t0 = time.time()
PRESET_WORKFLOWS = json.loads(r'''{workflows_json_str}''')

def run(cmd, cwd=None, check=True):
    print(f"$ {{cmd}}")
    r = subprocess.run(cmd, shell=True, cwd=cwd)
    if check and r.returncode != 0:
        raise RuntimeError(f"命令失败 (code={{r.returncode}}): {{cmd}}")
    return r.returncode

# 1. 浅克隆 ComfyUI 到本地 SSD
if not Path(COMFY_DIR).exists():
    rc = run(f"git clone --depth 1 --branch {{COMFY_TAG}} https://github.com/comfyanonymous/ComfyUI.git {{COMFY_DIR}}", check=False)
    if rc != 0:
        run(f"git clone --depth 1 https://github.com/comfyanonymous/ComfyUI.git {{COMFY_DIR}}")
else:
    print("✅ ComfyUI 目录已存在，跳过克隆")

# 2. 插件打包复用（命中 Drive custom_nodes.tar 仅需 3 秒解压，未命中则克隆并自动缓存成 tar）
tar_name = "custom_nodes_with_lm.tar" if INSTALL_LORA_MANAGER else "custom_nodes.tar"
tar_path = Path(DRIVE_BASE_DIR) / "cache" / tar_name
cn_dir = Path(COMFY_DIR) / "custom_nodes"
mosstard_dir = cn_dir / "ComfyUI-MossTard"

if not mosstard_dir.exists():
    if tar_path.is_file() and tar_path.stat().st_size > 10240:
        print(f"⚡ 命中 Drive 插件缓存，极速解压: {{tar_path.name}}")
        run(f'tar -xf "{{tar_path}}" -C "{{COMFY_DIR}}"')
    else:
        run(f'git clone --depth 1 https://github.com/GumGum10/ComfyUI-MossTard.git "{{mosstard_dir}}"')
        if INSTALL_LORA_MANAGER:
            lm_dir = cn_dir / "ComfyUI-Lora-Manager"
            run(f'git clone --depth 1 https://github.com/willmiao/ComfyUI-Lora-Manager.git "{{lm_dir}}"', check=False)
        print(f"📦 首次打包插件缓存至 Drive 供下次 3 秒秒解: {{tar_path.name}}")
        run(f'tar -cf "{{tar_path}}" -C "{{COMFY_DIR}}" custom_nodes', check=False)
else:
    print("✅ custom_nodes 已就绪")

# 3. 精确过滤 torch/torchvision/torchaudio（保留 torchsde），使用 uv 极速安装依赖
req_in = Path(COMFY_DIR) / "requirements.txt"
req_filtered = Path("/tmp/comfy_req_notorch.txt")
lines = []
for req_file in [req_in, mosstard_dir / "requirements.txt"] + ([cn_dir / "ComfyUI-Lora-Manager" / "requirements.txt"] if INSTALL_LORA_MANAGER else []):
    if not req_file.is_file():
        continue
    for ln in req_file.read_text(encoding="utf-8", errors="ignore").splitlines():
        s = ln.strip()
        low = s.lower()
        if not s or s.startswith("#"):
            continue
        if re.match(r"^(torch|torchvision|torchaudio)([<>=!~;\s\[]|$)", low):
            continue
        if s not in lines:
            lines.append(s)
req_filtered.write_text("\\n".join(lines) + "\\n", encoding="utf-8")

if not shutil.which("uv"):
    run("pip install -q uv")
run("uv pip install --system --no-cache -q -r /tmp/comfy_req_notorch.txt aiohttp hf_transfer huggingface_hub")

# 4. 软链接 output/ 与 user/ 到 5TB Google Drive（断线零丢图、零丢工作流）并写入 4 套预置工作流
drive_out = Path(DRIVE_BASE_DIR) / "output"
drive_user = Path(DRIVE_BASE_DIR) / "user"
drive_wf = drive_user / "default" / "workflows"
drive_out.mkdir(parents=True, exist_ok=True)
drive_wf.mkdir(parents=True, exist_ok=True)

for local_name, drive_target in (("output", drive_out), ("user", drive_user)):
    lp = Path(COMFY_DIR) / local_name
    if lp.is_symlink():
        lp.unlink()
    elif lp.exists():
        shutil.rmtree(lp)
    os.symlink(drive_target, lp)

written_wfs = 0
for wf_name, wf_obj in PRESET_WORKFLOWS.items():
    dest_wf = drive_wf / wf_name
    if not dest_wf.is_file():
        dest_wf.write_text(json.dumps(wf_obj, ensure_ascii=False, indent=2), encoding="utf-8")
        written_wfs += 1
print(f"🗂️ 工作流目录已挂载至 Drive（新增预置工作流 {{written_wfs}} 套，已有工作流保留不覆盖）")

# 5. 安装 cloudflared 单文件二进制
if not Path("/usr/local/bin/cloudflared").exists():
    run("curl -fsSL https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64 -o /usr/local/bin/cloudflared && chmod +x /usr/local/bin/cloudflared")

print(f"✅ 步骤 3 完成（耗时 {{time.time()-t0:.1f}}s）：ComfyUI + 插件 + 工作流 + uv 依赖全部就绪")
""")

# ---------------- Cell 4: extra_model_paths.yaml + 按需仅拷本次 1~2 个主模型到本地 SSD ----------------
cell_4 = code_cell("""
#@title 4️⃣ 每次开机：挂载 extra_model_paths.yaml + 仅拷本次所需主模型到本地 SSD（LoRA 按需热装）
PRESET = "m+k (MossTard + Krea2 Turbo)" #@param ["m+k (MossTard + Krea2 Turbo)", "krea2_hybrid (Raw + Turbo)", "moss_only (MossTard)", "krea2_turbo_only", "custom"]
LORA_MODE = "on_demand" #@param ["on_demand", "drive_direct", "copy_active"]
PRELOAD_LORAS = "" #@param {type:"string"}
#@markdown ---
#@markdown **仅当 `PRESET = custom` 时以下 5 个单独底模开关生效：**
LOAD_MOSSTARD = True #@param {type:"boolean"}
LOAD_ONEOBSESSION = False #@param {type:"boolean"}
LOAD_MOSS_BASE = False #@param {type:"boolean"}
LOAD_KREA2_TURBO = True #@param {type:"boolean"}
LOAD_KREA2_RAW = False #@param {type:"boolean"}
COPY_WORKERS = 4 #@param {type:"slider", min:1, max:8, step:1}

import os, shutil, time
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor, as_completed
from urllib.parse import urlparse

os.environ["HF_HUB_ENABLE_HF_TRANSFER"] = "1"
from huggingface_hub import hf_hub_download

PRESET_MAP = {
    "m+k (MossTard + Krea2 Turbo)": [
        "MossTard_v1_int8_convrot.safetensors",
        "krea2_anime_tuned_turbo_fp8_scaled.safetensors",
    ],
    "krea2_hybrid (Raw + Turbo)": [
        "krea2_anime_tuned_raw_fp8_scaled.safetensors",
        "krea2_anime_tuned_turbo_fp8_scaled.safetensors",
    ],
    "moss_only (MossTard)": [
        "MossTard_v1_int8_convrot.safetensors",
    ],
    "krea2_turbo_only": [
        "krea2_anime_tuned_turbo_fp8_scaled.safetensors",
    ],
}

if PRESET in PRESET_MAP:
    selected_unets = set(PRESET_MAP[PRESET])
else:
    selected_unets = set()
    if LOAD_MOSSTARD: selected_unets.add("MossTard_v1_int8_convrot.safetensors")
    if LOAD_ONEOBSESSION: selected_unets.add("OneObsession_BASE_v2-INT8.safetensors")
    if LOAD_MOSS_BASE: selected_unets.add("mossImage_base_pruned_int8.safetensors")
    if LOAD_KREA2_TURBO: selected_unets.add("krea2_anime_tuned_turbo_fp8_scaled.safetensors")
    if LOAD_KREA2_RAW: selected_unets.add("krea2_anime_tuned_raw_fp8_scaled.safetensors")

if not selected_unets:
    raise RuntimeError("❌ 未选中任何底模，请选择一个 PRESET 或在 custom 下至少勾选 1 个底模。")

t0 = time.time()
comfy_models = Path(COMFY_DIR) / "models"
drive_models = Path(DRIVE_BASE_DIR) / "models"

# 1. 生成 extra_model_paths.yaml：零等待将 Drive 全部模型/LoRA 映射给 ComfyUI 原生界面
#    （已拷到本地 SSD /content/ComfyUI/models/ 的同名主模型优先级更高，自动走本地高速盘！）
extra_yaml = Path(COMFY_DIR) / "extra_model_paths.yaml"
extra_yaml.write_text(
    f"gdrive:\\n"
    f"    base_path: {drive_models}/\\n"
    f"    diffusion_models: diffusion_models/\\n"
    f"    text_encoders: text_encoders/\\n"
    f"    vae: vae/\\n"
    f"    loras: loras/\\n"
    f"    checkpoints: checkpoints/\\n",
    encoding="utf-8",
)
print(f"🗺️ 已生成 extra_model_paths.yaml（Drive 全部 5 底模 + 36 LoRA 零等待映射可见）")

unet_items = [it for it in MANIFEST["items"] if it["category"] == "diffusion_models" and it["rel_path"] in selected_unets]
active_families = {it["family"] for it in unet_items}

def ensure_hf_item(it):
    dest = comfy_models / it["category"] / it["rel_path"]
    if dest.is_file() and dest.stat().st_size > 1024 * 1024:
        return f"⏭️ HF 已就绪: {it['category']}/{it['rel_path']}"
    dest.parent.mkdir(parents=True, exist_ok=True)
    u = urlparse(it["url"])
    parts = u.path.strip("/").split("/")
    idx = parts.index("resolve")
    repo_id = "/".join(parts[:idx])
    rev = parts[idx + 1]
    filename = "/".join(parts[idx + 2:])
    cached = hf_hub_download(repo_id=repo_id, filename=filename, revision=rev, local_dir=None)
    if dest.exists() or dest.is_symlink():
        dest.unlink()
    os.symlink(cached, dest)
    return f"⚡ HF 直下完成: {it['category']}/{it['rel_path']} ({Path(cached).stat().st_size/(1024**3):.2f} GB)"

def stage_drive_file(category: str, rel_path: str):
    rel_clean = rel_path.replace("\\\\", "/").lstrip("/")
    src = drive_models / category / rel_clean
    dest = comfy_models / category / rel_clean
    if not src.is_file():
        return False, f"⚠️ Drive 缺失(跳过): {category}/{rel_clean}"
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.is_file() and not dest.is_symlink() and dest.stat().st_size == src.stat().st_size:
        return True, f"⏭️ 本地 SSD 已就绪: {category}/{rel_clean}"
    if dest.is_symlink():
        dest.unlink()
    # 先拷入 .staging.part 临时文件再原子改名，防止未拷完就被误判为已热装
    tmp = dest.with_suffix(dest.suffix + ".staging.part")
    try:
        shutil.copy2(src, tmp)
        os.replace(tmp, dest)
    except Exception as e:
        if tmp.exists():
            try:
                tmp.unlink()
            except Exception:
                pass
        return False, f"❌ 拷贝失败: {category}/{rel_clean} ({e})"
    return True, f"📦 已拷到本地 SSD: {category}/{rel_clean} ({src.stat().st_size/(1024**2):.0f} MB)"

def ensure_family_components(family: str):
    for it in MANIFEST["items"]:
        if it["source"] == "hf" and it["family"] == family:
            print(ensure_hf_item(it), flush=True)

def stage_on_demand(category: str, rel_path: str):
    rel_clean = rel_path.replace("\\\\", "/").lstrip("/")
    ok, msg = stage_drive_file(category, rel_clean)
    if ok:
        print(f"⚡ [按需热装] {msg}", flush=True)
        if category == "diffusion_models":
            for it in MANIFEST["items"]:
                if it["category"] == "diffusion_models" and it["rel_path"] == rel_clean:
                    ensure_family_components(it["family"])
                    break
    return ok, msg

hf_jobs = [it for it in MANIFEST["items"] if it["source"] == "hf" and it["family"] in active_families]
print(f"🎯 预设: [{PRESET}] | 本次热装主模型 ({len(unet_items)} 个): {sorted(selected_unets)}")
print(f"🎯 对应家族: {sorted(active_families)} | HF 配套 (TE+VAE): {len(hf_jobs)} 项 | LoRA 策略: {LORA_MODE}")

# 2. 并行拉取对应家族的 HF 配套件（text_encoders + vae）到本地高速盘
with ThreadPoolExecutor(max_workers=4) as ex:
    for fut in as_completed([ex.submit(ensure_hf_item, it) for it in hf_jobs]):
        print(fut.result())

# 3. 仅将本次选中的 1~2 个主模型拷到本地 SSD（避开 FUSE 大文件限流）
with ThreadPoolExecutor(max_workers=min(COPY_WORKERS, max(1, len(unet_items)))) as ex:
    for fut in as_completed([ex.submit(stage_drive_file, "diffusion_models", it["rel_path"]) for it in unet_items]):
        _, msg = fut.result()
        print(msg)

# 4. LoRA 按需处理（默认 on_demand = 0 字节盲拷，提交生图时自动热拷到本地 SSD）
if LORA_MODE == "on_demand":
    preload_list = [x.strip() for x in PRELOAD_LORAS.split(",") if x.strip()]
    for lp in preload_list:
        _, msg = stage_drive_file("loras", lp)
        print(msg)
    if not preload_list:
        print("⚡ LoRA 设为 on_demand（开机 0 拷贝，通过 extra_model_paths.yaml 全可见，生图时自动秒拷到本地 SSD）")
elif LORA_MODE == "drive_direct":
    print("🔗 LoRA 直接经 extra_model_paths.yaml 从 Drive 读取（0 拷贝）")
else:
    lora_items = [it for it in MANIFEST["items"] if it["category"] == "loras" and it["family"] in active_families]
    cnt = 0
    with ThreadPoolExecutor(max_workers=COPY_WORKERS) as ex:
        for fut in as_completed([ex.submit(stage_drive_file, "loras", it["rel_path"]) for it in lora_items]):
            ok, _ = fut.result()
            if ok: cnt += 1
    print(f"📦 已拷 {cnt} 支活跃家族 LoRA 到本地 SSD")

print(f"\\n✅ 步骤 4 完成（耗时 {time.time()-t0:.1f}s）")
""")

# ---------------- Cell 5: 启动 ComfyUI + 全兼容 /api/* 鉴权反代 + L4 实时显存状态 + 远程/闲置关机 ----------------
cell_5 = code_cell("""
#@title 5️⃣ 启动 ComfyUI L4 服务 + 鉴权隧道（全兼容 ComfyUI 原生界面 & PaintDeck）
IDLE_SHUTDOWN_MINUTES = 20 #@param {type:"integer"}
CUSTOM_TOKEN = "" #@param {type:"string"}

import asyncio, json, os, queue, re, secrets, subprocess, sys, threading, time
from datetime import datetime, timezone, timedelta
from pathlib import Path
import aiohttp
from aiohttp import web

TZ_CN = timezone(timedelta(hours=8))
def ts_cn() -> str:
    return datetime.now(TZ_CN).strftime("%H:%M:%S")

COMFY_PORT = 8188
PROXY_PORT = 8189
TOKEN = CUSTOM_TOKEN.strip() or ("pd_colab_" + secrets.token_hex(16))
LAST_ACTIVITY = time.time()
SHUTDOWN_FLAG = threading.Event()
COMFY_PROC = None
CF_PROC = None
STAGE_LOCK = threading.Lock()
STAGE_QUEUE = queue.Queue()
STAGING_SET = set()
STAGING_SET_LOCK = threading.Lock()
STAGE_ERRORS = {}
ACTIVE_JOBS = {}
CURRENT_JOB = None

def stage_worker_loop():
    while not SHUTDOWN_FLAG.is_set():
        try:
            cat, rel_clean = STAGE_QUEUE.get(timeout=1.0)
        except queue.Empty:
            continue
        key = f"{cat}/{rel_clean}"
        t_st = time.time()
        print(f"📦 [{ts_cn()}] 开始后台热装: {rel_clean}", flush=True)
        try:
            with STAGE_LOCK:
                ok, msg = stage_on_demand(cat, rel_clean)
            if ok:
                STAGE_ERRORS.pop(key, None)
                print(f"✅ [{ts_cn()}] 热装完成: {rel_clean} (耗时 {time.time() - t_st:.1f}s)", flush=True)
            else:
                STAGE_ERRORS[key] = msg
                print(f"❌ [{ts_cn()}] 热装失败: {rel_clean} -> {msg}", flush=True)
        except Exception as e:
            STAGE_ERRORS[key] = str(e)
            print(f"❌ [{ts_cn()}] 热装异常: {rel_clean} -> {e}", flush=True)
        finally:
            with STAGING_SET_LOCK:
                STAGING_SET.discard(key)
            STAGE_QUEUE.task_done()

threading.Thread(target=stage_worker_loop, daemon=True).start()

def enqueue_stage(cat: str, rel: str) -> str:
    rel_clean = rel.replace("\\\\", "/").lstrip("/")
    dest = Path(COMFY_DIR) / "models" / cat / rel_clean
    src = Path(DRIVE_BASE_DIR) / "models" / cat / rel_clean
    if dest.is_file() and not dest.is_symlink() and src.is_file() and dest.stat().st_size == src.stat().st_size:
        return "staged"
    key = f"{cat}/{rel_clean}"
    with STAGING_SET_LOCK:
        if key in STAGING_SET:
            return "staging"
        STAGING_SET.add(key)
    STAGE_ERRORS.pop(key, None)
    STAGE_QUEUE.put((cat, rel_clean))
    return "queued"

def touch_activity():
    global LAST_ACTIVITY
    LAST_ACTIVITY = time.time()

def query_gpu_stats() -> dict:
    try:
        r = subprocess.run(
            ["nvidia-smi", "--query-gpu=name,memory.used,memory.total,utilization.gpu", "--format=csv,noheader,nounits"],
            capture_output=True, text=True, timeout=3
        )
        if r.returncode == 0 and r.stdout.strip():
            parts = [p.strip() for p in r.stdout.strip().splitlines()[0].split(",")]
            return {
                "gpu_name": parts[0],
                "vram_used_mb": int(parts[1]),
                "vram_total_mb": int(parts[2]),
                "gpu_util": int(parts[3]),
            }
    except Exception:
        pass
    return {"gpu_name": "NVIDIA L4", "vram_used_mb": 0, "vram_total_mb": 23034, "gpu_util": 0}

def trigger_colab_shutdown(reason: str):
    if SHUTDOWN_FLAG.is_set():
        return
    SHUTDOWN_FLAG.set()
    print(f"\\n🛑 [自动/远程关机触发] 原因: {reason}")
    print("正在停止 ComfyUI 与隧道、刷盘 Google Drive 并释放 L4 GPU 运行时...")
    for p in (CF_PROC, COMFY_PROC):
        if p and p.poll() is None:
            try:
                p.terminate()
            except Exception:
                pass
    time.sleep(1.0)
    try:
        from google.colab import drive
        drive.flush_and_unmount()
    except Exception:
        pass
    try:
        from google.colab import runtime
        runtime.unassign()
    except Exception as e:
        print(f"调用 runtime.unassign() 异常: {e}，将退出进程")
        os._exit(0)

def list_drive_assets(category: str) -> list[str]:
    base = Path(DRIVE_BASE_DIR) / "models" / category
    if not base.is_dir():
        return []
    return sorted(p.relative_to(base).as_posix() for p in base.rglob("*.safetensors") if p.is_file())

def materialize_prompt_assets(prompt_bytes: bytes):
    \"\"\"在 /prompt 或 /api/prompt 转交 ComfyUI 前热装本次资产：
    小文件（LoRA <= 2GB 且未撞锁）同步秒拷；大底模（> 2GB）或正忙时改走后台异步预热 + extra_model_paths.yaml 立即放行，彻底杜绝 Cloudflare 100s HTTP 524。\"\"\"
    only_unets = (LORA_MODE == "drive_direct")
    try:
        payload = json.loads(prompt_bytes.decode("utf-8"))
    except Exception:
        return
    prompt = payload.get("prompt")
    if not isinstance(prompt, dict):
        return
    needed = []
    for node in prompt.values():
        if not isinstance(node, dict):
            continue
        inp = node.get("inputs") or {}
        cls = node.get("class_type", "")
        if not only_unets and "lora_name" in inp and isinstance(inp["lora_name"], str):
            needed.append(("loras", inp["lora_name"]))
        if "unet_name" in inp and isinstance(inp["unet_name"], str):
            needed.append(("diffusion_models", inp["unet_name"]))
        if cls in ("MossTardPromptEncode", "MossTardApplyConditioning"):
            ext = inp.get("external_table")
            if isinstance(ext, str) and ext.endswith(".safetensors"):
                needed.append(("diffusion_models", ext))
    if not needed:
        return
    seen = set()
    for cat, rel in needed:
        rel_clean = rel.replace("\\\\", "/").lstrip("/")
        if (cat, rel_clean) in seen:
            continue
        seen.add((cat, rel_clean))
        dest = Path(COMFY_DIR) / "models" / cat / rel_clean
        src = Path(DRIVE_BASE_DIR) / "models" / cat / rel_clean
        if dest.is_file() and not dest.is_symlink():
            continue
        if not src.is_file():
            continue
        sz = src.stat().st_size
        # > 2GB 大底模或后台锁正忙时，不阻塞 /prompt（避免撞 524），改由后台队列异步拷并先由 extra_model_paths.yaml 直读
        if sz > 2 * 1024**3 or not STAGE_LOCK.acquire(timeout=3):
            enqueue_stage(cat, rel_clean)
            continue
        try:
            stage_on_demand(cat, rel_clean)
        finally:
            STAGE_LOCK.release()

def enrich_object_info_with_drive(raw: bytes) -> bytes:
    try:
        data = json.loads(raw.decode("utf-8"))
    except Exception:
        return raw
    if not isinstance(data, dict):
        return raw
    drive_loras = list_drive_assets("loras")
    drive_unets = list_drive_assets("diffusion_models")
    for cls, spec in data.items():
        if not isinstance(spec, dict):
            continue
        inp = spec.get("input")
        if not isinstance(inp, dict):
            continue
        for grp_name in ("required", "optional"):
            grp = inp.get(grp_name)
            if not isinstance(grp, dict):
                continue
            for field, extra in (("lora_name", drive_loras), ("unet_name", drive_unets)):
                fspec = grp.get(field)
                if isinstance(fspec, list) and fspec and isinstance(fspec[0], list):
                    opts = fspec[0]
                    ex = set(opts)
                    for item in extra:
                        if item not in ex:
                            ex.add(item)
                            opts.append(item)
    return json.dumps(data, ensure_ascii=False).encode("utf-8")

def enrich_models_list_with_drive(folder: str, raw: bytes) -> bytes:
    if folder not in ("loras", "diffusion_models"):
        return raw
    try:
        arr = json.loads(raw.decode("utf-8"))
    except Exception:
        return raw
    if not isinstance(arr, list):
        return raw
    ex = set(arr)
    for item in list_drive_assets(folder):
        if item not in ex:
            ex.add(item)
            arr.append(item)
    return json.dumps(sorted(arr), ensure_ascii=False).encode("utf-8")

# 1. 启动 ComfyUI（仅监听 127.0.0.1:8188，自动加载 extra_model_paths.yaml 与 Drive 软链 output/user）
print("🚀 正在启动 ComfyUI (127.0.0.1:8188)...")
comfy_log = open("/tmp/comfyui.log", "w", encoding="utf-8")
COMFY_PROC = subprocess.Popen(
    [sys.executable, "main.py", "--listen", "127.0.0.1", "--port", str(COMFY_PORT), "--disable-auto-launch", "--dont-print-server"],
    cwd=COMFY_DIR,
    stdout=comfy_log,
    stderr=subprocess.STDOUT,
)

import urllib.request
for i in range(120):
    if COMFY_PROC.poll() is not None:
        print("❌ ComfyUI 启动失败，最后 40 行日志:")
        print("\\n".join(open("/tmp/comfyui.log", encoding="utf-8", errors="ignore").read().splitlines()[-40:]))
        raise RuntimeError("ComfyUI 进程异常退出")
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{COMFY_PORT}/system_stats", timeout=2) as resp:
            if resp.status == 200:
                print(f"✅ ComfyUI 已就绪（耗时 {i+1}s）")
                break
    except Exception:
        time.sleep(1)
else:
    raise RuntimeError("❌ 等待 ComfyUI 启动超时（120s），请查看 /tmp/comfyui.log")

# 2. 启动带 Bearer Token 强鉴权 + /api/* 全兼容反代
HOP_BY_HOP = {"connection", "keep-alive", "proxy-authenticate", "proxy-authorization", "te", "trailers", "transfer-encoding", "upgrade", "host", "content-length", "content-encoding"}

def check_auth(request: web.Request) -> bool:
    return request.headers.get("Authorization", "") == f"Bearer {TOKEN}"

async def handle_shutdown(request: web.Request):
    if not check_auth(request):
        return web.json_response({"error": "Unauthorized"}, status=401)
    threading.Thread(target=lambda: (time.sleep(0.8), trigger_colab_shutdown("收到本机控制台/PaintDeck 远程关机指令")), daemon=True).start()
    return web.json_response({"ok": True, "message": "Colab L4 runtime shutting down"})

async def handle_status(request: web.Request):
    if not check_auth(request):
        return web.json_response({"error": "Unauthorized"}, status=401)
    idle_sec = int(time.time() - LAST_ACTIVITY)
    comfy_m = Path(COMFY_DIR) / "models"
    staged_unets = sorted(p.relative_to(comfy_m / "diffusion_models").as_posix() for p in (comfy_m / "diffusion_models").rglob("*.safetensors")) if (comfy_m / "diffusion_models").is_dir() else []
    staged_loras = sorted(p.relative_to(comfy_m / "loras").as_posix() for p in (comfy_m / "loras").rglob("*.safetensors")) if (comfy_m / "loras").is_dir() else []
    gpu = await asyncio.to_thread(query_gpu_stats)
    q_run, q_pend = 0, 0
    try:
        async with request.app["client"].get(f"http://127.0.0.1:{COMFY_PORT}/queue", timeout=aiohttp.ClientTimeout(total=3)) as qr:
            if qr.status == 200:
                qd = await qr.json()
                q_run = len(qd.get("queue_running") or [])
                q_pend = len(qd.get("queue_pending") or [])
    except Exception:
        pass
    with STAGING_SET_LOCK:
        staging_list = sorted(STAGING_SET)
    cur_job = None
    if CURRENT_JOB:
        cur_job = {
            "prompt_id": CURRENT_JOB["prompt_id"],
            "started_at": CURRENT_JOB["started_at"],
            "elapsed_sec": round(time.time() - CURRENT_JOB["started_ts"], 1),
        }
    return web.json_response({
        "ok": True,
        "idle_seconds": idle_sec,
        "idle_limit_minutes": IDLE_SHUTDOWN_MINUTES,
        "comfy_alive": COMFY_PROC.poll() is None,
        "queue_running": q_run,
        "queue_pending": q_pend,
        **gpu,
        "staged_unets": staged_unets,
        "staged_loras": staged_loras,
        "staging": staging_list,
        "stage_errors": dict(STAGE_ERRORS),
        "current_job": cur_job,
        "drive_unets": list_drive_assets("diffusion_models"),
        "drive_loras": list_drive_assets("loras"),
    })

async def handle_stage(request: web.Request):
    if not check_auth(request):
        return web.json_response({"error": "Unauthorized"}, status=401)
    touch_activity()
    body = await request.json()
    queued, already_staged, already_staging = [], [], []
    for cat in ("diffusion_models", "loras"):
        for rel in body.get(cat, []) or []:
            st = enqueue_stage(cat, str(rel))
            if st == "queued":
                queued.append(f"{cat}/{rel}")
            elif st == "staging":
                already_staging.append(f"{cat}/{rel}")
            else:
                already_staged.append(f"{cat}/{rel}")
    with STAGING_SET_LOCK:
        staging_list = sorted(STAGING_SET)
    # 立即异步返回 HTTP 202，彻底避免 Cloudflare 隧道 100s HTTP 524 超时
    return web.json_response({
        "ok": True,
        "async": True,
        "queued": queued,
        "already_staging": already_staging,
        "already_staged": already_staged,
        "staging": staging_list,
    }, status=202)

async def handle_upload_lora(request: web.Request):
    if not check_auth(request):
        return web.json_response({"error": "Unauthorized"}, status=401)
    touch_activity()
    rel = (request.query.get("rel_path") or "").strip().lstrip("/").replace("\\\\", "/")
    if not rel or ".." in rel.split("/") or not rel.endswith(".safetensors"):
        return web.json_response({"error": "Invalid rel_path"}, status=400)
    append = request.query.get("append", "0") == "1"
    data = await request.read()
    if len(data) == 0:
        return web.json_response({"error": "Empty body"}, status=400)
    drive_dst = Path(DRIVE_BASE_DIR) / "models" / "loras" / rel
    comfy_dst = Path(COMFY_DIR) / "models" / "loras" / rel
    drive_dst.parent.mkdir(parents=True, exist_ok=True)
    comfy_dst.parent.mkdir(parents=True, exist_ok=True)
    mode = "ab" if append else "wb"
    with drive_dst.open(mode) as f:
        f.write(data)
    with comfy_dst.open(mode) as f:
        f.write(data)
    return web.json_response({"ok": True, "rel_path": rel, "chunk_bytes": len(data), "total_bytes": comfy_dst.stat().st_size})

async def handle_proxy(request: web.Request):
    if not check_auth(request):
        return web.json_response({"error": "Unauthorized"}, status=401)

    path = request.path
    if request.method in ("POST", "PUT", "DELETE") or path in ("/prompt", "/api/prompt"):
        touch_activity()

    target_url = f"http://127.0.0.1:{COMFY_PORT}{request.path_qs}"

    if request.headers.get("Upgrade", "").lower() == "websocket":
        ws_server = web.WebSocketResponse(max_msg_size=64 * 1024 * 1024)
        await ws_server.prepare(request)
        session: aiohttp.ClientSession = request.app["client"]
        ws_target = f"ws://127.0.0.1:{COMFY_PORT}{request.path_qs}"
        try:
            async with session.ws_connect(ws_target, max_msg_size=64 * 1024 * 1024) as ws_client:
                async def c2s():
                    async for msg in ws_server:
                        if msg.type == aiohttp.WSMsgType.TEXT:
                            await ws_client.send_str(msg.data)
                        elif msg.type == aiohttp.WSMsgType.BINARY:
                            await ws_client.send_bytes(msg.data)
                        elif msg.type == aiohttp.WSMsgType.CLOSE:
                            await ws_client.close()
                async def s2c():
                    async for msg in ws_client:
                        if msg.type == aiohttp.WSMsgType.TEXT:
                            await ws_server.send_str(msg.data)
                        elif msg.type == aiohttp.WSMsgType.BINARY:
                            await ws_server.send_bytes(msg.data)
                        elif msg.type == aiohttp.WSMsgType.CLOSE:
                            await ws_server.close()
                await asyncio.gather(c2s(), s2c(), return_exceptions=True)
        except Exception:
            pass
        return ws_server

    session: aiohttp.ClientSession = request.app["client"]
    fwd_headers = {k: v for k, v in request.headers.items() if k.lower() not in HOP_BY_HOP and k.lower() != "authorization"}
    body = await request.read()

    if request.method == "POST" and path in ("/prompt", "/api/prompt") and body:
        await asyncio.to_thread(materialize_prompt_assets, body)

    async with session.request(request.method, target_url, headers=fwd_headers, data=body, allow_redirects=False) as resp:
        resp_headers = {k: v for k, v in resp.headers.items() if k.lower() not in HOP_BY_HOP}
        data = await resp.read()
        if resp.status == 200 and request.method == "GET":
            if path in ("/object_info", "/api/object_info") or path.startswith(("/object_info/", "/api/object_info/")):
                data = await asyncio.to_thread(enrich_object_info_with_drive, data)
            elif path.startswith(("/models/", "/api/models/")):
                folder = path.rsplit("/", 1)[-1]
                data = await asyncio.to_thread(enrich_models_list_with_drive, folder, data)
        return web.Response(status=resp.status, headers=resp_headers, body=data)

async def comfy_job_monitor(app: web.Application):
    \"\"\"极简生图起止时间播报：仅在任务开始与结束/中断/失败时各打印 1 行北京时间（零刷屏）。\"\"\"
    global CURRENT_JOB
    session: aiohttp.ClientSession = app["client"]
    ws_url = f"ws://127.0.0.1:{COMFY_PORT}/ws?clientId=colab_monitor"
    while not SHUTDOWN_FLAG.is_set():
        try:
            async with session.ws_connect(ws_url, heartbeat=30) as ws:
                async for msg in ws:
                    if msg.type != aiohttp.WSMsgType.TEXT:
                        continue
                    try:
                        ev = json.loads(msg.data)
                    except Exception:
                        continue
                    etype = ev.get("type")
                    data = ev.get("data") or {}
                    pid = data.get("prompt_id")
                    if not pid:
                        continue
                    short_id = str(pid)[:8]
                    if etype == "execution_start":
                        touch_activity()
                        now_ts = time.time()
                        now_str = ts_cn()
                        info = {"prompt_id": pid, "started_ts": now_ts, "started_at": now_str}
                        ACTIVE_JOBS[pid] = info
                        CURRENT_JOB = info
                        print(f"🎨 [{now_str}] 开始生图 (#{short_id})", flush=True)
                    elif etype == "execution_success" or (etype == "executing" and data.get("node") is None):
                        info = ACTIVE_JOBS.pop(pid, None)
                        if info:
                            touch_activity()
                            if CURRENT_JOB and CURRENT_JOB.get("prompt_id") == pid:
                                CURRENT_JOB = None
                            elapsed = time.time() - info["started_ts"]
                            print(f"✅ [{ts_cn()}] 生图结束 (#{short_id} | 耗时 {elapsed:.1f}s)", flush=True)
                    elif etype == "execution_interrupted":
                        info = ACTIVE_JOBS.pop(pid, None)
                        if CURRENT_JOB and CURRENT_JOB.get("prompt_id") == pid:
                            CURRENT_JOB = None
                        elapsed = (time.time() - info["started_ts"]) if info else 0.0
                        print(f"⏹️ [{ts_cn()}] 生图中断 (#{short_id} | 耗时 {elapsed:.1f}s)", flush=True)
                    elif etype == "execution_error":
                        info = ACTIVE_JOBS.pop(pid, None)
                        if CURRENT_JOB and CURRENT_JOB.get("prompt_id") == pid:
                            CURRENT_JOB = None
                        elapsed = (time.time() - info["started_ts"]) if info else 0.0
                        err_msg = str(data.get("exception_message") or "未知错误").strip().splitlines()[0][:120]
                        print(f"❌ [{ts_cn()}] 生图失败 (#{short_id} | 耗时 {elapsed:.1f}s): {err_msg}", flush=True)
        except Exception:
            await asyncio.sleep(2)

async def idle_watchdog(app: web.Application):
    if IDLE_SHUTDOWN_MINUTES <= 0:
        return
    session: aiohttp.ClientSession = app["client"]
    limit_sec = IDLE_SHUTDOWN_MINUTES * 60
    while not SHUTDOWN_FLAG.is_set():
        await asyncio.sleep(30)
        try:
            async with session.get(f"http://127.0.0.1:{COMFY_PORT}/queue", timeout=aiohttp.ClientTimeout(total=5)) as r:
                if r.status == 200:
                    q = await r.json()
                    if q.get("queue_running") or q.get("queue_pending"):
                        touch_activity()
        except Exception:
            pass
        if (time.time() - LAST_ACTIVITY) >= limit_sec:
            threading.Thread(
                target=lambda: trigger_colab_shutdown(f"连续闲置超过 {IDLE_SHUTDOWN_MINUTES} 分钟"),
                daemon=True
            ).start()
            break

def run_proxy_thread():
    async def start():
        app = web.Application(client_max_size=512 * 1024 * 1024)
        app["client"] = aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=900))
        app.router.add_post("/_colab/shutdown", handle_shutdown)
        app.router.add_get("/_colab/status", handle_status)
        app.router.add_post("/_colab/stage", handle_stage)
        app.router.add_post("/_colab/upload_lora", handle_upload_lora)
        app.router.add_route("*", "/{tail:.*}", handle_proxy)
        runner = web.AppRunner(app)
        await runner.setup()
        site = web.TCPSite(runner, "127.0.0.1", PROXY_PORT)
        await site.start()
        asyncio.create_task(idle_watchdog(app))
        asyncio.create_task(comfy_job_monitor(app))
        while not SHUTDOWN_FLAG.is_set():
            await asyncio.sleep(1)
        await app["client"].close()
        await runner.cleanup()
    asyncio.run(start())

threading.Thread(target=run_proxy_thread, daemon=True).start()
time.sleep(1.5)
print(f"🔐 鉴权反代已监听 127.0.0.1:{PROXY_PORT}（ComfyUI 原生界面 + PaintDeck 全兼容 | 闲置关机: {IDLE_SHUTDOWN_MINUTES} 分钟）")

CF_PROC = subprocess.Popen(
    ["cloudflared", "tunnel", "--no-autoupdate", "--url", f"http://127.0.0.1:{PROXY_PORT}"],
    stdout=subprocess.PIPE,
    stderr=subprocess.STDOUT,
    text=True,
    bufsize=1,
)

tunnel_url = None
url_re = re.compile(r"https://[a-zA-Z0-9-]+\\.trycloudflare\\.com")
t_start = time.time()
while time.time() - t_start < 45:
    line = CF_PROC.stdout.readline()
    if not line:
        break
    m = url_re.search(line)
    if m:
        tunnel_url = m.group(0)
        break

if not tunnel_url:
    raise RuntimeError("❌ Cloudflare Tunnel 启动超时，请重试本单元格。")

print("\\n" + "=" * 72)
print("🎉 Colab L4 就绪！请复制下面整行粘贴到【本机 Colab L4 图形控制台】或终端：")
print("=" * 72)
print(f'pwsh -NoProfile -ExecutionPolicy Bypass -File "E:\\\\AI\\\\ComfyUI-aki\\\\繪匣 PaintDeck\\\\tools\\\\colab\\\\connect-colab-node.ps1" -Url "{tunnel_url}" -Token "{TOKEN}"')
print("=" * 72)
print(f"📌 URL   : {tunnel_url}")
print(f"🔑 TOKEN : {TOKEN}")
print(f"🎨 连上后直接浏览器打开 ComfyUI 原生界面: http://127.0.0.1:18188")
print(f"🖥️ 本机图形控制台: http://127.0.0.1:18189  |  繪匣 PaintDeck: http://127.0.0.1:8190")
print(f"⏱️ 保险  : 连续闲置 {IDLE_SHUTDOWN_MINUTES} 分钟自动释放 L4 GPU 停扣")
print("=" * 72)

try:
    while not SHUTDOWN_FLAG.is_set() and COMFY_PROC.poll() is None:
        time.sleep(5)
except KeyboardInterrupt:
    print("⏹️ 已手动停止服务单元格（提示：如需立刻停扣算力点，请运行下方『一键关机』单元格或点右上角『断开连接并删除运行时』）")
""")

# ---------------- Cell 6: 一键关机停扣 ----------------
cell_6 = code_cell("""
#@title 🛑 一键关机并释放 L4 GPU（立刻停止扣计算单元）
from google.colab import runtime
print("🛑 正在释放 Colab L4 运行时，算力点将立刻停止扣除...")
runtime.unassign()
""")

notebook = {
    "nbformat": 4,
    "nbformat_minor": 5,
    "metadata": {
        "colab": {
            "name": "PaintDeck_Colab_Server.ipynb",
            "provenance": [],
            "gpuType": "L4",
            "machine_shape": "hm",
            "toc_visible": True,
        },
        "kernelspec": {
            "name": "python3",
            "display_name": "Python 3",
        },
        "language_info": {
            "name": "python",
        },
        "accelerator": "GPU",
    },
    "cells": [cell_intro, cell_1, cell_2, cell_3, cell_4, cell_5, cell_6],
}

OUT_IPYNB.write_text(json.dumps(notebook, ensure_ascii=False, indent=2), encoding="utf-8")
print(f"Built notebook: {OUT_IPYNB} ({OUT_IPYNB.stat().st_size / 1024:.1f} KB)")
