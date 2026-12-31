#!/usr/bin/env python3
"""
生成 4 套与 ComfyUI v0.43.2 + ComfyUI-MossTard 100% 槽位对齐的开箱即用可视化工作流 JSON：
  01_MOSS_画师版文生图(MossTard).json
  02_Krea2_Turbo_文生图与图生图.json
  03_Krea2_Hybrid_双模型接力.json
  04_多模型二采_MOSS一采+Krea2Turbo精绘.json
"""
import json
from pathlib import Path

OUT_DIR = Path(__file__).resolve().parent / "workflows"
OUT_DIR.mkdir(parents=True, exist_ok=True)


class WorkflowBuilder:
    def __init__(self):
        self.nodes = []
        self.links = []
        self._nid = 0
        self._lid = 0

    def node(self, ntype: str, pos: tuple[int, int], size: tuple[int, int],
             widgets: list, title: str | None = None,
             in_slots: list[tuple[str, str]] | None = None,
             out_slots: list[tuple[str, str]] | None = None,
             mode: int = 0) -> int:
        self._nid += 1
        nid = self._nid
        inputs = [{"name": nm, "type": tp, "link": None} for nm, tp in (in_slots or [])]
        outputs = [{"name": nm, "type": tp, "links": [], "slot_index": i} for i, (nm, tp) in enumerate(out_slots or [])]
        nd = {
            "id": nid,
            "type": ntype,
            "pos": list(pos),
            "size": list(size),
            "flags": {},
            "order": nid - 1,
            "mode": mode,
            "inputs": inputs,
            "outputs": outputs,
            "properties": {"Node name for S&R": ntype},
            "widgets_values": widgets,
        }
        if title:
            nd["title"] = title
        self.nodes.append(nd)
        return nid

    def link(self, src_id: int, src_slot: int, dst_id: int, dst_slot: int, ltype: str):
        self._lid += 1
        lid = self._lid
        self.links.append([lid, src_id, src_slot, dst_id, dst_slot, ltype])
        src_node = next(n for n in self.nodes if n["id"] == src_id)
        dst_node = next(n for n in self.nodes if n["id"] == dst_id)
        src_node["outputs"][src_slot]["links"].append(lid)
        dst_node["inputs"][dst_slot]["link"] = lid
        return lid

    def build(self) -> dict:
        return {
            "last_node_id": self._nid,
            "last_link_id": self._lid,
            "nodes": self.nodes,
            "links": self.links,
            "groups": [],
            "config": {},
            "extra": {"ds": {"scale": 0.8, "offset": [0, 0]}},
            "version": 0.4,
        }


