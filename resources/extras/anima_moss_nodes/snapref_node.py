"""繪匣精簡版 MOSS-Image SnapRef 單圖／多圖參考節點（基於 Apache-2.0 的 _snapref/core）。

無需建立角色預設檔、無需手繪遮罩：
- 接收 1～4 張參考圖（image_1 必填，image_2..4 可選）與對應可選前景遮罩（mask_1..4，前景=1、背景=0，可直連 ComfyUI 原生 RemoveBackground）。
- 有前景遮罩時自動白底化背景、緊裁切主體並過濾背景 token，還原度對齊原版角色預設；無遮罩時整圖編碼。
- 直接利用 _snapref.core.runtime.STORE 按內容雜湊快取 K/V，同批圖連續抽卡免重算。
"""
from __future__ import annotations

from pathlib import Path
from typing import Optional

import numpy as np
import torch
from PIL import Image

import folder_paths

from ._snapref.core import adapter as AD, compat, imaging as IM, runtime as RT

SNAPREF_FOLDER = "snapref_moss"
DEFAULT_ADAPTER = "snapref_moss_v1_pre1.safetensors"

if SNAPREF_FOLDER not in folder_paths.folder_names_and_paths:
    folder_paths.folder_names_and_paths[SNAPREF_FOLDER] = ([], {".safetensors"})
folder_paths.add_model_folder_path(SNAPREF_FOLDER, str(Path(folder_paths.models_dir) / SNAPREF_FOLDER))


def _resolve_adapter_path(name: str) -> Path:
    wanted = (name or "").strip()
    dirs = []
    try:
        dirs.extend(Path(p) for p in folder_paths.get_folder_paths(SNAPREF_FOLDER))
    except KeyError:
        pass
    fallback = Path(folder_paths.models_dir) / SNAPREF_FOLDER
    if fallback not in dirs:
        dirs.append(fallback)

    if wanted and wanted != "(auto)":
        if Path(wanted).name != wanted:
            raise ValueError(f"SnapRef 轉接器檔名不合法：{wanted}")
        for d in dirs:
            cand = d / wanted
            if cand.is_file():
                return cand

    # 找不到指定檔名時，自動選目錄裡第一個 .safetensors（優先完整版，再挑 fp8）
    found: list[Path] = []
    for d in dirs:
        if d.is_dir():
            found.extend(sorted(p for p in d.glob("*.safetensors") if p.is_file()))
    if found:
        for p in found:
            if p.name == DEFAULT_ADAPTER:
                return p
        return found[0]

    raise FileNotFoundError(
        f"找不到 SnapRef Moss 轉接器（{wanted or DEFAULT_ADAPTER}）。"
        f"請把 snapref_moss_v1_pre1.safetensors 放到 {fallback}"
    )


def _tensor_to_pil(image: torch.Tensor) -> Image.Image:
    arr = image.detach().to(torch.float32).cpu().numpy()
    if arr.ndim == 4:
        arr = arr[0]
    if arr.ndim != 3 or arr.shape[2] < 3:
        raise ValueError(f"參考圖張量形狀不正確：{tuple(image.shape)}")
    return IM.image_to_pil(arr[:, :, :3])


def _mask_to_u8(mask: Optional[torch.Tensor], size: tuple[int, int]) -> Optional[np.ndarray]:
    if mask is None:
        return None
    arr = mask.detach().to(torch.float32).cpu().numpy()
    if arr.ndim == 3:
        arr = arr[0]
    if arr.ndim != 2:
        return None
    w, h = size
    if arr.shape != (h, w):
        pil_m = Image.fromarray(np.clip(np.round(arr * 255.0), 0, 255).astype(np.uint8), mode="L")
        arr = np.asarray(pil_m.resize((w, h), Image.Resampling.BILINEAR), dtype=np.float32) / 255.0
    u8 = np.clip(np.rint(arr * 255.0), 0, 255).astype(np.uint8)
    fg_ratio = float((u8 >= 128).mean())
    # 全空或幾乎整張都是前景時退回整圖編碼
    if fg_ratio < 0.005 or fg_ratio > 0.995:
        return None
    return u8


def _crop_with_context(pil: Image.Image, mask_u8: np.ndarray) -> tuple[Image.Image, np.ndarray]:
    ys, xs = np.nonzero(mask_u8 >= 128)
    if ys.size == 0:
        return pil, mask_u8
    w, h = pil.size
    x0, x1 = int(xs.min()), int(xs.max()) + 1
    y0, y1 = int(ys.min()), int(ys.max()) + 1
    pad = max(8, int(round(max(x1 - x0, y1 - y0) * 0.15)))
    cx0, cy0 = max(0, x0 - pad), max(0, y0 - pad)
    cx1, cy1 = min(w, x1 + pad), min(h, y1 + pad)
    if cx1 <= cx0 or cy1 <= cy0:
        return pil, mask_u8
    cropped = pil.crop((cx0, cy0, cx1, cy1))
    cropped_mask = mask_u8[cy0:cy1, cx0:cx1]
    return cropped, cropped_mask


