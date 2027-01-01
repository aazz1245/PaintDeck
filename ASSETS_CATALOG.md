# 本机 ComfyUI 模型、LoRA 与插件完整清单

> 自动盘点时间：`2027-01-02 00:34`  
> **链接收录原则**：
> - **模型 / LoRA**：优先从本地 LoRA 管理器元数据（`.metadata.json` / `.civitai.info`）提取 Civitai 原始链接，并结合 PaintDeck／ComfyUI-Manager 清单与已核验的 Hugging Face／GitHub 官方仓库补齐原始下载地址；纯本地、自训或无可靠公开源的条目仅写名称，不臆造链接。
> - **ComfyUI 插件**：从各插件 `.git/config` 或 `pyproject.toml` 直接提取 GitHub 官方仓库地址；PaintDeck 内置本地节点统一指向 [aazz1245/PaintDeck](https://github.com/aazz1245/PaintDeck)。

## 总览统计

| 类别 | 总数量 | 已附原始链接 | 仅名称（本地／无链接） |
|---|---:|---:|---:|
| **LoRA 模型** | 128 | 124 | 4 |
| **主模型与组件** | 103 | 72 | 31 |
| **ComfyUI 插件** | 44 | 44 | 0 |
| **合计** | **275** | **240** | **35** |

---

## 一、LoRA 模型清单（共 128 个，含原始链接 124 个）

### `loras/anima`（3）

| 名称 | 文件名 | 大小 | 底模 | 原始下载／仓库链接 |
|---|---|---:|---|---|
| Aesthetic Quality Modifiers - Masterpiece | `anima-base-1-masterpiece-v51.safetensors` | 132.2 MB | Anima | [C站模型页](https://civitai.com/models/929497?modelVersionId=2961717) · [原始直链](https://civitai.com/api/download/models/2961717) |
| Anima Turbo LoRA | `anima-turbo-lora-v0.2.safetensors` | 142.0 MB | Anima | [C站模型页](https://civitai.com/models/2560840?modelVersionId=2979642) · [原始直链](https://civitai.com/api/download/models/2979642) |
| NijiReol \| Semi-realistic Niji Style [Anima/NAI/Z-Image] | `Niji Reol v1 EP11.safetensors` | 132.3 MB | Anima | [C站模型页](https://civitai.com/models/2384767?modelVersionId=2960729) · [原始直链](https://civitai.com/api/download/models/2960729) |

### `loras/anima/style`（32）

| 名称 | 文件名 | 大小 | 底模 | 原始下载／仓库链接 |
|---|---|---:|---|---|
| yutttang - Artist Style | `@yutttang.safetensors` | 87.6 MB | Anima | [C站模型页](https://civitai.com/models/2750380?modelVersionId=3094099) · [原始直链](https://civitai.com/api/download/models/3094099) |
| [Anima] Endfield 3D Style 终末地建模画风 [Arknights·Endfield] | `@zmd style_anima.safetensors` | 132.3 MB | Anima | [C站模型页](https://civitai.com/models/2848936?modelVersionId=3216916) · [原始直链](https://civitai.com/api/download/models/3216916) |
| ainfate_v1_epoch38 | `ainfate_v1_epoch38.safetensors` | 23.5 MB | Unknown | — |
| LORA with a High-Saturation Fluorescent Style | `anima_fluorescence.safetensors` | 132.2 MB | Anima | [C站模型页](https://civitai.com/models/2695140?modelVersionId=3026328) · [原始直链](https://civitai.com/api/download/models/3026328) |
| Rinka Uzuki Style LoRA (Anima) | `anima_rinka_uzuki_no_cap_adaln-000130.safetensors` | 132.8 MB | Anima | [C站模型页](https://civitai.com/models/2922051?modelVersionId=3321672) · [原始直链](https://civitai.com/api/download/models/3321672) |
| Anime Shiny Skin Style - Anima & Illustrious | `anime_shiny_skin_v2.5.safetensors` | 66.3 MB | Anima | [C站模型页](https://civitai.com/models/2597738?modelVersionId=3142637) · [原始直链](https://civitai.com/api/download/models/3142637) |
| Kage Oji (Kakure Eria / Haku3490) Style \| Illustrious + ANIMA | `ANMKageOji_F4H_1870.safetensors` | 87.6 MB | Anima | [C站模型页](https://civitai.com/models/2307627?modelVersionId=3124945) · [原始直链](https://civitai.com/api/download/models/3124945) |
| Arknights: Endfield visual style (LIDUKE) | `ark_style_v1.safetensors` | 110.2 MB | Anima | [C站模型页](https://civitai.com/models/3003303?modelVersionId=3407152) · [原始直链](https://civitai.com/api/download/models/3407152) |
| [Anima]beng | `beng_v1.safetensors` | 23.5 MB | Anima | [C站模型页](https://civitai.com/models/2762649?modelVersionId=3109254) · [原始直链](https://civitai.com/api/download/models/3109254) |
| Channel Style (caststation) Anima Base | `channelv2.safetensors` | 87.6 MB | Anima | [C站模型页](https://civitai.com/models/2645641?modelVersionId=2986980) · [原始直链](https://civitai.com/api/download/models/2986980) |
| Cunnyfunky style (Anima Base) | `Cunnyfunkyv2.safetensors` | 87.7 MB | Anima | [C站模型页](https://civitai.com/models/2648066?modelVersionId=2973367) · [原始直链](https://civitai.com/api/download/models/2973367) |
| CC—dishwasher style | `dishwasher1910v2-000030_purged.safetensors` | 264.4 MB | Anima | [C站模型页](https://civitai.com/models/2711269?modelVersionId=3045824) · [原始直链](https://civitai.com/api/download/models/3045824) |
| 明日方舟：终末地画风（arknights-endfield-style） | `endfield_style_anima_lora_v1.safetensors` | 60.3 MB | Anima | [C站模型页](https://civitai.com/models/2893429?modelVersionId=3271494) · [原始直链](https://civitai.com/api/download/models/3271494) |
| Fate strange Fake Style | `Fate strange Fake-000012.safetensors` | 87.6 MB | Anima | [C站模型页](https://civitai.com/models/2726379?modelVersionId=3064516) · [原始直链](https://civitai.com/api/download/models/3064516) |
| Flat Cutie Style | `flatcutie-000006.safetensors` | 54.8 MB | Anima | [C站模型页](https://civitai.com/models/2600971?modelVersionId=2927189) · [原始直链](https://civitai.com/api/download/models/2927189) |
| Guilty Gear Strive Game Style \| Mexes | `guilty_gear_animav1.safetensors` | 43.9 MB | Anima | [C站模型页](https://civitai.com/models/1797646?modelVersionId=2982705) · [原始直链](https://civitai.com/api/download/models/2982705) |
| Hata4564 style | `Hata4564 Anima.safetensors` | 22.0 MB | Anima | [C站模型页](https://civitai.com/models/1070083?modelVersionId=2973534) · [原始直链](https://civitai.com/api/download/models/2973534) |
| MeMaAni Flat Anime Style - Anima | `MeMaAni V2 C.safetensors` | 264.4 MB | Anima | [C站模型页](https://civitai.com/models/2483826?modelVersionId=3309374) · [原始直链](https://civitai.com/api/download/models/3309374) |
| Mima Cake Style | `mimacake-000004.safetensors` | 54.8 MB | Anima | [C站模型页](https://civitai.com/models/2616732?modelVersionId=2938034) · [原始直链](https://civitai.com/api/download/models/2938034) |
| Okaze \| by UTdT69 | `Okaze_Anima.safetensors` | 132.2 MB | Anima | [C站模型页](https://civitai.com/models/2372545?modelVersionId=3316678) · [原始直链](https://civitai.com/api/download/models/3316678) |
| potato-2_v1_epoch40 | `potato-2_v1_epoch40.safetensors` | 23.5 MB | Unknown | — |
| Reina style - NAI Artist style Lora for Anima | `Reina style NAI_anima_v3.safetensors` | 44.8 MB | Anima | [C站模型页](https://civitai.com/models/2931037?modelVersionId=3325053) · [原始直链](https://civitai.com/api/download/models/3325053) |
| [Anima]renbocloud | `renbocloud_v1_epoch36.safetensors` | 23.5 MB | Anima | [C站模型页](https://civitai.com/models/2760050?modelVersionId=3106057) · [原始直链](https://civitai.com/api/download/models/3106057) |
| [anima正式] rucarachi-styles | `rucarachiv4-6.safetensors` | 132.2 MB | Anima | [C站模型页](https://civitai.com/models/2472006?modelVersionId=2945897) · [原始直链](https://civitai.com/api/download/models/2945897) |
| 画风 ruiuncle style 【anima】 | `ruiuncle_v1.safetensors` | 60.3 MB | Anima | [C站模型页](https://civitai.com/models/2901467?modelVersionId=3280840) · [原始直链](https://civitai.com/api/download/models/3280840) |
| Shusuchii / Style / Anima | `Shusuchii_0725_Anima-000036.safetensors` | 104.0 MB | Anima | [C站模型页](https://civitai.com/models/2706809?modelVersionId=3163517) · [原始直链](https://civitai.com/api/download/models/3163517) |
| [Anima/MOSS] sekali_p style | `skp_darkstyle_v1.safetensors` | 110.2 MB | Anima | [C站模型页](https://civitai.com/models/3005005?modelVersionId=3420917) · [原始直链](https://civitai.com/api/download/models/3420917) |
| 画风 tupikeee style 【anima】 | `tupikeee_style_v1.safetensors` | 60.3 MB | Anima | [C站模型页](https://civitai.com/models/2901486?modelVersionId=3280866) · [原始直链](https://civitai.com/api/download/models/3280866) |
| Guilty Gear Strive Style | `VAIGGS.safetensors` | 175.1 MB | Anima | [C站模型页](https://civitai.com/models/2732907?modelVersionId=3072653) · [原始直链](https://civitai.com/api/download/models/3072653) |
| Visual Novel Backgrounds | `Visual Novel Style BG.safetensors` | 66.2 MB | Anima | [C站模型页](https://civitai.com/models/2557827?modelVersionId=3129359) · [原始直链](https://civitai.com/api/download/models/3129359) |
| xipa Style - ANI/KR2 | `xipaearly2026_AnimaB_v01-1.safetensors` | 43.9 MB | Anima | [C站模型页](https://civitai.com/models/2487573?modelVersionId=3083706) · [原始直链](https://civitai.com/api/download/models/3083706) |
| zankuro style - Artist Style Lora for Anima | `zankuro_style_anima_v4.safetensors` | 43.9 MB | Anima | [C站模型页](https://civitai.com/models/2932374?modelVersionId=3318880) · [原始直链](https://civitai.com/api/download/models/3318880) |

### `loras/anima/人物`（11）

| 名称 | 文件名 | 大小 | 底模 | 原始下载／仓库链接 |
|---|---|---:|---|---|
| Hakuhou (Azur Lane) - 2 Outfits (Default + Floral Ninja Roleplay) LoRA [Anima] | `al_hakuhou_anima-rift1000.safetensors` | 22.0 MB | Anima | [C站模型页](https://civitai.com/models/2743732?modelVersionId=3085913) · [原始直链](https://civitai.com/api/download/models/3085913) |
| Kei  [Anima LoRA] 蔚藍檔案 Blue Archive | `anima-kei-v3.safetensors` | 132.4 MB | Anima | [C站模型页](https://civitai.com/models/2590122?modelVersionId=2911382) · [原始直链](https://civitai.com/api/download/models/2911382) |
| tiger (azur lane) 虎 碧蓝航线 | `E7A2A7E8939DE888AAE7BA.uuH2.safetensors` | 66.2 MB | Anima | [C站模型页](https://civitai.com/models/2927838?modelVersionId=3313290) · [原始直链](https://civitai.com/api/download/models/3313290) |
| Anima \| fluorite \| 萤石 \| 明日方舟终末地 \| arknights:endfield  \| | `fluorite_(arknights)-000020.safetensors` | 87.6 MB | Anima | [C站模型页](https://civitai.com/models/2678042?modelVersionId=3007010) · [原始直链](https://civitai.com/api/download/models/3007010) |
| Sofia Shikolenko - Hentai Prison | `henprisofia-anima.safetensors` | 22.0 MB | Anima | [C站模型页](https://civitai.com/models/2002821?modelVersionId=3153838) · [原始直链](https://civitai.com/api/download/models/3153838) |
| Hikari (Blue Archive) (橘ヒカリ) - Blue Archive (ブルアカ) | `Hikari_(Blue_Archive)-Blue_Archive-anima-v1.safetensors` | 87.6 MB | Anima | [C站模型页](https://civitai.com/models/2788937?modelVersionId=3142666) · [原始直链](https://civitai.com/api/download/models/3142666) |
| Lufas Maphaahl - Anima | `lufas maphaahl.safetensors` | 66.2 MB | Anima | [C站模型页](https://civitai.com/models/2994309?modelVersionId=3395773) · [原始直链](https://civitai.com/api/download/models/3395773) |
| Lynae (Wuthering Waves) | `Lynae_(Wuwa)_Anima.safetensors` | 54.8 MB | Anima | [C站模型页](https://civitai.com/models/2616309?modelVersionId=3169500) · [原始直链](https://civitai.com/api/download/models/3169500) |
| Blue Archive - Nozomi (Kujibikido) (橘ノゾミ) - Anima | `Nozomi - Kujibikido Anima Sqq V1.safetensors` | 43.9 MB | Anima | [C站模型页](https://civitai.com/models/2682693?modelVersionId=3012272) · [原始直链](https://civitai.com/api/download/models/3012272) |
| Tohsaka Rin (Honkai: Star Rail Collab) - Fate series - Illustrious - Anima | `Tohsaka_Rin__Honkai__Star_Rail_Collab__-_Fate_series_-_Anima_anima_3418338_epoch_10.safetensors` | 132.2 MB | Anima | [C站模型页](https://civitai.com/models/2921320?modelVersionId=3418803) · [原始直链](https://civitai.com/api/download/models/3418803) |
| Typhoeus 提丰 — Arknights: Endfield 明日方舟：终末地 [Anima+Illustrious] | `typhoeus_anima_v2.safetensors` | 87.6 MB | Anima | [C站模型页](https://civitai.com/models/2880431?modelVersionId=3292896) · [原始直链](https://civitai.com/api/download/models/3292896) |

### `loras/anima/滑块`（11）

| 名称 | 文件名 | 大小 | 底模 | 原始下载／仓库链接 |
|---|---|---:|---|---|
| 屁股 | `Ass-Slider-Anima5.safetensors` | 12.3 MB | Anima | [C站模型页](https://civitai.com/models/2524206?modelVersionId=3017358) · [原始直链](https://civitai.com/api/download/models/3017358) |
| 胸 | `Breasts_Size_SliderAnima6.safetensors` | 12.3 MB | Anima | [C站模型页](https://civitai.com/models/2100839?modelVersionId=2974098) · [原始直链](https://civitai.com/api/download/models/2974098) |
| Anima Style Tweaker - Saturation, Contrast, Temperature Slider / 饱和度, 对比度, 色温滑块 | `brightness_v6b_blocks.safetensors` | 22.0 MB | Anima | [C站模型页](https://civitai.com/models/2690489?modelVersionId=3021725) · [原始直链](https://civitai.com/api/download/models/3021725) |
| Anima Style Tweaker - Saturation, Contrast, Temperature Slider / 饱和度, 对比度, 色温滑块 | `contrast_v6_beta.safetensors` | 22.0 MB | Anima | [C站模型页](https://civitai.com/models/2690489?modelVersionId=3020965) · [原始直链](https://civitai.com/api/download/models/3020965) |
| 腰 | `Hips-Slider-Anima.safetensors` | 12.3 MB | Anima | [C站模型页](https://civitai.com/models/2546450?modelVersionId=3016692) · [原始直链](https://civitai.com/api/download/models/3016692) |
| Penis size Slider | `Penis-size-slider4.safetensors` | 31.6 MB | Anima | [C站模型页](https://civitai.com/models/2531363?modelVersionId=3057337) · [原始直链](https://civitai.com/api/download/models/3057337) |
| Anima Style Tweaker - Saturation, Contrast, Temperature Slider / 饱和度, 对比度, 色温滑块 | `saturation_v6.safetensors` | 22.0 MB | Anima | [C站模型页](https://civitai.com/models/2690489?modelVersionId=3020915) · [原始直链](https://civitai.com/api/download/models/3020915) |
| Sexiness Slider LoRA - Anima LoRA | `sexy_concept.safetensors` | 250.2 MB | Anima | [C站模型页](https://civitai.com/models/3045517?modelVersionId=3462225) · [原始直链](https://civitai.com/api/download/models/3462225) |
| 皮肤颜色 | `Skin-tone-Slider-Anima.safetensors` | 12.3 MB | Anima | [C站模型页](https://civitai.com/models/2126043?modelVersionId=3016625) · [原始直链](https://civitai.com/api/download/models/3016625) |
| Anima Style Tweaker - Saturation, Contrast, Temperature Slider / 饱和度, 对比度, 色温滑块 | `temperature_v6.safetensors` | 22.0 MB | Anima | [C站模型页](https://civitai.com/models/2690489?modelVersionId=3021046) · [原始直链](https://civitai.com/api/download/models/3021046) |
| 大腿 | `ThighsSliderAnima4.safetensors` | 12.3 MB | Anima | [C站模型页](https://civitai.com/models/2535632?modelVersionId=2985370) · [原始直链](https://civitai.com/api/download/models/2985370) |

### `loras/anima/背景`（3）

| 名称 | 文件名 | 大小 | 底模 | 原始下载／仓库链接 |
|---|---|---:|---|---|
| hotel swimming pool anima | `hotel_sw1mm1ng_p00l-a.safetensors` | 132.2 MB | Anima | [C站模型页](https://civitai.com/models/2751766?modelVersionId=3095814) · [原始直链](https://civitai.com/api/download/models/3095814) |
| Japanese spa bedroom suite anima | `Japanese_spa_bedroom_su1t3-a.safetensors` | 132.2 MB | Anima | [C站模型页](https://civitai.com/models/2749638?modelVersionId=3093160) · [原始直链](https://civitai.com/api/download/models/3093160) |
| Office - Anima | `Office_Anima.safetensors` | 43.9 MB | Anima | [C站模型页](https://civitai.com/models/2814623?modelVersionId=3174389) · [原始直链](https://civitai.com/api/download/models/3174389) |

### `loras/anima/衣物`（10）

| 名称 | 文件名 | 大小 | 底模 | 原始下载／仓库链接 |
|---|---|---:|---|---|
| o-ring Bodycon | `bodycon.safetensors` | 43.8 MB | Anima | [C站模型页](https://civitai.com/models/2719956?modelVersionId=3056543) · [原始直链](https://civitai.com/api/download/models/3056543) |
| Clear Pleaser Heels | `ClearPleaserHeelsAnima.safetensors` | 31.7 MB | Anima | [C站模型页](https://civitai.com/models/243000?modelVersionId=3087004) · [原始直链](https://civitai.com/api/download/models/3087004) |
| Frilled Platform Mary Janes | `FrilledPlatformMaryJanesAnima.safetensors` | 31.7 MB | Anima | [C站模型页](https://civitai.com/models/2550258?modelVersionId=3089870) · [原始直链](https://civitai.com/api/download/models/3089870) |
| Heel-less_Heels_Anima | `Heel-less_Heels_Anima.safetensors` | 66.2 MB | Anima | [C站模型页](https://civitai.com/models/2868272?modelVersionId=3240506) · [原始直链](https://civitai.com/api/download/models/3240506) |
| High_Heel_Bodysuit_Anima | `Highheel_Bodysuit_Anima.safetensors` | 87.7 MB | Anima | [C站模型页](https://civitai.com/models/2721360?modelVersionId=3058274) · [原始直链](https://civitai.com/api/download/models/3058274) |
| Latex & Mesh Frilled Leotard | `LatexMeshFrilledLeotardAnima.safetensors` | 31.7 MB | Anima | [C站模型页](https://civitai.com/models/2422958?modelVersionId=3048693) · [原始直链](https://civitai.com/api/download/models/3048693) |
| [Anima] Magitech Drone | `Magitech Drone.safetensors` | 175.1 MB | Anima | [C站模型页](https://civitai.com/models/2664665?modelVersionId=2992158) · [原始直链](https://civitai.com/api/download/models/2992158) |
| Taimanin- Rubber Woman costume | `RubberWomanAnima.safetensors` | 132.2 MB | Anima | [C站模型页](https://civitai.com/models/163807?modelVersionId=3152097) · [原始直链](https://civitai.com/api/download/models/3152097) |
| Ruffle Gothic Boots | `RuffleGothicBootsAnima.safetensors` | 31.7 MB | Anima | [C站模型页](https://civitai.com/models/2303698?modelVersionId=3090145) · [原始直链](https://civitai.com/api/download/models/3090145) |
| Tentacle outfit \| Wearable tentacles \| Anima & Illustrious | `Tentacle_outfit_V1_Anima.safetensors` | 132.3 MB | Anima | [C站模型页](https://civitai.com/models/2345460?modelVersionId=3047104) · [原始直链](https://civitai.com/api/download/models/3047104) |

### `loras/anima/配饰`（5）

| 名称 | 文件名 | 大小 | 底模 | 原始下载／仓库链接 |
|---|---|---:|---|---|
| [Anima / illustrious] Flat chastity / Pov flat chastity | `[Anima][Concept]flat_chastity_cage-10.safetensors` | 87.6 MB | Anima | [C站模型页](https://civitai.com/models/1037793?modelVersionId=3020542) · [原始直链](https://civitai.com/api/download/models/3020542) |
| flat chastity cage [平面貞操帯] <ILL> <Anima> | `flatchastitycageanimav1.safetensors` | 13.2 MB | Anima | [C站模型页](https://civitai.com/models/2233724?modelVersionId=3234236) · [原始直链](https://civitai.com/api/download/models/3234236) |
| Nose Hook / 鼻フック [Anima] Human & Furry | `nosehookv9.safetensors` | 54.8 MB | Anima | [C站模型页](https://civitai.com/models/2677915?modelVersionId=3006861) · [原始直链](https://civitai.com/api/download/models/3006861) |
| QoS(Queen of Spades) tattoo LoRA | `QoS-Finished.safetensors` | 283.7 MB | Anima | [C站模型页](https://civitai.com/models/2860200?modelVersionId=3230787) · [原始直链](https://civitai.com/api/download/models/3230787) |
| Small futa penis - Anima - very experimental | `WQFR28EQQAM50SYGW2902AB4S0.safetensors` | 132.2 MB | Anima | [C站模型页](https://civitai.com/models/2727157?modelVersionId=3065474) · [原始直链](https://civitai.com/api/download/models/3065474) |

### `loras/krea2`（1）

| 名称 | 文件名 | 大小 | 底模 | 原始下载／仓库链接 |
|---|---|---:|---|---|
| krea2_anypaint_rank32 | `krea2_anypaint_rank32.safetensors` | 218.0 MB | Unknown | [HuggingFace 仓库](https://huggingface.co/yijunwang2/krea2-anypaint) · [原始直链](https://huggingface.co/yijunwang2/krea2-anypaint/resolve/main/krea2_anypaint_rank32.safetensors) |

### `loras/krea2/人物`（2）

| 名称 | 文件名 | 大小 | 底模 | 原始下载／仓库链接 |
|---|---|---:|---|---|
| Eshili (厄什栗) \| Daily Outfit \| Silver Palace [Krea 2 LoRA] | `eshili_v1.safetensors` | 447.6 MB | Krea 2 | [C站模型页](https://civitai.com/models/3090600?modelVersionId=3527680) · [原始直链](https://civitai.com/api/download/models/3527680) |
| Munin (雾宁) \| Silver Palace [Krea 2 LoRA] | `munin_v1.safetensors` | 447.6 MB | Krea 2 | [C站模型页](https://civitai.com/models/3089756?modelVersionId=3526452) · [原始直链](https://civitai.com/api/download/models/3526452) |

### `loras/krea2/光影氛围`（7）

| 名称 | 文件名 | 大小 | 底模 | 原始下载／仓库链接 |
|---|---|---:|---|---|
| AURORAL Mist · 极光雾梦 | `krea2_auroraMist(极光雾梦)-AURORAL-1.0_r128.safetensors` | 871.8 MB | Krea 2 | [C站模型页](https://civitai.com/models/3093360?modelVersionId=3531732) · [原始直链](https://civitai.com/api/download/models/3531732) |
| AURORAL Nostalgia · 极光旧梦 | `krea2_auroraNostalgia(极光旧梦)-AURORAL-1.1.safetensors` | 871.8 MB | Krea 2 | [C站模型页](https://civitai.com/models/3001800?modelVersionId=3428650) · [原始直链](https://civitai.com/api/download/models/3428650) |
| AURORAL Nostalgia · 极光旧梦 | `krea2_auroraNostalgia(极光旧梦)-AURORAL-1.3.safetensors` | 871.8 MB | Krea 2 | [C站模型页](https://civitai.com/models/3001800?modelVersionId=3518667) · [原始直链](https://civitai.com/api/download/models/3518667) |
| [Krea 2/Anima/MOSS-Image] \| Lumen · Semi-real Anime + Cinematic Backlighting | `Krea2_Lumen_v1.2_LowChroma.safetensors` | 218.0 MB | Krea 2 | [C站模型页](https://civitai.com/models/3089099?modelVersionId=3537726) · [原始直链](https://civitai.com/api/download/models/3537726) |
| KREA_2_MIDJOURNEY | `KREA_MIDJ_1.safetensors` | 218.0 MB | Krea 2 | [C站模型页](https://civitai.com/models/2751419?modelVersionId=3095398) · [原始直链](https://civitai.com/api/download/models/3095398) |
| 白艺术光影 | `light_c1-st2000.safetensors` | 223.8 MB | Krea 2 | [C站模型页](https://civitai.com/models/2908126?modelVersionId=3289034) · [原始直链](https://civitai.com/api/download/models/3289034) |
| Photo × 2D Anime Collage Style | `new_style_v1_krea2_bf16_000003300.safetensors` | 218.0 MB | Krea 2 | [C站模型页](https://civitai.com/models/3098892?modelVersionId=3539870) · [原始直链](https://civitai.com/api/download/models/3539870) |

### `loras/krea2/功能性`（1）

| 名称 | 文件名 | 大小 | 底模 | 原始下载／仓库链接 |
|---|---|---:|---|---|
| Aesthetic Quality Modifiers - Masterpiece | `krea2-masterpieces-v51.safetensors` | 204.8 MB | Krea 2 | [C站模型页](https://civitai.com/models/929497?modelVersionId=3077110) · [原始直链](https://civitai.com/api/download/models/3077110) |

### `loras/krea2/游戏风格`（10）

| 名称 | 文件名 | 大小 | 底模 | 原始下载／仓库链接 |
|---|---|---:|---|---|
| Astrae Oratio (アストラエ・オラティオ \| 阿索拉：星之祈願) Art Style \| Krea 2 \| Anima | `astrae_oratio_krea2.safetensors` | 218.0 MB | Krea 2 | [C站模型页](https://civitai.com/models/3057111?modelVersionId=3477947) · [原始直链](https://civitai.com/api/download/models/3477947) |
| BArtstyle \| Blue Archive Art Style LoRA \| Anime Flat Color \| 蔚蓝档案画风模型 \| ブルーアーカイブ画風モデル | `BArtstyle-KREA2-V2-1024.safetensors` | 895.1 MB | Krea 2 | [C站模型页](https://civitai.com/models/29215?modelVersionId=3220090) · [原始直链](https://civitai.com/api/download/models/3220090) |
| Brown Dust 2 style for Krea 2 - MORE DATA | `BD2US_c1-st3000.safetensors` | 223.8 MB | Krea 2 | [C站模型页](https://civitai.com/models/2905322?modelVersionId=3285587) · [原始直链](https://civitai.com/api/download/models/3285587) |
| Arknights: Endfield Style LoRA for Krea 2 | `Endfield_Krea2.safetensors` | 447.6 MB | Krea 2 | [C站模型页](https://civitai.com/models/2822800?modelVersionId=3184291) · [原始直链](https://civitai.com/api/download/models/3184291) |
| Anime Flat Style | `flatAnimeKrea40.yaY6.safetensors` | 218.0 MB | Krea 2 | [C站模型页](https://civitai.com/models/1952560?modelVersionId=3072075) · [原始直链](https://civitai.com/api/download/models/3072075) |
| Krea 2 Anime Style | `Krea 2_Anime_Style V4.safetensors` | 218.0 MB | Krea 2 | [C站模型页](https://civitai.com/models/3006800?modelVersionId=3507301) · [原始直链](https://civitai.com/api/download/models/3507301) |
| Moss/Krea2/Anima-Stylr-Blender3D渲染(nai5其八） | `krea2E9A38EE6A0BCBlender3dE6B8.76141ea3ba255e44100b211844d872bf.safetensors` | 218.0 MB | Krea 2 | [C站模型页](https://civitai.com/models/3028260?modelVersionId=3540109) · [原始直链](https://civitai.com/api/download/models/3540109) |
| Moss/Krea2/Anima-光影-梦幻柔光（nai5其五） | `krea2E9A38EE6A0BCE6A2A6E5B9BBE69F94.d0a4c5ee179e1569b89dca4b6cf112ce.safetensors` | 218.0 MB | Krea 2 | [C站模型页](https://civitai.com/models/3006622?modelVersionId=3540474) · [原始直链](https://civitai.com/api/download/models/3540474) |
| Moss/Anima/Krea2-Style-奶白瓷肌 | `krea2StylrE5A5B6E799BDE7.7c7e61d7527ae6fc414e9c512666f8bb.safetensors` | 218.0 MB | Krea 2 | [C站模型页](https://civitai.com/models/3096177?modelVersionId=3539976) · [原始直链](https://civitai.com/api/download/models/3539976) |
| [Krea2]Silver palace style 白银之城风格 | `silverpalacestyle_krea2-step00006500.safetensors` | 895.1 MB | Krea 2 | [C站模型页](https://civitai.com/models/2828571?modelVersionId=3191493) · [原始直链](https://civitai.com/api/download/models/3191493) |

### `loras/krea2/特殊概念`（1）

| 名称 | 文件名 | 大小 | 底模 | 原始下载／仓库链接 |
|---|---|---:|---|---|
| Anime in real | `anime_in_real_krea2.safetensors` | 218.0 MB | Krea 2 | [C站模型页](https://civitai.com/models/1979448?modelVersionId=3341474) · [原始直链](https://civitai.com/api/download/models/3341474) |

### `loras/krea2/画师风格`（10）

| 名称 | 文件名 | 大小 | 底模 | 原始下载／仓库链接 |
|---|---|---:|---|---|
| Style - Kazutake Hazano [Newbie & Anima & Krea2] | `kazutake-hazano_k2_v1.safetensors` | 223.8 MB | Krea 2 | [C站模型页](https://civitai.com/models/2210902?modelVersionId=3145974) · [原始直链](https://civitai.com/api/download/models/3145974) |
| Artist Style:kieed(krea2.ver) | `kieed_v1_epoch26.safetensors` | 112.0 MB | Krea 2 | [C站模型页](https://civitai.com/models/2860641?modelVersionId=3231339) · [原始直链](https://civitai.com/api/download/models/3231339) |
| 画风 style：konya_karasue  krea2 | `konya_karasue .safetensors` | 223.8 MB | Krea 2 | [C站模型页](https://civitai.com/models/2853428?modelVersionId=3222520) · [原始直链](https://civitai.com/api/download/models/3222520) |
| ArtistStyleMixLora 3 混合画风3 Artist: sho_sho_lwlw, kabu usagi, rhasta, toosaka asagi, ruoganzhua, wlop, chocoan, ningen_mame, ciloranko, Ruzhai, pottsness, rurudo | `Krea2_AASML3_000009000.safetensors` | 218.0 MB | Krea 2 | [C站模型页](https://civitai.com/models/2768845?modelVersionId=3124937) · [原始直链](https://civitai.com/api/download/models/3124937) |
| Krea2 Rella Style | `Krea2Rella_c1-st8000.safetensors` | 223.8 MB | Krea 2 | [C站模型页](https://civitai.com/models/2752705?modelVersionId=3096998) · [原始直链](https://civitai.com/api/download/models/3096998) |
| Liduke  Style Krea 2 | `liduke_c1-st4000.safetensors` | 447.6 MB | Krea 2 | [C站模型页](https://civitai.com/models/2771378?modelVersionId=3120274) · [原始直链](https://civitai.com/api/download/models/3120274) |
| Modare Style Krea 2 | `Modare-k2_c1-st6000.safetensors` | 223.8 MB | Krea 2 | [C站模型页](https://civitai.com/models/2794548?modelVersionId=3149696) · [原始直链](https://civitai.com/api/download/models/3149696) |
| Krea2 si_(wooupp) Style | `si_(wooupp)_000001000.safetensors` | 218.0 MB | Krea 2 | [C站模型页](https://civitai.com/models/2767709?modelVersionId=3115551) · [原始直链](https://civitai.com/api/download/models/3115551) |
| wlop Anima/krea2/moss | `wlop_c1-st4000.safetensors` | 223.8 MB | Krea 2 | [C站模型页](https://civitai.com/models/2637182?modelVersionId=3144730) · [原始直链](https://civitai.com/api/download/models/3144730) |
| Z3ZZ4 Krea 2 | `z3zz4-k2-5_c1-st6000.safetensors` | 223.8 MB | Krea 2 | [C站模型页](https://civitai.com/models/2771337?modelVersionId=3270971) · [原始直链](https://civitai.com/api/download/models/3270971) |

### `loras/moss/光影氛围`（3）

| 名称 | 文件名 | 大小 | 底模 | 原始下载／仓库链接 |
|---|---|---:|---|---|
| [Krea 2/Anima/MOSS-Image] \| Lumen · Semi-real Anime + Cinematic Backlighting | `Lumen_MOSS_Heal_5000.safetensors` | 553.6 MB | MOSS Image | [C站模型页](https://civitai.com/models/3089099?modelVersionId=3533482) · [原始直链](https://civitai.com/api/download/models/3533482) |
| Moss/Anima-style/光影-梦幻柔光（nai5其五） | `mosStyleE6A2A6E5B9BBE69F94E58589.d3a56ac02d9fd35720552cb287e52d2d.safetensors` | 138.4 MB | MOSS Image | [C站模型页](https://civitai.com/models/3006622?modelVersionId=3509469) · [原始直链](https://civitai.com/api/download/models/3509469) |
| Photo × 2D Anime Collage Style | `Photo_x_2D_Anime_Collage_MOSS_Heal_LoKr_BF16.safetensors` | 18.7 MB | MOSS Image | [C站模型页](https://civitai.com/models/3098892?modelVersionId=3539570) · [原始直链](https://civitai.com/api/download/models/3539570) |

### `loras/moss/功能性`（4）

| 名称 | 文件名 | 大小 | 底模 | 原始下载／仓库链接 |
|---|---|---:|---|---|
| Moss Quality Enhance Textslider | `moss_anima_pure_text_slider_rank16.safetensors` | 71.0 MB | MOSS Image | [C站模型页](https://civitai.com/models/3008688?modelVersionId=3414043) · [原始直链](https://civitai.com/api/download/models/3414043) |
| moss_anypaint_rank32 | `moss_anypaint_rank32.safetensors` | 141.8 MB | Unknown | [HuggingFace 仓库](https://huggingface.co/yijunwang2/moss-anypaint) · [原始直链](https://huggingface.co/yijunwang2/moss-anypaint/resolve/main/moss_anypaint_rank32.safetensors) |
| Moss detail tweaker | `moss_context_detaile_tweaker_20261018_rank2.safetensors` | 8.9 MB | MOSS Image | [C站模型页](https://civitai.com/models/3007815?modelVersionId=3412961) · [原始直链](https://civitai.com/api/download/models/3412961) |
| MOSS-Image Edit LoRA — Image Editing for the MOSS-Image Family | `moss_edit_chinoll.safetensors` | 283.6 MB | MOSS Image | [HuggingFace 仓库](https://huggingface.co/chinoll/Moss-Image-Edit) · [原始直链](https://huggingface.co/chinoll/Moss-Image-Edit/resolve/3be9c40037e1b89b17aa85ff6f8ee805872aa558/adapter_model.safetensors) |

### `loras/moss/特殊概念`（5）

| 名称 | 文件名 | 大小 | 底模 | 原始下载／仓库链接 |
|---|---|---:|---|---|
| 114514 | `114514.safetensors` | 141.9 MB | Unknown | — |
| Class37_black_ph_moss | `class37BlackPhMoss_v1.safetensors` | 138.5 MB | MOSS Image | [C站模型页](https://civitai.com/models/3072583?modelVersionId=3500390) · [原始直链](https://civitai.com/api/download/models/3500390) |
| [MOSS] detailed anime stockings / 更细节的二次元丝袜（纹理、油光、哑光） | `detailed_stockings_000003640.safetensors` | 207.6 MB | MOSS Image | [C站模型页](https://civitai.com/models/3070495?modelVersionId=3497302) · [原始直链](https://civitai.com/api/download/models/3497302) |
| MOSS-Image — Opaque Tights & Pantyhose不透明连裤袜 | `MOSS-pantyhose-V1-000032.safetensors` | 141.9 MB | MOSS Image | [C站模型页](https://civitai.com/models/3015143?modelVersionId=3422487) · [原始直链](https://civitai.com/api/download/models/3422487) |
| Moss/Anima-质感-冷白渐透丝袜/冷白肉色大腿质感 | `Moss-质感-冷白渐透大腿丝袜_000003000.safetensors` | 138.4 MB | MOSS Image | [C站模型页](https://civitai.com/models/2849447?modelVersionId=3466557) · [原始直链](https://civitai.com/api/download/models/3466557) |

### `loras/moss/画师风格`（7）

| 名称 | 文件名 | 大小 | 底模 | 原始下载／仓库链接 |
|---|---|---:|---|---|
| [Oden Ohgan (TuriSasu)] The Delinquent Who Bullied Me in School Became My Subordinate Doujin Style Moss | `[Oden Ohgan (TuriSasu)] The Delinquent Who Bullied Me in School Became My Subordinate Doujin Style Moss.safetensors` | 71.0 MB | MOSS Image | [C站模型页](https://civitai.com/models/3070986?modelVersionId=3498035) · [原始直链](https://civitai.com/api/download/models/3498035) |
| 【MOSS-Image】和武はざの（Kazutake Hazano）画风 LoRA · hazano_moss | `hazano_moss_r32-000050.safetensors` | 141.9 MB | MOSS Image | [C站模型页](https://civitai.com/models/3082800?modelVersionId=3521290) · [原始直链](https://civitai.com/api/download/models/3521290) |
| kieed 画风/Style moss | `kieed_moss_friend-000020.safetensors` | 141.9 MB | MOSS Image | [C站模型页](https://civitai.com/models/3013221?modelVersionId=3420047) · [原始直链](https://civitai.com/api/download/models/3420047) |
| モ誰 modare style 【MOSS&anima&il】 | `modare_moss_style_heal_lora_rd64_15MP-step_00004800.safetensors` | 198.0 MB | MOSS Image | [C站模型页](https://civitai.com/models/2753475?modelVersionId=3481023) · [原始直链](https://civitai.com/api/download/models/3481023) |
| Moss/Anima-油画湿润厚涂二次元（nai5其三） | `Moss-nai5-其三.safetensors` | 138.4 MB | MOSS Image | [C站模型页](https://civitai.com/models/3001542?modelVersionId=3437536) · [原始直链](https://civitai.com/api/download/models/3437536) |
| Moss/Anima-style-微写实动漫/整体细节优化 | `mossE794BBE9A38EE58D8AE58699E5.e9d8bf92be4e874109dcbb4af8574fd2.safetensors` | 138.4 MB | MOSS Image | [C站模型页](https://civitai.com/models/2862334?modelVersionId=3531305) · [原始直链](https://civitai.com/api/download/models/3531305) |
| [Moss/Krea2]LzzyHale style | `MossKrea2Lzzyhale_mossBaseV2Preview.safetensors` | 138.5 MB | MOSS Image | [C站模型页](https://civitai.com/models/3045511?modelVersionId=3522972) · [原始直链](https://civitai.com/api/download/models/3522972) |

### `loras/qwen`（1）

| 名称 | 文件名 | 大小 | 底模 | 原始下载／仓库链接 |
|---|---|---:|---|---|
| Qwen Image Edit Lightning | `Qwen-Image-Edit-2511-Lightning-4steps-V1.0-bf16.safetensors` | 810.2 MB | Qwen | [C站模型页](https://civitai.com/models/2047657?modelVersionId=2552889) · [原始直链](https://civitai.com/api/download/models/2552889) |

### `loras/qwen/VNCCS`（1）

| 名称 | 文件名 | 大小 | 底模 | 原始下载／仓库链接 |
|---|---|---:|---|---|
| VNCCS_QIE2511_PoseStudio_ART_V5.9.5 | `VNCCS_QIE2511_PoseStudio_ART_V5.9.5.safetensors` | 1.10 GB | Unknown | — |

---

## 二、主模型与功能组件清单（共 103 个，含原始链接 72 个）

### 扩散主模型（Diffusion Models / UNET） — `models/diffusion_models`（14）

| 名称 | 相对路径 | 大小 | 原始下载／仓库链接 |
|---|---|---:|---|
| H3 Eros Max | `10Eros_Max_h3_TURBO-hybrid_beta5_w4a8_14gb_optimized.safetensors` | 13.04 GB | [C站模型页](https://civitai.com/models/2851079?modelVersionId=3294059) · [原始直链](https://civitai.com/api/download/models/3294059) |
| Anima | `anima-turbo-v1.2.safetensors` | 3.90 GB | [C站模型页](https://civitai.com/models/2458426?modelVersionId=3497765) · [原始直链](https://civitai.com/api/download/models/3497765) |
| Anima | `anima_baseV10.safetensors` | 3.89 GB | [C站模型页](https://civitai.com/models/2458426?modelVersionId=2945208) · [原始直链](https://civitai.com/api/download/models/2945208) |
| RIN Flanime Anima | `FlanimeAnima_v20.safetensors` | 3.89 GB | [C站模型页](https://civitai.com/models/2713283?modelVersionId=3479683) · [原始直链](https://civitai.com/api/download/models/3479683) |
| Hassaku MOSS | `hassakuMoss3_int8_convrot.safetensors` | 5.04 GB | [C站模型页](https://civitai.com/models/3042737?modelVersionId=3519053) · [原始直链](https://civitai.com/api/download/models/3519053) |
| Krea 2 Anime Key Visual | `Krea2_Anime_Key_Visual_turbo_int8_convrot.safetensors` | 12.57 GB | [C站模型页](https://civitai.com/models/3068957?modelVersionId=3495059) · [原始直链](https://civitai.com/api/download/models/3495059) |
| Krea 2 Anime-tuned | `krea2_anime_tuned_raw_fp8_scaled.safetensors` | 12.24 GB | — |
| Krea 2 Anime-tuned | `krea2_anime_tuned_turbo_fp8_scaled.safetensors` | 12.24 GB | [C站模型页](https://civitai.com/models/3042006?modelVersionId=3457780) · [原始直链](https://civitai.com/api/download/models/3457780) |
| MOSS Image | `mossImage_base_pruned_int8.safetensors` | 5.04 GB | [C站模型页](https://civitai.com/models/3005406?modelVersionId=3409868) · [原始直链](https://civitai.com/api/download/models/3409868) |
| MOSS-T.A.R.D v1.0 (5,002 Artists) | `MossTard_v1_int8_convrot.safetensors` | 5.19 GB | [C站模型页](https://civitai.com/models/3083491?modelVersionId=3516855) · [原始直链](https://civitai.com/api/download/models/3516855) |
| One obsession_MOSS | `OneObsession_BASE_v2-INT8.safetensors` | 5.04 GB | [C站模型页](https://civitai.com/models/3039453?modelVersionId=3515058) · [原始直链](https://civitai.com/api/download/models/3515058) |
| seedvr2_7b_sharp_int8_convrot | `seedvr2_7b_sharp_int8_convrot.safetensors` | 7.76 GB | — |
| SilvermoonMix-Anima-Evolved [2.9B/2B] | `silvermoonmixAnimaEvolved_v2329B_bf16.safetensors` | 5.44 GB | [C站模型页](https://civitai.com/models/2639339?modelVersionId=3335123) · [原始直链](https://civitai.com/api/download/models/3335123) |
| SilvermoonMix-Anima-Evolved [2.9B/2B] | `silvermoonmixAnimaEvolved_v2329BTurbo.safetensors` | 5.44 GB | [C站模型页](https://civitai.com/models/2639339?modelVersionId=3335132) · [原始直链](https://civitai.com/api/download/models/3335132) |

### 整合底模（Checkpoints） — `models/checkpoints`（2）

| 名称 | 相对路径 | 大小 | 原始下载／仓库链接 |
|---|---|---:|---|
| sam3.1_multiplex_fp16 | `sam3.1_multiplex_fp16.safetensors` | 1.63 GB | [HuggingFace 仓库](https://huggingface.co/Comfy-Org/sam3.1) · [原始直链](https://huggingface.co/Comfy-Org/sam3.1/resolve/7bb8374780a725b4353ed31f3a9395c9742b5621/checkpoints/sam3.1_multiplex_fp16.safetensors) |
| sdpose_wholebody_fp16 | `sdpose_wholebody_fp16.safetensors` | 1.79 GB | — |

### 文本编码器（Text Encoders） — `models/text_encoders`（5）

| 名称 | 相对路径 | 大小 | 原始下载／仓库链接 |
|---|---|---:|---|
| mossImage_base_txt_int8 | `mossImage_base_txt_int8.safetensors` | 9.08 GB | — |
| qwen3.5_9b_w4a8_gptq | `qwen3.5_9b_w4a8_gptq.safetensors` | 6.84 GB | [HuggingFace 仓库](https://huggingface.co/Comfy-Org/MOSS-Image) · [原始直链](https://huggingface.co/Comfy-Org/MOSS-Image/resolve/ee64003102c8470ee32501cf883419235db81884/text_encoders/qwen3.5_9b_w4a8_gptq.safetensors) |
| qwen3vl_32b_minimax_h3_nvfp4_awq | `qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors` | 14.61 GB | [HuggingFace 仓库](https://huggingface.co/Comfy-Org/MiniMax-H3) · [原始直链](https://huggingface.co/Comfy-Org/MiniMax-H3/resolve/912b6e38b2092ec4d2e86d24183e0d59ea059d48/text_encoders/qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors) |
| qwen3vl_4b_int8_convrot | `qwen3vl_4b_int8_convrot.safetensors` | 4.88 GB | [HuggingFace 仓库](https://huggingface.co/Comfy-Org/Krea-2) · [原始直链](https://huggingface.co/Comfy-Org/Krea-2/resolve/588feaf955b08b9ac4723eeb751752ab045dba71/text_encoders/qwen3vl_4b_int8_convrot.safetensors) |
| qwen_3_06b_base | `qwen_3_06b_base.safetensors` | 1.11 GB | [HuggingFace 仓库](https://huggingface.co/circlestone-labs/Anima) · [原始直链](https://huggingface.co/circlestone-labs/Anima/resolve/f973fc41ec7545364ac9776c2440285f43ff2a30/split_files/text_encoders/qwen_3_06b_base.safetensors) |

### VAE 解码器（VAE） — `models/vae`（5）

| 名称 | 相对路径 | 大小 | 原始下载／仓库链接 |
|---|---|---:|---|
| flux2-vae | `flux2-vae.safetensors` | 320.6 MB | [HuggingFace 仓库](https://huggingface.co/Comfy-Org/MOSS-Image) · [原始直链](https://huggingface.co/Comfy-Org/MOSS-Image/resolve/ee64003102c8470ee32501cf883419235db81884/vae/flux2-vae.safetensors) |
| minimax_h3_audio_vae_fp32 | `minimax_h3_audio_vae_fp32.safetensors` | 577.2 MB | [HuggingFace 仓库](https://huggingface.co/Comfy-Org/MiniMax-H3) · [原始直链](https://huggingface.co/Comfy-Org/MiniMax-H3/resolve/912b6e38b2092ec4d2e86d24183e0d59ea059d48/vae/minimax_h3_audio_vae_fp32.safetensors) |
| minimax_h3_video_vae_int8_convrot | `minimax_h3_video_vae_int8_convrot.safetensors` | 2.62 GB | [HuggingFace 仓库](https://huggingface.co/Comfy-Org/MiniMax-H3) · [原始直链](https://huggingface.co/Comfy-Org/MiniMax-H3/resolve/912b6e38b2092ec4d2e86d24183e0d59ea059d48/vae/minimax_h3_video_vae_int8_convrot.safetensors) |
| qwen_image_vae | `qwen_image_vae.safetensors` | 242.0 MB | [HuggingFace 仓库](https://huggingface.co/circlestone-labs/Anima) · [原始直链](https://huggingface.co/circlestone-labs/Anima/resolve/f973fc41ec7545364ac9776c2440285f43ff2a30/split_files/vae/qwen_image_vae.safetensors) |
| seedvr2_ema_vae_fp16 | `seedvr2_ema_vae_fp16.safetensors` | 478.1 MB | — |

### 控制网（ControlNet） — `models/controlnet`（16）

| 名称 | 相对路径 | 大小 | 原始下载／仓库链接 |
|---|---|---:|---|
| animaTileRepair_v20 | `animaTileRepair_v20.safetensors` | 89.7 MB | — |
| chenkinUnicontrolXL_v10 | `chenkinUnicontrolXL_v10.safetensors` | 2.34 GB | — |
| controlnetxlCNXL_xinsirCnUnionPromax | `controlnetxlCNXL_xinsirCnUnionPromax.safetensors` | 2.34 GB | — |
| illustriousXLCanny_v10 | `illustriousXLCanny_v10.safetensors` | 4.66 GB | — |
| noobaiXLControlnet_epsTile | `noobaiXLControlnet_epsTile.safetensors` | 4.66 GB | — |
| xinsirOntrolnetTile_v10 | `xinsirOntrolnetTile_v10.safetensors` | 2.33 GB | — |
| anima-lllite-any-test-like-1-step1000 | `Anima-LLLite/anima-lllite-any-test-like-1-step1000.safetensors` | 15.6 MB | [HuggingFace 仓库](https://huggingface.co/Comfy-Org/Anima-LLLite) · [原始直链](https://huggingface.co/Comfy-Org/Anima-LLLite/resolve/main/model_patches/anima-lllite-any-test-like-1-step1000.safetensors) |
| anima-lllite-any-test-like-1-step2000 | `Anima-LLLite/anima-lllite-any-test-like-1-step2000.safetensors` | 15.6 MB | [HuggingFace 仓库](https://huggingface.co/Comfy-Org/Anima-LLLite) · [原始直链](https://huggingface.co/Comfy-Org/Anima-LLLite/resolve/main/model_patches/anima-lllite-any-test-like-1-step2000.safetensors) |
| anima-lllite-any-test-like-v2-beta-epoch-03 | `Anima-LLLite/anima-lllite-any-test-like-v2-beta-epoch-03.safetensors` | 15.6 MB | [HuggingFace 仓库](https://huggingface.co/Comfy-Org/Anima-LLLite) · [原始直链](https://huggingface.co/Comfy-Org/Anima-LLLite/resolve/main/model_patches/anima-lllite-any-test-like-v2-beta-epoch-03.safetensors) |
| anima-lllite-any-test-like-v2 | `Anima-LLLite/anima-lllite-any-test-like-v2.safetensors` | 15.6 MB | [HuggingFace 仓库](https://huggingface.co/Comfy-Org/Anima-LLLite) · [原始直链](https://huggingface.co/Comfy-Org/Anima-LLLite/resolve/57973aa5c824df58d9f8217b031f96a148f9b349/model_patches/anima-lllite-any-test-like-v2.safetensors) |
| anima-lllite-depth-1 | `Anima-LLLite/anima-lllite-depth-1.safetensors` | 7.5 MB | [HuggingFace 仓库](https://huggingface.co/Comfy-Org/Anima-LLLite) · [原始直链](https://huggingface.co/Comfy-Org/Anima-LLLite/resolve/57973aa5c824df58d9f8217b031f96a148f9b349/model_patches/anima-lllite-depth-1.safetensors) |
| anima-lllite-inpainting-v1 | `Anima-LLLite/anima-lllite-inpainting-v1.safetensors` | 62.7 MB | [HuggingFace 仓库](https://huggingface.co/Comfy-Org/Anima-LLLite) · [原始直链](https://huggingface.co/Comfy-Org/Anima-LLLite/resolve/main/model_patches/anima-lllite-inpainting-v1.safetensors) |
| anima-lllite-inpainting-v2 | `Anima-LLLite/anima-lllite-inpainting-v2.safetensors` | 62.7 MB | [HuggingFace 仓库](https://huggingface.co/Comfy-Org/Anima-LLLite) · [原始直链](https://huggingface.co/Comfy-Org/Anima-LLLite/resolve/57973aa5c824df58d9f8217b031f96a148f9b349/model_patches/anima-lllite-inpainting-v2.safetensors) |
| anima-lllite-lineart-1 | `Anima-LLLite/anima-lllite-lineart-1.safetensors` | 7.4 MB | [HuggingFace 仓库](https://huggingface.co/Comfy-Org/Anima-LLLite) · [原始直链](https://huggingface.co/Comfy-Org/Anima-LLLite/resolve/57973aa5c824df58d9f8217b031f96a148f9b349/model_patches/anima-lllite-lineart-1.safetensors) |
| anima-lllite-pose-1 | `Anima-LLLite/anima-lllite-pose-1.safetensors` | 22.2 MB | [HuggingFace 仓库](https://huggingface.co/Comfy-Org/Anima-LLLite) · [原始直链](https://huggingface.co/Comfy-Org/Anima-LLLite/resolve/main/model_patches/anima-lllite-pose-1.safetensors) |
| anima-lllite-scribble-1 | `Anima-LLLite/anima-lllite-scribble-1.safetensors` | 7.5 MB | [HuggingFace 仓库](https://huggingface.co/Comfy-Org/Anima-LLLite) · [原始直链](https://huggingface.co/Comfy-Org/Anima-LLLite/resolve/57973aa5c824df58d9f8217b031f96a148f9b349/model_patches/anima-lllite-scribble-1.safetensors) |

### 模型补丁（Model Patches） — `models/model_patches`（11）

| 名称 | 相对路径 | 大小 | 原始下载／仓库链接 |
|---|---|---:|---|
| anima-lllite-any-test-like-1-step1000 | `anima-lllite-any-test-like-1-step1000.safetensors` | 15.6 MB | [HuggingFace 仓库](https://huggingface.co/Comfy-Org/Anima-LLLite) · [原始直链](https://huggingface.co/Comfy-Org/Anima-LLLite/resolve/main/model_patches/anima-lllite-any-test-like-1-step1000.safetensors) |
| anima-lllite-any-test-like-1-step2000 | `anima-lllite-any-test-like-1-step2000.safetensors` | 15.6 MB | [HuggingFace 仓库](https://huggingface.co/Comfy-Org/Anima-LLLite) · [原始直链](https://huggingface.co/Comfy-Org/Anima-LLLite/resolve/main/model_patches/anima-lllite-any-test-like-1-step2000.safetensors) |
| anima-lllite-any-test-like-v2-beta-epoch-03 | `anima-lllite-any-test-like-v2-beta-epoch-03.safetensors` | 15.6 MB | [HuggingFace 仓库](https://huggingface.co/Comfy-Org/Anima-LLLite) · [原始直链](https://huggingface.co/Comfy-Org/Anima-LLLite/resolve/main/model_patches/anima-lllite-any-test-like-v2-beta-epoch-03.safetensors) |
| anima-lllite-any-test-like-v2 | `anima-lllite-any-test-like-v2.safetensors` | 15.6 MB | [HuggingFace 仓库](https://huggingface.co/Comfy-Org/Anima-LLLite) · [原始直链](https://huggingface.co/Comfy-Org/Anima-LLLite/resolve/57973aa5c824df58d9f8217b031f96a148f9b349/model_patches/anima-lllite-any-test-like-v2.safetensors) |
| anima-lllite-depth-1 | `anima-lllite-depth-1.safetensors` | 7.5 MB | [HuggingFace 仓库](https://huggingface.co/Comfy-Org/Anima-LLLite) · [原始直链](https://huggingface.co/Comfy-Org/Anima-LLLite/resolve/57973aa5c824df58d9f8217b031f96a148f9b349/model_patches/anima-lllite-depth-1.safetensors) |
| anima-lllite-inpainting-v1 | `anima-lllite-inpainting-v1.safetensors` | 62.7 MB | [HuggingFace 仓库](https://huggingface.co/Comfy-Org/Anima-LLLite) · [原始直链](https://huggingface.co/Comfy-Org/Anima-LLLite/resolve/main/model_patches/anima-lllite-inpainting-v1.safetensors) |
| anima-lllite-inpainting-v2 | `anima-lllite-inpainting-v2.safetensors` | 62.7 MB | [HuggingFace 仓库](https://huggingface.co/Comfy-Org/Anima-LLLite) · [原始直链](https://huggingface.co/Comfy-Org/Anima-LLLite/resolve/57973aa5c824df58d9f8217b031f96a148f9b349/model_patches/anima-lllite-inpainting-v2.safetensors) |
| anima-lllite-lineart-1 | `anima-lllite-lineart-1.safetensors` | 7.4 MB | [HuggingFace 仓库](https://huggingface.co/Comfy-Org/Anima-LLLite) · [原始直链](https://huggingface.co/Comfy-Org/Anima-LLLite/resolve/57973aa5c824df58d9f8217b031f96a148f9b349/model_patches/anima-lllite-lineart-1.safetensors) |
| anima-lllite-pose-1 | `anima-lllite-pose-1.safetensors` | 22.2 MB | [HuggingFace 仓库](https://huggingface.co/Comfy-Org/Anima-LLLite) · [原始直链](https://huggingface.co/Comfy-Org/Anima-LLLite/resolve/main/model_patches/anima-lllite-pose-1.safetensors) |
| anima-lllite-scribble-1 | `anima-lllite-scribble-1.safetensors` | 7.5 MB | [HuggingFace 仓库](https://huggingface.co/Comfy-Org/Anima-LLLite) · [原始直链](https://huggingface.co/Comfy-Org/Anima-LLLite/resolve/57973aa5c824df58d9f8217b031f96a148f9b349/model_patches/anima-lllite-scribble-1.safetensors) |
| minimax_h3_fun_controlnet_union_pruned_int8_convrot | `minimax_h3_fun_controlnet_union_pruned_int8_convrot.safetensors` | 2.14 GB | [HuggingFace 仓库](https://huggingface.co/Comfy-Org/MiniMax-H3) · [原始直链](https://huggingface.co/Comfy-Org/MiniMax-H3/resolve/912b6e38b2092ec4d2e86d24183e0d59ea059d48/model_patches/minimax_h3_fun_controlnet_union_pruned_int8_convrot.safetensors) |

### 放大模型（Upscale Models） — `models/upscale_models`（5）

| 名称 | 相对路径 | 大小 | 原始下载／仓库链接 |
|---|---|---:|---|
| 4x-AnimeSharp | `4x-AnimeSharp.safetensors` | 31.9 MB | [HuggingFace 仓库](https://huggingface.co/Kim2091/AnimeSharp) · [原始直链](https://huggingface.co/Kim2091/AnimeSharp/resolve/7696d95ced82b0c1f2a41f6ac73336133f0a90e1/4x-AnimeSharp.safetensors) |
| 4x_foolhardy_Remacri | `4x_foolhardy_Remacri.pth` | 63.9 MB | [HuggingFace 仓库](https://huggingface.co/FacehugmanIII/4x_foolhardy_Remacri) · [原始直链](https://huggingface.co/FacehugmanIII/4x_foolhardy_Remacri/resolve/main/4x_foolhardy_Remacri.pth) |
| 4xUltrasharp_4xUltrasharpV10 | `4xUltrasharp_4xUltrasharpV10.pt` | 63.9 MB | — |
| RealESRGAN_x4plus_anime_6B | `RealESRGAN_x4plus_anime_6B.pth` | 17.1 MB | [GitHub 仓库](https://github.com/xinntao/Real-ESRGAN) · [原始直链](https://github.com/xinntao/Real-ESRGAN/releases/download/v0.2.2.4/RealESRGAN_x4plus_anime_6B.pth) |
| remacri_original | `remacri_original.safetensors` | 63.8 MB | — |

### 检测框模型（Ultralytics / YOLO） — `models/ultralytics`（18）

| 名称 | 相对路径 | 大小 | 原始下载／仓库链接 |
|---|---|---:|---|
| 99coins_anime_girl_face_box | `bbox/99coins_anime_girl_face_box.pt` | 21.5 MB | — |
| 99coins_anime_girl_face_m_seg | `bbox/99coins_anime_girl_face_m_seg.pt` | 52.3 MB | — |
| adetailerFootYolov8x_v20 | `bbox/adetailerFootYolov8x_v20.pt` | 130.4 MB | — |
| Anzhc20seg20v2%20y8n | `bbox/Anzhc20seg20v2%20y8n.pt` | 6.6 MB | — |
| Eyeful_v2-Paired | `bbox/Eyeful_v2-Paired.pt` | 21.5 MB | — |
| Eyes | `bbox/Eyes.pt` | 21.5 MB | — |
| face_yolov8m | `bbox/face_yolov8m.pt` | 49.6 MB | [HuggingFace 仓库](https://huggingface.co/Bingsu/adetailer) · [原始直链](https://huggingface.co/Bingsu/adetailer/resolve/main/face_yolov8m.pt) |
| face_yolov9c | `bbox/face_yolov9c.pt` | 49.3 MB | — |
| full_eyes_detect_v1 | `bbox/full_eyes_detect_v1.pt` | 21.5 MB | — |
| hand_yolov8s | `bbox/hand_yolov8s.pt` | 21.5 MB | [HuggingFace 仓库](https://huggingface.co/Bingsu/adetailer) · [原始直链](https://huggingface.co/Bingsu/adetailer/resolve/main/hand_yolov8s.pt) |
| hand_yolov9c | `bbox/hand_yolov9c.pt` | 49.2 MB | — |
| nipples_yolov8s-seg | `bbox/nipples_yolov8s-seg.pt` | 22.7 MB | — |
| ntd11_anime_nsfw_segm_v5-variant1 | `bbox/ntd11_anime_nsfw_segm_v5-variant1.pt` | 19.6 MB | — |
| PitHandDetailer-v1b-seg | `bbox/PitHandDetailer-v1b-seg.pt` | 22.7 MB | — |
| PitHandDetailer-v2-Test-v9c | `bbox/PitHandDetailer-v2-Test-v9c.pt` | 53.6 MB | — |
| sam3.1_multiplex_fp16 | `bbox/sam3.1_multiplex_fp16.safetensors` | 1.63 GB | [HuggingFace 仓库](https://huggingface.co/Comfy-Org/sam3.1) · [原始直链](https://huggingface.co/Comfy-Org/sam3.1/resolve/7bb8374780a725b4353ed31f3a9395c9742b5621/checkpoints/sam3.1_multiplex_fp16.safetensors) |
| yoloV11mEyesbbox_v20 | `bbox/yoloV11mEyesbbox_v20.pt` | 38.7 MB | — |
| person_yolov8m-seg | `segm/person_yolov8m-seg.pt` | 52.3 MB | [HuggingFace 仓库](https://huggingface.co/Bingsu/adetailer) · [原始直链](https://huggingface.co/Bingsu/adetailer/resolve/main/person_yolov8m-seg.pt) |

### 分割模型（SAM） — `models/sams`（3）

| 名称 | 相对路径 | 大小 | 原始下载／仓库链接 |
|---|---|---:|---|
| sam_hq_vit_h | `sam_hq_vit_h.pth` | 2.39 GB | [HuggingFace 仓库](https://huggingface.co/lkeab/hq-sam) · [原始直链](https://huggingface.co/lkeab/hq-sam/resolve/main/sam_hq_vit_h.pth) |
| sam_vit_b_01ec64 | `sam_vit_b_01ec64.pth` | 357.7 MB | [官方直链](https://dl.fbaipublicfiles.com/segment_anything/sam_vit_b_01ec64.pth) |
| sam_vit_h_4b8939 | `sam_vit_h_4b8939.pth` | 2.39 GB | [官方直链](https://dl.fbaipublicfiles.com/segment_anything/sam_vit_h_4b8939.pth) |

### 本地大语言／视觉模型（LLM / GGUF） — `models/LLM`（5）

| 名称 | 相对路径 | 大小 | 原始下载／仓库链接 |
|---|---|---:|---|
| mmproj-Qwen3VL-4B-Instruct-F16 | `mmproj-Qwen3VL-4B-Instruct-F16.gguf` | 797.4 MB | [HuggingFace 仓库](https://huggingface.co/Qwen/Qwen3-VL-4B-Instruct-GGUF) · [原始直链](https://huggingface.co/Qwen/Qwen3-VL-4B-Instruct-GGUF/resolve/main/mmproj-Qwen3VL-4B-Instruct-F16.gguf) |
| Qwen3-Embedding-0.6B-Q8_0 | `Qwen3-Embedding-0.6B-Q8_0.gguf` | 609.5 MB | [HuggingFace 仓库](https://huggingface.co/Qwen/Qwen3-Embedding-0.6B-GGUF) · [原始直链](https://huggingface.co/Qwen/Qwen3-Embedding-0.6B-GGUF/resolve/370f27d7550e0def9b39c1f16d3fbaa13aa67728/Qwen3-Embedding-0.6B-Q8_0.gguf) |
| Qwen3.5-9B-Defiant-Fable-mmproj-F16 | `Qwen3.5-9B-Defiant-Fable-mmproj-F16.gguf` | 875.6 MB | [HuggingFace 仓库](https://huggingface.co/DavidAU/Qwen3.5-9B-The-Defiant-Fable-Uncensored-Heretic-NEO-IMATRIX-MAX-MTP-GGUF) · [原始直链](https://huggingface.co/DavidAU/Qwen3.5-9B-The-Defiant-Fable-Uncensored-Heretic-NEO-IMATRIX-MAX-MTP-GGUF/resolve/d5f3139249b7ee2535c20ab81125c9a6ab0c4915/mmproj-F16.gguf) |
| Qwen3.5-9B-The-Defiant-Fable-Uncnr-Heretic-NEO-MAX-IQ3_M | `Qwen3.5-9B-The-Defiant-Fable-Uncnr-Heretic-NEO-MAX-IQ3_M.gguf` | 5.23 GB | [HuggingFace 仓库](https://huggingface.co/DavidAU/Qwen3.5-9B-The-Defiant-Fable-Uncensored-Heretic-NEO-IMATRIX-MAX-MTP-GGUF) · [原始直链](https://huggingface.co/DavidAU/Qwen3.5-9B-The-Defiant-Fable-Uncensored-Heretic-NEO-IMATRIX-MAX-MTP-GGUF/resolve/d5f3139249b7ee2535c20ab81125c9a6ab0c4915/Qwen3.5-9B-The-Defiant-Fable-Uncnr-Heretic-NEO-MAX-IQ3_M.gguf) |
| Qwen3VL-4B-Instruct-Q8_0 | `Qwen3VL-4B-Instruct-Q8_0.gguf` | 3.99 GB | [HuggingFace 仓库](https://huggingface.co/Qwen/Qwen3-VL-4B-Instruct-GGUF) · [原始直链](https://huggingface.co/Qwen/Qwen3-VL-4B-Instruct-GGUF/resolve/main/Qwen3VL-4B-Instruct-Q8_0.gguf) |

### 反推打标模型（WD Taggers） — `models/wd_taggers`（2）

| 名称 | 相对路径 | 大小 | 原始下载／仓库链接 |
|---|---|---:|---|
| model | `pixai-tagger-v0.9-timm/model.safetensors` | 1.18 GB | [HuggingFace 仓库](https://huggingface.co/Bedovyy/pixai-tagger-v0.9-timm) · [原始直链](https://huggingface.co/Bedovyy/pixai-tagger-v0.9-timm/resolve/main/model.safetensors) |
| model | `wd-eva02-large-tagger-v3/model.safetensors` | 1.17 GB | [HuggingFace 仓库](https://huggingface.co/SmilingWolf/wd-eva02-large-tagger-v3) · [原始直链](https://huggingface.co/SmilingWolf/wd-eva02-large-tagger-v3/resolve/main/model.safetensors) |

### 去背模型（Background Removal） — `models/background_removal`（1）

| 名称 | 相对路径 | 大小 | 原始下载／仓库链接 |
|---|---|---:|---|
| birefnet | `birefnet.safetensors` | 423.9 MB | [HuggingFace 仓库](https://huggingface.co/Comfy-Org/BiRefNet) · [原始直链](https://huggingface.co/Comfy-Org/BiRefNet/resolve/25511f8787e51912e1480706b4e47b8f467fbf72/background_removal/birefnet.safetensors) |

### 去背模型（RMBG） — `models/RMBG`（1）

| 名称 | 相对路径 | 大小 | 原始下载／仓库链接 |
|---|---|---:|---|
| model | `RMBG-2.0/model.safetensors` | 843.9 MB | [HuggingFace 仓库](https://huggingface.co/briaai/RMBG-2.0) · [原始直链](https://huggingface.co/briaai/RMBG-2.0/resolve/main/model.safetensors) |

### 去背模型（BiRefNet） — `models/birefnet`（1）

| 名称 | 相对路径 | 大小 | 原始下载／仓库链接 |
|---|---|---:|---|
| model | `BiRefNet_lite/model.safetensors` | 169.4 MB | [HuggingFace 仓库](https://huggingface.co/ZhengPeng7/BiRefNet_lite) · [原始直链](https://huggingface.co/ZhengPeng7/BiRefNet_lite/resolve/main/model.safetensors) |

### SeedVR2 放大模型 — `models/SEEDVR2`（2）

| 名称 | 相对路径 | 大小 | 原始下载／仓库链接 |
|---|---|---:|---|
| ema_vae_fp16 | `ema_vae_fp16.safetensors` | 478.1 MB | — |
| seedvr2_ema_3b-Q4_K_M | `seedvr2_ema_3b-Q4_K_M.gguf` | 1.86 GB | [HuggingFace 仓库](https://huggingface.co/cmeka/SeedVR2-GGUF) · [原始直链](https://huggingface.co/cmeka/SeedVR2-GGUF/resolve/main/seedvr2_ema_3b-Q4_K_M.gguf) |

### GroundingDINO 检测模型 — `models/grounding-dino`（2）

| 名称 | 相对路径 | 大小 | 原始下载／仓库链接 |
|---|---|---:|---|
| groundingdino_swinb_cogcoor | `groundingdino_swinb_cogcoor.pth` | 894.6 MB | [HuggingFace 仓库](https://huggingface.co/ShilongLiu/GroundingDINO) · [原始直链](https://huggingface.co/ShilongLiu/GroundingDINO/resolve/main/groundingdino_swinb_cogcoor.pth) |
| groundingdino_swint_ogc | `groundingdino_swint_ogc.pth` | 661.8 MB | [HuggingFace 仓库](https://huggingface.co/ShilongLiu/GroundingDINO) · [原始直链](https://huggingface.co/ShilongLiu/GroundingDINO/resolve/main/groundingdino_swint_ogc.pth) |

### Forbidden Vision 视觉模型 — `models/forbidden_vision`（4）

| 名称 | 相对路径 | 大小 | 原始下载／仓库链接 |
|---|---|---:|---|
| ForbiddenVision_face_detect_v1 | `ForbiddenVision_face_detect_v1.onnx` | 18.1 MB | [HuggingFace 仓库](https://huggingface.co/luxdelux7/ForbiddenVision_Models) · [原始直链](https://huggingface.co/luxdelux7/ForbiddenVision_Models/resolve/main/ForbiddenVision_face_detect_v1.onnx) |
| ForbiddenVision_face_detect_v1 | `ForbiddenVision_face_detect_v1.pt` | 18.3 MB | [HuggingFace 仓库](https://huggingface.co/luxdelux7/ForbiddenVision_Models) · [原始直链](https://huggingface.co/luxdelux7/ForbiddenVision_Models/resolve/main/ForbiddenVision_face_detect_v1.pt) |
| ForbiddenVision_face_segment_v1 | `ForbiddenVision_face_segment_v1.safetensors` | 43.6 MB | [HuggingFace 仓库](https://huggingface.co/luxdelux7/ForbiddenVision_Models) · [原始直链](https://huggingface.co/luxdelux7/ForbiddenVision_Models/resolve/main/ForbiddenVision_face_segment_v1.safetensors) |
| ForbiddenVision_neural_corrector_v1 | `ForbiddenVision_neural_corrector_v1.safetensors` | 10.9 MB | [HuggingFace 仓库](https://huggingface.co/luxdelux7/ForbiddenVision_Models) · [原始直链](https://huggingface.co/luxdelux7/ForbiddenVision_Models/resolve/main/ForbiddenVision_neural_corrector_v1.safetensors) |

### 几何／深度估计模型（Geometry Estimation） — `models/geometry_estimation`（2）

| 名称 | 相对路径 | 大小 | 原始下载／仓库链接 |
|---|---|---:|---|
| depth_anything_3_mono_large | `depth_anything_3_mono_large.safetensors` | 1.24 GB | [HuggingFace 仓库](https://huggingface.co/Comfy-Org/Depth-Anything-3) · [原始直链](https://huggingface.co/Comfy-Org/Depth-Anything-3/resolve/1aaeea516f22fb2f4c7fae761c8ed470c6cf9f93/geometry_estimation/depth_anything_3_mono_large.safetensors) |
| depth_anything_DA3NESTED_GIANT_LARGE | `depth_anything_DA3NESTED_GIANT_LARGE.safetensors` | 6.30 GB | — |

### SAM 3D Body 模型 — `models/sam3dbody`（2）

| 名称 | 相对路径 | 大小 | 原始下载／仓库链接 |
|---|---|---:|---|
| model | `model.ckpt` | 1.96 GB | [HuggingFace 仓库](https://huggingface.co/facebook/sam-3d-body-dinov3) · [原始直链](https://huggingface.co/facebook/sam-3d-body-dinov3/resolve/main/model.ckpt) |
| mhr_model | `assets/mhr_model.pt` | 663.9 MB | [HuggingFace 仓库](https://huggingface.co/facebook/sam-3d-body-dinov3/tree/main/assets) |

### ONNX 通用模型 — `models/onnx`（2）

| 名称 | 相对路径 | 大小 | 原始下载／仓库链接 |
|---|---|---:|---|
| cl_tagger_1_02 | `cl_tagger/cl_tagger_1_02.onnx` | 1.33 GB | — |
| model_optimized | `cl_tagger/model_optimized.onnx` | 1.33 GB | — |

---

## 三、ComfyUI 插件清单（共 44 个，含 GitHub 链接 44 个）

| # | 插件目录名 | GitHub 仓库链接 |
|---:|---|---|
| 1 | `anima_comic_nodes` | [https://github.com/aazz1245/PaintDeck](https://github.com/aazz1245/PaintDeck)（PaintDeck 内置本地节点） |
| 2 | `anima_h3_nodes` | [https://github.com/aazz1245/PaintDeck](https://github.com/aazz1245/PaintDeck)（PaintDeck 内置本地节点） |
| 3 | `anima_moss_nodes` | [https://github.com/aazz1245/PaintDeck](https://github.com/aazz1245/PaintDeck)（PaintDeck 内置本地节点） |
| 4 | `anima_prompt_enhancer` | [https://github.com/aazz1245/PaintDeck](https://github.com/aazz1245/PaintDeck)（PaintDeck 内置本地节点） |
| 5 | `cg-image-filter` | [https://github.com/chrisgoringe/cg-image-filter](https://github.com/chrisgoringe/cg-image-filter) |
| 6 | `ComfyUI-Aaalice-Image-Picker` | [https://github.com/Aaalice233/ComfyUI-Aaalice-Image-Picker](https://github.com/Aaalice233/ComfyUI-Aaalice-Image-Picker) |
| 7 | `ComfyUI-Aaalice-Nodes` | [https://github.com/Aaalice233/ComfyUI-Aaalice-Nodes](https://github.com/Aaalice233/ComfyUI-Aaalice-Nodes) |
| 8 | `ComfyUI-Aaalice-Workflow-Hub` | [https://github.com/Aaalice233/ComfyUI-Aaalice-Workflow-Hub](https://github.com/Aaalice233/ComfyUI-Aaalice-Workflow-Hub) |
| 9 | `ComfyUI-Anima-2.9B-loraPatch` | [https://github.com/sparklingcoffee777/ComfyUI-Anima-2.9B-loraPatch](https://github.com/sparklingcoffee777/ComfyUI-Anima-2.9B-loraPatch) |
| 10 | `ComfyUI-Anima-Remap` | [https://github.com/shin131002/ComfyUI-Anima-Remap](https://github.com/shin131002/ComfyUI-Anima-Remap) |
| 11 | `Comfyui-Anima-Wardrobe-V6` | [https://github.com/lingdongbudong/Comfyui-Anima-Wardrobe-V6](https://github.com/lingdongbudong/Comfyui-Anima-Wardrobe-V6) |
| 12 | `ComfyUI-Autocomplete-Aaalice` | [https://github.com/Aaalice233/ComfyUI-Autocomplete-Aaalice](https://github.com/Aaalice233/ComfyUI-Autocomplete-Aaalice) |
| 13 | `ComfyUI-Easy-Use` | [https://github.com/yolain/ComfyUI-Easy-Use](https://github.com/yolain/ComfyUI-Easy-Use) |
| 14 | `ComfyUI-Forbidden-Vision` | [https://github.com/luxdelux7/ComfyUI-Forbidden-Vision](https://github.com/luxdelux7/ComfyUI-Forbidden-Vision) |
| 15 | `ComfyUI-Impact-Pack` | [https://github.com/ltdrdata/ComfyUI-Impact-Pack](https://github.com/ltdrdata/ComfyUI-Impact-Pack) |
| 16 | `ComfyUI-Impact-Subpack` | [https://github.com/ltdrdata/ComfyUI-Impact-Subpack](https://github.com/ltdrdata/ComfyUI-Impact-Subpack) |
| 17 | `ComfyUI-Inpaint-CropAndStitch` | [https://github.com/lquesada/ComfyUI-Inpaint-CropAndStitch](https://github.com/lquesada/ComfyUI-Inpaint-CropAndStitch) |
| 18 | `comfyui-inspyrenet-rembg` | [https://github.com/john-mnz/ComfyUI-Inspyrenet-Rembg](https://github.com/john-mnz/ComfyUI-Inspyrenet-Rembg) |
| 19 | `Comfyui-K2-Editorial` | [https://github.com/lingdongbudong/Comfyui-K2-Editorial](https://github.com/lingdongbudong/Comfyui-K2-Editorial) |
| 20 | `ComfyUI-KJNodes` | [https://github.com/kijai/ComfyUI-KJNodes](https://github.com/kijai/ComfyUI-KJNodes) |
| 21 | `ComfyUI-Krea2-StyleTransfer` | [https://github.com/nkxx188/ComfyUI-Krea2-StyleTransfer](https://github.com/nkxx188/ComfyUI-Krea2-StyleTransfer) |
| 22 | `ComfyUI-Lora-Manager` | [https://github.com/willmiao/ComfyUI-Lora-Manager](https://github.com/willmiao/ComfyUI-Lora-Manager) |
| 23 | `ComfyUI-Manager` | [https://github.com/ltdrdata/ComfyUI-Manager](https://github.com/ltdrdata/ComfyUI-Manager) |
| 24 | `Comfyui-MOSS-Editorial` | [https://github.com/lingdongbudong/Comfyui-MOSS-Editorial](https://github.com/lingdongbudong/Comfyui-MOSS-Editorial) |
| 25 | `ComfyUI-MossTard` | [https://github.com/GumGum10/ComfyUI-MossTard](https://github.com/GumGum10/ComfyUI-MossTard) |
| 26 | `ComfyUI-NVIDIA-RTX-VSR-Pro` | [https://github.com/whmc76/ComfyUI-NVIDIA-RTX-VSR-Pro](https://github.com/whmc76/ComfyUI-NVIDIA-RTX-VSR-Pro) |
| 27 | `ComfyUI-Prompt-Assistant` | [https://github.com/yawiii/ComfyUI-Prompt-Assistant](https://github.com/yawiii/ComfyUI-Prompt-Assistant) |
| 28 | `ComfyUI-RefStyleLoRA` | [https://github.com/xih512750-cmd/ComfyUI-RefStyleLoRA](https://github.com/xih512750-cmd/ComfyUI-RefStyleLoRA) |
| 29 | `ComfyUI-WD-Timm-Tagger` | [https://github.com/bedovyy/ComfyUI-WD-Timm-Tagger](https://github.com/bedovyy/ComfyUI-WD-Timm-Tagger) |
| 30 | `ComfyUI-WD14-Tagger` | [https://github.com/pythongosssss/ComfyUI-WD14-Tagger](https://github.com/pythongosssss/ComfyUI-WD14-Tagger) |
| 31 | `comfyui_controlnet_aux` | [https://github.com/Fannovel16/comfyui_controlnet_aux](https://github.com/Fannovel16/comfyui_controlnet_aux) |
| 32 | `comfyui_LLM_party` | [https://github.com/heshengtao/comfyui_LLM_party](https://github.com/heshengtao/comfyui_LLM_party) |
| 33 | `comfyui_queue_sidebar` | [https://github.com/Zhen-Bo/comfyui_queue_sidebar](https://github.com/Zhen-Bo/comfyui_queue_sidebar) |
| 34 | `DLSS5-Comfyui` | [https://github.com/storyAura/DLSS5-Comfyui](https://github.com/storyAura/DLSS5-Comfyui) |
| 35 | `krea2-anypaint` | [https://github.com/alexw5702-afk/krea2-anypaint](https://github.com/alexw5702-afk/krea2-anypaint) |
| 36 | `KreaSeedVarianceEnhancer` | [https://github.com/harukimix/KreaSeedVarianceEnhancer](https://github.com/harukimix/KreaSeedVarianceEnhancer) |
| 37 | `LanPaint` | [https://github.com/scraed/LanPaint](https://github.com/scraed/LanPaint) |
| 38 | `moss-anypaint` | [https://github.com/alexw5702-afk/moss-anypaint](https://github.com/alexw5702-afk/moss-anypaint) |
| 39 | `RES4LYF` | [https://github.com/ClownsharkBatwing/RES4LYF](https://github.com/ClownsharkBatwing/RES4LYF) |
| 40 | `rgthree-comfy` | [https://github.com/rgthree/rgthree-comfy](https://github.com/rgthree/rgthree-comfy) |
| 41 | `SesquiLSR` | [https://github.com/LoganBooker/SesquiLSR](https://github.com/LoganBooker/SesquiLSR) |
| 42 | `WeiLin-Comfyui-Tools` | [https://github.com/weilin9999/WeiLin-Comfyui-Tools](https://github.com/weilin9999/WeiLin-Comfyui-Tools) |
| 43 | `XB_ToolBox` | [https://github.com/wjluoxiao/XB_ToolBox](https://github.com/wjluoxiao/XB_ToolBox) |
| 44 | `z-tipo-extension` | [https://github.com/KohakuBlueleaf/z-tipo-extension](https://github.com/KohakuBlueleaf/z-tipo-extension) |