def make_wf_01_moss() -> dict:
    wf = WorkflowBuilder()
    n_clip = wf.node(
        "CLIPLoader", (40, 60), (340, 110),
        ["qwen3.5_9b_w4a8_gptq.safetensors", "moss_image", "default"],
        title="MOSS 文本编码器 (Qwen3.5-9B)",
        out_slots=[("CLIP", "CLIP")],
    )
    n_mt = wf.node(
        "MossTardLoader", (40, 220), (340, 260),
        ["MossTard_v1_int8_convrot.safetensors", "default", 1.0, "concat", True, True, True, True, 0.74, "(none)"],
        title="MOSS-T.A.R.D v1.0 底模 (5,002 画师)",
        in_slots=[("clip", "CLIP")],
        out_slots=[("MODEL", "MODEL"), ("CLIP", "CLIP"), ("MOSSTARD_TABLE", "MOSSTARD_TABLE"), ("STRING", "STRING")],
    )
    n_vae = wf.node(
        "VAELoader", (40, 530), (340, 65),
        ["flux2-vae.safetensors"],
        title="MOSS VAE (flux2-vae)",
        out_slots=[("VAE", "VAE")],
    )
    n_aura = wf.node(
        "ModelSamplingAuraFlow", (430, 60), (300, 90),
        [5.0],
        title="AuraFlow Shift (5.0)",
        in_slots=[("model", "MODEL")],
        out_slots=[("MODEL", "MODEL")],
    )
    n_pos = wf.node(
        "MossTardPromptEncode", (430, 200), (420, 340),
        [
            "An anime girl with silver hair standing in a sunlit classical European hall, crisp lace dress, warm afternoon daylight, detailed illustration",
            "by wlop",
            1.0, "concat", True, True, True, True, 0.74,
            "(embedded from loader)", False, "linear", 0.45,
        ],
        title="正面提示词 + 画师 Engram 触发框",
        in_slots=[("clip", "CLIP"), ("mosstard_table", "MOSSTARD_TABLE")],
        out_slots=[("CONDITIONING", "CONDITIONING"), ("STRING", "STRING"), ("STRING", "STRING")],
    )
    n_neg = wf.node(
        "CLIPTextEncode", (430, 580), (420, 110),
        ["text, signature, watermark, logo, username, artist name"],
        title="负面提示词（极简防签名）",
        in_slots=[("clip", "CLIP")],
        out_slots=[("CONDITIONING", "CONDITIONING")],
    )
    n_lat = wf.node(
        "EmptyFlux2LatentImage", (900, 500), (300, 110),
        [864, 1152, 1],
        title="MOSS 128ch 空潜空间 (864x1152)",
        out_slots=[("LATENT", "LATENT")],
    )
    n_ks = wf.node(
        "KSampler", (900, 160), (320, 290),
        [123456, "randomize", 50, 3.2, "euler", "sgm_uniform", 1.0],
        title="MOSS 采样器 (单出 50 步)",
        in_slots=[("model", "MODEL"), ("positive", "CONDITIONING"), ("negative", "CONDITIONING"), ("latent_image", "LATENT")],
        out_slots=[("LATENT", "LATENT")],
    )
    n_dec = wf.node(
        "VAEDecode", (1270, 200), (200, 60),
        [],
        in_slots=[("samples", "LATENT"), ("vae", "VAE")],
        out_slots=[("IMAGE", "IMAGE")],
    )
    n_save = wf.node(
        "SaveImage", (1520, 160), (340, 360),
        ["Colab_MOSS/MossTard"],
        title="保存成图（自动存进 5TB Google Drive）",
        in_slots=[("images", "IMAGE")],
    )

    wf.link(n_clip, 0, n_mt, 0, "CLIP")
    wf.link(n_mt, 0, n_aura, 0, "MODEL")
    wf.link(n_clip, 0, n_pos, 0, "CLIP")
    wf.link(n_mt, 2, n_pos, 1, "MOSSTARD_TABLE")
    wf.link(n_clip, 0, n_neg, 0, "CLIP")
    wf.link(n_aura, 0, n_ks, 0, "MODEL")
    wf.link(n_pos, 0, n_ks, 1, "CONDITIONING")
    wf.link(n_neg, 0, n_ks, 2, "CONDITIONING")
    wf.link(n_lat, 0, n_ks, 3, "LATENT")
    wf.link(n_ks, 0, n_dec, 0, "LATENT")
    wf.link(n_vae, 0, n_dec, 1, "VAE")
    wf.link(n_dec, 0, n_save, 0, "IMAGE")
    return wf.build()