def _whiten_bg(pil: Image.Image, mask_u8: np.ndarray) -> Image.Image:
    rgb = np.asarray(pil, dtype=np.float32)
    alpha = (mask_u8.astype(np.float32) / 255.0)[..., None]
    # 柔和去背合成到白底，貼合 SnapRef 訓練時的透明轉白底分佈
    comp = np.clip(np.rint(rgb * alpha + 255.0 * (1.0 - alpha)), 0, 255).astype(np.uint8)
    return Image.fromarray(comp, mode="RGB")


def _prepare_one(image: torch.Tensor, mask: Optional[torch.Tensor]) -> tuple[torch.Tensor, Optional[torch.Tensor]]:
    pil = _tensor_to_pil(image)
    mask_u8 = _mask_to_u8(mask, pil.size)
    if mask_u8 is not None:
        pil, mask_u8 = _crop_with_context(pil, mask_u8)
        pil = _whiten_bg(pil, mask_u8)

    resized, geom = IM.fit_ref(pil)
    nw, nh, x0, y0, x1, y1 = geom
    pixels_t = torch.from_numpy(IM.pixels(resized)).unsqueeze(0)

    if mask_u8 is None:
        return pixels_t, None

    fitted_mask = IM.fit_mask(mask_u8, size=(int(nw), int(nh)), box=(int(x0), int(y0), int(x1), int(y1)))
    token_mask = IM.token_mask_from_pixels(fitted_mask, thr=0.5)
    indices = np.flatnonzero(token_mask).astype(np.int64)
    if indices.size == 0:
        h, w = fitted_mask.shape
        tok = IM.TOKEN
        cov = fitted_mask[: (h // tok) * tok, : (w // tok) * tok].reshape(h // tok, tok, w // tok, tok).mean((1, 3))
        cutoff = max(0.05, float(cov.max()) * 0.85)
        indices = np.flatnonzero(cov.reshape(-1) >= cutoff).astype(np.int64)
    keep = torch.from_numpy(indices) if indices.size > 0 else None
    return pixels_t, keep


class AnimaMossSnapRef:
    """MOSS-Image 精簡單圖／多圖 SnapRef 參考節點（MODEL -> MODEL）。"""

    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {
                "model": ("MODEL",),
                "vae": ("VAE",),
                "image_1": ("IMAGE",),
                "adapter": ("STRING", {"default": DEFAULT_ADAPTER}),
                "strength": ("FLOAT", {"default": 1.0, "min": 0.0, "max": 2.0, "step": 0.05}),
                "fidelity": ("FLOAT", {"default": 1.0, "min": 0.0, "max": 1.0, "step": 0.05}),
            },
            "optional": {
                "image_2": ("IMAGE",),
                "image_3": ("IMAGE",),
                "image_4": ("IMAGE",),
                "mask_1": ("MASK",),
                "mask_2": ("MASK",),
                "mask_3": ("MASK",),
                "mask_4": ("MASK",),
            },
        }

    RETURN_TYPES = ("MODEL",)
    RETURN_NAMES = ("model",)
    FUNCTION = "apply"
    CATEGORY = "MOSS/PaintDeck"
    DESCRIPTION = "MOSS-Image SnapRef 單圖／多圖參考（免預設檔，支援可選前景遮罩自動緊裁切）。"

    @torch.no_grad()
    def apply(
        self,
        model,
        vae,
        image_1,
        adapter=DEFAULT_ADAPTER,
        strength=1.0,
        fidelity=1.0,
        image_2=None,
        image_3=None,
        image_4=None,
        mask_1=None,
        mask_2=None,
        mask_3=None,
        mask_4=None,
    ):
        strength = float(strength)
        fidelity = float(fidelity)
        if strength <= 0.0:
            return (model,)

        dm = model.model.diffusion_model
        compat.check_model(dm, RT.model_token(dm))
        adapter_path = _resolve_adapter_path(adapter)
        loaded_adapter = AD.load(str(adapter_path))
        compat.check_adapter_fits(loaded_adapter, dm)

        pairs = [
            (image_1, mask_1),
            (image_2, mask_2),
            (image_3, mask_3),
            (image_4, mask_4),
        ]
        refs: list[RT.Reference] = []
        for img_t, mask_t in pairs:
            if img_t is None:
                continue
            pixels_t, keep = _prepare_one(img_t, mask_t)
            latent = model.model.process_latent_in(vae.encode(pixels_t[..., :3]))
            grid = (pixels_t.shape[1] // IM.TOKEN, pixels_t.shape[2] // IM.TOKEN)
            if latent.shape != (1, dm.latent_channels, *grid):
                raise ValueError("請連接與 MOSS-Image 匹配的 FLUX.2 VAE。")
            refs.append(RT.Reference(latent, keep))

        if not refs:
            return (model,)

        RT.hook_memory_release()
        reader = RT.Reader(
            loaded_adapter,
            refs,
            strength=strength,
            uncond_scale=max(0.0, min(1.0, 1.0 - fidelity)),
            base_model=model.model,
        )
        return (reader.patch(model),)