def make_wf_02_krea2_turbo() -> dict:
    wf = WorkflowBuilder()
    n_unet = wf.node(
        "UNETLoader", (40, 60), (360, 90),
        ["krea2_anime_tuned_turbo_fp8_scaled.safetensors", "default"],
        title="Krea 2 Anime-tuned Turbo 底模",
        out_slots=[("MODEL", "MODEL")],
    )
    n_lora1 = wf.node(
        "LoraLoaderModelOnly", (40, 200), (360, 90),
        ["krea2/光影氛围/krea2_auroraMist(极光雾梦)-AURORAL-1.0_r128.safetensors", 0.6],
        title="LoRA 1 · 光影氛围（极光雾梦/旧梦二选一）",
        in_slots=[("model", "MODEL")],
        out_slots=[("MODEL", "MODEL")],
    )
    n_lora2 = wf.node(
        "LoraLoaderModelOnly", (40, 330), (360, 90),
        ["krea2/画师风格/Modare-k2_c1-st6000.safetensors", 0.0],
        title="LoRA 2 · 画师风格（设为 0 即禁用，改数值即热装）",
        in_slots=[("model", "MODEL")],
        out_slots=[("MODEL", "MODEL")],
    )
    n_clip = wf.node(
        "CLIPLoader", (40, 470), (360, 110),
        ["qwen3vl_4b_int8_convrot.safetensors", "krea2", "default"],
        title="Krea 2 文本编码器 (Qwen3-VL-4B)",
        out_slots=[("CLIP", "CLIP")],
    )
    n_vae = wf.node(
        "VAELoader", (40, 620), (360, 65),
        ["qwen_image_vae.safetensors"],
        title="Krea 2 VAE (qwen_image_vae)",
        out_slots=[("VAE", "VAE")],
    )
    n_flux = wf.node(
        "ModelSamplingFlux", (460, 60), (320, 130),
        [4.0, 4.0, 1024, 1344],
        title="ModelSamplingFlux (Shift 4.0)",
        in_slots=[("model", "MODEL")],
        out_slots=[("MODEL", "MODEL")],
    )
    n_pos = wf.node(
        "CLIPTextEncode", (460, 230), (420, 220),
        ["A polished Japanese anime illustration of a silver-haired girl standing by a sunlit arched window in a classical manor corridor, crisp delicate linework, luminous natural daylight, soft even frontal fill light on the face, both eyes clearly lit and visible, no shadow crossing the face"],
        title="正面提示词（Krea 2 六段式英文自然语言）",
        in_slots=[("clip", "CLIP")],
        out_slots=[("CONDITIONING", "CONDITIONING")],
    )
    n_zero = wf.node(
        "ConditioningZeroOut", (460, 490), (260, 50),
        [],
        title="负面归零（Turbo CFG=1.0 专用）",
        in_slots=[("conditioning", "CONDITIONING")],
        out_slots=[("CONDITIONING", "CONDITIONING")],
    )
    n_lat = wf.node(
        "EmptyLatentImage", (460, 580), (280, 110),
        [1024, 1344, 1],
        title="文生图空潜空间（16 的倍数）",
        out_slots=[("LATENT", "LATENT")],
    )
    # 旁置图生图节点组（默认 Bypass mode=4，需要图生图时连到 KSampler.latent_image 并调 denoise=0.45~0.6）
    n_load = wf.node(
        "LoadImage", (460, 740), (280, 180),
        ["example.png", "image"],
        title="【图生图备用】上传参考图",
        out_slots=[("IMAGE", "IMAGE"), ("MASK", "MASK")],
        mode=4,
    )
    n_enc = wf.node(
        "VAEEncode", (780, 760), (180, 60),
        [],
        title="【图生图备用】VAE 编码",
        in_slots=[("pixels", "IMAGE"), ("vae", "VAE")],
        out_slots=[("LATENT", "LATENT")],
        mode=4,
    )
    n_ks = wf.node(
        "KSampler", (940, 180), (320, 290),
        [123456, "randomize", 8, 1.0, "euler", "beta", 1.0],
        title="Krea 2 Turbo 采样器 (8步 / CFG 1.0)",
        in_slots=[("model", "MODEL"), ("positive", "CONDITIONING"), ("negative", "CONDITIONING"), ("latent_image", "LATENT")],
        out_slots=[("LATENT", "LATENT")],
    )
    n_dec = wf.node(
        "VAEDecode", (1310, 220), (200, 60),
        [],
        in_slots=[("samples", "LATENT"), ("vae", "VAE")],
        out_slots=[("IMAGE", "IMAGE")],
    )
    n_save = wf.node(
        "SaveImage", (1560, 180), (340, 360),
        ["Colab_Krea2/Turbo"],
        title="保存成图（自动存进 5TB Google Drive）",
        in_slots=[("images", "IMAGE")],
    )

    wf.link(n_unet, 0, n_lora1, 0, "MODEL")
    wf.link(n_lora1, 0, n_lora2, 0, "MODEL")
    wf.link(n_lora2, 0, n_flux, 0, "MODEL")
    wf.link(n_clip, 0, n_pos, 0, "CLIP")
    wf.link(n_pos, 0, n_zero, 0, "CONDITIONING")
    wf.link(n_flux, 0, n_ks, 0, "MODEL")
    wf.link(n_pos, 0, n_ks, 1, "CONDITIONING")
    wf.link(n_zero, 0, n_ks, 2, "CONDITIONING")
    wf.link(n_lat, 0, n_ks, 3, "LATENT")
    wf.link(n_load, 0, n_enc, 0, "IMAGE")
    wf.link(n_vae, 0, n_enc, 1, "VAE")
    wf.link(n_ks, 0, n_dec, 0, "LATENT")
    wf.link(n_vae, 0, n_dec, 1, "VAE")
    wf.link(n_dec, 0, n_save, 0, "IMAGE")
    return wf.build()


def make_wf_03_krea2_hybrid() -> dict:
    wf = WorkflowBuilder()
    n_raw = wf.node(
        "UNETLoader", (40, 60), (360, 90),
        ["krea2_anime_tuned_raw_fp8_scaled.safetensors", "default"],
        title="前段 Raw 底模 (0→2 步定构图)",
        out_slots=[("MODEL", "MODEL")],
    )
    n_lora_raw = wf.node(
        "LoraLoaderModelOnly", (40, 190), (360, 90),
        ["krea2/光影氛围/krea2_auroraMist(极光雾梦)-AURORAL-1.0_r128.safetensors", 0.6],
        title="Raw 段 LoRA（与 Turbo 段保持一致）",
        in_slots=[("model", "MODEL")],
        out_slots=[("MODEL", "MODEL")],
    )
    n_flux_raw = wf.node(
        "ModelSamplingFlux", (40, 320), (360, 130),
        [1.15, 1.15, 1024, 1440],
        title="Raw Shift (固定 1.15)",
        in_slots=[("model", "MODEL")],
        out_slots=[("MODEL", "MODEL")],
    )

    n_turbo = wf.node(
        "UNETLoader", (40, 510), (360, 90),
        ["krea2_anime_tuned_turbo_fp8_scaled.safetensors", "default"],
        title="后段 Turbo 底模 (2→8 步精修)",
        out_slots=[("MODEL", "MODEL")],
    )
    n_lora_turbo = wf.node(
        "LoraLoaderModelOnly", (40, 640), (360, 90),
        ["krea2/光影氛围/krea2_auroraMist(极光雾梦)-AURORAL-1.0_r128.safetensors", 0.6],
        title="Turbo 段 LoRA（与 Raw 段保持一致）",
        in_slots=[("model", "MODEL")],
        out_slots=[("MODEL", "MODEL")],
    )
    n_flux_turbo = wf.node(
        "ModelSamplingFlux", (40, 770), (360, 130),
        [1.15, 1.15, 1024, 1440],
        title="Turbo Shift (固定 1.15)",
        in_slots=[("model", "MODEL")],
        out_slots=[("MODEL", "MODEL")],
    )

    n_clip = wf.node(
        "CLIPLoader", (450, 60), (360, 110),
        ["qwen3vl_4b_int8_convrot.safetensors", "krea2", "default"],
        title="Krea 2 文本编码器 (Qwen3-VL-4B)",
        out_slots=[("CLIP", "CLIP")],
    )
    n_pos = wf.node(
        "CLIPTextEncode", (450, 210), (420, 210),
        ["A polished anime character illustration of a graceful girl holding a glowing lantern on a quiet twilight stone street, crisp hair strands, luminous cinematic lighting, refined cel and painterly texture, soft even frontal fill light on the face, both eyes clearly lit and visible, no shadow crossing the face"],
        title="正面提示词（Hybrid 双段共享）",
        in_slots=[("clip", "CLIP")],
        out_slots=[("CONDITIONING", "CONDITIONING")],
    )
    n_neg_raw = wf.node(
        "CLIPTextEncode", (450, 460), (420, 80),
        [""],
        title="Raw 段空负面（CFG 2.5 用）",
        in_slots=[("clip", "CLIP")],
        out_slots=[("CONDITIONING", "CONDITIONING")],
    )
    n_zero = wf.node(
        "ConditioningZeroOut", (450, 580), (260, 50),
        [],
        title="Turbo 段负面归零（CFG 1.0）",
        in_slots=[("conditioning", "CONDITIONING")],
        out_slots=[("CONDITIONING", "CONDITIONING")],
    )
    n_lat = wf.node(
        "EmptyLatentImage", (450, 670), (280, 110),
        [1024, 1440, 1],
        title="画幅潜空间 (1024x1440 / 可改 2K)",
        out_slots=[("LATENT", "LATENT")],
    )
    n_vae = wf.node(
        "VAELoader", (450, 820), (320, 65),
        ["qwen_image_vae.safetensors"],
        out_slots=[("VAE", "VAE")],
    )

    n_ks1 = wf.node(
        "KSamplerAdvanced", (930, 120), (340, 350),
        ["enable", 654321, "fixed", 8, 2.5, "euler", "simple", 0, 2, "enable"],
        title="阶段 1 · Raw 采样 (0→2 步, CFG 2.5)",
        in_slots=[("model", "MODEL"), ("positive", "CONDITIONING"), ("negative", "CONDITIONING"), ("latent_image", "LATENT")],
        out_slots=[("LATENT", "LATENT")],
    )
    n_ks2 = wf.node(
        "KSamplerAdvanced", (930, 520), (340, 350),
        ["disable", 654321, "fixed", 8, 1.0, "euler", "simple", 2, 8, "disable"],
        title="阶段 2 · Turbo 精修 (2→8 步, CFG 1.0)",
        in_slots=[("model", "MODEL"), ("positive", "CONDITIONING"), ("negative", "CONDITIONING"), ("latent_image", "LATENT")],
        out_slots=[("LATENT", "LATENT")],
    )
    n_dec = wf.node(
        "VAEDecode", (1330, 520), (200, 60),
        [],
        in_slots=[("samples", "LATENT"), ("vae", "VAE")],
        out_slots=[("IMAGE", "IMAGE")],
    )
    n_save = wf.node(
        "SaveImage", (1580, 440), (360, 380),
        ["Colab_Krea2/Hybrid"],
        title="保存 Hybrid 成图（自动存进 5TB Drive）",
        in_slots=[("images", "IMAGE")],
    )

    wf.link(n_raw, 0, n_lora_raw, 0, "MODEL")
    wf.link(n_lora_raw, 0, n_flux_raw, 0, "MODEL")
    wf.link(n_turbo, 0, n_lora_turbo, 0, "MODEL")
    wf.link(n_lora_turbo, 0, n_flux_turbo, 0, "MODEL")
    wf.link(n_clip, 0, n_pos, 0, "CLIP")
    wf.link(n_clip, 0, n_neg_raw, 0, "CLIP")
    wf.link(n_pos, 0, n_zero, 0, "CONDITIONING")
    wf.link(n_flux_raw, 0, n_ks1, 0, "MODEL")
    wf.link(n_pos, 0, n_ks1, 1, "CONDITIONING")
    wf.link(n_neg_raw, 0, n_ks1, 2, "CONDITIONING")
    wf.link(n_lat, 0, n_ks1, 3, "LATENT")
    wf.link(n_flux_turbo, 0, n_ks2, 0, "MODEL")
    wf.link(n_pos, 0, n_ks2, 1, "CONDITIONING")
    wf.link(n_zero, 0, n_ks2, 2, "CONDITIONING")
    wf.link(n_ks1, 0, n_ks2, 3, "LATENT")
    wf.link(n_ks2, 0, n_dec, 0, "LATENT")
    wf.link(n_vae, 0, n_dec, 1, "VAE")
    wf.link(n_dec, 0, n_save, 0, "IMAGE")
    return wf.build()


def make_wf_04_mk() -> dict:
    wf = WorkflowBuilder()
    # --- 阶段 1：MOSS (MossTard) 一采 864x1152 (25 步) ---
    n_m_clip = wf.node(
        "CLIPLoader", (40, 60), (340, 110),
        ["qwen3.5_9b_w4a8_gptq.safetensors", "moss_image", "default"],
        title="一采 MOSS 文本编码器",
        out_slots=[("CLIP", "CLIP")],
    )
    n_m_mt = wf.node(
        "MossTardLoader", (40, 210), (340, 250),
        ["MossTard_v1_int8_convrot.safetensors", "default", 1.0, "concat", True, True, True, True, 0.74, "(none)"],
        title="一采默认底模：MossTard v1.0",
        in_slots=[("clip", "CLIP")],
        out_slots=[("MODEL", "MODEL"), ("CLIP", "CLIP"), ("MOSSTARD_TABLE", "MOSSTARD_TABLE"), ("STRING", "STRING")],
    )
    n_m_aura = wf.node(
        "ModelSamplingAuraFlow", (420, 60), (280, 90),
        [5.0],
        in_slots=[("model", "MODEL")],
        out_slots=[("MODEL", "MODEL")],
    )
    n_m_pos = wf.node(
        "MossTardPromptEncode", (420, 190), (400, 320),
        [
            "Wide full-body vertical anime illustration of a graceful Victorian maid standing in a bright sunlit manor hall, head-to-toe composition, clear floor below her heels",
            "",
            1.0, "concat", True, True, True, True, 0.74,
            "(embedded from loader)", False, "linear", 0.45,
        ],
        title="一采 MOSS 构图提示词（画师栏可留空或填画师）",
        in_slots=[("clip", "CLIP"), ("mosstard_table", "MOSSTARD_TABLE")],
        out_slots=[("CONDITIONING", "CONDITIONING"), ("STRING", "STRING"), ("STRING", "STRING")],
    )
    n_m_neg = wf.node(
        "CLIPTextEncode", (420, 550), (400, 90),
        ["worst quality, bad anatomy, extra limbs, watermark"],
        title="一采负面词",
        in_slots=[("clip", "CLIP")],
        out_slots=[("CONDITIONING", "CONDITIONING")],
    )
    n_m_lat = wf.node(
        "EmptyFlux2LatentImage", (860, 480), (280, 110),
        [864, 1152, 1],
        title="一采 1MP 潜空间 (864x1152)",
        out_slots=[("LATENT", "LATENT")],
    )
    n_m_ks = wf.node(
        "KSampler", (860, 150), (300, 290),
        [123456, "randomize", 25, 3.0, "euler", "sgm_uniform", 1.0],
        title="一采 MOSS 采样器 (25 步定构图)",
        in_slots=[("model", "MODEL"), ("positive", "CONDITIONING"), ("negative", "CONDITIONING"), ("latent_image", "LATENT")],
        out_slots=[("LATENT", "LATENT")],
    )
    n_m_vae = wf.node(
        "VAELoader", (860, 620), (280, 65),
        ["flux2-vae.safetensors"],
        out_slots=[("VAE", "VAE")],
    )
    n_m_dec = wf.node(
        "VAEDecode", (1200, 220), (190, 60),
        [],
        in_slots=[("samples", "LATENT"), ("vae", "VAE")],
        out_slots=[("IMAGE", "IMAGE")],
    )
    n_scale = wf.node(
        "ImageScale", (1200, 340), (260, 130),
        ["lanczos", 1728, 2304, "disabled"],
        title="等比例 2.0x 像素交接 (1728x2304)",
        in_slots=[("image", "IMAGE")],
        out_slots=[("IMAGE", "IMAGE")],
    )

    # --- 阶段 2：Krea 2 Turbo 精绘 1728x2304 (10 步, denoise 0.45) ---
    n_k_vae = wf.node(
        "VAELoader", (1200, 520), (260, 65),
        ["qwen_image_vae.safetensors"],
        title="二采 Krea 2 VAE",
        out_slots=[("VAE", "VAE")],
    )
    n_k_enc = wf.node(
        "VAEEncode", (1500, 360), (190, 60),
        [],
        title="转入 Krea 2 潜空间",
        in_slots=[("pixels", "IMAGE"), ("vae", "VAE")],
        out_slots=[("LATENT", "LATENT")],
    )
    n_k_unet = wf.node(
        "UNETLoader", (1500, 60), (360, 90),
        ["krea2_anime_tuned_turbo_fp8_scaled.safetensors", "default"],
        title="二采 Krea 2 Turbo 底模",
        out_slots=[("MODEL", "MODEL")],
    )
    n_k_lora = wf.node(
        "LoraLoaderModelOnly", (1500, 190), (360, 90),
        ["krea2/光影氛围/krea2_auroraMist(极光雾梦)-AURORAL-1.0_r128.safetensors", 0.6],
        title="二采 Krea 2 LoRA（自动热装）",
        in_slots=[("model", "MODEL")],
        out_slots=[("MODEL", "MODEL")],
    )
    n_k_clip = wf.node(
        "CLIPLoader", (1500, 500), (360, 110),
        ["qwen3vl_4b_int8_convrot.safetensors", "krea2", "default"],
        title="二采 Krea 2 文本编码器",
        out_slots=[("CLIP", "CLIP")],
    )
    n_k_pos = wf.node(
        "CLIPTextEncode", (1910, 420), (420, 220),
        ["A refined high-definition Japanese anime illustration of a graceful Victorian maid standing full-body in a sunlit classical manor hall, delicate lace embroidery, luminous afternoon daylight, crisp hair strands and polished leather textures, soft even frontal fill light on the face, both eyes clearly lit and visible, no shadow crossing the face"],
        title="二采 Krea 2 精绘提示词（六段式）",
        in_slots=[("clip", "CLIP")],
        out_slots=[("CONDITIONING", "CONDITIONING")],
    )
    n_k_zero = wf.node(
        "ConditioningZeroOut", (1910, 680), (260, 50),
        [],
        in_slots=[("conditioning", "CONDITIONING")],
        out_slots=[("CONDITIONING", "CONDITIONING")],
    )
    n_k_ks = wf.node(
        "KSampler", (1910, 80), (320, 290),
        [123456, "randomize", 10, 1.0, "euler", "beta", 0.45],
        title="二采 Krea 2 精绘 (10步 / denoise 0.45)",
        in_slots=[("model", "MODEL"), ("positive", "CONDITIONING"), ("negative", "CONDITIONING"), ("latent_image", "LATENT")],
        out_slots=[("LATENT", "LATENT")],
    )
    n_k_dec = wf.node(
        "VAEDecode", (2280, 140), (200, 60),
        [],
        in_slots=[("samples", "LATENT"), ("vae", "VAE")],
        out_slots=[("IMAGE", "IMAGE")],
    )
    n_save = wf.node(
        "SaveImage", (2530, 100), (360, 380),
        ["Colab_MK/Final_2K"],
        title="保存 m+k 2K 成片（自动存进 5TB Drive）",
        in_slots=[("images", "IMAGE")],
    )

    # 连线：阶段 1
    wf.link(n_m_clip, 0, n_m_mt, 0, "CLIP")
    wf.link(n_m_mt, 0, n_m_aura, 0, "MODEL")
    wf.link(n_m_clip, 0, n_m_pos, 0, "CLIP")
    wf.link(n_m_mt, 2, n_m_pos, 1, "MOSSTARD_TABLE")
    wf.link(n_m_clip, 0, n_m_neg, 0, "CLIP")
    wf.link(n_m_aura, 0, n_m_ks, 0, "MODEL")
    wf.link(n_m_pos, 0, n_m_ks, 1, "CONDITIONING")
    wf.link(n_m_neg, 0, n_m_ks, 2, "CONDITIONING")
    wf.link(n_m_lat, 0, n_m_ks, 3, "LATENT")
    wf.link(n_m_ks, 0, n_m_dec, 0, "LATENT")
    wf.link(n_m_vae, 0, n_m_dec, 1, "VAE")
    wf.link(n_m_dec, 0, n_scale, 0, "IMAGE")
    # 连线：阶段 2
    wf.link(n_scale, 0, n_k_enc, 0, "IMAGE")
    wf.link(n_k_vae, 0, n_k_enc, 1, "VAE")
    wf.link(n_k_unet, 0, n_k_lora, 0, "MODEL")
    wf.link(n_k_clip, 0, n_k_pos, 0, "CLIP")
    wf.link(n_k_pos, 0, n_k_zero, 0, "CONDITIONING")
    wf.link(n_k_lora, 0, n_k_ks, 0, "MODEL")
    wf.link(n_k_pos, 0, n_k_ks, 1, "CONDITIONING")
    wf.link(n_k_zero, 0, n_k_ks, 2, "CONDITIONING")
    wf.link(n_k_enc, 0, n_k_ks, 3, "LATENT")
    wf.link(n_k_ks, 0, n_k_dec, 0, "LATENT")
    wf.link(n_k_vae, 0, n_k_dec, 1, "VAE")
    wf.link(n_k_dec, 0, n_save, 0, "IMAGE")
    return wf.build()


WORKFLOWS = {
    "01_MOSS_画师版文生图(MossTard).json": make_wf_01_moss(),
    "02_Krea2_Turbo_文生图与图生图.json": make_wf_02_krea2_turbo(),
    "03_Krea2_Hybrid_双模型接力.json": make_wf_03_krea2_hybrid(),
    "04_多模型二采_MOSS一采+Krea2Turbo精绘.json": make_wf_04_mk(),
}

for fname, wf_obj in WORKFLOWS.items():
    p = OUT_DIR / fname
    p.write_text(json.dumps(wf_obj, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Generated {fname}: {len(wf_obj['nodes'])} nodes, {len(wf_obj['links'])} links")
