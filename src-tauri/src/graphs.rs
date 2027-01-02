//! 把生成參數組成 ComfyUI API 節點圖（POST /prompt 的 "prompt" 欄位）。逐行對照舊版 anima_ui/app/graphs.py：
//! 同樣的參數必須產生完全一樣的節點圖（tests/golden_graphs.rs 拿 Python 版的輸出比對）。
//!
//! 五種模式：txt2img、img2img、inpaint、multiref（Qwen 2.1 限定）、upscale。
//! 兩個家族：anima（CLIPTextEncode＋qwen_image_vae，可用 LLLite、Turbo LoRA）、
//!           qwen21（TextEncodeQwenImage21＋2.1 專用 VAE；圖生圖把輸入圖當參考圖）、
//!           moss（MOSS-Image：moss_image 文字編碼器＋FLUX.2 VAE、AuraFlow 位移、跳第 22 層）、
//!           krea2（Krea 2：Qwen3-VL-4B 文字編碼器＋qwen_image_vae；照 ComfyUI 0.43 內建範本「Text to Image (Krea-2 Turbo)」）。
//! Qwen 2.1 在 2.0.19 拿掉、2.1.3 裝回（使用者要求），跟 MOSS 並存：選哪個模型就走哪一套。
//!
//! 跟 Python 對齊的細節：
//! - Python 的 round() 遇到 .5 取偶數 → f64::round_ties_even
//! - `{a|b}` 用 pyrandom（跟 random.Random(seed) 一致）
//! - 每個欄位的整數／小數型別照舊版（ComfyUI 驗證會看型別，golden test 也會比）
use crate::py::truthy;
use crate::pyrandom::PyRandom;
use serde_json::{json, Map, Value};
use std::path::Path;

pub const CLIP: &str = "qwen_3_06b_base.safetensors";
pub const VAE: &str = "qwen_image_vae.safetensors";
pub const TURBO_LORA: &str = "anima-turbo-lora-v0.2.safetensors";
pub const QWEN21_TE: &str = "qwen3vl_8b_w4a8.safetensors";
pub const QWEN21_VAE: &str = "qwen_image_2.1_vae_bf16.safetensors";
pub const QWEN21_PIXELS: f64 = 1024.0 * 1024.0;
pub const DEPTH_MODEL: &str = "depth_anything_3_mono_large.safetensors";
/// 2.9B Auto Remap 預設深度前處理器（comfyui_controlnet_aux DepthAnythingPreprocessor）
pub const DEPTH_ANYTHING_MODEL: &str = "depth_anything_vitl14.pth";
/// ComfyUI-Anima-Remap 自動層映射預設值（anima_common.AUTO_MANIFEST_LABEL）
const REMAP_AUTO_MANIFEST: &str = "Auto (Recommended)";
/// 抽骨架（OpenPose／DWPose 格式，ComfyUI 原生 SDPose；Comfy-Org/SDPose，放 models\checkpoints）
pub const SDPOSE_CKPT: &str = "sdpose_wholebody_fp16.safetensors";
/// MOSS-Image（Comfy-Org/MOSS-Image 的 ComfyUI 版檔案）：Qwen3.5-9B 文字編碼器（w4a8）＋FLUX.2 VAE。
/// 官方建議：Euler、sgm_uniform、50 步、CFG 3、shift 5，負面那一路跳過第 22 層（SkipLayerGuidanceDiTSimple）。
/// ComfyUI 0.38 原本沒有 MOSS：D 槽與安裝精靈都補了官方 commit e087d8f 的 9 個檔（resources\extras\comfy_moss）
pub const MOSS_TE: &str = "qwen3.5_9b_w4a8_gptq.safetensors";
/// MOSS 省記憶體的 4B 文字編碼器（beycanai/Qwen-LM，Apache-2.0）＋把 4B 特徵換到 9B 空間的投影轉接器（models\moss_encoder_adapters\），
/// 由繪匣附帶的 ComfyUI 節點 AnimaMOSS4BCLIPLoader 載入（resources\extras\anima_moss_nodes）。設定 moss_te＝"4b" 才用
pub const MOSS_TE_4B: &str = "Qwen3.5-4B_int8_convrot.safetensors";
pub const MOSS_4B_ADAPTER: &str = "moss_qwen35_4b_to_9b_1600_train.safetensors";
pub const MOSS_VAE: &str = "flux2-vae.safetensors";
/// MOSS 局部重繪轉接器（yijunwang2/moss-anypaint Rank-32 LoRA，放 models\loras\moss\）
pub const MOSS_ANYPAINT_LORA: &str = "moss\\moss_anypaint_rank32.safetensors";
/// MOSS SnapRef 單圖／多圖角色參考轉接器（0ppxnhximxr/SnapRef-Moss-PRE1，放 models\snapref_moss\）
pub const MOSS_SNAPREF_ADAPTER: &str = "snapref_moss_v1_pre1.safetensors";
/// Krea 2 局部重繪轉接器（yijunwang2/krea2-anypaint Rank-32 LoRA，放 models\loras\krea2\）
pub const KREA2_ANYPAINT_LORA: &str = "krea2\\krea2_anypaint_rank32.safetensors";
/// Krea 2（Comfy-Org/Krea-2 的 ComfyUI 版檔案，ComfyUI 0.43 內建支援）：Qwen3-VL-4B 文字編碼器（CLIPLoader type krea2）＋
/// 跟 Anima 同一顆 qwen_image_vae。官方 Turbo 範本：8 步、CFG 1、euler＋simple、負面＝ConditioningZeroOut（shift 1.15 是模型預設，不用另外接）
pub const KREA2_TE: &str = "qwen3vl_4b_int8_convrot.safetensors";
/// Krea 2 UWU 系列（v3.0 / v3.1 compact）專用 VAE：與 qwen_image_vae 同構兼容，ComfyUI 未安裝時由 comfy::pick_alternative 自動無縫回退 qwen_image_vae
pub const KREA2_UWU_VAE: &str = "krea uwu vae.safetensors";
/// SDXL 系（Illustrious、NoobAI、Pony）的預設負面詞：NoobAI-XL 1.1 官方說明的負面詞，拿掉 nsfw 和防獸人的那幾個
pub const SDXL_NEG: &str = "worst quality, old, early, low quality, lowres, signature, username, logo, bad hands, mutated hands";

/// SDXL 的加速版（Lightning、Hyper、Turbo、DMD2、LCM）：檔名看得出來就用 8 步、低 CFG
pub fn is_fast_sdxl(model: &str) -> bool {
    let m = model.to_lowercase();
    ["lightning", "hyper", "turbo", "dmd", "lcm"].iter().any(|k| m.contains(k))
}
const MOSS_SHIFT: f64 = 5.0;
const MOSS_SKIP_LAYERS: &str = "22";
/// MOSS-Image-Base Turbo v1.1 官方推薦的 tail-dense (p=1.4) ManualSigmas（10 步高品質／8 步快速草稿）
const MOSS_TURBO_SIGMAS_10: [f64; 10] = [
    1.0, 0.969227, 0.931772, 0.885356, 0.827131, 0.75318, 0.657021, 0.531609, 0.369718, 0.172414,
];
const MOSS_TURBO_SIGMAS_8: [f64; 8] = [
    1.0, 0.96038, 0.909586, 0.843099, 0.75318, 0.628728, 0.456853, 0.222039,
];
const TILED_ABOVE: i64 = 2_400_000;
const TURBO_T: [f64; 6] = [1.0, 0.9375, 0.875, 0.75, 0.5, 0.25];
/// 官方 Qwen-Image-2.1-Turbo 的 8 步排程（Hugging Face model_index.json 的 sample_sigmas，不隨尺寸位移）
const OFFICIAL_TURBO_SIGMAS: [f64; 8] = [
    1.0, 0.978453, 0.95418, 0.926626, 0.89508, 0.845148, 0.704534, 0.414568,
];

pub fn is_turbo_lora(name: &str) -> bool {
    name.to_lowercase().contains("turbo")
}

/// MOSS-Image-Base Turbo（v1 / v1.1 完整模型，或掛載官方 moss_base_turbo* 加速 LoRA）
pub fn is_moss_turbo(p: &Value) -> bool {
    let model = s(p.get("model"), "").to_lowercase();
    if model.contains("turbo") {
        return true;
    }
    match p.get("loras") {
        Some(Value::Array(ls)) => ls.iter().any(|l| {
            let n = s(l.get("name"), "").to_lowercase().replace('-', "_");
            l.get("enabled").map(|v| truthy(Some(v))).unwrap_or(true)
                && f(l.get("strength"), 1.0) != 0.0
                && n.contains("moss_base_turbo")
        }),
        _ => false,
    }
}

/// MOSS-Image-Base Turbo v1.1 官方 tail-dense 排程（僅 10 步與 8 步）；改圖（denoise < 1）從 denoise 截斷
pub fn moss_turbo_sigmas(steps: i64, denoise: f64) -> Option<String> {
    let base: &[f64] = match steps {
        10 => &MOSS_TURBO_SIGMAS_10,
        8 => &MOSS_TURBO_SIGMAS_8,
        _ => return None,
    };
    let mut ts: Vec<f64> = if denoise >= 0.999 {
        base.to_vec()
    } else {
        std::iter::once(denoise)
            .chain(base.iter().copied().filter(|t| *t < denoise))
            .collect()
    };
    ts.push(0.0);
    Some(
        ts.iter()
            .map(|t| format!("{t:.6}"))
            .collect::<Vec<_>>()
            .join(", "),
    )
}

/// 官方 Turbo：完整模型（qwen_image_2.1_turbo_*），或原版／微調模型掛官方 Turbo LoRA（qwen_image_2.1_turbo_lora_*）
pub fn is_official_qwen21_turbo(p: &Value) -> bool {
    let official = |n: &str| {
        let n = n.to_lowercase().replace('-', "_");
        n.contains("qwen_image_2.1_turbo")
    };
    if official(s(p.get("model"), "")) {
        return true;
    }
    match p.get("loras") {
        Some(Value::Array(ls)) => ls.iter().any(|l| {
            l.get("enabled").map(|v| truthy(Some(v))).unwrap_or(true)
                && f(l.get("strength"), 1.0) != 0.0
                && official(s(l.get("name"), ""))
        }),
        _ => false,
    }
}

/// 官方 Turbo 的排程；改圖（denoise < 1）從 denoise 開始、只留比它小的
pub fn official_turbo_sigmas(denoise: f64) -> String {
    let mut ts: Vec<f64> = if denoise >= 0.999 {
        OFFICIAL_TURBO_SIGMAS.to_vec()
    } else {
        std::iter::once(denoise)
            .chain(
                OFFICIAL_TURBO_SIGMAS
                    .iter()
                    .copied()
                    .filter(|t| *t < denoise),
            )
            .collect()
    };
    ts.push(0.0);
    ts.iter()
        .map(|t| format!("{t:.6}"))
        .collect::<Vec<_>>()
        .join(", ")
}

fn has_anypaint_lora(p: &Value, key: &str) -> bool {
    match p.get("loras") {
        Some(Value::Array(ls)) => ls.iter().any(|l| {
            let n = s(l.get("name"), "").to_lowercase().replace('-', "_");
            l.get("enabled").map(|v| truthy(Some(v))).unwrap_or(true)
                && f(l.get("strength"), 1.0) != 0.0
                && n.contains(key)
        }),
        _ => false,
    }
}

fn lllite(kind: &str) -> &'static str {
    match kind {
        "lineart" => "anima-lllite-lineart-1.safetensors",
        "scribble" => "anima-lllite-scribble-1.safetensors",
        "depth" | "depth_remap" => "anima-lllite-depth-1.safetensors",
        "pose" => "anima-lllite-pose-1.safetensors",
        "inpaint" => "anima-lllite-inpainting-v2.safetensors",
        _ => "anima-lllite-any-test-like-v2.safetensors",
    }
}

#[derive(Debug)]
pub struct GraphError(pub String);
impl std::fmt::Display for GraphError {
    fn fmt(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
        f.write_str(&self.0)
    }
}
type R<T> = Result<T, GraphError>;
fn err<T>(m: impl Into<String>) -> R<T> {
    Err(GraphError(m.into()))
}

// ---------------------------------------------------------------- Python 行為的小工具（真值判斷在 py.rs）
/// Python float(v)
fn f(v: Option<&Value>, default: f64) -> f64 {
    match v {
        None => default,
        Some(Value::Number(n)) => n.as_f64().unwrap_or(default),
        Some(Value::String(s)) => s.trim().parse().unwrap_or(default),
        Some(Value::Bool(b)) => *b as i64 as f64,
        _ => default,
    }
}
/// Python int(v)（小數無條件捨去）
fn i(v: Option<&Value>, default: i64) -> i64 {
    match v {
        None => default,
        Some(Value::Number(n)) => n
            .as_i64()
            .unwrap_or_else(|| n.as_f64().map(|x| x.trunc() as i64).unwrap_or(default)),
        Some(Value::String(s)) => s.trim().parse().unwrap_or(default),
        Some(Value::Bool(b)) => *b as i64,
        _ => default,
    }
}
fn s<'a>(v: Option<&'a Value>, default: &'a str) -> &'a str {
    v.and_then(|x| x.as_str()).unwrap_or(default)
}
/// p.get(k, default) 原樣傳下去（例如 sampler_name 不轉型）
fn raw(p: &Value, k: &str, default: Value) -> Value {
    p.get(k).cloned().unwrap_or(default)
}
/// MOSS 照指令改圖（2026-10-30）：編輯 LoRA 訓練時的參考圖版面，對應 comfy_moss 補丁 TextEncodeMOSSImageEdit 的 edit_format
const MOSS_EDIT_FORMATS: [&str; 3] = ["ai-toolkit", "ai-toolkit (kv_cache off)", "Moss-Image-Edit"];

/// p.moss_edit：沒開＝None；"auto"＝照掛的 LoRA 猜（chinoll 的 Moss-Image-Edit 用自己的版面，Civitai 上 ai-toolkit 訓練的用 ai-toolkit）
fn infer_moss_edit_format(p: &Value, default_chinoll: bool) -> &'static str {
    let mut saw_ai_toolkit = false;
    let mut saw_chinoll = false;
    for l in p["loras"].as_array().into_iter().flatten().filter(|l| l["enabled"] != false) {
        let n = l["name"].as_str().unwrap_or("").to_lowercase();
        if n.contains("ai-toolkit") || n.contains("aitoolkit") || n.contains("anime2real") || n.contains("a2r") || n.contains("2real") || n.contains("2anime") {
            saw_ai_toolkit = true;
        }
        if n.contains("chinoll") || n.contains("moss-image-edit") || n.contains("moss_image_edit") || n.contains("moss_edit") || n.contains("adapter_model") {
            saw_chinoll = true;
        }
    }
    if saw_chinoll {
        "Moss-Image-Edit"
    } else if saw_ai_toolkit || !default_chinoll {
        "ai-toolkit"
    } else {
        "Moss-Image-Edit"
    }
}

fn moss_edit_format(p: &Value) -> R<Option<String>> {
    let v = s(p.get("moss_edit"), "");
    if v.is_empty() || v == "off" || p.get("moss_edit") == Some(&Value::Bool(false)) {
        return Ok(None);
    }
    if v != "auto" {
        return if MOSS_EDIT_FORMATS.contains(&v) { Ok(Some(v.to_string())) } else { err(format!("不認得的 MOSS 編輯版面：{v}")) };
    }
    Ok(Some(infer_moss_edit_format(p, false).to_string()))
}

/// MOSS 多圖參考一定走 TextEncodeMOSSImageEdit；未指定或 "auto" 時，預設優先用 chinoll (Moss-Image-Edit)，除非掛了明確的 ai-toolkit 編輯 LoRA
fn moss_multiref_format(p: &Value) -> R<String> {
    let v = s(p.get("moss_edit"), "");
    if v.is_empty() || v == "auto" {
        return Ok(infer_moss_edit_format(p, true).to_string());
    }
    if MOSS_EDIT_FORMATS.contains(&v) {
        Ok(v.to_string())
    } else {
        err(format!("不認得的 MOSS 編輯版面：{v}"))
    }
}

/// 把生成頁多圖用的 `<image1>`、`<image2>` 標記轉為 MOSS 編輯 LoRA 看得懂的引用格式
/// - Moss-Image-Edit：純文字編碼，官方寫法是 `image 1`、`image 2`
/// - ai-toolkit：TextEncodeMOSSImageEdit 會在開頭加 `Picture 1: ...`，對應寫法為 `Picture 1`、`Picture 2`
fn moss_ref_prompt(prompt: &str, edit_format: &str) -> String {
    static RE: std::sync::OnceLock<regex::Regex> = std::sync::OnceLock::new();
    let re = RE.get_or_init(|| regex::Regex::new(r"<image(\d+)>").expect("valid regex"));
    let prefix = if edit_format == "Moss-Image-Edit" { "image" } else { "Picture" };
    re.replace_all(prompt, |caps: &regex::Captures| format!("{prefix} {}", &caps[1])).into_owned()
}

/// Python: `p.get(k) or default`
fn or_f(p: &Value, k: &str, default: f64) -> f64 {
    if truthy(p.get(k)) {
        f(p.get(k), default)
    } else {
        default
    }
}

pub fn snap(v: f64, step: i64, lo: i64) -> i64 {
    lo.max(((v / step as f64).round_ties_even() as i64) * step)
}

/// 保持比例，把 w×h 縮放到大約 pixels 個像素，並對齊 step（Qwen 2.1 要 32）
pub fn fit_pixels(w: i64, h: i64, pixels: f64, step: i64) -> (i64, i64) {
    let sc = (pixels / (w * h) as f64).powf(0.5);
    (
        snap(w as f64 * sc, step, 256),
        snap(h as f64 * sc, step, 256),
    )
}

/// {紅|藍|綠} → 隨機挑一個；可巢狀，每張圖各抽一次
pub fn expand_wildcards(text: &str, rng: &mut PyRandom) -> String {
    let re = regex::Regex::new(r"\{([^{}]*\|[^{}]*)\}").unwrap();
    let mut t = text.to_string();
    while let Some(c) = re.captures(&t) {
        let m = c.get(0).unwrap();
        let opts: Vec<&str> = c.get(1).unwrap().as_str().split('|').collect();
        let pick = rng.choice(&opts).trim().to_string();
        t = format!("{}{}{}", &t[..m.start()], pick, &t[m.end()..]);
    }
    t
}

/// 版面框最多幾個
pub const LAYOUT_MAX: usize = 16;

/// MOSS-Image 版面框（生成頁、導演台拉的框）。params.layout：
/// `[{"type": "character"|"object"|"text", "desc": "外觀描述", "text": "要畫的字（type=text 才用）", "box": [x0, y0, x1, y1]}]`，box 是 0～1、左上角原點。
/// 組成官方的排版 JSON（design\MOSS官方資料\moss_layout_skill.md）：畫面中心當原點的像素、yxyx、左上 floor 右下 ceil，
/// 跟 ComfyUI 的 MOSSImageLayoutPrompt 節點算法一樣，壓成一行當正面提示詞。只有 MOSS 吃這個格式。
pub struct Layout {
    caption: String,
    items: Vec<(&'static str, String, String, [f64; 4])>,
}

impl Layout {
    /// 沒有能用的框就 None（照一般提示詞畫）。描述裡的 {紅|藍} 在這裡抽（組 JSON 之前，免得 | 和大括號弄壞 JSON）
    pub fn from_params(p: &Value, caption: &str, rng: &mut PyRandom) -> Option<Layout> {
        let mut items = vec![];
        for b in p.get("layout")?.as_array()?.iter().take(LAYOUT_MAX) {
            let kind = match s(b.get("type"), "object") {
                "character" => "character",
                "text" => "text",
                _ => "object",
            };
            let Some(v) = b.get("box").and_then(Value::as_array).filter(|a| a.len() == 4) else {
                continue;
            };
            let v: Vec<f64> = v.iter().map(|x| x.as_f64().unwrap_or(0.0).clamp(0.0, 1.0)).collect();
            let (x0, x1, y0, y1) = (v[0].min(v[2]), v[0].max(v[2]), v[1].min(v[3]), v[1].max(v[3]));
            let desc = expand_wildcards(s(b.get("desc"), ""), rng).trim().to_string();
            let text = if kind == "text" { s(b.get("text"), "").to_string() } else { String::new() };
            if x1 - x0 < 0.01 || y1 - y0 < 0.01 || (desc.is_empty() && text.trim().is_empty()) {
                continue;
            }
            items.push((kind, desc, text, [x0, y0, x1, y1]));
        }
        if items.is_empty() {
            return None;
        }
        Some(Layout { caption: caption.trim().to_string(), items })
    }

    /// w×h 畫面的排版 JSON（寬高不寫進去，生圖時用同樣的寬高）
    pub fn prompt(&self, w: i64, h: i64) -> String {
        // 0～1 → 像素邊（先四捨五入到小數 9 位再 floor／ceil，跟節點一樣）→ 減掉中心
        let edge = |v: f64, n: i64, up: bool| {
            let x = (v * n as f64 * 1e9).round() / 1e9;
            (if up { x.ceil() } else { x.floor() }) as i64 - n / 2
        };
        let items: Vec<Value> = self
            .items
            .iter()
            .map(|(kind, desc, text, [x0, y0, x1, y1])| {
                let mut m = Map::new();
                m.insert("label".into(), json!(kind));
                // 官方規則 caption 不能空：只寫了字的文字框補一句
                m.insert("caption".into(), json!(if desc.is_empty() { "clear, legible lettering" } else { desc.as_str() }));
                if *kind == "text" {
                    m.insert("text".into(), json!(text));
                }
                m.insert("bbox".into(), json!([edge(*y0, h, false), edge(*x0, w, false), edge(*y1, h, true), edge(*x1, w, true)]));
                Value::Object(m)
            })
            .collect();
        let caption = if self.caption.is_empty() {
            self.items.iter().map(|it| it.1.as_str()).filter(|d| !d.is_empty()).collect::<Vec<_>>().join(", ")
        } else {
            self.caption.clone()
        };
        json!({"summary": {"caption": caption}, "items": items, "bbox_coord_space": "abs_centralized", "bbox_format": "yxyx"}).to_string()
    }
}

/// Qwen 2.1 Turbo（Noct Q Turbo 內建 Viggle v0.2.1）的 6 步排程，依尺寸位移
pub fn turbo_sigmas(w: i64, h: i64, denoise: f64) -> String {
    let mu = 0.5 + 0.4 * ((w as f64 / 16.0) * (h as f64 / 16.0) - 256.0) / 7936.0;
    let ts: Vec<f64> = if denoise >= 0.999 {
        TURBO_T.to_vec()
    } else {
        std::iter::once(denoise)
            .chain(TURBO_T.iter().copied().filter(|t| *t < denoise))
            .collect()
    };
    let e = mu.exp();
    let mut parts: Vec<String> = ts
        .iter()
        .map(|t| format!("{:.6}", e / (e + 1.0 / t - 1.0)))
        .collect();
    parts.push("0.000000".into());
    parts.join(", ")
}

// ---------------------------------------------------------------- 節點圖
pub type Ref = Value; // ["節點編號", 輸出序號]

#[derive(Clone)]
struct MossTardCtx {
    raw_clip: Ref,
    table: Option<Ref>,
    external_table: Option<String>,
    artists: String,
    mix_mode: String,
    strength: f64,
}

pub fn is_mosstard_model(name: &str) -> bool {
    name.to_lowercase().contains("mosstard")
}

pub struct Graph {
    pub family: String,
    pub nodes: Map<String, Value>,
    n: usize,
    clip: Option<Ref>,
    vae: Option<Ref>,
    /// MOSS 用 4B 文字編碼器（params.moss_te＝"4b"）
    moss_4b: bool,
    /// Krea 2 UWU 系列模型（自動優先掛載 krea uwu vae.safetensors）
    krea2_uwu: bool,
    /// MOSS-T.A.R.D 專屬畫師 Engram 上下文（由 model_chain 設好）
    mosstard: Option<MossTardCtx>,
}

impl Graph {
    pub fn new(family: &str) -> Self {
        Graph {
            family: family.into(),
            nodes: Map::new(),
            n: 0,
            clip: None,
            vae: None,
            moss_4b: false,
            krea2_uwu: false,
            mosstard: None,
        }
    }
    fn q(&self) -> bool {
        self.family == "qwen21"
    }
    /// 一張圖裡換家族（一鍵脫衣：先 Qwen 再 Anima）：文字編碼器、VAE 要重新載入對應家族的
    fn switch_family(&mut self, fam: &str) {
        self.family = fam.into();
        self.clip = None;
        self.vae = None;
        self.krea2_uwu = false;
        self.mosstard = None;
    }
    fn moss(&self) -> bool {
        self.family == "moss"
    }
    fn krea2(&self) -> bool {
        self.family == "krea2"
    }
    /// SDXL：整包 checkpoint，文字編碼器和 VAE 從 CheckpointLoaderSimple 拿（model_chain 設好 clip／vae）
    fn sdxl(&self) -> bool {
        self.family == "sdxl"
    }
    /// 一般 CLIPTextEncode 家族的負面條件。Krea 2／MOSS 在 CFG ≤ 1（Turbo）時直接歸零省掉一次文字編碼
    fn neg_text(&mut self, pos: &Ref, negative: &str, cfg: f64) -> Ref {
        if (self.krea2() || self.moss()) && cfg <= 1.0 {
            return self.add("ConditioningZeroOut", json!({"conditioning": pos}));
        }
        if let Some(mt) = self.mosstard.clone() {
            return self.add("CLIPTextEncode", json!({"text": negative, "clip": mt.raw_clip}));
        }
        self.text(negative)
    }
    /// 空白 latent：MOSS 用 FLUX.2 的 latent 空間（128 通道），其他家族用一般的
    fn empty_latent(&mut self, w: i64, h: i64) -> Ref {
        let cls = if self.moss() { "EmptyFlux2LatentImage" } else { "EmptyLatentImage" };
        self.add(cls, json!({"width": w, "height": h, "batch_size": 1}))
    }
    pub fn add(&mut self, cls: &str, inputs: Value) -> Ref {
        self.n += 1;
        let id = self.n.to_string();
        self.nodes
            .insert(id.clone(), json!({"class_type": cls, "inputs": inputs}));
        json!([id, 0])
    }
    fn slot(r: &Ref, i: i64) -> Ref {
        json!([r[0].clone(), i])
    }
    fn clip(&mut self) -> Ref {
        if self.clip.is_none() {
            let c = if self.q() {
                self.add(
                    "CLIPLoader",
                    json!({"clip_name": QWEN21_TE, "type": "qwen_image", "device": "default"}),
                )
            } else if self.moss() && self.moss_4b {
                self.add("AnimaMOSS4BCLIPLoader", json!({"clip_name": MOSS_TE_4B, "adapter_name": MOSS_4B_ADAPTER}))
            } else if self.moss() {
                self.add(
                    "CLIPLoader",
                    json!({"clip_name": MOSS_TE, "type": "moss_image", "device": "default"}),
                )
            } else if self.krea2() {
                self.add(
                    "CLIPLoader",
                    json!({"clip_name": KREA2_TE, "type": "krea2", "device": "default"}),
                )
            } else {
                self.add(
                    "CLIPLoader",
                    json!({"clip_name": CLIP, "type": "stable_diffusion", "device": "default"}),
                )
            };
            self.clip = Some(c);
        }
        self.clip.clone().unwrap()
    }
    fn vae(&mut self) -> Ref {
        if self.vae.is_none() {
            let name = if self.q() {
                QWEN21_VAE
            } else if self.moss() {
                MOSS_VAE
            } else if self.krea2() && self.krea2_uwu {
                KREA2_UWU_VAE
            } else {
                VAE
            };
            self.vae = Some(self.add("VAELoader", json!({"vae_name": name})));
        }
        self.vae.clone().unwrap()
    }
    fn text(&mut self, t: &str) -> Ref {
        if let Some(mt) = self.mosstard.clone() {
            if !mt.artists.is_empty() {
                let mut kw = json!({
                    "clip": mt.raw_clip,
                    "text": t,
                    "artists": mt.artists,
                    "engram_strength": mt.strength,
                    "mix_mode": mt.mix_mode,
                    "match_by_prefix": true,
                    "match_at_prefix": true,
                    "match_normal_bare": true,
                    "strip_triggers": true,
                    "fuzzy_threshold": 0.74,
                    "external_table": mt.external_table.unwrap_or_else(|| "(embedded from loader)".into()),
                    "enable_prompt_weights": false,
                    "bias_mapping": "linear",
                    "length_comp": 0.45,
                });
                if let Some(tbl) = mt.table {
                    kw["mosstard_table"] = tbl;
                }
                return self.add("MossTardPromptEncode", kw);
            }
        }
        let clip = self.clip();
        self.add("CLIPTextEncode", json!({"text": t, "clip": clip}))
    }
    /// Qwen 2.1：正負提示詞一起編碼，參考圖同時給視覺編碼器與 VAE。回傳 (正向, 負向, 空 latent)
    fn qtext(&mut self, prompt: &str, negative: &str, images: &[Ref]) -> (Ref, Ref, Ref) {
        // 順序跟 Python 一樣：先準備 kw（有圖才建 VAE），呼叫 add 時才求 clip()，所以 VAE 節點編號在 CLIP 前面
        let mut kw = Map::new();
        for (k, im) in images.iter().enumerate() {
            kw.insert(format!("images.image_{}", k + 1), im.clone());
        }
        if !images.is_empty() {
            let v = self.vae();
            kw.insert("vae".into(), v);
        }
        let clip = self.clip();
        kw.insert("clip".into(), clip);
        kw.insert("prompt".into(), json!(prompt));
        kw.insert("negative_prompt".into(), json!(negative));
        kw.insert("resolution".into(), json!(0));
        let r = self.add("TextEncodeQwenImage21", Value::Object(kw));
        (r.clone(), Self::slot(&r, 1), Self::slot(&r, 2))
    }
    /// MOSS 照指令編輯／多圖參考：參考圖進 TextEncodeMOSSImageEdit（images.image_0…），從空白畫布出發。回傳 (正向, 負向, 空 latent)
    fn moss_edit_text(&mut self, prompt: &str, negative: &str, edit_format: &str, images: &[Ref], w: i64, h: i64) -> (Ref, Ref, Ref) {
        let mt = self.mosstard.clone().filter(|m| !m.artists.is_empty());
        let clip = mt.as_ref().map(|m| m.raw_clip.clone()).unwrap_or_else(|| self.clip());
        let vae = self.vae();
        let build_node = |g: &mut Graph, text: &str| {
            let mut kw = Map::new();
            kw.insert("clip".into(), clip.clone());
            kw.insert("prompt".into(), json!(text));
            kw.insert("vae".into(), vae.clone());
            kw.insert("edit_format".into(), json!(edit_format));
            for (k, im) in images.iter().enumerate() {
                kw.insert(format!("images.image_{k}"), im.clone());
            }
            kw.insert("image_strength".into(), json!(1.0));
            g.add("TextEncodeMOSSImageEdit", Value::Object(kw))
        };
        let mut pos = build_node(self, prompt);
        if let Some(m) = mt {
            let mut kw = json!({
                "conditioning": pos,
                "artists": m.artists,
                "engram_strength": m.strength,
                "mix_mode": m.mix_mode,
                "fuzzy_threshold": 0.74,
                "external_table": m.external_table.unwrap_or_else(|| "(embedded from loader)".into()),
                "bias_mapping": "linear",
            });
            if let Some(tbl) = m.table {
                kw["mosstard_table"] = tbl;
            }
            pos = self.add("MossTardApplyConditioning", kw);
        }
        let neg = build_node(self, negative);
        let lat = self.empty_latent(w, h);
        (pos, neg, lat)
    }
    fn encode(&mut self, image: &Ref, w: i64, h: i64) -> Ref {
        let vae = self.vae();
        if w * h > TILED_ABOVE {
            return self.add("VAEEncodeTiled", json!({"pixels": image, "vae": vae, "tile_size": 512, "overlap": 64, "temporal_size": 64, "temporal_overlap": 8}));
        }
        self.add("VAEEncode", json!({"pixels": image, "vae": vae}))
    }
    fn decode(&mut self, latent: &Ref, w: i64, h: i64) -> Ref {
        let vae = self.vae();
        if w * h > TILED_ABOVE {
            return self.add("VAEDecodeTiled", json!({"samples": latent, "vae": vae, "tile_size": 512, "overlap": 64, "temporal_size": 64, "temporal_overlap": 8}));
        }
        self.add("VAEDecode", json!({"samples": latent, "vae": vae}))
    }
    fn scale(&mut self, image: &Ref, w: i64, h: i64, crop: &str, method: &str) -> Ref {
        self.add("ImageScale", json!({"image": image, "upscale_method": method, "width": w, "height": h, "crop": crop}))
    }
    fn mask_scale(&mut self, mask: &Ref, w: i64, h: i64) -> Ref {
        let img = self.add("MaskToImage", json!({"mask": mask}));
        let img = self.scale(&img, w, h, "disabled", "bilinear");
        self.add("ImageToMask", json!({"image": img, "channel": "red"}))
    }
    fn mask_blur(&mut self, mask: &Ref, radius: i64) -> Ref {
        if radius <= 0 {
            return mask.clone();
        }
        let img = self.add("MaskToImage", json!({"mask": mask}));
        let img = self.add("ImageBlur", json!({"image": img, "blur_radius": radius, "sigma": f64::max(0.5, radius as f64 / 2.0)}));
        self.add("ImageToMask", json!({"image": img, "channel": "red"}))
    }
}

/// LLLite 掛載項目（一般 ModelPatchLoader + AnimaLLLiteApply，或 2.9B Auto Remap 節點 AnimaLLLiteRemapApply）
struct Lllite {
    patch: String,
    img: Ref,
    mask: Option<Ref>,
    strength: f64,
    start: f64,
    end: f64,
    remap: bool,
}

fn model_chain(g: &mut Graph, p: &Value, lll: Vec<Lllite>) -> Ref {
    let model_name = s(p.get("model"), "");
    if g.sdxl() {
        return sdxl_chain(g, p);
    }
    let mut m = if g.moss() && is_mosstard_model(&model_name) {
        let raw_clip = g.clip();
        let mt = p.get("mosstard").filter(|v| v.is_object());
        let artists = mt
            .and_then(|v| v.get("artists"))
            .and_then(Value::as_str)
            .map(str::trim)
            .unwrap_or("")
            .to_string();
        let mix_mode = match mt.and_then(|v| v.get("mix_mode")).and_then(Value::as_str) {
            Some("blend") => "blend".to_string(),
            _ => "concat".to_string(),
        };
        let strength = mt
            .map(|v| f(v.get("strength"), 1.0))
            .unwrap_or(1.0)
            .clamp(0.0, 2.5);
        let loader = g.add(
            "MossTardLoader",
            json!({
                "unet_name": p.get("model"),
                "weight_dtype": "default",
                "engram_strength": strength,
                "mix_mode": mix_mode,
                "match_by_prefix": true,
                "match_at_prefix": true,
                "match_normal_bare": true,
                "strip_triggers": true,
                "fuzzy_threshold": 0.74,
                "clip": raw_clip,
            }),
        );
        g.clip = Some(Graph::slot(&loader, 1));
        g.mosstard = Some(MossTardCtx {
            raw_clip,
            table: Some(Graph::slot(&loader, 2)),
            external_table: None,
            artists,
            mix_mode,
            strength,
        });
        loader
    } else {
        let loader = g.add(
            "UNETLoader",
            json!({"unet_name": p.get("model"), "weight_dtype": "default"}),
        );
        // 其他 MOSS 模型外掛 MOSS-T.A.R.D 畫師表：底模維持原生 UNETLoader，僅在有填畫師且有 external_table 時掛載 MossTardPromptEncode
        if g.moss() {
            if let Some(mt) = p.get("mosstard").filter(|v| v.is_object()) {
                let artists = mt
                    .get("artists")
                    .and_then(Value::as_str)
                    .map(str::trim)
                    .unwrap_or("")
                    .to_string();
                let ext = mt
                    .get("external_table")
                    .and_then(Value::as_str)
                    .map(str::trim)
                    .filter(|x| !x.is_empty() && !x.starts_with('('))
                    .map(str::to_string);
                if !artists.is_empty() {
                    if let Some(external_table) = ext {
                        let mix_mode = match mt.get("mix_mode").and_then(Value::as_str) {
                            Some("blend") => "blend".to_string(),
                            _ => "concat".to_string(),
                        };
                        let strength = f(mt.get("strength"), 1.5).clamp(0.0, 2.5);
                        let raw_clip = g.clip();
                        g.mosstard = Some(MossTardCtx {
                            raw_clip,
                            table: None,
                            external_table: Some(external_table),
                            artists,
                            mix_mode,
                            strength,
                        });
                    }
                }
            }
        }
        loader
    };
    for l in lll {
        if l.remap {
            let mut kw = json!({
                "model": m,
                "lllite_name": l.patch,
                "image": l.img,
                "strength": l.strength,
                "start_percent": l.start,
                "end_percent": l.end,
                "auto_remap": true,
                "manifest": REMAP_AUTO_MANIFEST,
                "extend_to_new_layers": false,
                "extend_strength": 0.5,
                "preserve_wrapper": true,
            });
            if let Some(mk) = l.mask {
                kw["mask"] = mk;
            }
            m = g.add("AnimaLLLiteRemapApply", kw);
        } else {
            let pl = g.add("ModelPatchLoader", json!({"name": l.patch}));
            let mut kw = json!({"model": m, "model_patch": pl, "image": l.img, "strength": l.strength, "start_percent": l.start, "end_percent": l.end});
            if let Some(mk) = l.mask {
                kw["mask"] = mk;
            }
            m = g.add("AnimaLLLiteApply", kw);
        }
    }
    let tl = p.get("turbo_lora");
    if truthy(tl) && !model_name.to_lowercase().contains("turbo") && g.family == "anima" {
        let name = tl.and_then(|v| v.as_str()).unwrap_or(TURBO_LORA);
        m = g.add(
            "LoraLoaderModelOnly",
            json!({"model": m, "lora_name": name, "strength_model": 1.0}),
        );
    }
    if let Some(Value::Array(ls)) = p.get("loras") {
        for l in ls {
            let enabled = l.get("enabled").map(|v| truthy(Some(v))).unwrap_or(true);
            let st = f(l.get("strength"), 1.0);
            if enabled && st != 0.0 {
                m = g.add(
                    "LoraLoaderModelOnly",
                    json!({"model": m, "lora_name": l.get("name"), "strength_model": st}),
                );
            }
        }
    }
    if g.moss() {
        if let Some(a) = moss_control_adapter(p) {
            m = g.add("LoraLoaderModelOnly", json!({"model": m, "lora_name": a, "strength_model": 1.0}));
        }
    }
    // 姿勢參考圖（Qwen 2.1）：3D 人偶的深度圖＋骨架，各接一個 Fun ControlNet。
    // 2026-10-10 實測：強度各 0.55、只管前 80% 步數，第一人稱和身體貼合明顯變好（報告\Qwen-Image-2.1-Turbo資料_20261010.md）
    if g.family == "qwen21" {
        if let Some(pc) = p.get("pose_control").filter(|v| v.is_object()) {
            let st = f(pc.get("strength"), 0.55);
            let mut patch: Option<Ref> = None;
            for k in ["depth", "pose"] {
                let Some(file) = pc.get(k).and_then(Value::as_str).filter(|x| !x.is_empty()) else {
                    continue;
                };
                let pl = patch
                    .get_or_insert_with(|| {
                        g.add("ModelPatchLoader", json!({"name": POSE_CONTROLNET}))
                    })
                    .clone();
                let img = g.add(
                    "LoadImage",
                    json!({"image": format!("{POSE_INPUT}/{file}")}),
                );
                let vae = g.vae();
                m = g.add(
                    "ZImageFunControlnet",
                    json!({"model": m, "model_patch": pl, "vae": vae, "strength": st, "image": img, "end_percent": 0.8}),
                );
            }
        }
    }
    if g.moss() {
        // 原生 MOSS 的時間步倍率是 1：不能用 ModelSamplingSD3（它固定乘 1000，2026-10-17 實測整張變雜訊），AuraFlow 這個是倍率 1
        m = g.add("ModelSamplingAuraFlow", json!({"model": m, "shift": MOSS_SHIFT}));
        // 官方：負面那一路跳過第 22 層（CFG 1 或 MOSS Turbo 蒸餾模型嚴格不接 SLG）
        if f(p.get("cfg"), 0.0) > 1.0 && !is_moss_turbo(p) {
            m = g.add(
                "SkipLayerGuidanceDiTSimple",
                json!({"model": m, "double_layers": "", "single_layers": MOSS_SKIP_LAYERS, "start_percent": 0.0, "end_percent": 1.0}),
            );
        }
    }
    m
}

/// SDXL：CheckpointLoaderSimple 一次給 MODEL／CLIP／VAE；LoRA 用 LoraLoader（連文字編碼器一起套，跟 A1111 一樣）。
/// clip skip 不用另外接：ComfyUI 的 SDXL 兩顆 CLIP 本來就取倒數第二層（等於 A1111 的 clip skip 2）
fn sdxl_chain(g: &mut Graph, p: &Value) -> Ref {
    let ck = g.add("CheckpointLoaderSimple", json!({"ckpt_name": p.get("model")}));
    let (mut m, mut clip) = (ck.clone(), Graph::slot(&ck, 1));
    g.vae = Some(Graph::slot(&ck, 2));
    if let Some(Value::Array(ls)) = p.get("loras") {
        for l in ls {
            let enabled = l.get("enabled").map(|v| truthy(Some(v))).unwrap_or(true);
            let st = f(l.get("strength"), 1.0);
            if enabled && st != 0.0 {
                let lo = g.add(
                    "LoraLoader",
                    json!({"model": m, "clip": clip, "lora_name": l.get("name"), "strength_model": st, "strength_clip": st}),
                );
                (m, clip) = (lo.clone(), Graph::slot(&lo, 1));
            }
        }
    }
    g.clip = Some(clip);
    m
}

// ---------------------------------------------------------------- 換家族改圖（兩段：Qwen 2.1 改 → Anima 精修 → 差異遮罩貼回）
// 「一鍵脫衣」用這套引擎，改圖指令和精修 tag 是外部內容補丁（feature_strip），這裡只有中性的 graph 機制。
pub const STRIP_QWEN: &str = "qwen_image_2.1_turbo_int8_convrot.safetensors";
pub const STRIP_REFINE: &str = "anima-turbo-v1.1.safetensors";
/// 輸出最多幾像素（原圖比這小就照原尺寸）
const STRIP_MAX_OUT: i64 = 2048 * 2048;

/// 一鍵脫衣、四視圖編輯的 Qwen 那段：生成頁選的是 Qwen 就照它（模型、步數、CFG、LoRA），不然用官方 Turbo、不掛 LoRA
fn edit_qwen_params(p: &Value, fam: &str) -> Value {
    let mut qp = if fam == "qwen21" {
        p.clone()
    } else {
        json!({"model": STRIP_QWEN, "cfg": 1, "sampler": "euler", "scheduler": "simple", "steps": 8, "loras": []})
    };
    qp["pose_control"] = Value::Null;
    qp
}

// ---------------------------------------------------------------- 四視圖編輯
// 來源：使用者給的 ComfyUI 工作流「Qwen21_四视图编辑_文字与服装参考_统一版」的保持要求（原文簡體，照抄）。
// 2026-10-18 實測（E:\AI\anima_ui\data\lora_train\jgdx_v2\showcase\agentimg\fourview_*.py）：官方 Turbo、參考圖約 1280×1280，
// 點名衣物改色（「红色西装外套」）、圖2 換衣、全裸都成功，五個視角同步改；只寫「上衣」兩個種子都沒改到。
const SHEET_KEEP: &str = "【保持要求】\n以图1为待编辑原图，仅执行上面的修改要求。保持图1的人物身份、脸部、发型、身体比例、肩宽、腰胯比例、四肢长度、体型、站姿、表情、视角和四视图排版一致。\n四个视图呈现同一角色、同一套服装，服装的颜色、材质、剪裁与装饰在各视角对应，侧面和背面结构合理延续正面。局部特写与全身视图同步修改。\n未要求修改的内容保持原样，尽量延续图1的画风、光照与背景。不改变画面中的视图数量，不添加额外人物。";
const SHEET_REF: &str = "【有图2时】\n图2仅提供本次指定的服装或材质参考；人物身份、身材、姿势与构图仍以图1为准。若图2包含模特，不采用该模特的脸、发型、身材或姿势。衣服适配图1原有身体比例，宽松衣物可自然改变服装外轮廓。";

/// 四視圖編輯給 Qwen 的完整指令：本次修改要求＋保持要求（＋有圖2時的說明）
pub fn sheet_prompt(req: &str, has_ref: bool) -> String {
    let mut s = format!("【本次修改要求】\n{}\n\n{SHEET_KEEP}", req.trim());
    if has_ref {
        s.push_str("\n\n");
        s.push_str(SHEET_REF);
    }
    s
}

// ---------------------------------------------------------------- 差分、擴圖、修臉、去背
/// 差分（表情、動作）：一張角色圖、一個修改要求，Qwen 2.1 改圖重繪 1.0；保持要求照四視圖那份的寫法（簡體）
const DIFF_KEEP: &str = "【保持要求】\n以图1为待编辑原图，仅执行上面的修改要求。保持图1的人物身份、脸部特征、发型、发色、瞳色、服装、体型、画风、光照、镜头和背景一致；未要求修改的部分保持原样。不添加额外人物，不改变画面比例。";

/// 差分給 Qwen 的完整指令
pub fn diff_prompt(req: &str) -> String {
    format!("【本次修改要求】\n{}\n\n{DIFF_KEEP}", req.trim())
}

/// 擴圖時給 Qwen 2.1 的前綴（只進節點圖，不進圖庫記的提示詞）
const OUTPAINT_HINT: &str = "Extend the scene naturally into the empty gray borders so the whole frame is one seamless picture, with no gray areas or frames left.";

/// 修臉／修手用的偵測模型（ComfyUI 0.38 原生 SAM3_Detect；Comfy-Org/sam3.1，放 models\checkpoints）
pub const SAM3_CKPT: &str = "sam3.1_multiplex_fp16.safetensors";
/// 二次元專用人臉框偵測模型（UltralyticsDetectorProvider，放 models\ultralytics\bbox）
pub const FACE_BBOX_MODEL: &str = "bbox/99coins_anime_girl_face_box.pt";
/// SAM3 找每顆頭的詞：後面的「:8」＝最多 8 個（ComfyUI 的 SAM3 詞不加 :N 只回分數最高的 1 個，2026-11-17 查 sam3_clip._parse_prompts）
pub const HEAD_PROMPT: &str = "head:8";
/// SAM3 每個詞最多找幾個（修臉修手、預演台找人、漫畫找頭）
pub const DETECT_MAX: u32 = 8;
/// 去背模型（ComfyUI 0.38 原生 RemoveBackground；Comfy-Org/BiRefNet，放 models\background_removal）
pub const BG_MODEL: &str = "birefnet.safetensors";

/// SAM3 偵測：每個詞（face、hand…）各找一次，每個物件一張黑白遮罩（原圖尺寸、分數高的在前），
/// 存成 temp 的圖（PreviewImage，不進 output、不會被收進圖庫）
pub fn detect_graph(image: &str, words: &[&str], threshold: f64) -> Map<String, Value> {
    let mut g = Graph::new("anima");
    let ck = g.add("CheckpointLoaderSimple", json!({"ckpt_name": SAM3_CKPT}));
    let li = g.add("LoadImage", json!({"image": image}));
    for w in words {
        // 沒寫「:N」的詞 SAM3 只回分數最高的 1 個（ComfyUI sam3_clip._parse_prompts），一律補上限
        let w = if w.contains(':') { w.to_string() } else { format!("{w}:{DETECT_MAX}") };
        let cond = g.add("CLIPTextEncode", json!({"text": w, "clip": Graph::slot(&ck, 1)}));
        let det = g.add(
            "SAM3_Detect",
            json!({"model": ck, "image": li, "conditioning": cond, "threshold": threshold.clamp(0.05, 0.95), "refine_iterations": 2, "individual_masks": true}),
        );
        let mi = g.add("MaskToImage", json!({"mask": det}));
        g.add("PreviewImage", json!({"images": mi}));
    }
    g.nodes
}

/// 二次元專用人臉框偵測（階段 A）：UltralyticsDetectorProvider + BboxDetectorSEGS + ImpactSEGSToMaskList，
/// 每個偵測到的人臉輸出 1 張黑白框遮罩（0 張臉時 ImpactSEGSToMaskList 安全回傳全黑空遮罩）
pub fn face_bbox_detect_graph(image: &str, bbox_model: &str, threshold: f64) -> Map<String, Value> {
    let mut g = Graph::new("anima");
    let li = g.add("LoadImage", json!({"image": image}));
    let det = g.add("UltralyticsDetectorProvider", json!({"model_name": bbox_model}));
    let segs = g.add(
        "BboxDetectorSEGS",
        json!({
            "bbox_detector": det,
            "image": li,
            "threshold": threshold.clamp(0.05, 0.95),
            "dilation": 0,
            "crop_factor": 1.0,
            "drop_size": 10,
            "labels": "all"
        }),
    );
    let masks = g.add("ImpactSEGSToMaskList", json!({"segs": segs}));
    let mi = g.add("MaskToImage", json!({"mask": masks}));
    g.add("PreviewImage", json!({"images": mi}));
    g.nodes
}

/// SAM 3 框內精準分割（階段 B）：載入一次 SAM3_CKPT，對每個 YOLO 人臉框先加 padding 做局部 ImageCrop
/// 避免整張高解析豎圖被壓扁成 1008×1008 正方形造成雙眼特徵遺失，再透過 PrimitiveBoundingBox 餵給 SAM3_Detect，
/// 並回傳各框對應的原圖裁切區域 `(cx0, cy0, cw, ch)` 供後端貼回原圖座標
pub fn sam3_boxes_detect_graph(
    image: &str,
    boxes: &[(u32, u32, u32, u32)],
    iw: u32,
    ih: u32,
    threshold: f64,
) -> (Map<String, Value>, Vec<(u32, u32, u32, u32)>) {
    let mut g = Graph::new("anima");
    let ck = g.add("CheckpointLoaderSimple", json!({"ckpt_name": SAM3_CKPT}));
    let li = g.add("LoadImage", json!({"image": image}));
    let th = threshold.clamp(0.05, 0.95);
    let max_w = iw.max(1);
    let max_h = ih.max(1);
    let mut crops = Vec::with_capacity(boxes.len());
    for &(x, y, w, h) in boxes {
        let bw = w.max(1).min(max_w);
        let bh = h.max(1).min(max_h);
        let bx = x.min(max_w.saturating_sub(1));
        let by = y.min(max_h.saturating_sub(1));
        let pad = 32u32.max(bw.max(bh) / 2);
        let cx0 = bx.saturating_sub(pad);
        let cy0 = by.saturating_sub(pad);
        let cx1 = bx.saturating_add(bw).saturating_add(pad).min(max_w);
        let cy1 = by.saturating_add(bh).saturating_add(pad).min(max_h);
        let cw = cx1.saturating_sub(cx0).max(1);
        let ch = cy1.saturating_sub(cy0).max(1);
        let rx = bx.saturating_sub(cx0);
        let ry = by.saturating_sub(cy0);
        let rw = bw.min(cw.saturating_sub(rx)).max(1);
        let rh = bh.min(ch.saturating_sub(ry)).max(1);
        let crop = g.add("ImageCrop", json!({"image": li, "x": cx0, "y": cy0, "width": cw, "height": ch}));
        let bb = g.add("PrimitiveBoundingBox", json!({"x": rx, "y": ry, "width": rw, "height": rh}));
        let det = g.add(
            "SAM3_Detect",
            json!({
                "model": ck,
                "image": crop,
                "bboxes": bb,
                "threshold": th,
                "refine_iterations": 1,
                "individual_masks": true
            }),
        );
        let mi = g.add("MaskToImage", json!({"mask": det}));
        g.add("PreviewImage", json!({"images": mi}));
        crops.push((cx0, cy0, cw, ch));
    }
    (g.nodes, crops)
}

/// Qwen3-VL 4B 定位結果 → 高解析局部裁切 + SAM 3.1 框／點聯合精摳節點圖。
/// 每個定位區域先做適度外擴裁切，把原圖 bbox 與正負引導點平移為裁切區局部像素座標，
/// 透過 PrimitiveBoundingBox + PrimitiveString（positive_coords／negative_coords）送入原生 SAM3_Detect，
/// 且使用 individual_masks=false 確保 1 個定位區嚴格對應 1 張 PreviewImage，方便精準貼回原圖座標。
pub fn sam3_grounded_detect_graph(
    image: &str,
    regions: &[crate::pe::VlGroundingRegion],
    iw: u32,
    ih: u32,
    threshold: f64,
    use_points: bool,
    sam_label: Option<&str>,
) -> (Map<String, Value>, Vec<(u32, u32, u32, u32)>) {
    let mut g = Graph::new("anima");
    let ck = g.add("CheckpointLoaderSimple", json!({"ckpt_name": SAM3_CKPT}));
    let li = g.add("LoadImage", json!({"image": image}));
    let cond = sam_label
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|txt| g.add("CLIPTextEncode", json!({"text": txt, "clip": Graph::slot(&ck, 1)})));
    let th = threshold.clamp(0.05, 0.95);
    let max_w = iw.max(1);
    let max_h = ih.max(1);
    let mut crops = Vec::with_capacity(regions.len());

    for reg in regions {
        let (x, y, w, h) = reg.bbox;
        let bw = w.max(1).min(max_w);
        let bh = h.max(1).min(max_h);
        let bx = x.min(max_w.saturating_sub(1));
        let by = y.min(max_h.saturating_sub(1));
        let pad = 40u32.max(bw.max(bh) / 3);
        let cx0 = bx.saturating_sub(pad);
        let cy0 = by.saturating_sub(pad);
        let cx1 = bx.saturating_add(bw).saturating_add(pad).min(max_w);
        let cy1 = by.saturating_add(bh).saturating_add(pad).min(max_h);
        let cw = cx1.saturating_sub(cx0).max(1);
        let ch = cy1.saturating_sub(cy0).max(1);
        let rx = bx.saturating_sub(cx0);
        let ry = by.saturating_sub(cy0);
        let rw = bw.min(cw.saturating_sub(rx)).max(1);
        let rh = bh.min(ch.saturating_sub(ry)).max(1);

        let crop = g.add("ImageCrop", json!({"image": li, "x": cx0, "y": cy0, "width": cw, "height": ch}));
        let bb = g.add("PrimitiveBoundingBox", json!({"x": rx, "y": ry, "width": rw, "height": rh}));

        let mut det_inputs = json!({
            "model": ck,
            "image": crop,
            "bboxes": bb,
            "threshold": th,
            "refine_iterations": 2,
            "individual_masks": false
        });
        if let Some(c) = &cond {
            det_inputs["conditioning"] = c.clone();
        }
        if use_points {
            let to_local = |pts: &[(u32, u32)]| -> Vec<Value> {
                pts.iter()
                    .filter(|&&(px, py)| px >= cx0 && px < cx1 && py >= cy0 && py < cy1)
                    .map(|&(px, py)| json!({"x": px - cx0, "y": py - cy0}))
                    .collect()
            };
            let pos = to_local(&reg.pos_points);
            if !pos.is_empty() {
                let ps = g.add("PrimitiveString", json!({"value": Value::Array(pos).to_string()}));
                det_inputs["positive_coords"] = ps;
            }
            let neg = to_local(&reg.neg_points);
            if !neg.is_empty() {
                let ns = g.add("PrimitiveString", json!({"value": Value::Array(neg).to_string()}));
                det_inputs["negative_coords"] = ns;
            }
        }

        let det = g.add("SAM3_Detect", det_inputs);
        let mi = g.add("MaskToImage", json!({"mask": det}));
        g.add("PreviewImage", json!({"images": mi}));
        crops.push((cx0, cy0, cw, ch));
    }
    (g.nodes, crops)
}

/// SAM 修臉預設通用眼部精修提示詞（全修臉入口統一使用，聚焦眼睛與五官細節、杜絕全身／背景詞干擾）
pub const DEFAULT_FACE_DETAIL_PROMPT: &str = "detailed eyes, beautiful detailed eyes, crisp eyelashes, detailed face";
/// SAM 修手預設通用手部精修提示詞（全修手入口統一使用，聚焦手指結構與自然解剖、杜絕全身／背景詞干擾）
pub const DEFAULT_HAND_DETAIL_PROMPT: &str = "detailed hands, well-drawn hands, five fingers, natural finger anatomy, delicate fingers";

/// SAM 局部裁切重繪（修臉／修手）統一提示詞構建：一律採用「通用局部精修提示詞」邏輯，
/// 不混入原圖全身／服裝／背景詞；清空時自動兜底各自預設通用詞，Krea 2 另補齊專屬特寫保護尾句。
fn detail_prompt(fam: &str, part: &str, extra: &str, custom_prompt: Option<&str>) -> String {
    let is_hand = part == "hand";
    let default_core = if is_hand {
        DEFAULT_HAND_DETAIL_PROMPT
    } else {
        DEFAULT_FACE_DETAIL_PROMPT
    };
    let core = custom_prompt
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(default_core);
    let ex = extra.trim();
    let mut combined = if ex.is_empty() || core.to_lowercase().contains(&ex.to_lowercase()) {
        core.to_string()
    } else {
        format!("{core}, {ex}")
    };
    if fam == "krea2" {
        let low = combined.to_lowercase();
        if is_hand {
            if !low.contains("five well-proportioned fingers") {
                if !combined.ends_with(['.', '!', '?']) {
                    combined.push('.');
                }
                combined.push_str(" Close-up anime hand refinement, preserve original skin tone, sleeves, gloves, and pose, crisp anime lineart, smooth luminous skin shading, five well-proportioned fingers");
            }
        } else if !low.contains("no shadow crossing the face") {
            if !combined.ends_with(['.', '!', '?']) {
                combined.push('.');
            }
            combined.push_str(" Close-up anime face refinement, preserve original eye color, identity, hairstyle, and expression, crisp anime lineart, smooth luminous skin shading, soft even frontal fill light on the face, both eyes clearly lit and visible, no shadow crossing the face");
        }
    }
    combined
}

/// Krea 2 Turbo 低重繪幅度有效步數保障：確保 steps × denoise 至少達到 4 步，避免 8 步 × 0.3 僅 2~3 步導致五官糊化
fn detail_steps(p: &Value, fam: &str, denoise: f64) -> Option<Value> {
    if fam != "krea2" {
        return None;
    }
    let model = s(p.get("model"), "");
    if !crate::families::is_krea2_turbo_name(&model) && f(p.get("cfg"), 1.0) > 1.0 {
        return None;
    }
    let base = i(p.get("steps"), 8).max(1);
    if (base as f64) * denoise >= 4.0 {
        return None;
    }
    let needed = (4.0 / denoise.max(0.05)).ceil() as i64;
    Some(json!(needed.clamp(base, 16)))
}

/// 限制局部裁切區的 lanczos 最大虛拉倍率（單邊最多 2.0×、面積最多 4×），同時保底 512×512 且不縮小原裁切塊
fn detail_work_size(rw: i64, rh: i64, pixels: f64, step: i64) -> (i64, i64) {
    let area = (rw.max(1) * rh.max(1)) as f64;
    let max_up_pixels = (area * 4.0).max(512.0 * 512.0).max(area);
    let target = pixels.min(max_up_pixels);
    fit_pixels(rw, rh, target, step)
}

/// 把局部裁切區 `(cx0, cy0, cw, ch)` 的灰階遮罩還原貼回 `(iw, ih)` 全圖座標
pub fn paste_crop_mask(
    crop_mask: &image::GrayImage,
    crop: (u32, u32, u32, u32),
    iw: u32,
    ih: u32,
) -> image::GrayImage {
    let (cx0, cy0, cw, ch) = crop;
    let resized;
    let src = if crop_mask.dimensions() == (cw, ch) {
        crop_mask
    } else {
        resized = image::imageops::resize(crop_mask, cw, ch, image::imageops::FilterType::Nearest);
        &resized
    };
    let mut full = image::GrayImage::new(iw, ih);
    for (dx, dy, px) in src.enumerate_pixels() {
        let tx = cx0.saturating_add(dx);
        let ty = cy0.saturating_add(dy);
        if tx < iw && ty < ih {
            full.put_pixel(tx, ty, *px);
        }
    }
    full
}

/// 在指定人臉框內做雙向掃描線填洞：僅填補同時位於行與列有效白像素區間內的內部空洞（避免劉海遮擋把雙眼挖穿）
pub fn fill_mask_holes_in_box(img: &mut image::GrayImage, bx: (u32, u32, u32, u32)) {
    let (iw, ih) = img.dimensions();
    let x0 = bx.0.min(iw);
    let y0 = bx.1.min(ih);
    let x1 = bx.0.saturating_add(bx.2).min(iw);
    let y1 = bx.1.saturating_add(bx.3).min(ih);
    if x0 >= x1 || y0 >= y1 {
        return;
    }
    let w = (x1 - x0) as usize;
    let h = (y1 - y0) as usize;
    let mut row_min = vec![usize::MAX; h];
    let mut row_max = vec![0usize; h];
    let mut col_min = vec![usize::MAX; w];
    let mut col_max = vec![0usize; w];
    for dy in 0..h {
        for dx in 0..w {
            if img.get_pixel(x0 + dx as u32, y0 + dy as u32).0[0] > 127 {
                row_min[dy] = row_min[dy].min(dx);
                row_max[dy] = row_max[dy].max(dx);
                col_min[dx] = col_min[dx].min(dy);
                col_max[dx] = col_max[dx].max(dy);
            }
        }
    }
    for dy in 0..h {
        if row_min[dy] >= row_max[dy] {
            continue;
        }
        for dx in row_min[dy]..=row_max[dy] {
            if col_min[dx] < col_max[dx] && dy >= col_min[dx] && dy <= col_max[dx] {
                img.put_pixel(x0 + dx as u32, y0 + dy as u32, image::Luma([255]));
            }
        }
    }
}

/// 依 YOLO 人臉框產生柔和內切橢圓遮罩（完整罩住雙眼、鼻樑與嘴唇，貼回原圖比直角矩形更自然）
pub fn make_elliptical_box_mask(bx: (u32, u32, u32, u32), iw: u32, ih: u32) -> image::GrayImage {
    let mut out = image::GrayImage::new(iw, ih);
    let (x, y, w, h) = bx;
    if w == 0 || h == 0 || iw == 0 || ih == 0 {
        return out;
    }
    let cx = x as f64 + w as f64 * 0.5;
    let cy = y as f64 + h as f64 * 0.5;
    let rx = (w as f64 * 0.52).max(1.0);
    let ry = (h as f64 * 0.52).max(1.0);
    let x0 = (cx - rx).floor().max(0.0) as u32;
    let y0 = (cy - ry).floor().max(0.0) as u32;
    let x1 = (cx + rx).ceil().min(iw as f64) as u32;
    let y1 = (cy + ry).ceil().min(ih as f64) as u32;
    for py in y0..y1 {
        let ny = (py as f64 + 0.5 - cy) / ry;
        let ny2 = ny * ny;
        for px in x0..x1 {
            let nx = (px as f64 + 0.5 - cx) / rx;
            if nx * nx + ny2 <= 1.0 {
                out.put_pixel(px, py, image::Luma([255]));
            }
        }
    }
    out
}

/// 校驗 SAM3 輸出遮罩是否完整覆蓋人臉與雙眼區；殘缺（如挖空雙眼只剩月牙下巴）時退回柔和橢圓 YOLO 臉框
pub fn select_face_mask(
    sam_full: Option<image::GrayImage>,
    yolo_box: (u32, u32, u32, u32),
    iw: u32,
    ih: u32,
) -> image::GrayImage {
    let Some(mut sam) = sam_full else {
        return make_elliptical_box_mask(yolo_box, iw, ih);
    };
    fill_mask_holes_in_box(&mut sam, yolo_box);
    let bbox_ok = bbox_of(&sam)
        .map(|bb| (bb.2 - bb.0) as u64 * (bb.3 - bb.1) as u64 * 2000 >= iw as u64 * ih as u64)
        .unwrap_or(false);
    if !bbox_ok {
        return make_elliptical_box_mask(yolo_box, iw, ih);
    }
    let (bx, by, bw, bh) = yolo_box;
    let x0 = bx.min(iw);
    let y0 = by.min(ih);
    let x1 = bx.saturating_add(bw).min(iw);
    let y1 = by.saturating_add(bh).min(ih);
    if x0 >= x1 || y0 >= y1 {
        return make_elliptical_box_mask(yolo_box, iw, ih);
    }
    let mut box_white = 0u64;
    let box_total = (x1 - x0) as u64 * (y1 - y0) as u64;
    // 眼部核心區域：YOLO 框橫向中 20%~80%、縱向上 15%~60%
    let ex0 = x0 + ((x1 - x0) as f64 * 0.20) as u32;
    let ex1 = (x0 + ((x1 - x0) as f64 * 0.80) as u32).max(ex0 + 1).min(x1);
    let ey0 = y0 + ((y1 - y0) as f64 * 0.15) as u32;
    let ey1 = (y0 + ((y1 - y0) as f64 * 0.60) as u32).max(ey0 + 1).min(y1);
    let mut eye_white = 0u64;
    let eye_total = (ex1 - ex0) as u64 * (ey1 - ey0) as u64;
    for py in y0..y1 {
        for px in x0..x1 {
            if sam.get_pixel(px, py).0[0] > 127 {
                box_white += 1;
                if px >= ex0 && px < ex1 && py >= ey0 && py < ey1 {
                    eye_white += 1;
                }
            }
        }
    }
    let fill_ok = box_total > 0 && box_white * 100 >= box_total * 45;
    let eye_ok = eye_total > 0 && eye_white * 100 >= eye_total * 45;
    if fill_ok && eye_ok {
        sam
    } else {
        make_elliptical_box_mask(yolo_box, iw, ih)
    }
}

/// 一張黑白遮罩圖的白色外框（亮度 > 127）；用在 SAM3 讀回來的遮罩
pub fn bbox_of(img: &image::GrayImage) -> Option<(u32, u32, u32, u32)> {
    let (mut x0, mut y0, mut x1, mut y1) = (u32::MAX, u32::MAX, 0, 0);
    for (x, y, p) in img.enumerate_pixels() {
        if p.0[0] > 127 {
            x0 = x0.min(x);
            y0 = y0.min(y);
            x1 = x1.max(x + 1);
            y1 = y1.max(y + 1);
        }
    }
    (x0 < x1).then_some((x0, y0, x1, y1))
}

/// Qwen 2.1 Fun ControlNet（姿勢參考圖用）與參考圖在 ComfyUI input 底下的資料夾（MOSS 也用同一個資料夾的深度圖）
pub const POSE_CONTROLNET: &str = "qwen_image_2.1_fun_controlnet_union_int8_convrot.safetensors";
pub const POSE_INPUT: &str = "anima_pose";
/// MOSS 色彩／深度控制的轉接器（darask0/MOSS-Image-color-depth-control，Apache-2.0）：一般 LoRA 載入器掛在模型上，
/// 圖由 ComfyUI 0.43 內建的 MOSSImageControl 送進條件。精靈清單放在 loras\moss\
pub const MOSS_CONTROL_LORA: &str = "moss\\moss-color-depth-control.safetensors";

/// MOSS 色彩／深度控制要掛的轉接器（moss_control 開著，或姿勢參考圖帶了 adapter）：沒有＝None
fn moss_control_adapter(p: &Value) -> Option<String> {
    let mc = p.get("moss_control").filter(|c| truthy(Some(c)) && truthy(c.get("enabled")) && truthy(c.get("image")));
    let pose = p.get("pose_control").and_then(|pc| pc.get("adapter")).and_then(Value::as_str).filter(|a| !a.is_empty());
    match (mc, pose) {
        (Some(c), _) => Some(c.get("adapter").and_then(Value::as_str).filter(|a| !a.is_empty()).unwrap_or(MOSS_CONTROL_LORA).to_string()),
        (None, Some(a)) => Some(a.to_string()),
        _ => None,
    }
}

/// MOSS 色彩／深度控制：參考圖 → 深度圖（DA3，近＝白，跟 Anima 深度控制同一套）＋色塊圖（模糊後減成幾種顏色：顏色只當區塊編號）→
/// MOSSImageControl 包住正負條件。官方建議：真實照片的圖 end 1.0；3D 人偶這類合成圖 0.5（前一半步數定構圖，後面讓模型畫表面）
fn moss_control(g: &mut Graph, p: &Value, pos: Ref, neg: Ref, w: i64, h: i64) -> (Ref, Ref) {
    let empty = json!({});
    let pose_depth = p.get("pose_control").filter(|pc| pc.get("adapter").and_then(Value::as_str).is_some_and(|a| !a.is_empty()))
        .and_then(|pc| pc.get("depth")).and_then(Value::as_str).filter(|x| !x.is_empty());
    let mc = p.get("moss_control").filter(|c| truthy(Some(c)) && truthy(c.get("enabled")) && truthy(c.get("image")));
    let (mut kw, depth_img, color_img) = match (mc, pose_depth) {
        (Some(c), _) => {
            let want = |k: &str| c.get(k).map(|v| truthy(Some(v))).unwrap_or(true);
            let depth = want("depth").then(|| control_image(g, &json!({"image": c["image"], "preprocess": "depth"}), w, h));
            let color = want("color").then(|| {
                let li = g.add("LoadImage", json!({"image": c["image"]}));
                let src = g.scale(&li, w, h, "center", "lanczos");
                let bl = g.add("ImageBlur", json!({"image": src, "blur_radius": 15, "sigma": 6.0}));
                g.add("ImageQuantize", json!({"image": bl, "colors": i(c.get("colors"), 8).clamp(2, 32), "dither": "none"}))
            });
            (json!({"strength": f(c.get("strength"), 1.0), "start_percent": 0.0, "end_percent": f(c.get("end"), 1.0)}), depth, color)
        }
        (None, Some(file)) => {
            let li = g.add("LoadImage", json!({"image": format!("{POSE_INPUT}/{file}")}));
            let pc = p.get("pose_control").unwrap_or(&empty);
            let depth = Some(g.scale(&li, w, h, "center", "lanczos"));
            (json!({"strength": f(pc.get("strength"), 1.0), "start_percent": 0.0, "end_percent": f(pc.get("end"), 0.5)}), depth, None)
        }
        (None, None) => return (pos, neg),
    };
    let vae = g.vae();
    kw["positive"] = pos;
    kw["negative"] = neg;
    kw["vae"] = vae;
    if let Some(d) = depth_img {
        kw["depth_map"] = d;
    }
    if let Some(c) = color_img {
        kw["color_map"] = c;
    }
    let ctl = g.add("MOSSImageControl", kw);
    (Graph::slot(&ctl, 0), Graph::slot(&ctl, 1))
}

#[allow(clippy::too_many_arguments)]
fn sample(
    g: &mut Graph,
    model: &Ref,
    pos: &Ref,
    neg: &Ref,
    latent: &Ref,
    p: &Value,
    seed: i64,
    denoise: f64,
    steps: Option<&Value>,
    size: (i64, i64),
) -> Ref {
    let model_name = s(p.get("model"), "").to_lowercase();
    let official = g.family == "qwen21" && is_official_qwen21_turbo(p);
    if official || (g.family == "qwen21" && model_name.contains("turbo")) {
        // 蒸餾模型對排程很敏感：官方 Turbo 用官方的 8 步，Noct Q Turbo（Viggle）用作者的 ManualSigmas
        let guider = g.add(
            "CFGGuider",
            json!({"model": model, "positive": pos, "negative": neg, "cfg": f(p.get("cfg"), 0.0)}),
        );
        let noise = g.add("RandomNoise", json!({"noise_seed": seed}));
        let sampler = g.add(
            "KSamplerSelect",
            json!({"sampler_name": raw(p, "sampler", json!("euler"))}),
        );
        let sigmas = g.add(
            "ManualSigmas",
            json!({"sigmas": if official { official_turbo_sigmas(denoise) } else { turbo_sigmas(size.0, size.1, denoise) }}),
        );
        return g.add("SamplerCustomAdvanced", json!({"noise": noise, "guider": guider, "sampler": sampler, "sigmas": sigmas, "latent_image": latent}));
    }
    let st = if truthy(steps) {
        i(steps, 0)
    } else {
        i(p.get("steps"), 0)
    };
    let scheduler = s(p.get("scheduler"), "simple");
    if g.moss() && is_moss_turbo(p) && scheduler == "simple" {
        if let Some(sig_str) = moss_turbo_sigmas(st, denoise) {
            // MOSS-Image-Base Turbo v1.1 官方推薦工作流：BasicGuider(CFG<=1)／CFGGuider + ManualSigmas(tail-dense p=1.4) + SamplerCustomAdvanced
            let cfg = f(p.get("cfg"), 1.0);
            let guider = if cfg <= 1.0 {
                g.add("BasicGuider", json!({"model": model, "conditioning": pos}))
            } else {
                g.add(
                    "CFGGuider",
                    json!({"model": model, "positive": pos, "negative": neg, "cfg": cfg}),
                )
            };
            let noise = g.add("RandomNoise", json!({"noise_seed": seed}));
            let sampler = g.add(
                "KSamplerSelect",
                json!({"sampler_name": raw(p, "sampler", json!("euler"))}),
            );
            let sigmas = g.add("ManualSigmas", json!({"sigmas": sig_str}));
            return g.add(
                "SamplerCustomAdvanced",
                json!({"noise": noise, "guider": guider, "sampler": sampler, "sigmas": sigmas, "latent_image": latent}),
            );
        }
    }
    g.add("KSampler", json!({
        "model": model, "positive": pos, "negative": neg, "latent_image": latent, "seed": seed, "steps": st,
        "cfg": f(p.get("cfg"), 0.0), "sampler_name": raw(p, "sampler", json!("euler")),
        "scheduler": raw(p, "scheduler", json!("simple")), "denoise": denoise,
    }))
}

fn control_image(g: &mut Graph, c: &Value, w: i64, h: i64) -> Ref {
    let mut img = g.add("LoadImage", json!({"image": c.get("image")}));
    let pre_model = c
        .get("preprocess_model")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|x| !x.is_empty());
    match s(c.get("preprocess"), "none") {
        "canny" => {
            img = g.add("Canny", json!({"image": img, "low_threshold": f(c.get("low"), 0.17), "high_threshold": f(c.get("high"), 0.45)}));
        }
        "depth" => {
            let dm = g.add(
                "LoadDA3Model",
                json!({"model_name": pre_model.unwrap_or(DEPTH_MODEL), "weight_dtype": "default"}),
            );
            let geo = g.add("DA3Inference", json!({"da3_model": dm, "image": img, "resolution": 504, "resize_method": "upper_bound_resize", "mode": "mono"}));
            img = g.add("DA3Render", json!({"da3_geometry": geo, "output": "depth", "output.normalization": "v2_style", "output.apply_sky_clip": false}));
        }
        "depth_anything" => {
            img = g.add(
                "DepthAnythingPreprocessor",
                json!({"image": img, "ckpt_name": pre_model.unwrap_or(DEPTH_ANYTHING_MODEL), "resolution": 512}),
            );
        }
        "pose" => {
            // 照 ComfyUI 官方藍圖「Image to Pose Map (SDPose Multi-Person)」：先框人、每個框各抽一次骨架，再畫成 DWPose 那種彩色骨架圖。
            // 藍圖的框人用 RT-DETR，這裡改用修臉已經在用的 SAM3（少下載一個模型）；一個人都沒框到時 SDPose 自己改抽整張圖。
            // 不畫腳尖：Anima 的 pose LLLite 是拿 easy_dwpose 的圖訓練的，只有身體、手、臉。
            let sam = g.add("CheckpointLoaderSimple", json!({"ckpt_name": SAM3_CKPT}));
            let who = g.add("CLIPTextEncode", json!({"text": "person", "clip": Graph::slot(&sam, 1)}));
            let det = g.add("SAM3_Detect", json!({"model": sam, "image": img, "conditioning": who, "threshold": 0.4, "refine_iterations": 0, "individual_masks": true}));
            let sp = g.add("CheckpointLoaderSimple", json!({"ckpt_name": pre_model.unwrap_or(SDPOSE_CKPT)}));
            let kp = g.add("SDPoseKeypointExtractor", json!({"model": sp, "vae": Graph::slot(&sp, 2), "image": img, "batch_size": 1, "bboxes": Graph::slot(&det, 1)}));
            img = g.add("SDPoseDrawKeypoints", json!({"keypoints": kp, "draw_body": true, "draw_hands": true, "draw_face": true, "draw_feet": false,
                                                       "stick_width": 4, "face_point_size": 2, "score_threshold": 0.5, "draw_head": true}));
        }
        _ => {}
    }
    if truthy(c.get("invert")) {
        img = g.add("ImageInvert", json!({"image": img}));
    }
    g.scale(&img, w, h, "center", "lanczos")
}

fn control_list(g: &mut Graph, p: &Value, w: i64, h: i64) -> Vec<Lllite> {
    if g.family != "anima" {
        return vec![];
    }
    // 構圖控制：一張（物件）或疊好幾張（陣列，例如深度＋骨架），依序接在模型上
    let items = match p.get("control") {
        Some(Value::Array(a)) => a.clone(),
        Some(c) => vec![c.clone()],
        None => vec![],
    };
    let mut out = vec![];
    for c in items.iter().filter(|c| truthy(Some(c)) && truthy(c.get("enabled")) && truthy(c.get("image"))) {
        let img = control_image(g, c, w, h);
        let kind = s(c.get("type"), "any");
        let patch = c
            .get("model")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|x| !x.is_empty())
            .unwrap_or_else(|| lllite(kind))
            .to_string();
        out.push(Lllite {
            patch,
            img,
            mask: None,
            strength: f(c.get("strength"), 1.0),
            start: f(c.get("start"), 0.0),
            end: f(c.get("end"), 1.0),
            remap: kind == "depth_remap",
        });
    }
    // 體位庫的姿勢參考圖（3D 人偶的深度圖＋骨架）：深度 LLLite 鎖住兩個人的輪廓和前後，姿勢 LLLite 分出哪隻是左手右腳。
    // 2026-10-28 實測：只掛骨架太弱（作者也說 pose 那顆比較弱），深度圖才拉得動雙人體位；Anima 熟的體位（背後式）不掛反而最好
    if let Some(pc) = p.get("pose_control").filter(|v| v.is_object()) {
        for (k, st, end) in [("depth", f(pc.get("depth_strength"), 0.8), f(pc.get("depth_end"), 0.6)),
                             ("pose", f(pc.get("pose_strength"), 1.0), f(pc.get("pose_end"), 1.0))] {
            let Some(file) = pc.get(k).and_then(Value::as_str).filter(|x| !x.is_empty()) else {
                continue;
            };
            let li = g.add("LoadImage", json!({"image": format!("{POSE_INPUT}/{file}")}));
            let img = g.scale(&li, w, h, "center", "lanczos");
            out.push(Lllite {
                patch: lllite(k).to_string(),
                img,
                mask: None,
                strength: st,
                start: 0.0,
                end,
                remap: false,
            });
        }
    }
    out
}

#[allow(clippy::too_many_arguments)]
fn hires(
    g: &mut Graph,
    image: Ref,
    p: &Value,
    model: &Ref,
    pos: &Ref,
    neg: &Ref,
    seed: i64,
    w: i64,
    h: i64,
    lay: Option<&Layout>,
    negative: &str,
) -> (Ref, i64, i64) {
    let empty = json!({});
    let hf = p.get("hires").filter(|v| truthy(Some(v))).unwrap_or(&empty);
    if !truthy(hf.get("enabled")) {
        return (image, w, h);
    }
    let st = if g.family == "qwen21" { 32 } else { 16 };
    let sc = f(hf.get("scale"), 1.5);
    let (ww, hh) = (snap(w as f64 * sc, st, 256), snap(h as f64 * sc, st, 256));
    // 版面框的座標是像素：放大後要照新尺寸重算一次。
    // 重算出來的是全新的正面條件：開著 MOSS 色彩／深度控制時要照新尺寸重新包一次，
    // 不然第二段變成「正面沒控制、負面還帶著第一段的控制」（2026-11-13 審查）
    let (pos, neg) = &match lay {
        Some(l) => {
            let t = g.text(&l.prompt(ww, hh));
            if moss_control_adapter(p).is_some() {
                let n = g.neg_text(&t, negative, f(p.get("cfg"), 0.0));
                moss_control(g, p, t, n, ww, hh)
            } else {
                (t, neg.clone())
            }
        }
        None => (pos.clone(), neg.clone()),
    };
    let up = g.add(
        "UpscaleModelLoader",
        json!({"model_name": raw(hf, "upscaler", json!("4x-AnimeSharp.safetensors"))}),
    );
    let img = g.add(
        "ImageUpscaleWithModel",
        json!({"upscale_model": up, "image": image}),
    );
    let img = g.scale(&img, ww, hh, "disabled", "lanczos");
    let lat = g.encode(&img, ww, hh);
    let smp = sample(
        g,
        model,
        pos,
        neg,
        &lat,
        p,
        seed + 1,
        f(hf.get("denoise"), 0.4),
        hf.get("steps"),
        (ww, hh),
    );
    (g.decode(&smp, ww, hh), ww, hh)
}

pub(crate) fn image_size(path: &Path) -> R<(i64, i64)> {
    image::image_dimensions(path)
        .map(|(w, h)| (w as i64, h as i64))
        .map_err(|_| {
            GraphError(format!(
                "找不到輸入圖片：{}",
                path.file_name()
                    .map(|n| n.to_string_lossy().to_string())
                    .unwrap_or_default()
            ))
        })
}

/// 遮罩的白色區域外框 (x0, y0, x1, y1)，跟 PIL getbbox 一樣右下角不含；沒塗東西回傳 None
fn mask_bbox(path: &Path) -> R<Option<(i64, i64, i64, i64)>> {
    let img = image::open(path).map_err(|_| GraphError("讀不到遮罩圖".into()))?;
    let rgb = img.to_rgb8();
    let (mut x0, mut y0, mut x1, mut y1) = (i64::MAX, i64::MAX, -1i64, -1i64);
    for (x, y, px) in rgb.enumerate_pixels() {
        // PIL convert("L")：L = (R*19595 + G*38470 + B*7471 + 0x8000) >> 16
        let l = (px[0] as u32 * 19595 + px[1] as u32 * 38470 + px[2] as u32 * 7471 + 0x8000) >> 16;
        if l > 127 {
            let (x, y) = (x as i64, y as i64);
            x0 = x0.min(x);
            y0 = y0.min(y);
            x1 = x1.max(x);
            y1 = y1.max(y);
        }
    }
    Ok(if x1 < 0 {
        None
    } else {
        Some((x0, y0, x1 + 1, y1 + 1))
    })
}

/// 回傳 (nodes, info)。info 是實際使用的提示詞、種子、尺寸，存進圖庫。
pub fn build(p: &Value, input_dir: &Path, seed_offset: i64) -> R<(Map<String, Value>, Value)> {
    // 內建影片 2026-10-30 起是 MiniMax H3（h3::build，經 server\api_h3.rs），LTX 的節點圖拿掉了
    if s(p.get("mode"), "") == "video" {
        return err("內建影片改用 MiniMax H3，請從「動起來」或導演台送出");
    }
    let seed = i(p.get("seed"), 0) + seed_offset;
    let mut rng = PyRandom::new(seed);
    let mut prompt = expand_wildcards(s(p.get("prompt"), ""), &mut rng);
    let negative = expand_wildcards(s(p.get("negative"), ""), &mut rng);
    let mode = s(p.get("mode"), "txt2img").to_string();
    let mut fam = p
        .get("family")
        .and_then(|v| v.as_str())
        .filter(|x| !x.is_empty())
        .unwrap_or("anima")
        .to_string();
    let q = fam == "qwen21";
    let step = if q { 32 } else { 16 };
    let mut g = Graph::new(&fam);
    g.moss_4b = s(p.get("moss_te"), "") == "4b";
    g.krea2_uwu = fam == "krea2" && s(p.get("model"), "").to_lowercase().contains("uwu");
    let inp = |name: &Value| input_dir.join(name.as_str().unwrap_or(""));
    let empty = json!({});

    let (img, w, h);
    match mode.as_str() {
        "txt2img" => {
            let (w0, h0) = (
                snap(f(p.get("width"), 0.0), step, 256),
                snap(f(p.get("height"), 0.0), step, 256),
            );
            let cl = control_list(&mut g, p, w0, h0);
            let model = model_chain(&mut g, p, cl);
            let lay = if g.moss() { Layout::from_params(p, &prompt, &mut rng) } else { None };
            let (pos, neg) = if q {
                let (a, b, _) = g.qtext(&prompt, &negative, &[]);
                (a, b)
            } else {
                let t = lay.as_ref().map_or_else(|| prompt.clone(), |l| l.prompt(w0, h0));
                let pos = g.text(&t);
                let neg = g.neg_text(&pos, &negative, f(p.get("cfg"), 0.0));
                (pos, neg)
            };
            let (pos, neg) = if g.moss() { moss_control(&mut g, p, pos, neg, w0, h0) } else { (pos, neg) };
            // 姿勢參考圖（MOSS）：MOSS 沒有 ControlNet，改成從 3D 人偶的深度圖出發、重繪 0.95（Qwen 2.1 走 model_chain 裡的 Fun ControlNet）。
            // 2026-10-17 實測（E:\AI\moss_test\exp_replace.py p1／p2）：0.95 是寫實照片、姿勢和鏡頭跟著深度圖；0.85 會留下深度圖的平塗和黑底
            let pose_depth = p
                .get("pose_control")
                .and_then(|pc| pc.get("depth"))
                .and_then(Value::as_str)
                .filter(|x| g.moss() && !x.is_empty())
                // 有色彩／深度控制轉接器：深度圖走 MOSSImageControl（上面），從空白畫
                .filter(|_| !p["pose_control"].get("adapter").and_then(Value::as_str).is_some_and(|a| !a.is_empty()));
            let (lat, denoise) = match pose_depth {
                Some(file) => {
                    let li = g.add("LoadImage", json!({"image": format!("{POSE_INPUT}/{file}")}));
                    let src = g.scale(&li, w0, h0, "center", "lanczos");
                    (g.encode(&src, w0, h0), f(p["pose_control"].get("denoise"), 0.95))
                }
                None => (g.empty_latent(w0, h0), 1.0),
            };
            let smp = sample(
                &mut g,
                &model,
                &pos,
                &neg,
                &lat,
                p,
                seed,
                denoise,
                None,
                (w0, h0),
            );
            let im = g.decode(&smp, w0, h0);
            (img, w, h) = hires(&mut g, im, p, &model, &pos, &neg, seed, w0, h0, lay.as_ref(), &negative);
        }
        "krea2_hybrid" => {
            // Krea 2 Hybrid 雙模型接力採樣（官方推薦：Raw 前段帶 CFG 定構圖 + Turbo 後段免 CFG 精修）
            // 兩段皆套用 ModelSamplingFlux(base_shift=shift, max_shift=shift, width=w0, height=h0)，
            // 並使用同一種子與排程透過兩個 KSamplerAdvanced 接力完成。
            g.family = "krea2".to_string();
            fam = "krea2".to_string();
            let kh = p.get("krea2_hybrid").filter(|v| v.is_object()).unwrap_or(&empty);
            let raw_model = s(kh.get("raw_model"), "").trim().to_string();
            let turbo_model = s(kh.get("turbo_model"), "").trim().to_string();
            if raw_model.is_empty() || turbo_model.is_empty() {
                return err("Krea 2 Hybrid 缺少 Raw 模型或 Turbo 模型");
            }
            g.krea2_uwu = turbo_model.to_lowercase().contains("uwu") || raw_model.to_lowercase().contains("uwu");
            let (w0, h0) = (
                snap(f(p.get("width"), 1728.0), 16, 256),
                snap(f(p.get("height"), 2304.0), 16, 256),
            );
            let total_steps = i(kh.get("steps").or_else(|| p.get("steps")), 8).clamp(2, 100);
            let split_step = i(kh.get("split_step"), 2).clamp(1, total_steps - 1);
            let raw_cfg = f(kh.get("raw_cfg"), 2.5);
            let turbo_cfg = f(kh.get("turbo_cfg"), 1.0);
            let shift = f(kh.get("shift"), 1.15);
            let sampler_name = s(p.get("sampler"), "euler");
            let scheduler_name = s(p.get("scheduler"), "simple");

            let build_krea2_stage = |g: &mut Graph, model_name: &str| -> Ref {
                let mut m = g.add(
                    "UNETLoader",
                    json!({"unet_name": model_name, "weight_dtype": "default"}),
                );
                if let Some(Value::Array(ls)) = p.get("loras") {
                    for l in ls {
                        let enabled = l.get("enabled").map(|v| truthy(Some(v))).unwrap_or(true);
                        let st = f(l.get("strength"), 1.0);
                        if enabled && st != 0.0 {
                            m = g.add(
                                "LoraLoaderModelOnly",
                                json!({"model": m, "lora_name": l.get("name"), "strength_model": st}),
                            );
                        }
                    }
                }
                g.add(
                    "ModelSamplingFlux",
                    json!({
                        "model": m,
                        "max_shift": shift,
                        "base_shift": shift,
                        "width": w0,
                        "height": h0,
                    }),
                )
            };

            let m_raw = build_krea2_stage(&mut g, &raw_model);
            let m_turbo = build_krea2_stage(&mut g, &turbo_model);
            let pos = g.text(&prompt);
            let neg_raw = g.text("");
            let neg_turbo = if turbo_cfg <= 1.0 {
                g.add("ConditioningZeroOut", json!({"conditioning": pos}))
            } else {
                neg_raw.clone()
            };
            let lat0 = g.empty_latent(w0, h0);
            let lat1 = g.add(
                "KSamplerAdvanced",
                json!({
                    "model": m_raw,
                    "add_noise": "enable",
                    "noise_seed": seed,
                    "steps": total_steps,
                    "cfg": raw_cfg,
                    "sampler_name": sampler_name,
                    "scheduler": scheduler_name,
                    "positive": pos,
                    "negative": neg_raw,
                    "latent_image": lat0,
                    "start_at_step": 0,
                    "end_at_step": split_step,
                    "return_with_leftover_noise": "enable",
                }),
            );
            let lat2 = g.add(
                "KSamplerAdvanced",
                json!({
                    "model": m_turbo,
                    "add_noise": "disable",
                    "noise_seed": seed,
                    "steps": total_steps,
                    "cfg": turbo_cfg,
                    "sampler_name": sampler_name,
                    "scheduler": scheduler_name,
                    "positive": pos,
                    "negative": neg_turbo,
                    "latent_image": lat1,
                    "start_at_step": split_step,
                    "end_at_step": total_steps,
                    "return_with_leftover_noise": "disable",
                }),
            );
            img = g.decode(&lat2, w0, h0);
            w = w0;
            h = h0;
        }
        "img2img" => {
            let init = p.get("init_image").cloned().unwrap_or(Value::Null);
            let (ow, oh) = image_size(&inp(&init))?;
            let edit = if g.moss() { moss_edit_format(p)? } else { None };
            let size_mode = s(p.get("size_mode"), "auto");
            let req_w = f(p.get("width"), 0.0);
            let req_h = f(p.get("height"), 0.0);
            let use_original = size_mode == "original"
                || (size_mode != "auto" && (req_w <= 0.0 || req_h <= 0.0));
            let (w0, h0) = if size_mode == "auto" {
                // MOSS 照指令改圖：參考圖約 0.5MP（edit_pixels 可改）。參考圖的鍵值每層都存、正負各一份，
                // 1MP 時約 4GB，8GB 顯卡會開始搬記憶體、一步一分鐘多（2026-10-30 實測 768×1344）；0.5MP 一步約 4 秒
                let px = if edit.is_some() { or_f(p, "edit_pixels", 512.0 * 1024.0) } else { or_f(p, "pixels", if q { QWEN21_PIXELS } else { 1024.0 * 1536.0 }) };
                fit_pixels(ow, oh, px, step)
            } else if use_original {
                (
                    snap(ow as f64, step, 256),
                    snap(oh as f64, step, 256),
                )
            } else {
                (
                    snap(req_w, step, 256),
                    snap(req_h, step, 256),
                )
            };
            let li = g.add("LoadImage", json!({"image": init}));
            let src = if use_original && w0 == ow && h0 == oh {
                li
            } else {
                g.scale(&li, w0, h0, "center", "lanczos")
            };
            let cl = control_list(&mut g, p, w0, h0);
            let model = model_chain(&mut g, p, cl);
            // 照指令改圖從空白畫，參考圖只走條件：重繪固定 1
            let denoise = if edit.is_some() { 1.0 } else { f(p.get("denoise"), if q { 1.0 } else { 0.6 }) };
            let lay = if g.moss() && edit.is_none() { Layout::from_params(p, &prompt, &mut rng) } else { None };
            let (pos, neg, lat);
            if let Some(fmt) = &edit {
                (pos, neg, lat) = g.moss_edit_text(&prompt, &negative, fmt, std::slice::from_ref(&src), w0, h0);
            } else if q {
                let (a, b, e) = g.qtext(&prompt, &negative, std::slice::from_ref(&src));
                pos = a;
                neg = b;
                // 1.0：照參考圖整張重畫（官方改圖流程）；低於 1：從原圖像素出發
                lat = if denoise >= 0.999 {
                    e
                } else {
                    g.encode(&src, w0, h0)
                };
            } else {
                pos = g.text(&lay.as_ref().map_or_else(|| prompt.clone(), |l| l.prompt(w0, h0)));
                neg = g.neg_text(&pos, &negative, f(p.get("cfg"), 0.0));
                lat = g.encode(&src, w0, h0);
            }
            let smp = sample(
                &mut g,
                &model,
                &pos,
                &neg,
                &lat,
                p,
                seed,
                denoise.min(1.0),
                None,
                (w0, h0),
            );
            let im = g.decode(&smp, w0, h0);
            (img, w, h) = hires(&mut g, im, p, &model, &pos, &neg, seed, w0, h0, lay.as_ref(), &negative);
        }
        "inpaint" | "outpaint" => {
            // 擴圖＝局部重繪的特例：ImagePadForOutpaint 把畫布往外補灰、外圈當遮罩（往原圖內羽化），整張重畫遮罩那圈
            let outpaint = mode == "outpaint";
            let init = p.get("init_image").cloned().unwrap_or(Value::Null);
            let mask_name = p.get("mask").cloned().unwrap_or(Value::Null);
            let (mut ow, mut oh) = image_size(&inp(&init))?;
            let ip = p
                .get("inpaint")
                .filter(|v| truthy(Some(v)))
                .unwrap_or(&empty);
            let (orig, full_mask);
            if outpaint {
                let op = p.get("outpaint").filter(|v| v.is_object()).unwrap_or(&empty);
                // 節點要 8 的倍數：往上取
                let side = |k: &str| (i(op.get(k), 0).clamp(0, 2048) + 7) / 8 * 8;
                let (l, t, r, b) = (side("left"), side("top"), side("right"), side("bottom"));
                if l + t + r + b == 0 {
                    return err("擴圖：至少要選一邊往外擴");
                }
                let li = g.add("LoadImage", json!({"image": init}));
                let feather = i(op.get("feather"), 40).clamp(0, 400);
                let pad = g.add(
                    "ImagePadForOutpaint",
                    json!({"image": li, "left": l, "top": t, "right": r, "bottom": b, "feathering": feather}),
                );
                orig = pad.clone();
                full_mask = Graph::slot(&pad, 1);
                (ow, oh) = (ow + l + r, oh + t + b);
                if ow * oh > 4096 * 4096 {
                    return err("擴圖後超過 4096×4096，請把往外擴的像素改小");
                }
            } else {
                orig = g.add("LoadImage", json!({"image": init}));
                full_mask = g.add(
                    "LoadImageMask",
                    json!({"image": mask_name, "channel": "red"}),
                );
            }
            let ip_method = s(
                ip.get("method"),
                if g.moss() || g.krea2() { "anypaint" } else { "lllite" },
            );
            if !outpaint && (g.moss() || g.krea2()) && matches!(ip_method, "" | "anypaint" | "dedicated") {
                // MOSS / Krea 2 統一 AnyPaint 管線（yijunwang2 + alexw5702-afk）：
                // 逐時間步鎖定非遮罩區像素，不走 ImageCompositeMasked 貼回；未手動掛載對應 AnyPaint LoRA 時自動補掛
                let is_krea2 = g.krea2();
                let mut wmask = full_mask.clone();
                let grow = i(ip.get("grow"), 8);
                if grow != 0 {
                    wmask = g.add(
                        "GrowMask",
                        json!({"mask": wmask, "expand": grow, "tapered_corners": true}),
                    );
                }
                let boundary = i(ip.get("boundary_redraw_px"), 32).clamp(0, 256);
                let prep_cls = if is_krea2 { "Krea2AnyPaintPrepare" } else { "MOSSAnyPaintPrepare" };
                let prep = g.add(
                    prep_cls,
                    json!({
                        "source": orig,
                        "generated_mask": wmask,
                        "left": 0,
                        "top": 0,
                        "right": 0,
                        "bottom": 0,
                        "reference_max_edge": 384,
                        "boundary_redraw_px": boundary,
                    }),
                );
                let mut model = model_chain(&mut g, p, vec![]);
                let (lora_key, lora_default) = if is_krea2 {
                    ("krea2_anypaint", KREA2_ANYPAINT_LORA)
                } else {
                    ("moss_anypaint", MOSS_ANYPAINT_LORA)
                };
                if !has_anypaint_lora(p, lora_key) {
                    model = g.add(
                        "LoraLoaderModelOnly",
                        json!({"model": model, "lora_name": lora_default, "strength_model": 1.0}),
                    );
                }
                let patch_cls = if is_krea2 { "Krea2AnyPaintModelPatch" } else { "MOSSAnyPaintModelPatch" };
                model = g.add(patch_cls, json!({"model": model, "kv_cache": true}));
                let clip = g.clip();
                let vae = g.vae();
                let enc_cls = if is_krea2 { "Krea2AnyPaintEncode" } else { "MOSSAnyPaintEncode" };
                let mut enc_inputs = json!({
                    "clip": clip,
                    "prompt": prompt,
                    "vae": vae,
                    "semantic_reference": Graph::slot(&prep, 0),
                    "known_image": Graph::slot(&prep, 1),
                    "keep_mask": Graph::slot(&prep, 3),
                });
                if is_krea2 {
                    enc_inputs["vlm_reference"] = json!(true);
                }
                let enc = g.add(enc_cls, enc_inputs);
                let pos = Graph::slot(&enc, 0);
                let lat = Graph::slot(&enc, 1);
                let neg = g.neg_text(&pos, &negative, f(p.get("cfg"), 0.0));
                let smp = sample(
                    &mut g,
                    &model,
                    &pos,
                    &neg,
                    &lat,
                    p,
                    seed,
                    1.0,
                    None,
                    (ow, oh),
                );
                img = g.decode(&smp, ow, oh);
                (w, h) = (ow, oh);
            } else {
            let (rx, ry, rw, rh, region, rmask);
            if !outpaint && s(ip.get("area"), "") == "masked" {
                let Some(bb) = mask_bbox(&inp(&mask_name))? else {
                    return err("遮罩是空的，請先在圖上塗出要重繪的區域");
                };
                let pad = i(ip.get("padding"), 64).clamp(0, 1024);
                let (x0, y0) = ((bb.0 - pad).max(0), (bb.1 - pad).max(0));
                let (x1, y1) = (ow.min(bb.2 + pad), oh.min(bb.3 + pad));
                (rx, ry, rw, rh) = (x0, y0, x1 - x0, y1 - y0);
                region = g.add(
                    "ImageCrop",
                    json!({"image": orig, "width": rw, "height": rh, "x": rx, "y": ry}),
                );
                let mi = g.add("MaskToImage", json!({"mask": full_mask}));
                let crop = g.add(
                    "ImageCrop",
                    json!({"image": mi, "width": rw, "height": rh, "x": rx, "y": ry}),
                );
                rmask = g.add("ImageToMask", json!({"channel": "red", "image": crop}));
            } else {
                (rx, ry, rw, rh) = (0, 0, ow, oh);
                region = orig.clone();
                rmask = full_mask.clone();
            }
            let (w0, h0) = fit_pixels(rw, rh, f(ip.get("pixels"), 1024.0 * 1024.0).clamp(256.0 * 256.0, 4096.0 * 4096.0), step);
            let work = g.scale(&region, w0, h0, "disabled", "lanczos");
            let mut wmask = g.mask_scale(&rmask, w0, h0);
            let grow = i(ip.get("grow"), 8);
            if grow != 0 {
                let expand = 1i64.max((grow as f64 * w0 as f64 / rw as f64).trunc() as i64);
                wmask = g.add(
                    "GrowMask",
                    json!({"mask": wmask, "expand": expand, "tapered_corners": true}),
                );
            }
            let mut lll = vec![];
            if matches!(s(ip.get("method"), "lllite"), "" | "lllite" | "dedicated") && g.family == "anima" {
                lll.push(Lllite {
                    patch: lllite("inpaint").to_string(),
                    img: work.clone(),
                    mask: Some(wmask.clone()),
                    strength: f(ip.get("strength"), 1.0),
                    start: 0.0,
                    end: 1.0,
                    remap: false,
                });
            }
            let model = model_chain(&mut g, p, lll);
            // Qwen 2.1：整塊區域當參考圖，重繪處才接得上周圍（擴圖時它會照參考圖把灰邊畫出來：補一句叫它延伸場景）
            let (pos, neg) = if q {
                let qp = if outpaint { format!("{OUTPAINT_HINT} {prompt}") } else { prompt.clone() };
                let (a, b, _) = g.qtext(&qp, &negative, std::slice::from_ref(&work));
                (a, b)
            } else {
                let pos = g.text(&prompt);
                let neg = g.neg_text(&pos, &negative, f(p.get("cfg"), 0.0));
                (pos, neg)
            };
            let enc = g.encode(&work, w0, h0);
            let lat = g.add("SetLatentNoiseMask", json!({"samples": enc, "mask": wmask}));
            let smp = sample(
                &mut g,
                &model,
                &pos,
                &neg,
                &lat,
                p,
                seed,
                f(p.get("denoise"), 1.0),
                None,
                (w0, h0),
            );
            let out = g.decode(&smp, w0, h0);
            // 縮回原尺寸後貼回原圖：遮罩外的像素完全保留，邊緣用模糊遮罩過渡
            let out = g.scale(&out, rw, rh, "disabled", "lanczos");
            let cmask = if grow != 0 {
                g.add(
                    "GrowMask",
                    json!({"mask": rmask, "expand": grow, "tapered_corners": true}),
                )
            } else {
                rmask.clone()
            };
            let cmask = g.mask_blur(&cmask, i(ip.get("blur"), 12));
            img = g.add("ImageCompositeMasked", json!({"destination": orig, "source": out, "x": rx, "y": ry, "resize_source": false, "mask": cmask}));
            (w, h) = (ow, oh);
            }
        }
        "multiref" => {
            // 多圖參考並行兩條路線：
            // 1. edit_lora（編輯 LoRA）：僅支援 MOSS-Image（TextEncodeMOSSImageEdit）與 Krea 2（ComfyUI-Krea2-StyleTransfer）
            // 2. snapref（SnapRef）：僅支援 MOSS-Image（AnimaMossSnapRef，1～4 張直出，可選 BiRefNet 自動去背）
            let ref_engine = match s(p.get("ref_engine"), "edit_lora") {
                "snapref" => "snapref",
                _ => "edit_lora",
            };
            if ref_engine == "snapref" {
                if !g.moss() {
                    return err("SnapRef 多圖參考僅支援 MOSS-Image 模型");
                }
            } else if !g.moss() && !g.krea2() {
                return err("編輯 LoRA 多圖參考僅支援 MOSS-Image 與 Krea 2 模型");
            }
            let refs: Vec<&Value> = match p.get("refs") {
                Some(Value::Array(a)) => a
                    .iter()
                    .filter(|r| truthy(r.get("image")))
                    .take(10)
                    .collect(),
                _ => vec![],
            };
            if refs.is_empty() {
                return err("請先加入至少一張參考圖");
            }
            if ref_engine == "snapref" && refs.len() > 4 {
                return err("SnapRef 多圖參考最多支援 4 張參考圖，請移除多餘參考圖");
            }
            if ref_engine != "snapref" && g.krea2() && refs.len() > 2 {
                return err("Krea 2 風格參考（ComfyUI-Krea2-StyleTransfer）最多支援 2 張參考圖，請移除多餘參考圖");
            }
            let auto = if ref_engine == "snapref" {
                s(p.get("size_mode"), "fixed") == "auto"
            } else {
                s(p.get("size_mode"), "auto") == "auto"
            };
            let (w0, h0) = if auto {
                let (rw0, rh0) = image_size(&inp(&refs[0]["image"]))?;
                fit_pixels(rw0, rh0, or_f(p, "pixels", 1024.0 * 1024.0), step)
            } else {
                (
                    snap(f(p.get("width"), 1024.0), step, 256),
                    snap(f(p.get("height"), 1024.0), step, 256),
                )
            };
            let (model, pos, neg, lat) = if ref_engine == "snapref" {
                let mut model = model_chain(&mut g, p, vec![]);
                let vae = g.vae();
                let sr = p.get("snapref").filter(|v| v.is_object()).unwrap_or(&empty);
                let strength = f(sr.get("strength"), 1.0).clamp(0.0, 2.0);
                let fidelity = f(sr.get("fidelity"), 1.0).clamp(0.0, 1.0);
                let rembg_on = sr.get("rembg").map(|v| truthy(Some(v))).unwrap_or(true);
                let adapter = s(sr.get("adapter"), MOSS_SNAPREF_ADAPTER);
                let bg_model = if rembg_on {
                    Some(g.add(
                        "LoadBackgroundRemovalModel",
                        json!({"bg_removal_name": s(p.get("bg_model"), BG_MODEL)}),
                    ))
                } else {
                    None
                };
                let mut kw = Map::new();
                kw.insert("model".into(), model);
                kw.insert("vae".into(), vae);
                kw.insert(
                    "adapter".into(),
                    json!(if adapter.is_empty() { MOSS_SNAPREF_ADAPTER } else { adapter }),
                );
                kw.insert("strength".into(), json!(strength));
                kw.insert("fidelity".into(), json!(fidelity));
                for (idx, r) in refs.iter().take(4).enumerate() {
                    let li = g.add("LoadImage", json!({"image": r["image"]}));
                    kw.insert(format!("image_{}", idx + 1), li.clone());
                    if let Some(bm) = &bg_model {
                        let m = g.add("RemoveBackground", json!({"bg_removal_model": bm, "image": li}));
                        kw.insert(format!("mask_{}", idx + 1), m);
                    }
                }
                model = g.add("AnimaMossSnapRef", Value::Object(kw));
                let pos = g.text(&prompt);
                let neg = g.neg_text(&pos, &negative, f(p.get("cfg"), 0.0));
                let lat = g.empty_latent(w0, h0);
                (model, pos, neg, lat)
            } else if g.krea2() {
                let mut model = model_chain(&mut g, p, vec![]);
                let lat = g.empty_latent(w0, h0);
                let pos = g.text(&prompt);
                let neg = g.neg_text(&pos, &negative, f(p.get("cfg"), 0.0));
                let vae = g.vae();
                let ks = p.get("krea2_style").filter(|v| v.is_object()).unwrap_or(&empty);
                let st_mode = match s(ks.get("mode"), "recommended") {
                    "custom" => "custom",
                    _ => "recommended",
                };
                let fit = match s(ks.get("fit"), "crop") {
                    "contain" => "contain",
                    "stretch" => "stretch",
                    _ => "crop",
                };
                let style_str = f(ks.get("style_strength"), 1.0).clamp(0.0, 2.0);
                let ref_k = f(ks.get("ref_k_strength"), 1.06).clamp(0.0, 5.0);
                let mut ref_lats = vec![];
                for r in &refs {
                    let li = g.add("LoadImage", json!({"image": r["image"]}));
                    let rl = g.add(
                        "Krea2StyleReference",
                        json!({"vae": vae, "target_latent": lat, "reference_image": li, "fit": fit, "upscale_method": "lanczos"}),
                    );
                    ref_lats.push(rl);
                }
                if ref_lats.len() == 1 {
                    model = g.add(
                        "Krea2StyleTransfer",
                        json!({
                            "model": model,
                            "reference_latent": ref_lats[0],
                            "ref_conditioning": pos,
                            "mode": st_mode,
                            "style_strength": style_str,
                            "value_adain_strength": 0.65,
                            "ref_value_mix": 1.0,
                            "ref_k_strength": ref_k,
                            "rf_mode": "flowturbo_pc",
                            "gamma": 0.5,
                            "beta": 2.5,
                            "high_scale_start": 1.04,
                            "high_scale_end": 0.0,
                            "low_scale_start": 1.0,
                            "low_scale_end": 1.10,
                            "adain_strength": 0.85,
                            "blocks": "7-27"
                        }),
                    );
                } else {
                    let primary = if s(ks.get("primary_reference"), "1") == "2" { "2" } else { "1" };
                    let ratio = f(ks.get("first_phase_ratio"), 0.75).clamp(0.05, 0.95);
                    let style_refs = g.add(
                        "Krea2TwoStyleReferences",
                        json!({"reference_latent_1": ref_lats[0], "reference_latent_2": ref_lats[1]}),
                    );
                    model = g.add(
                        "Krea2TwoStyleTransfer",
                        json!({
                            "model": model,
                            "style_refs": style_refs,
                            "ref_conditioning": pos,
                            "mode": st_mode,
                            "primary_reference": primary,
                            "style_strength": style_str,
                            "ref_k_1": ref_k,
                            "ref_k_2": ref_k,
                            "stage_focus": 0.85,
                            "ref_value_mix": 1.0,
                            "low_scale_end": 1.10,
                            "rf_mode": "flowturbo_pc",
                            "gamma": 0.5,
                            "beta": 2.5,
                            "high_scale_start": 1.04,
                            "high_scale_end": 0.0,
                            "low_scale_start": 1.0,
                            "adain_strength": 0.85,
                            "blocks": "7-27",
                            "first_phase_ratio": ratio
                        }),
                    );
                }
                (model, pos, neg, lat)
            } else {
                let mut imgs = vec![];
                for (k, r) in refs.iter().enumerate() {
                    let (tw, th) = if k == 0 && auto {
                        (w0, h0)
                    } else {
                        let (iw, ih) = image_size(&inp(&r["image"]))?;
                        fit_pixels(iw, ih, or_f(p, "ref_pixels", 512.0 * 1024.0), step)
                    };
                    let li = g.add("LoadImage", json!({"image": r["image"]}));
                    imgs.push(g.scale(&li, tw, th, "center", "lanczos"));
                }
                let model = model_chain(&mut g, p, vec![]);
                let fmt = moss_multiref_format(p)?;
                prompt = moss_ref_prompt(&prompt, &fmt);
                let (pos, neg, lat) = g.moss_edit_text(&prompt, &negative, &fmt, &imgs, w0, h0);
                (model, pos, neg, lat)
            };
            let smp = sample(
                &mut g,
                &model,
                &pos,
                &neg,
                &lat,
                p,
                seed,
                1.0,
                None,
                (w0, h0),
            );
            img = g.decode(&smp, w0, h0);
            (w, h) = (w0, h0);
        }
        "headswap" => {
            // 漫畫修角色只換頭（2026-11-16）：SAM3 找頭 → AnimaHeadCrop 裁頭放大 → Qwen 多圖參考（<image1>＝頭部裁切）
            // 只在頭部遮罩裡重畫（SetLatentNoiseMask）→ AnimaHeadStitch 對齊顏色貼回原圖；節點在 resources\extras\anima_comic_nodes
            if !q {
                return err("多圖參考只支援 Qwen 2.1 模型（Noct Q），請先在「模型」換成 Qwen 2.1");
            }
            let init = p.get("init_image").cloned().unwrap_or(Value::Null);
            let (ow, oh) = image_size(&inp(&init))?;
            // refs 空的＝只改頭部（補表情），<image1> 一張圖
            let refs: Vec<&Value> = p.get("refs").and_then(Value::as_array).into_iter().flatten().filter(|r| truthy(r.get("image"))).take(9).collect();
            let hd = p.get("head").filter(|v| v.is_object()).unwrap_or(&empty);
            let pixels = f(hd.get("pixels"), QWEN21_PIXELS).clamp(256.0 * 256.0, 2048.0 * 2048.0);
            let src = g.add("LoadImage", json!({"image": init}));
            // head.mask＝已經挑好的那顆頭（input 裡的黑白遮罩，比對參考圖挑的）；沒給才在這裡跑 SAM3、照 index 挑
            let (det, index) = match hd.get("mask").and_then(Value::as_str).filter(|m| !m.is_empty()) {
                Some(m) => (g.add("LoadImageMask", json!({"image": m, "channel": "red"})), 0),
                None => {
                    let sam = g.add("CheckpointLoaderSimple", json!({"ckpt_name": SAM3_CKPT}));
                    let word = g.add("CLIPTextEncode", json!({"text": s(hd.get("word"), HEAD_PROMPT), "clip": Graph::slot(&sam, 1)}));
                    let det = g.add(
                        "SAM3_Detect",
                        json!({"model": sam, "image": src, "conditioning": word, "threshold": f(hd.get("threshold"), 0.35).clamp(0.05, 0.95),
                               "refine_iterations": 2, "individual_masks": true}),
                    );
                    (det, i(hd.get("index"), 0).clamp(0, 16))
                }
            };
            let crop = g.add(
                "AnimaHeadCrop",
                json!({"image": src, "masks": det, "index": index, "context": f(hd.get("context"), 0.6).clamp(0.0, 3.0),
                       "pixels": pixels as i64, "grow": i(hd.get("grow"), 16).clamp(0, 128), "blur": i(hd.get("blur"), 12).clamp(0, 128)}),
            );
            let mut imgs = vec![crop.clone()];
            for r in &refs {
                let (iw, ih) = image_size(&inp(&r["image"]))?;
                let (tw, th) = fit_pixels(iw, ih, or_f(p, "ref_pixels", 512.0 * 1024.0), step);
                let li = g.add("LoadImage", json!({"image": r["image"]}));
                imgs.push(g.scale(&li, tw, th, "center", "lanczos"));
            }
            let model = model_chain(&mut g, p, vec![]);
            let (pos, neg, _) = g.qtext(&prompt, &negative, &imgs);
            // 裁切的實際尺寸要到 ComfyUI 裡才知道（約 pixels 個像素），編碼／解碼照 pixels 判斷要不要分塊
            let side = pixels.sqrt() as i64;
            let enc = g.encode(&crop, side, side);
            let lat = g.add("SetLatentNoiseMask", json!({"samples": enc, "mask": Graph::slot(&crop, 1)}));
            let smp = sample(&mut g, &model, &pos, &neg, &lat, p, seed, 1.0, None, (side, side));
            let fixed = g.decode(&smp, side, side);
            img = g.add(
                "AnimaHeadStitch",
                json!({"image": src, "fixed": fixed, "mask": Graph::slot(&crop, 1), "stitch": Graph::slot(&crop, 2), "color_match": true}),
            );
            (w, h) = (ow, oh);
        }
        "strip" => {
            // 一鍵脫衣：Qwen 2.1 改圖脫掉 →（可選）Anima 低重繪精修 →（可選）只把改到的地方貼回 Qwen 那張
            let init = p.get("init_image").cloned().unwrap_or(Value::Null);
            let (ow, oh) = image_size(&inp(&init))?;
            let st = p.get("strip").filter(|v| v.is_object()).unwrap_or(&empty);
            // 改圖指令和精修 tag 由內容補丁算好塞進 params（server::api_gen::prepare），graph 本身不含露骨文字
            // 生成頁選的是 Qwen 模型就用它（連同步數、CFG、LoRA）；不然用官方 Turbo，LoRA 留給 Anima 精修那段
            let qp = edit_qwen_params(p, &fam);
            g.switch_family("qwen21");
            let (w0, h0) = fit_pixels(ow, oh, QWEN21_PIXELS, 32);
            let li = g.add("LoadImage", json!({"image": init}));
            // 拉伸、不裁切：最後再拉回原尺寸，構圖一點都不少
            let src = g.scale(&li, w0, h0, "disabled", "lanczos");
            let qprompt = s(st.get("qwen_prompt"), "").to_string();
            let qmodel = model_chain(&mut g, &qp, vec![]);
            let (qpos, qneg, qlat) = g.qtext(&qprompt, "", std::slice::from_ref(&src));
            let qs = sample(&mut g, &qmodel, &qpos, &qneg, &qlat, &qp, seed, 1.0, None, (w0, h0));
            let qimg = g.decode(&qs, w0, h0);
            let refine = st.get("refine").map(|v| truthy(Some(v))).unwrap_or(true);
            let (out, ow2, oh2) = if !refine {
                (qimg, w0, h0)
            } else {
                // 精修：Anima Turbo 8 步、CFG 1；生成頁是 Anima 時，它掛的 LoRA（畫風）一起用
                let rmodel = s(st.get("refine_model"), STRIP_REFINE).to_string();
                let turbo = rmodel.to_lowercase().contains("turbo");
                let ap = json!({
                    "model": rmodel, "turbo_lora": !turbo, "steps": if turbo { 8 } else { 10 }, "cfg": 1,
                    "sampler": "euler", "scheduler": "simple",
                    "loras": if fam == "anima" { p.get("loras").cloned().unwrap_or(json!([])) } else { json!([]) },
                });
                g.switch_family("anima");
                let (aw, ah) = fit_pixels(w0, h0, 1024.0 * 1536.0, 16);
                let qup = g.scale(&qimg, aw, ah, "disabled", "lanczos");
                let amodel = model_chain(&mut g, &ap, vec![]);
                // 不用生成頁的提示詞框：那裡常留著上一張的服裝 tag，精修會把衣服畫回去
                let tags = s(st.get("refine_tags"), "");
                let apos = g.text(tags);
                let aneg = g.text("");
                let alat = g.encode(&qup, aw, ah);
                let den = f(st.get("refine_denoise"), 0.35).clamp(0.1, 0.8);
                let asmp = sample(&mut g, &amodel, &apos, &aneg, &alat, &ap, seed, den, None, (aw, ah));
                let rimg = g.decode(&asmp, aw, ah);
                let merged = if st.get("merge").map(|v| truthy(Some(v))).unwrap_or(true) {
                    // 改到的地方＝原圖和 Qwen 結果任一色版差超過門檻；先縮一點去掉線條錯位的雜點，再撐大、縮回補洞，最後柔化邊緣
                    let diff = g.add("ImageBlend", json!({"image1": src, "image2": qimg, "blend_factor": 1.0, "blend_mode": "difference"}));
                    let th = f(st.get("threshold"), 0.15);
                    let mut m: Option<Ref> = None;
                    for ch in ["red", "green", "blue"] {
                        let c = g.add("ImageToMask", json!({"image": diff, "channel": ch}));
                        let t = g.add("ThresholdMask", json!({"mask": c, "value": th}));
                        m = Some(match m {
                            None => t,
                            Some(prev) => g.add("MaskComposite", json!({"destination": prev, "source": t, "x": 0, "y": 0, "operation": "or"})),
                        });
                    }
                    let mut m = m.unwrap();
                    for e in [-2, 20, -14] {
                        m = g.add("GrowMask", json!({"mask": m, "expand": e, "tapered_corners": true}));
                    }
                    let m = g.mask_blur(&m, 6);
                    let m = g.mask_scale(&m, aw, ah);
                    g.add("ImageCompositeMasked", json!({"destination": qup, "source": rimg, "x": 0, "y": 0, "resize_source": false, "mask": m}))
                } else {
                    rimg
                };
                (merged, aw, ah)
            };
            // 輸出回到原圖尺寸（2026-10-29 實測 832×1216 的原圖出來變 1024×1536，長寬比差 2.5%）；太大的原圖照比例縮到 STRIP_MAX_OUT
            let (tw, th) = if ow * oh <= STRIP_MAX_OUT { (ow, oh) } else { fit_pixels(ow, oh, STRIP_MAX_OUT as f64, 8) };
            img = if (ow2, oh2) != (tw, th) { g.scale(&out, tw, th, "disabled", "lanczos") } else { out };
            (w, h) = (tw, th);
            prompt = qprompt;
            fam = "qwen21".into();
        }
        "sheet" => {
            // 四視圖編輯：圖1＝角色設定稿（構圖、尺寸照它），圖2＝可選的服裝參考；Qwen 改圖重繪 1.0
            let init = p.get("init_image").cloned().unwrap_or(Value::Null);
            let (ow, oh) = image_size(&inp(&init))?;
            let sh = p.get("sheet").filter(|v| v.is_object()).unwrap_or(&empty);
            let req = s(sh.get("req"), "").trim().to_string();
            if req.is_empty() {
                return err("請先寫「修改要求」（或從常用要求挑一個）");
            }
            let qp = edit_qwen_params(p, &fam);
            g.switch_family("qwen21");
            let (w0, h0) = fit_pixels(ow, oh, 1280.0 * 1280.0, 32);
            let li = g.add("LoadImage", json!({"image": init}));
            let mut imgs = vec![g.scale(&li, w0, h0, "center", "lanczos")];
            let rf = sh.get("ref").filter(|v| truthy(Some(v))).cloned();
            if let Some(rf) = &rf {
                let (rw, rh) = image_size(&inp(rf))?;
                let (tw, th) = fit_pixels(rw, rh, 1024.0 * 1024.0, 32);
                let ri = g.add("LoadImage", json!({"image": rf}));
                imgs.push(g.scale(&ri, tw, th, "center", "lanczos"));
            }
            let sp = sheet_prompt(&req, rf.is_some());
            let model = model_chain(&mut g, &qp, vec![]);
            let (pos, neg, lat) = g.qtext(&sp, "", &imgs);
            let smp = sample(&mut g, &model, &pos, &neg, &lat, &qp, seed, 1.0, None, (w0, h0));
            img = g.decode(&smp, w0, h0);
            (w, h) = (w0, h0);
            prompt = sp;
            fam = "qwen21".into();
        }
        "diff" => {
            // 差分：一張角色圖改表情／動作，Qwen 2.1 改圖重繪 1.0（生成頁不是 Qwen 時用官方 Turbo）
            let init = p.get("init_image").cloned().unwrap_or(Value::Null);
            let (ow, oh) = image_size(&inp(&init))?;
            let req = p.get("diff").map(|d| s(d.get("req"), "")).unwrap_or("").trim().to_string();
            if req.is_empty() {
                return err("差分：請先選或寫一個要改的表情／動作");
            }
            let qp = edit_qwen_params(p, &fam);
            g.switch_family("qwen21");
            let (w0, h0) = fit_pixels(ow, oh, QWEN21_PIXELS, 32);
            let li = g.add("LoadImage", json!({"image": init}));
            let src = g.scale(&li, w0, h0, "center", "lanczos");
            let dp = diff_prompt(&req);
            let model = model_chain(&mut g, &qp, vec![]);
            let (pos, neg, lat) = g.qtext(&dp, "", std::slice::from_ref(&src));
            let smp = sample(&mut g, &model, &pos, &neg, &lat, &qp, seed, 1.0, None, (w0, h0));
            img = g.decode(&smp, w0, h0);
            (w, h) = (w0, h0);
            prompt = dp;
            fam = "qwen21".into();
        }
        "detail" => {
            // 修臉／修手：/api/detail 先用 SAM3 找出每個物件的遮罩（存在 input），這裡每個遮罩各裁一塊、放大重畫、貼回；
            // 一段接一段（下一段的底圖是上一段貼好的），共用同一組模型，不用 LLLite（低重繪不需要）
            let init = p.get("init_image").cloned().unwrap_or(Value::Null);
            let (ow, oh) = image_size(&inp(&init))?;
            let dt = p.get("detail").filter(|v| v.is_object()).unwrap_or(&empty);
            let masks: Vec<Value> = dt
                .get("masks")
                .and_then(Value::as_array)
                .into_iter()
                .flatten()
                .filter(|m| truthy(Some(m)))
                .take(8)
                .cloned()
                .collect();
            if masks.is_empty() {
                return err("修細節：沒有偵測到要修的地方");
            }
            let den = f(p.get("denoise"), 0.4).clamp(0.05, 1.0);
            let grow = i(dt.get("grow"), 8).clamp(0, 64);
            let blur = i(dt.get("blur"), 8).clamp(0, 64);
            let pixels = f(dt.get("pixels"), 1024.0 * 1024.0).clamp(256.0 * 256.0, 1536.0 * 1536.0);
            let what = s(dt.get("what"), "face");
            let extra = s(dt.get("extra"), "").trim();
            let face_prompt = dt.get("face_prompt").and_then(Value::as_str);
            let hand_prompt = dt.get("hand_prompt").and_then(Value::as_str);
            let face_text = detail_prompt(&fam, "face", extra, face_prompt);
            let hand_text = detail_prompt(&fam, "hand", extra, hand_prompt);
            let step_override = detail_steps(p, &fam, den);
            let model = model_chain(&mut g, p, vec![]);
            let cfg = f(p.get("cfg"), 0.0);
            let mut shared_face: Option<(Ref, Ref)> = None;
            let mut shared_hand: Option<(Ref, Ref)> = None;
            let mut cur = g.add("LoadImage", json!({"image": init}));
            for (k, m) in masks.iter().enumerate() {
                let Some(bb) = mask_bbox(&inp(m))? else {
                    continue;
                };
                // 外框四周多留一點（物件越大留越多），重畫時才看得到周圍、接得上
                let pad = 24.max((bb.2 - bb.0).max(bb.3 - bb.1) / 3);
                let (x0, y0) = ((bb.0 - pad).max(0), (bb.1 - pad).max(0));
                let (x1, y1) = (ow.min(bb.2 + pad), oh.min(bb.3 + pad));
                let (rw, rh) = (x1 - x0, y1 - y0);
                let region = g.add("ImageCrop", json!({"image": cur, "width": rw, "height": rh, "x": x0, "y": y0}));
                let lm = g.add("LoadImageMask", json!({"image": m, "channel": "red"}));
                let mi = g.add("MaskToImage", json!({"mask": lm}));
                let crop = g.add("ImageCrop", json!({"image": mi, "width": rw, "height": rh, "x": x0, "y": y0}));
                let rmask = g.add("ImageToMask", json!({"channel": "red", "image": crop}));
                let (w0, h0) = detail_work_size(rw, rh, pixels, step);
                let work = g.scale(&region, w0, h0, "disabled", "lanczos");
                let mut wmask = g.mask_scale(&rmask, w0, h0);
                if grow > 0 {
                    let expand = 1i64.max((grow as f64 * w0 as f64 / rw as f64).trunc() as i64);
                    wmask = g.add("GrowMask", json!({"mask": wmask, "expand": expand, "tapered_corners": true}));
                }
                let is_hand = what == "hand"
                    || (what == "both" && m.as_str().map(|s| s.contains("_h")).unwrap_or(false));
                let part_text = if is_hand { &hand_text } else { &face_text };
                let (pos, neg) = if q {
                    let (a, b, _) = g.qtext(part_text, &negative, std::slice::from_ref(&work));
                    (a, b)
                } else if is_hand {
                    shared_hand
                        .get_or_insert_with(|| {
                            let pos = g.text(&hand_text);
                            (pos.clone(), g.neg_text(&pos, &negative, cfg))
                        })
                        .clone()
                } else {
                    shared_face
                        .get_or_insert_with(|| {
                            let pos = g.text(&face_text);
                            (pos.clone(), g.neg_text(&pos, &negative, cfg))
                        })
                        .clone()
                };
                let enc = g.encode(&work, w0, h0);
                let lat = g.add("SetLatentNoiseMask", json!({"samples": enc, "mask": wmask}));
                let smp = sample(&mut g, &model, &pos, &neg, &lat, p, seed + k as i64, den, step_override.as_ref(), (w0, h0));
                let out = g.decode(&smp, w0, h0);
                let out = g.scale(&out, rw, rh, "disabled", "lanczos");
                let cmask = if grow > 0 {
                    g.add("GrowMask", json!({"mask": rmask, "expand": grow, "tapered_corners": true}))
                } else {
                    rmask.clone()
                };
                let cmask = g.mask_blur(&cmask, blur);
                cur = g.add(
                    "ImageCompositeMasked",
                    json!({"destination": cur, "source": out, "x": x0, "y": y0, "resize_source": false, "mask": cmask}),
                );
            }
            img = cur;
            (w, h) = (ow, oh);
        }
        "rembg" => {
            // 一鍵去背：BiRefNet 出前景遮罩 → 當透明度接回原圖（官方藍圖 Remove Background (BiRefNet) 的接法），存成透明 PNG
            let init = p.get("init_image").cloned().unwrap_or(Value::Null);
            let (ow, oh) = image_size(&inp(&init))?;
            let li = g.add("LoadImage", json!({"image": init}));
            let bm = g.add("LoadBackgroundRemovalModel", json!({"bg_removal_name": s(p.get("bg_model"), BG_MODEL)}));
            let m = g.add("RemoveBackground", json!({"bg_removal_model": bm, "image": li}));
            let inv = g.add("InvertMask", json!({"mask": m}));
            img = g.add("JoinImageWithAlpha", json!({"image": li, "alpha": inv}));
            (w, h) = (ow, oh);
        }
        "upscale" => {
            // 固定執行順序：2. AI 精修細節（原解析度整圖擴散重繪）→ 3. 模型放大 → 4. N 卡放大
            // （1.1 SAM 修臉與 1.2 SAM 修手於此之前由 /api/detail 接力完成）
            let init = p.get("init_image").cloned().unwrap_or(Value::Null);
            let (ow, oh) = image_size(&inp(&init))?;
            let up = p
                .get("upscale")
                .filter(|v| truthy(Some(v)))
                .unwrap_or(&empty);
            let refine_on = truthy(up.get("refine"));
            let model_on = up.get("model_on").map(|v| truthy(Some(v))).unwrap_or(true);
            let nv_on = truthy(up.get("nv_on"));
            if !refine_on && !model_on && !nv_on {
                return err("請至少開啟「AI 精修細節」、「模型放大」或「N 卡放大」其中一項");
            }
            let mut im = g.add("LoadImage", json!({"image": init}));
            let (mut w0, mut h0) = (ow, oh);
            if refine_on {
                let den = f(up.get("denoise"), 0.3).clamp(0.05, 1.0);
                let step_override = detail_steps(p, &fam, den);
                let model = model_chain(&mut g, p, vec![]);
                let (pos, neg) = if q {
                    let (a, b, _) = g.qtext(&prompt, &negative, &[]);
                    (a, b)
                } else {
                    let pos = g.text(&prompt);
                    let neg = g.neg_text(&pos, &negative, f(p.get("cfg"), 0.0));
                    (pos, neg)
                };
                let lat = g.encode(&im, w0, h0);
                let smp = sample(
                    &mut g,
                    &model,
                    &pos,
                    &neg,
                    &lat,
                    p,
                    seed,
                    den,
                    step_override.as_ref(),
                    (w0, h0),
                );
                im = g.decode(&smp, w0, h0);
            }
            if model_on {
                let st = if q { 32 } else { 8 };
                let sc = f(up.get("scale"), 2.0);
                let (tw, th) = (snap(w0 as f64 * sc, st, 64), snap(h0 as f64 * sc, st, 64));
                let loader = g.add(
                    "UpscaleModelLoader",
                    json!({"model_name": raw(up, "upscaler", json!("4x-AnimeSharp.safetensors"))}),
                );
                let up_im = g.add(
                    "ImageUpscaleWithModel",
                    json!({"upscale_model": loader, "image": im}),
                );
                im = g.scale(&up_im, tw, th, "disabled", "lanczos");
                w0 = tw;
                h0 = th;
            }
            if nv_on {
                let nv_sc = f(up.get("nv_scale"), 2.0).clamp(1.0, 4.0);
                let nv_q = raw(up, "nv_quality", json!("ULTRA"));
                im = g.add(
                    "RTXVideoSuperResolution",
                    json!({
                        "images": im,
                        "resize_type": "scale by multiplier",
                        "resize_type.scale": nv_sc,
                        "quality": nv_q
                    }),
                );
                let nv_style = s(up.get("nv_style"), "");
                if !nv_style.is_empty() && nv_style != "none" {
                    im = g.add(
                        "DLSS5NeuralRender",
                        json!({
                            "images": im,
                            "style": nv_style,
                            "intensity": f(up.get("nv_intensity"), 1.0).clamp(0.0, 1.0),
                            "local_tone": f(up.get("nv_local_tone"), 1.0).clamp(0.0, 1.0),
                            "local_struct": f(up.get("nv_local_struct"), 1.0).clamp(0.0, 1.0),
                            "output_view": "处理",
                            "output_mix": f(up.get("nv_output_mix"), 1.0).clamp(0.0, 1.0),
                            "gpu_gen": "Auto"
                        }),
                    );
                }
                w0 = snap(w0 as f64 * nv_sc, 8, 64);
                h0 = snap(h0 as f64 * nv_sc, 8, 64);
            }
            (img, w, h) = (im, w0, h0);
        }
        other => return err(format!("未知的模式：{other}")),
    }
    g.add(
        "SaveImage",
        json!({"images": img, "filename_prefix": format!("AnimaWeb/{mode}")}),
    );
    let info = json!({"prompt": prompt, "negative": negative, "seed": seed, "width": w, "height": h, "mode": mode, "family": fam});
    Ok((g.nodes, info))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn moss_txt2img_graph() {
        let dir = std::env::temp_dir();
        let p = json!({"mode": "txt2img", "family": "moss", "model": "moss_image_sft_int8_convrot.safetensors", "prompt": "a cat", "negative": "",
                       "seed": 1, "width": 1024, "height": 1024, "steps": 50, "cfg": 3, "sampler": "euler", "scheduler": "sgm_uniform"});
        let (n, info) = build(&p, &dir, 0).unwrap();
        let by = |c: &str| n.values().find(|v| v["class_type"] == c).cloned();
        let clip = by("CLIPLoader").unwrap();
        assert_eq!(clip["inputs"]["type"], "moss_image");
        assert_eq!(clip["inputs"]["clip_name"], MOSS_TE);
        assert_eq!(by("VAELoader").unwrap()["inputs"]["vae_name"], MOSS_VAE);
        assert!(by("EmptyFlux2LatentImage").is_some() && by("EmptyLatentImage").is_none());
        assert_eq!(by("ModelSamplingAuraFlow").unwrap()["inputs"]["shift"], 5.0);
        assert!(by("ModelSamplingSD3").is_none());
        assert_eq!(by("SkipLayerGuidanceDiTSimple").unwrap()["inputs"]["single_layers"], "22");
        let ks = by("KSampler").unwrap();
        assert_eq!(ks["inputs"]["scheduler"], "sgm_uniform");
        assert_eq!(info["family"], "moss");
        // CFG 1：沒有負面那一路，不接跳層，改用 ConditioningZeroOut 省一次 9B 編碼
        let mut p1 = p.clone();
        p1["cfg"] = json!(1);
        let (n1, _) = build(&p1, &dir, 0).unwrap();
        assert!(!n1.values().any(|v| v["class_type"] == "SkipLayerGuidanceDiTSimple"));
        assert!(n1.values().any(|v| v["class_type"] == "ModelSamplingAuraFlow"));
        assert!(n1.values().any(|v| v["class_type"] == "ConditioningZeroOut"));
    }

    #[test]
    fn moss_turbo_txt2img_and_lora_graph() {
        let dir = std::env::temp_dir();
        let by = |n: &Map<String, Value>, c: &str| {
            n.values().filter(|v| v["class_type"] == c).cloned().collect::<Vec<_>>()
        };
        // 1. 完整 MOSS-Image-Base Turbo v1.1（10 步、CFG 1、euler、simple）：
        //    ModelSamplingAuraFlow(5.0) + 無 SLG + BasicGuider + ManualSigmas(10 步 tail-dense) + SamplerCustomAdvanced
        let p = json!({
            "mode": "txt2img", "family": "moss",
            "model": "moss_base_turbo_v1.1_int8_convrot.safetensors",
            "prompt": "a courier woman on a rain-slicked bridge", "negative": "blurry",
            "seed": 42, "width": 1024, "height": 1024,
            "steps": 10, "cfg": 1, "sampler": "euler", "scheduler": "simple"
        });
        let (n, info) = build(&p, &dir, 0).unwrap();
        assert_eq!(info["family"], "moss");
        assert_eq!(by(&n, "ModelSamplingAuraFlow")[0]["inputs"]["shift"], 5.0);
        assert!(by(&n, "SkipLayerGuidanceDiTSimple").is_empty());
        assert_eq!(by(&n, "BasicGuider").len(), 1);
        assert!(by(&n, "CFGGuider").is_empty());
        assert_eq!(by(&n, "CLIPTextEncode").len(), 1, "CFG 1 走 ConditioningZeroOut 省掉負面編碼");
        assert_eq!(by(&n, "SamplerCustomAdvanced").len(), 1);
        assert!(by(&n, "KSampler").is_empty());
        let sig10 = by(&n, "ManualSigmas")[0]["inputs"]["sigmas"].as_str().unwrap().to_string();
        assert!(sig10.starts_with("1.000000, 0.969227") && sig10.ends_with("0.172414, 0.000000"));
        assert_eq!(sig10.split(',').count(), 11);

        // 2. 8 步快速草稿：自動切換至官方 8 步 tail-dense ManualSigmas
        let mut p8 = p.clone();
        p8["steps"] = json!(8);
        let (n8, _) = build(&p8, &dir, 0).unwrap();
        let sig8 = by(&n8, "ManualSigmas")[0]["inputs"]["sigmas"].as_str().unwrap().to_string();
        assert!(sig8.starts_with("1.000000, 0.960380") && sig8.ends_with("0.222039, 0.000000"));
        assert_eq!(sig8.split(',').count(), 9);

        // 3. 即使手動調高 CFG > 1，MOSS Turbo 仍嚴格關閉 SLG，並改用 CFGGuider
        let mut p_cfg = p.clone();
        p_cfg["cfg"] = json!(2.0);
        let (nc, _) = build(&p_cfg, &dir, 0).unwrap();
        assert!(by(&nc, "SkipLayerGuidanceDiTSimple").is_empty());
        assert_eq!(by(&nc, "CFGGuider").len(), 1);
        assert!(by(&nc, "BasicGuider").is_empty());

        // 4. 自訂非 simple 排程或非 8/10 步數時回落標準 KSampler（仍關閉 SLG）
        let mut p_custom = p.clone();
        p_custom["scheduler"] = json!("sgm_uniform");
        let (n_cus, _) = build(&p_custom, &dir, 0).unwrap();
        assert_eq!(by(&n_cus, "KSampler").len(), 1);
        assert!(by(&n_cus, "ManualSigmas").is_empty());
        assert!(by(&n_cus, "SkipLayerGuidanceDiTSimple").is_empty());

        // 5. 普通 Base 模型掛載 moss_base_turbo LoRA 亦自動觸發 Turbo 建圖
        let p_lora = json!({
            "mode": "txt2img", "family": "moss",
            "model": "OneObsession_BASE_v2-INT8.safetensors",
            "prompt": "a cat", "negative": "",
            "seed": 7, "width": 1024, "height": 1024,
            "steps": 10, "cfg": 1, "sampler": "euler", "scheduler": "simple",
            "loras": [{"name": "moss\\moss_base_turbo_v1.1_comfy_fused_qkv.safetensors", "strength": 1.0, "enabled": true}]
        });
        let (nl, _) = build(&p_lora, &dir, 0).unwrap();
        assert_eq!(by(&nl, "BasicGuider").len(), 1);
        assert_eq!(by(&nl, "ManualSigmas").len(), 1);
        assert!(by(&nl, "SkipLayerGuidanceDiTSimple").is_empty());

        // 6. denoise < 1 截斷測試（圖生圖／SAM 修臉）
        let sig_cut = moss_turbo_sigmas(10, 0.6).unwrap();
        assert!(sig_cut.starts_with("0.600000, 0.531609") && sig_cut.ends_with("0.000000"));
        assert!(moss_turbo_sigmas(12, 1.0).is_none());
    }

    #[test]
    fn krea2_txt2img_graph() {
        // 照 ComfyUI 內建範本 Text to Image (Krea-2 Turbo)：CLIPLoader type krea2、qwen_image_vae、負面＝ConditioningZeroOut、KSampler 8 步 CFG 1
        let dir = std::env::temp_dir();
        let p = json!({"mode": "txt2img", "family": "krea2", "model": "krea2_turbo_int8_convrot.safetensors", "prompt": "a cat", "negative": "blurry",
                       "seed": 1, "width": 1024, "height": 1024, "steps": 8, "cfg": 1, "sampler": "euler", "scheduler": "simple",
                       "loras": [{"name": "krea2_darkbrush.safetensors", "strength": 0.8}]});
        let (n, info) = build(&p, &dir, 0).unwrap();
        let by = |n: &Map<String, Value>, c: &str| n.values().filter(|v| v["class_type"] == c).cloned().collect::<Vec<_>>();
        let clip = &by(&n, "CLIPLoader")[0];
        assert_eq!((clip["inputs"]["type"].clone(), clip["inputs"]["clip_name"].clone()), (json!("krea2"), json!(KREA2_TE)));
        assert_eq!(by(&n, "VAELoader")[0]["inputs"]["vae_name"], VAE);
        assert_eq!(by(&n, "EmptyLatentImage").len(), 1);
        let zero = &by(&n, "ConditioningZeroOut");
        assert_eq!(zero.len(), 1);
        assert_eq!(by(&n, "CLIPTextEncode").len(), 1, "CFG 1 不用編碼負面詞");
        let ks = &by(&n, "KSampler")[0]["inputs"];
        assert_eq!((ks["steps"].clone(), ks["cfg"].clone(), ks["scheduler"].clone()), (json!(8), json!(1.0), json!("simple")));
        assert_eq!(n[ks["negative"][0].as_str().unwrap()]["class_type"], "ConditioningZeroOut");
        assert_eq!(by(&n, "LoraLoaderModelOnly")[0]["inputs"]["lora_name"], "krea2_darkbrush.safetensors");
        assert!(by(&n, "ModelSamplingAuraFlow").is_empty() && by(&n, "AnimaLLLiteApply").is_empty());
        assert_eq!(info["family"], "krea2");
        // fp8_scaled 官方版（krea2_turbo_fp8_scaled.safetensors）：同樣走 UNETLoader(default) + CLIPLoader(krea2) + qwen_image_vae + ConditioningZeroOut
        let mut fp8 = p.clone();
        fp8["model"] = json!("krea2_turbo_fp8_scaled.safetensors");
        let (n_fp8, info_fp8) = build(&fp8, &dir, 0).unwrap();
        assert_eq!(by(&n_fp8, "UNETLoader")[0]["inputs"]["unet_name"], "krea2_turbo_fp8_scaled.safetensors");
        assert_eq!(by(&n_fp8, "UNETLoader")[0]["inputs"]["weight_dtype"], "default");
        assert_eq!(by(&n_fp8, "CLIPLoader")[0]["inputs"]["type"], "krea2");
        assert_eq!(by(&n_fp8, "VAELoader")[0]["inputs"]["vae_name"], VAE);
        assert_eq!(by(&n_fp8, "ConditioningZeroOut").len(), 1);
        assert_eq!(info_fp8["family"], "krea2");
        // UWU 系列（v3.1 compact / v3.0）：VAELoader 自動指向 krea uwu vae.safetensors
        for uwu_model in [
            "Krea2 Anime_cgi_semireal  UWUv3.1 compact.safetensors",
            "Krea2 Anime_cgi_semireal  UWUv3_.safetensors",
        ] {
            let mut uwu = p.clone();
            uwu["model"] = json!(uwu_model);
            let (n_uwu, _) = build(&uwu, &dir, 0).unwrap();
            assert_eq!(by(&n_uwu, "VAELoader")[0]["inputs"]["vae_name"], KREA2_UWU_VAE);
        }
        // Raw（CFG > 1）：負面詞照常編碼
        let mut raw = p.clone();
        raw["cfg"] = json!(4);
        let (n2, _) = build(&raw, &dir, 0).unwrap();
        assert!(by(&n2, "ConditioningZeroOut").is_empty());
        assert_eq!(by(&n2, "CLIPTextEncode").len(), 2);
    }

    #[test]
    fn krea2_multiref_style_transfer_graphs() {
        let dir = play_dir("k2st", 1024, 1024, &[]);
        let by = |n: &Map<String, Value>, c: &str| n.values().filter(|v| v["class_type"] == c).cloned().collect::<Vec<_>>();
        // 單圖風格參考：Krea2StyleReference -> Krea2StyleTransfer
        let p1 = json!({
            "mode": "multiref", "family": "krea2", "model": "krea2_turbo_fp8_scaled.safetensors",
            "prompt": "A woman drinking coffee in a sunlit cafe", "negative": "",
            "seed": 42, "width": 1024, "height": 1024, "size_mode": "manual",
            "steps": 8, "cfg": 1, "sampler": "euler_ancestral", "scheduler": "simple",
            "refs": [{"image": "in.png"}],
            "krea2_style": {"mode": "recommended", "fit": "crop", "style_strength": 1.0, "ref_k_strength": 1.06}
        });
        let (n1, info1) = build(&p1, &dir, 0).unwrap();
        assert_eq!(info1["family"], "krea2");
        assert_eq!(by(&n1, "Krea2StyleReference").len(), 1);
        assert_eq!(by(&n1, "Krea2StyleTransfer").len(), 1);
        assert_eq!(by(&n1, "Krea2StyleTransfer")[0]["inputs"]["mode"], "recommended");
        assert_eq!(by(&n1, "ConditioningZeroOut").len(), 1);

        // 雙圖風格參考：2x Krea2StyleReference -> Krea2TwoStyleReferences -> Krea2TwoStyleTransfer
        let mut p2 = p1.clone();
        p2["refs"] = json!([{"image": "in.png"}, {"image": "in.png"}]);
        p2["krea2_style"] = json!({"mode": "custom", "fit": "contain", "style_strength": 1.1, "ref_k_strength": 1.08, "primary_reference": "2", "first_phase_ratio": 0.75});
        let (n2, _) = build(&p2, &dir, 0).unwrap();
        assert_eq!(by(&n2, "Krea2StyleReference").len(), 2);
        assert_eq!(by(&n2, "Krea2TwoStyleReferences").len(), 1);
        assert_eq!(by(&n2, "Krea2TwoStyleTransfer").len(), 1);
        assert_eq!(by(&n2, "Krea2TwoStyleTransfer")[0]["inputs"]["primary_reference"], "2");
        assert_eq!(by(&n2, "Krea2TwoStyleTransfer")[0]["inputs"]["first_phase_ratio"], 0.75);

        // 超過 2 張參考圖報錯
        let mut p3 = p1.clone();
        p3["refs"] = json!([{"image": "in.png"}, {"image": "in.png"}, {"image": "in.png"}]);
        assert!(build(&p3, &dir, 0).unwrap_err().0.contains("最多支援 2 張"));
    }

    #[test]
    fn sdxl_checkpoint_graphs() {
        // SDXL：CheckpointLoaderSimple 一顆給 MODEL／CLIP／VAE；LoRA 用 LoraLoader 連 CLIP 一起套；負面詞照常編碼
        let dir = play_dir("sdxl", 640, 480, &[(100, 100, 300, 300)]);
        let p = json!({"mode": "txt2img", "family": "sdxl", "model": "NoobAI-XL-v1.1.safetensors", "prompt": "1girl", "negative": SDXL_NEG,
                       "seed": 1, "width": 832, "height": 1216, "steps": 28, "cfg": 5, "sampler": "euler_ancestral", "scheduler": "normal",
                       "turbo_lora": "anima-turbo-lora-v0.2.safetensors",
                       "loras": [{"name": "a.safetensors", "strength": 0.8}, {"name": "off.safetensors", "enabled": false}, {"name": "b.safetensors", "strength": 0.5}],
                       "hires": {"enabled": true, "scale": 1.5, "denoise": 0.4}});
        let (n, info) = build(&p, &dir, 0).unwrap();
        for c in ["UNETLoader", "CLIPLoader", "VAELoader", "LoraLoaderModelOnly", "AnimaLLLiteApply"] {
            assert!(by_class(&n, c).is_empty(), "SDXL 不該有 {c}");
        }
        let ck = by_class(&n, "CheckpointLoaderSimple");
        assert_eq!(ck.len(), 1);
        assert_eq!(ck[0]["inputs"]["ckpt_name"], "NoobAI-XL-v1.1.safetensors");
        let ck_id = n.iter().find(|(_, v)| v["class_type"] == "CheckpointLoaderSimple").unwrap().0.clone();
        let lo = by_class(&n, "LoraLoader");
        assert_eq!(lo.len(), 2, "停用的 LoRA 不接");
        assert_eq!((lo[0]["inputs"]["model"].clone(), lo[0]["inputs"]["clip"].clone()), (json!([ck_id, 0]), json!([ck_id, 1])));
        assert_eq!((lo[1]["inputs"]["lora_name"].clone(), lo[1]["inputs"]["strength_clip"].clone()), (json!("b.safetensors"), json!(0.5)));
        let last = n.iter().find(|(_, v)| v["inputs"]["lora_name"] == "b.safetensors").unwrap().0.clone();
        let te = by_class(&n, "CLIPTextEncode");
        assert_eq!(te.len(), 2, "CFG 5：正負都要編碼");
        assert!(te.iter().all(|x| x["inputs"]["clip"] == json!([last, 1])), "文字編碼器要接最後一顆 LoRA 的 CLIP");
        assert!(te.iter().any(|x| x["inputs"]["text"] == SDXL_NEG));
        let ks = by_class(&n, "KSampler");
        assert_eq!(ks.len(), 2, "高解析修復第二段");
        assert!(ks.iter().all(|k| k["inputs"]["model"] == json!([last, 0])));
        assert_eq!((ks[0]["inputs"]["sampler_name"].clone(), ks[0]["inputs"]["cfg"].clone()), (json!("euler_ancestral"), json!(5.0)));
        assert!(by_class(&n, "VAEDecode").iter().chain(by_class(&n, "VAEEncode").iter()).all(|x| x["inputs"]["vae"] == json!([ck_id, 2])));
        assert_eq!(by_class(&n, "EmptyLatentImage").len(), 1);
        assert_eq!((info["family"].clone(), info["width"].clone()), (json!("sdxl"), json!(1248)));
        // 圖生圖、局部重繪、修細節、放大精修：都只有一顆 checkpoint，VAE 也從它拿
        let cases = [
            json!({"mode": "img2img", "init_image": "in.png", "denoise": 0.6}),
            json!({"mode": "inpaint", "init_image": "in.png", "mask": "m0.png", "inpaint": {"area": "masked", "method": "lllite"}}),
            json!({"mode": "detail", "init_image": "in.png", "detail": {"masks": ["m0.png"]}}),
            json!({"mode": "upscale", "init_image": "in.png", "upscale": {"scale": 2, "refine": true}}),
        ];
        for c in cases {
            let mut q = p.clone();
            q["hires"] = json!({});
            for (k, v) in c.as_object().unwrap() {
                q[k] = v.clone();
            }
            let (n, _) = build(&q, &dir, 0).unwrap_or_else(|e| panic!("{c}: {e}"));
            assert_eq!(by_class(&n, "CheckpointLoaderSimple").len(), 1, "{c}");
            for cl in ["UNETLoader", "CLIPLoader", "VAELoader", "AnimaLLLiteApply"] {
                assert!(by_class(&n, cl).is_empty(), "{c} 不該有 {cl}");
            }
            let ck_id = n.iter().find(|(_, v)| v["class_type"] == "CheckpointLoaderSimple").unwrap().0.clone();
            assert!(by_class(&n, "VAEEncode").iter().all(|x| x["inputs"]["vae"] == json!([ck_id, 2])), "{c}");
        }
        assert!(is_fast_sdxl("sdxl_lightning_8step.safetensors") && is_fast_sdxl("noobai_DMD2.safetensors") && !is_fast_sdxl("NoobAI-XL-v1.1.safetensors"));
    }

    #[test]
    fn moss_layout_prompt() {
        // 官方 layout.md 的例子：1536×1024 的杯子 [176,224,800,864]（xyxy 像素）→ [-288,-592,352,32]
        let p = json!({"layout": [
            {"type": "object", "desc": "a {white|white} ceramic cup", "box": [176.0 / 1536.0, 224.0 / 1024.0, 800.0 / 1536.0, 864.0 / 1024.0]},
            {"type": "text", "desc": "", "text": "把日常，过成诗。", "box": [0.6, 0.25, 0.9, 0.45]},
            {"type": "character", "desc": "", "box": [0.1, 0.1, 0.5, 0.5]},
            {"type": "character", "desc": "too small", "box": [0.1, 0.1, 0.105, 0.5]}]});
        let mut rng = PyRandom::new(1);
        let l = Layout::from_params(&p, " warm studio photo ", &mut rng).unwrap();
        let v: Value = serde_json::from_str(&l.prompt(1536, 1024)).unwrap();
        assert_eq!(v["summary"]["caption"], "warm studio photo");
        assert_eq!(v["bbox_coord_space"], "abs_centralized");
        assert_eq!(v["bbox_format"], "yxyx");
        let items = v["items"].as_array().unwrap();
        assert_eq!(items.len(), 2, "沒描述的框、太小的框不要");
        assert_eq!(items[0], json!({"label": "object", "caption": "a white ceramic cup", "bbox": [-288, -592, 352, 32]}));
        assert_eq!(items[1]["label"], "text");
        assert_eq!(items[1]["text"], "把日常，过成诗。");
        assert_eq!(items[1]["caption"], "clear, legible lettering");
        // 一行、鍵的順序照官方
        let s = l.prompt(1536, 1024);
        assert!(!s.contains('\n') && s.starts_with("{\"summary\""));

        // 接進節點圖：MOSS 才包成 JSON；圖庫記的 prompt 還是使用者寫的那句；高解析修復照放大後的尺寸重算
        let dir = std::env::temp_dir();
        let mut q = json!({"mode": "txt2img", "family": "moss", "model": "m.safetensors", "prompt": "a cat {red|red} sofa", "negative": "",
                           "seed": 1, "width": 1024, "height": 1024, "steps": 25, "cfg": 3, "sampler": "euler", "scheduler": "sgm_uniform",
                           "layout": [{"type": "character", "desc": "a cat", "box": [0.25, 0.25, 0.75, 0.75]}],
                           "hires": {"enabled": true, "scale": 1.5, "denoise": 0.4}});
        let texts = |n: &Map<String, Value>| -> Vec<String> {
            n.values().filter(|v| v["class_type"] == "CLIPTextEncode").map(|v| v["inputs"]["text"].as_str().unwrap().to_string()).collect()
        };
        let (n, info) = build(&q, &dir, 0).unwrap();
        assert_eq!(info["prompt"], "a cat red sofa");
        let t = texts(&n);
        let lays: Vec<Value> = t.iter().filter_map(|x| serde_json::from_str::<Value>(x).ok()).collect();
        assert_eq!(lays.len(), 2);
        assert_eq!(lays[0]["summary"]["caption"], "a cat red sofa");
        assert_eq!(lays[0]["items"][0]["bbox"], json!([-256, -256, 256, 256]));
        assert_eq!(lays[1]["items"][0]["bbox"], json!([-384, -384, 384, 384]));
        // 版面框＋色彩／深度控制＋高解析修復：兩段的正負條件都要來自同一顆控制節點，第二段照新尺寸重新包一次
        let mut qc = q.clone();
        qc["moss_control"] = json!({"enabled": true, "image": "ctl.png", "color": false});
        let (n, _) = build(&qc, &dir, 0).unwrap();
        let ks: Vec<&Value> = n.values().filter(|v| v["class_type"] == "KSampler").collect();
        assert_eq!(ks.len(), 2);
        let src = |k: &Value, side: &str| k["inputs"][side][0].as_str().unwrap().to_string();
        for k in &ks {
            assert_eq!(src(k, "positive"), src(k, "negative"), "正負條件要來自同一顆控制節點");
            assert_eq!(n[&src(k, "positive")]["class_type"], "MOSSImageControl");
        }
        assert_ne!(src(ks[0], "positive"), src(ks[1], "positive"), "第二段重新包一次");
        q["family"] = json!("anima");
        let (n, _) = build(&q, &dir, 0).unwrap();
        assert!(texts(&n).iter().all(|x| !x.starts_with('{')), "Anima 不吃排版 JSON");
        q["family"] = json!("moss");
        q["layout"] = json!([]);
        let (n, _) = build(&q, &dir, 0).unwrap();
        assert!(texts(&n).contains(&"a cat red sofa".to_string()));
    }

    #[test]
    fn moss_edit_uses_reference_conditioning() {
        // 2026-10-30 MOSS 照指令改圖（編輯 LoRA，ComfyUI PR #17296／#17320 移植進 comfy_moss 補丁）：參考圖進 TextEncodeMOSSImageEdit、從空白畫、重繪 1
        let dir = std::env::temp_dir();
        let img = dir.join("aw_test_moss_edit.png");
        image::RgbImage::new(768, 1344).save(&img).unwrap();
        let mut p = json!({"mode": "img2img", "family": "moss", "model": "moss_image_sft_int8_convrot.safetensors", "prompt": "make the blazer red", "negative": "",
                       "seed": 1, "steps": 20, "cfg": 3, "sampler": "euler", "scheduler": "sgm_uniform", "init_image": "aw_test_moss_edit.png",
                       "size_mode": "auto", "denoise": 0.6, "moss_edit": "auto",
                       "loras": [{"name": "moss/moss_edit_chinoll.safetensors", "strength": 1.0, "enabled": true}]});
        let (n, info) = build(&p, &dir, 0).unwrap();
        let enc: Vec<&Value> = n.values().filter(|v| v["class_type"] == "TextEncodeMOSSImageEdit").collect();
        assert_eq!(enc.len(), 2, "正、負各一個");
        assert!(enc.iter().all(|e| e["inputs"]["edit_format"] == "Moss-Image-Edit" && e["inputs"]["images.image_0"].is_array() && e["inputs"]["vae"].is_array()));
        assert!(!n.values().any(|v| v["class_type"] == "CLIPTextEncode" || v["class_type"] == "VAEEncode"));
        assert!(n.values().any(|v| v["class_type"] == "EmptyFlux2LatentImage"));
        assert_eq!(n.values().find(|v| v["class_type"] == "KSampler").unwrap()["inputs"]["denoise"], 1.0);
        let (w, h) = (info["width"].as_i64().unwrap(), info["height"].as_i64().unwrap());
        assert!(w % 16 == 0 && h % 16 == 0 && w * h <= 512 * 1024 + 16 * 1024 && h > w, "8GB 顯卡：參考圖約 0.5MP，{w}x{h}");
        // 別的編輯 LoRA（Civitai 的 ai-toolkit 訓練）用 ai-toolkit 版面；也可以直接指定
        p["loras"] = json!([{"name": "moss/anime2real_edit.safetensors", "strength": 1.0, "enabled": true}]);
        let (n, _) = build(&p, &dir, 0).unwrap();
        assert!(n.values().any(|v| v["class_type"] == "TextEncodeMOSSImageEdit" && v["inputs"]["edit_format"] == "ai-toolkit"));
        p["moss_edit"] = json!("Moss-Image-Edit");
        let (n, _) = build(&p, &dir, 0).unwrap();
        assert!(n.values().any(|v| v["class_type"] == "TextEncodeMOSSImageEdit" && v["inputs"]["edit_format"] == "Moss-Image-Edit"));
        p["moss_edit"] = json!("nope");
        assert!(build(&p, &dir, 0).is_err());
        let _ = std::fs::remove_file(img);
    }

    #[test]
    fn moss_img2img_and_no_multiref() {
        let dir = std::env::temp_dir();
        let img = dir.join("aw_test_moss_i2i.png");
        image::RgbImage::new(832, 1216).save(&img).unwrap();
        let p = json!({"mode": "img2img", "family": "moss", "model": "moss_image_sft_int8_convrot.safetensors", "prompt": "a cat", "negative": "",
                       "seed": 1, "steps": 25, "cfg": 3, "sampler": "euler", "scheduler": "sgm_uniform", "init_image": "aw_test_moss_i2i.png",
                       "size_mode": "auto", "pixels": 1048576, "denoise": 0.85});
        let (n, info) = build(&p, &dir, 0).unwrap();
        let ks = n.values().find(|v| v["class_type"] == "KSampler").unwrap();
        assert_eq!(ks["inputs"]["denoise"], 0.85);
        assert!(n.values().any(|v| v["class_type"] == "VAEEncode"));
        assert!(!n.values().any(|v| v["class_type"] == "EmptyFlux2LatentImage"));
        assert_eq!(info["width"].as_i64().unwrap() % 16, 0);
        // 姿勢參考圖：MOSS 從深度圖出發重繪 0.95；Anima 改接 LLLite（深度＋骨架），還是從空白開始畫
        let pose = json!({"mode": "txt2img", "family": "moss", "model": "m.safetensors", "prompt": "a", "negative": "", "seed": 1, "steps": 25, "cfg": 3,
                          "width": 832, "height": 1216, "pose_control": {"depth": "cowgirl_depth.png", "pose": "cowgirl_pose.png"}});
        let (n, _) = build(&pose, &dir, 0).unwrap();
        assert!(n.values().any(|v| v["class_type"] == "LoadImage" && v["inputs"]["image"] == "anima_pose/cowgirl_depth.png"));
        assert_eq!(n.values().find(|v| v["class_type"] == "KSampler").unwrap()["inputs"]["denoise"], 0.95);
        let mut a = pose.clone();
        a["family"] = json!("anima");
        let (n, _) = build(&a, &dir, 0).unwrap();
        assert_eq!(n.values().filter(|v| v["class_type"] == "AnimaLLLiteApply").count(), 2);
        assert_eq!(n.values().find(|v| v["class_type"] == "KSampler").unwrap()["inputs"]["denoise"], 1.0);
        // Anima 與 Qwen 2.1 均不支援多圖參考（編輯 LoRA 僅 MOSS/Krea 2，SnapRef 僅 MOSS）
        let mut a_ref = p.clone();
        a_ref["family"] = json!("anima");
        a_ref["mode"] = json!("multiref");
        a_ref["refs"] = json!([{"image": "aw_test_moss_i2i.png"}]);
        assert!(build(&a_ref, &dir, 0).unwrap_err().0.contains("編輯 LoRA 多圖參考僅支援 MOSS-Image 與 Krea 2"));
        let mut q_ref = a_ref.clone();
        q_ref["family"] = json!("qwen21");
        assert!(build(&q_ref, &dir, 0).unwrap_err().0.contains("編輯 LoRA 多圖參考僅支援 MOSS-Image 與 Krea 2"));
        let _ = std::fs::remove_file(img);
    }

    #[test]
    fn moss_multiref_snapref_graph() {
        let dir = std::env::temp_dir();
        let img1 = dir.join("aw_test_moss_sr1.png");
        let img2 = dir.join("aw_test_moss_sr2.png");
        image::RgbImage::new(832, 1216).save(&img1).unwrap();
        image::RgbImage::new(1024, 1024).save(&img2).unwrap();
        let mut p = json!({
            "mode": "multiref", "ref_engine": "snapref",
            "family": "moss", "model": "OneObsession_BASE_v2-INT8.safetensors",
            "prompt": "silver hair girl smiling in a sunny cafe",
            "negative": "worst quality", "seed": 7, "steps": 10, "cfg": 3.0,
            "sampler": "euler", "scheduler": "sgm_uniform",
            "size_mode": "fixed", "width": 1280, "height": 832,
            "refs": [{"image": "aw_test_moss_sr1.png"}, {"image": "aw_test_moss_sr2.png"}],
            "snapref": {"strength": 1.15, "fidelity": 0.85, "rembg": true}
        });
        let (n, info) = build(&p, &dir, 0).unwrap();
        let sr = n.values().find(|v| v["class_type"] == "AnimaMossSnapRef").unwrap();
        assert_eq!(sr["inputs"]["strength"], 1.15);
        assert_eq!(sr["inputs"]["fidelity"], 0.85);
        assert!(sr["inputs"]["image_1"].is_array());
        assert!(sr["inputs"]["image_2"].is_array());
        assert!(sr["inputs"]["mask_1"].is_array());
        assert!(sr["inputs"]["mask_2"].is_array());
        assert_eq!(n.values().filter(|v| v["class_type"] == "RemoveBackground").count(), 2);
        assert!(!n.values().any(|v| v["class_type"] == "TextEncodeMOSSImageEdit"));
        assert_eq!(info["width"], 1280);
        assert_eq!(info["height"], 832);

        // 關閉自動去背時不掛 RemoveBackground 與 mask
        p["snapref"]["rembg"] = json!(false);
        let (n2, _) = build(&p, &dir, 0).unwrap();
        assert!(!n2.values().any(|v| v["class_type"] == "RemoveBackground"));
        let sr2 = n2.values().find(|v| v["class_type"] == "AnimaMossSnapRef").unwrap();
        assert!(sr2["inputs"].get("mask_1").is_none());

        // SnapRef 僅支援 MOSS，Krea 2 與超過 4 張圖應報錯
        let mut k_sr = p.clone();
        k_sr["family"] = json!("krea2");
        assert!(build(&k_sr, &dir, 0).unwrap_err().0.contains("SnapRef 多圖參考僅支援 MOSS-Image"));

        let mut too_many = p.clone();
        too_many["refs"] = json!([
            {"image": "aw_test_moss_sr1.png"}, {"image": "aw_test_moss_sr2.png"},
            {"image": "aw_test_moss_sr1.png"}, {"image": "aw_test_moss_sr2.png"},
            {"image": "aw_test_moss_sr1.png"}
        ]);
        assert!(build(&too_many, &dir, 0).unwrap_err().0.contains("最多支援 4 張"));

        let _ = std::fs::remove_file(img1);
        let _ = std::fs::remove_file(img2);
    }

    #[test]
    fn moss_multiref_edit_graph() {
        let dir = std::env::temp_dir();
        let img1 = dir.join("aw_test_moss_m1.png");
        let img2 = dir.join("aw_test_moss_m2.png");
        image::RgbImage::new(832, 1216).save(&img1).unwrap();
        image::RgbImage::new(1024, 1024).save(&img2).unwrap();
        let mut p = json!({
            "mode": "multiref", "family": "moss", "model": "OneObsession_MOSS_BASE_v1-INT8.safetensors",
            "prompt": "Dress the person in <image1> in the outfit from <image2>.",
            "negative": "worst quality", "seed": 42, "steps": 30, "cfg": 4.0,
            "sampler": "euler", "scheduler": "sgm_uniform",
            "size_mode": "auto", "pixels": 1048576, "ref_pixels": 524288,
            "refs": [
                {"image": "aw_test_moss_m1.png", "role": "base"},
                {"image": "aw_test_moss_m2.png", "role": "outfit"}
            ],
            "loras": [{"name": "moss/moss_edit_chinoll.safetensors", "strength": 1.0, "enabled": true}]
        });
        let (n, info) = build(&p, &dir, 0).unwrap();
        let enc: Vec<&Value> = n.values().filter(|v| v["class_type"] == "TextEncodeMOSSImageEdit").collect();
        assert_eq!(enc.len(), 2);
        assert!(enc.iter().all(|e| {
            e["inputs"]["edit_format"] == "Moss-Image-Edit"
                && e["inputs"]["images.image_0"].is_array()
                && e["inputs"]["images.image_1"].is_array()
                && e["inputs"]["vae"].is_array()
        }));
        assert!(enc.iter().any(|e| e["inputs"]["prompt"] == "Dress the person in image 1 in the outfit from image 2."));
        assert_eq!(info["prompt"], "Dress the person in image 1 in the outfit from image 2.");
        assert!(n.values().any(|v| v["class_type"] == "EmptyFlux2LatentImage"));
        assert!(n.values().any(|v| v["class_type"] == "SkipLayerGuidanceDiTSimple"));
        assert!(n.values().any(|v| v["class_type"] == "ModelSamplingAuraFlow"));
        assert_eq!(n.values().find(|v| v["class_type"] == "KSampler").unwrap()["inputs"]["denoise"], 1.0);
        assert_eq!(info["width"].as_i64().unwrap() % 16, 0);
        assert_eq!(info["height"].as_i64().unwrap() % 16, 0);

        // 未指定 LoRA 檔名（或自訂改名後的 adapter_model）且 moss_edit=auto 時，預設也用 Moss-Image-Edit；ai-toolkit 則用 Picture N
        p["loras"] = json!([]);
        let (n2, _) = build(&p, &dir, 0).unwrap();
        assert!(n2.values().any(|v| v["class_type"] == "TextEncodeMOSSImageEdit" && v["inputs"]["edit_format"] == "Moss-Image-Edit"));

        p["moss_edit"] = json!("ai-toolkit");
        let (n3, info3) = build(&p, &dir, 0).unwrap();
        assert!(n3.values().any(|v| v["class_type"] == "TextEncodeMOSSImageEdit" && v["inputs"]["edit_format"] == "ai-toolkit"));
        assert_eq!(info3["prompt"], "Dress the person in Picture 1 in the outfit from Picture 2.");

        // 固定尺寸應建立 16px 對齊的 EmptyFlux2LatentImage
        p["size_mode"] = json!("fixed");
        p["width"] = json!(900);
        p["height"] = json!(1200);
        let (n4, info4) = build(&p, &dir, 0).unwrap();
        assert_eq!(info4["width"], 896);
        assert_eq!(info4["height"], 1200);
        assert!(n4.values().any(|v| v["class_type"] == "EmptyFlux2LatentImage" && v["inputs"]["width"] == 896 && v["inputs"]["height"] == 1200));

        let _ = std::fs::remove_file(img1);
        let _ = std::fs::remove_file(img2);
    }

    #[test]
    fn strip_graph() {
        let dir = std::env::temp_dir();
        let img = dir.join("aw_test_strip.png");
        image::RgbImage::new(1024, 1536).save(&img).unwrap();
        // 改圖指令和精修 tag 由內容補丁算好塞進 params（prepare）；graph 只負責把它們放進節點
        let p = json!({"mode": "strip", "family": "anima", "model": "anima-turbo-v1.1.safetensors", "prompt": "", "negative": "", "seed": 5,
                       "init_image": "aw_test_strip.png", "loras": [{"name": "style.safetensors", "strength": 0.8}],
                       "strip": {"qwen_prompt": "改圖指令 A", "refine_tags": "refine tags A"}});
        let (n, info) = build(&p, &dir, 0).unwrap();
        let all = |c: &str| n.values().filter(|v| v["class_type"] == c).cloned().collect::<Vec<_>>();
        // 兩段：Qwen 官方 Turbo 改圖＋Anima 精修，各自的文字編碼器
        let unets: Vec<_> = all("UNETLoader").iter().map(|v| v["inputs"]["unet_name"].as_str().unwrap().to_string()).collect();
        assert_eq!(unets, vec![STRIP_QWEN.to_string(), STRIP_REFINE.to_string()]);
        assert_eq!(all("CLIPLoader").len(), 2);
        // params 的 qwen_prompt 進 Qwen 文字編碼，refine_tags 進 Anima 文字編碼
        let te = &all("TextEncodeQwenImage21")[0]["inputs"];
        assert_eq!(te["prompt"], "改圖指令 A");
        assert!(te.get("images.image_1").is_some());
        assert!(n.values().any(|v| v["inputs"]["text"] == "refine tags A"));
        // Anima 生成頁掛的 LoRA 只套在精修那段
        assert_eq!(all("LoraLoaderModelOnly").len(), 1);
        assert_eq!(all("KSampler")[0]["inputs"]["denoise"], 0.35);
        assert_eq!(all("ImageBlend")[0]["inputs"]["blend_mode"], "difference");
        assert_eq!(all("ImageCompositeMasked").len(), 1);
        assert_eq!(all("SaveImage")[0]["inputs"]["filename_prefix"], "AnimaWeb/strip");
        assert_eq!(info["mode"], "strip");
        assert_eq!(info["family"], "qwen21");
        // 精修那段約 150 萬像素：1024×1536 的原圖會回到原尺寸
        assert_eq!((info["width"].as_i64().unwrap(), info["height"].as_i64().unwrap()), (1024, 1536));
        // 不精修：只有 Qwen 那段，沒有貼回
        let mut p2 = p.clone();
        p2["strip"] = json!({"refine": false, "qwen_prompt": "只改這段"});
        let (n2, info2) = build(&p2, &dir, 0).unwrap();
        assert!(!n2.values().any(|v| v["class_type"] == "KSampler" || v["class_type"] == "ImageBlend"));
        assert!(n2.values().any(|v| v["class_type"] == "TextEncodeQwenImage21" && v["inputs"]["prompt"] == "只改這段"));
        assert_eq!((info2["width"].as_i64().unwrap(), info2["height"].as_i64().unwrap()), (1024, 1536));
        // 832×1216 的原圖：中間拉伸不裁切，最後拉回原尺寸（以前出來是 1024×1536）
        image::RgbImage::new(832, 1216).save(&img).unwrap();
        let (n4, info4) = build(&p, &dir, 0).unwrap();
        assert_eq!((info4["width"].as_i64().unwrap(), info4["height"].as_i64().unwrap()), (832, 1216));
        let scales: Vec<_> = n4.values().filter(|v| v["class_type"] == "ImageScale").map(|v| (v["inputs"]["width"].clone(), v["inputs"]["crop"].clone())).collect();
        assert!(scales.contains(&(json!(832), json!("disabled"))), "{scales:?}");
        assert!(scales.iter().all(|(_, c)| c == "disabled"), "{scales:?}");
        // 精修但不貼回
        let mut p3 = p.clone();
        p3["strip"] = json!({"merge": false, "refine_denoise": 0.4, "qwen_prompt": "x", "refine_tags": "y"});
        let (n3, _) = build(&p3, &dir, 0).unwrap();
        assert!(!n3.values().any(|v| v["class_type"] == "ImageCompositeMasked"));
        let _ = std::fs::remove_file(img);
    }

    #[test]
    fn sheet_graph() {
        let dir = std::env::temp_dir();
        let sheet = dir.join("aw_test_sheet.png");
        let cloth = dir.join("aw_test_sheet_cloth.png");
        image::RgbImage::new(1536, 1024).save(&sheet).unwrap();
        image::RgbImage::new(832, 1216).save(&cloth).unwrap();
        let p = json!({"mode": "sheet", "family": "anima", "model": "anima-turbo-v1.1.safetensors", "prompt": "", "negative": "", "seed": 3,
                       "init_image": "aw_test_sheet.png", "loras": [{"name": "style.safetensors", "strength": 0.8}],
                       "sheet": {"req": "把上衣改成黑色", "ref": null}});
        let (n, info) = build(&p, &dir, 0).unwrap();
        let all = |n: &Map<String, Value>, c: &str| n.values().filter(|v| v["class_type"] == c).cloned().collect::<Vec<_>>();
        assert_eq!(all(&n, "UNETLoader")[0]["inputs"]["unet_name"], STRIP_QWEN);
        assert!(all(&n, "LoraLoaderModelOnly").is_empty());  // Anima 的 LoRA 不套到 Qwen
        let te = &all(&n, "TextEncodeQwenImage21")[0]["inputs"];
        let pr = te["prompt"].as_str().unwrap();
        assert!(pr.starts_with("【本次修改要求】\n把上衣改成黑色") && pr.contains("四视图排版") && !pr.contains("【有图2时】"));
        assert!(te.get("images.image_1").is_some() && te.get("images.image_2").is_none());
        assert_eq!(all(&n, "ManualSigmas").len(), 1);  // 官方 Turbo 8 步
        assert_eq!(info["mode"], "sheet");
        assert_eq!(info["family"], "qwen21");
        let (w, h) = (info["width"].as_i64().unwrap(), info["height"].as_i64().unwrap());
        assert!(w % 32 == 0 && h % 32 == 0 && w > h, "{w}x{h}");
        // 有服裝參考：第二張圖、加「有图2时」那段
        let mut p2 = p.clone();
        p2["sheet"]["ref"] = json!("aw_test_sheet_cloth.png");
        let (n2, _) = build(&p2, &dir, 0).unwrap();
        let te2 = &all(&n2, "TextEncodeQwenImage21")[0]["inputs"];
        assert!(te2.get("images.image_2").is_some() && te2["prompt"].as_str().unwrap().contains("【有图2时】"));
        // 沒寫要求要擋
        let mut p3 = p.clone();
        p3["sheet"]["req"] = json!("  ");
        assert!(build(&p3, &dir, 0).unwrap_err().0.contains("修改要求"));
        let _ = std::fs::remove_file(sheet);
        let _ = std::fs::remove_file(cloth);
    }

    /// 測試用的輸入資料夾：一張 w×h 的圖＋（可選）幾張遮罩（白色矩形）
    fn play_dir(tag: &str, w: u32, h: u32, rects: &[(u32, u32, u32, u32)]) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!("aw_test_{tag}"));
        std::fs::create_dir_all(&dir).unwrap();
        image::RgbImage::new(w, h).save(dir.join("in.png")).unwrap();
        for (k, r) in rects.iter().enumerate() {
            let mut m = image::GrayImage::new(w, h);
            for y in r.1..r.3 {
                for x in r.0..r.2 {
                    m.put_pixel(x, y, image::Luma([255]));
                }
            }
            m.save(dir.join(format!("m{k}.png"))).unwrap();
        }
        dir
    }

    fn by_class(n: &Map<String, Value>, c: &str) -> Vec<Value> {
        n.values().filter(|v| v["class_type"] == c).cloned().collect()
    }

    #[test]
    fn headswap_locks_everything_but_the_head() {
        let dir = play_dir("headswap", 400, 300, &[]);
        image::RgbImage::new(512, 512).save(dir.join("ref.png")).unwrap();
        let p = json!({"mode": "headswap", "family": "qwen21", "model": STRIP_QWEN, "prompt": "head_swap: …", "negative": "", "seed": 1,
                       "steps": 8, "cfg": 1, "sampler": "euler", "scheduler": "simple", "init_image": "in.png", "refs": [{"image": "ref.png"}],
                       "loras": [{"name": "qwen21\\bfs_head_v1.1_qwen_2.1.safetensors", "strength": 1.0}],
                       "head": {"threshold": 0.35, "index": 0, "context": 0.6, "pixels": 1048576}});
        let (n, _) = build(&p, &dir, 0).unwrap();
        let id_of = |c: &str| n.iter().find(|(_, v)| v["class_type"] == c).map(|(k, _)| k.clone()).unwrap_or_else(|| panic!("沒有 {c}"));
        let src = n.iter().find(|(_, v)| v["class_type"] == "LoadImage" && v["inputs"]["image"] == "in.png").map(|(k, _)| k.clone()).unwrap();
        let det = &n[&id_of("SAM3_Detect")]["inputs"];
        assert_eq!((det["image"][0].as_str(), det["individual_masks"].as_bool()), (Some(src.as_str()), Some(true)));
        // SAM3 的詞不加「:N」只回 1 個（ComfyUI sam3_clip._parse_prompts）：要每顆頭都抓
        let word = &n[det["conditioning"][0].as_str().unwrap()]["inputs"]["text"];
        assert_eq!(word, HEAD_PROMPT);
        assert!(HEAD_PROMPT.ends_with(":8"));
        let crop_id = id_of("AnimaHeadCrop");
        let crop = &n[&crop_id]["inputs"];
        assert_eq!((crop["masks"][0].as_str(), crop["image"][0].as_str()), (Some(id_of("SAM3_Detect").as_str()), Some(src.as_str())));
        assert_eq!((crop["context"].as_f64(), crop["pixels"].as_i64()), (Some(0.6), Some(1048576)));
        // 只讓頭重畫：裁切 → VAEEncode → SetLatentNoiseMask（遮罩＝AnimaHeadCrop 第 1 個輸出）→ 取樣
        let nm = &n[&id_of("SetLatentNoiseMask")]["inputs"];
        assert_eq!(nm["mask"], json!([crop_id.clone(), 1]));
        assert_eq!(n[nm["samples"][0].as_str().unwrap()]["class_type"], "VAEEncode");
        let nm_id = id_of("SetLatentNoiseMask");
        assert!(n.values().any(|v| v["inputs"]["latent_image"][0] == nm_id.as_str()), "取樣要吃 SetLatentNoiseMask");
        // <image1>＝頭部裁切
        let te = &by_class(&n, "TextEncodeQwenImage21")[0]["inputs"];
        assert_eq!(te["images.image_1"], json!([crop_id.clone(), 0]));
        assert!(te["images.image_2"].is_array());
        // 貼回原圖
        let st = &n[&id_of("AnimaHeadStitch")]["inputs"];
        assert_eq!((st["image"][0].as_str(), st["stitch"].clone(), st["mask"].clone()), (Some(src.as_str()), json!([crop_id.clone(), 2]), json!([crop_id, 1])));
        assert!(by_class(&n, "LoraLoaderModelOnly").iter().any(|l| l["inputs"]["lora_name"] == "qwen21\\bfs_head_v1.1_qwen_2.1.safetensors"));
        // 指定了哪顆頭（比對挑好的遮罩檔）：不再跑 SAM3，遮罩直接進 AnimaHeadCrop
        let mut picked = p.clone();
        picked["head"]["mask"] = json!("m.png");
        let (n2, _) = build(&picked, &dir, 0).unwrap();
        assert!(by_class(&n2, "SAM3_Detect").is_empty());
        let crop2 = &by_class(&n2, "AnimaHeadCrop")[0]["inputs"];
        let lm = &n2[crop2["masks"][0].as_str().unwrap()];
        assert_eq!((lm["class_type"].as_str(), lm["inputs"]["image"].as_str(), crop2["index"].as_i64()), (Some("LoadImageMask"), Some("m.png"), Some(0)));
        // 沒參考圖：單張改頭部（補表情用），只有 <image1>
        let mut no = p.clone();
        no["refs"] = json!([]);
        let (n, _) = build(&no, &dir, 0).unwrap();
        let te = &by_class(&n, "TextEncodeQwenImage21")[0]["inputs"];
        assert!(te["images.image_1"].is_array() && te.get("images.image_2").is_none());
        assert_eq!(by_class(&n, "SetLatentNoiseMask").len(), 1);
        // 不是 Qwen：擋
        let mut moss = p.clone();
        moss["family"] = json!("moss");
        moss["model"] = json!("moss_image_sft_int8_convrot.safetensors");
        assert!(build(&moss, &dir, 0).unwrap_err().0.contains("只支援 Qwen 2.1"));
    }

    #[test]
    fn pose_control_graph() {
        let dir = std::env::temp_dir();
        let p = json!({"mode": "txt2img", "family": "anima", "model": "anima-turbo-v1.1.safetensors", "prompt": "1girl", "negative": "",
                       "seed": 1, "width": 832, "height": 1216, "steps": 8, "cfg": 1, "sampler": "euler", "scheduler": "simple",
                       "control": {"enabled": true, "type": "pose", "preprocess": "none", "image": "skel.png", "strength": 1.0, "end": 0.8}});
        let (n, _) = build(&p, &dir, 0).unwrap();
        let ll = &by_class(&n, "AnimaLLLiteApply")[0]["inputs"];
        let patch = &n[ll["model_patch"][0].as_str().unwrap()];
        assert_eq!(patch["inputs"]["name"], "anima-lllite-pose-1.safetensors");
        assert_eq!(ll["end_percent"], 0.8);
        // 自己畫好的骨架圖：直接用，不抽
        assert!(by_class(&n, "SDPoseKeypointExtractor").is_empty());
        // 從照片抽骨架：SAM3 框人 → SDPose 抽點 → 畫成骨架圖，再接 LLLite
        let mut q = p.clone();
        q["control"]["preprocess"] = json!("pose");
        let (n, _) = build(&q, &dir, 0).unwrap();
        let ex = &by_class(&n, "SDPoseKeypointExtractor")[0]["inputs"];
        assert_eq!(n[ex["model"][0].as_str().unwrap()]["inputs"]["ckpt_name"], SDPOSE_CKPT);
        assert_eq!(ex["vae"][1], 2);
        let det = &n[ex["bboxes"][0].as_str().unwrap()];
        assert_eq!((det["class_type"].as_str(), ex["bboxes"][1].as_i64()), (Some("SAM3_Detect"), Some(1)));
        let draw = by_class(&n, "SDPoseDrawKeypoints");
        assert_eq!(draw.len(), 1);
        // 控制圖縮成畫面大小後才進 LLLite
        let ll = &by_class(&n, "AnimaLLLiteApply")[0]["inputs"];
        let scaled = &n[ll["image"][0].as_str().unwrap()];
        assert_ne!(scaled["class_type"], "SDPoseDrawKeypoints");
        // 疊兩張（陣列）：深度＋骨架各一個 LLLite，照順序接
        let mut two = p.clone();
        two["control"] = json!([{"enabled": true, "type": "depth", "preprocess": "none", "image": "d.png", "strength": 0.8, "end": 0.6},
                                {"enabled": true, "type": "pose", "preprocess": "none", "image": "skel.png"}]);
        let (n, _) = build(&two, &dir, 0).unwrap();
        let names: Vec<String> = by_class(&n, "ModelPatchLoader").iter().map(|v| v["inputs"]["name"].as_str().unwrap().to_string()).collect();
        assert_eq!(names.len(), 2);
        assert!(names.contains(&"anima-lllite-depth-1.safetensors".into()) && names.contains(&"anima-lllite-pose-1.safetensors".into()));
        assert_eq!(by_class(&n, "AnimaLLLiteApply").len(), 2);
        // 體位庫的姿勢參考圖：Anima 也吃（深度 0.8／前 60%，骨架 1.0）
        let mut pc = p.clone();
        pc["control"] = Value::Null;
        pc["pose_control"] = json!({"depth": "cowgirl_depth.png", "pose": "cowgirl_pose.png"});
        let (n, _) = build(&pc, &dir, 0).unwrap();
        let ll = by_class(&n, "AnimaLLLiteApply");
        assert_eq!(ll.len(), 2);
        let depth = ll.iter().find(|v| n[v["inputs"]["model_patch"][0].as_str().unwrap()]["inputs"]["name"] == "anima-lllite-depth-1.safetensors").unwrap();
        assert_eq!((depth["inputs"]["strength"].as_f64(), depth["inputs"]["end_percent"].as_f64()), (Some(0.8), Some(0.6)));
        assert!(by_class(&n, "LoadImage").iter().any(|v| v["inputs"]["image"] == format!("{POSE_INPUT}/cowgirl_pose.png")));
        // Qwen 2.1／MOSS 沒有 LLLite：控制整段不進圖
        let mut m = q.clone();
        m["family"] = json!("moss");
        m["model"] = json!("moss_image_sft_int8_convrot.safetensors");
        let (n, _) = build(&m, &dir, 0).unwrap();
        assert!(by_class(&n, "SDPoseKeypointExtractor").is_empty() && by_class(&n, "AnimaLLLiteApply").is_empty());
    }

    /// MOSS 色彩／深度控制（2026-10-31，ComfyUI 0.43 內建 MOSSImageControl＋darask0 的轉接器 LoRA）：
    /// 一張參考圖 → DA3 深度圖＋模糊後減色的色塊圖 → 條件；轉接器用一般 LoRA 載入器掛在模型上
    #[test]
    fn moss_control_maps_and_adapter() {
        let dir = std::env::temp_dir();
        let p = json!({"mode": "txt2img", "family": "moss", "model": "moss_image_sft_int8_convrot.safetensors", "prompt": "a girl", "negative": "",
                       "seed": 1, "width": 768, "height": 1024, "steps": 20, "cfg": 3, "sampler": "euler", "scheduler": "sgm_uniform",
                       "moss_control": {"enabled": true, "image": "ref.png", "strength": 0.8, "end": 0.6}});
        let (n, _) = build(&p, &dir, 0).unwrap();
        let ctl = &by_class(&n, "MOSSImageControl")[0]["inputs"];
        assert_eq!((ctl["strength"].as_f64(), ctl["end_percent"].as_f64()), (Some(0.8), Some(0.6)));
        assert!(ctl.get("depth_map").is_some() && ctl.get("color_map").is_some());
        assert!(!by_class(&n, "DA3Inference").is_empty() && !by_class(&n, "ImageQuantize").is_empty());
        assert!(by_class(&n, "LoraLoaderModelOnly").iter().any(|v| v["inputs"]["lora_name"] == MOSS_CONTROL_LORA));
        // 取樣器吃的是控制後的條件
        let ks = &by_class(&n, "KSampler")[0]["inputs"];
        assert_eq!(n[ks["positive"][0].as_str().unwrap()]["class_type"], "MOSSImageControl");
        // 只要深度
        let mut d = p.clone();
        d["moss_control"]["color"] = json!(false);
        let (n, _) = build(&d, &dir, 0).unwrap();
        let ctl = &by_class(&n, "MOSSImageControl")[0]["inputs"];
        assert!(ctl.get("color_map").is_none() && ctl.get("depth_map").is_some());
        // 姿勢參考圖＋有轉接器：深度圖直接當控制、前一半步數，從空白畫（不再用重繪 0.95 的老辦法）
        let mut pc = p.clone();
        pc["moss_control"] = Value::Null;
        pc["pose_control"] = json!({"depth": "cowgirl_depth.png", "pose": "cowgirl_pose.png", "adapter": MOSS_CONTROL_LORA});
        let (n, _) = build(&pc, &dir, 0).unwrap();
        let ctl = &by_class(&n, "MOSSImageControl")[0]["inputs"];
        assert_eq!(ctl["end_percent"].as_f64(), Some(0.5));
        assert!(ctl.get("color_map").is_none());
        assert_eq!(by_class(&n, "KSampler")[0]["inputs"]["denoise"], 1.0);
        assert!(!by_class(&n, "EmptyFlux2LatentImage").is_empty());
        // 沒轉接器：照舊從深度圖重繪 0.95
        pc["pose_control"]["adapter"] = Value::Null;
        let (n, _) = build(&pc, &dir, 0).unwrap();
        assert!(by_class(&n, "MOSSImageControl").is_empty());
        assert_eq!(by_class(&n, "KSampler")[0]["inputs"]["denoise"], 0.95);
        // 別的家族不吃
        let mut a = p.clone();
        a["family"] = json!("anima");
        let (n, _) = build(&a, &dir, 0).unwrap();
        assert!(by_class(&n, "MOSSImageControl").is_empty());
    }

    /// MOSS 4B 文字編碼器（2026-10-31）：設定選 4B → 繪匣附帶的 AnimaMOSS4BCLIPLoader（4B＋投影轉接器）取代 9B 的 CLIPLoader
    #[test]
    fn moss_4b_encoder_uses_projection_loader() {
        let dir = std::env::temp_dir();
        let mut p = json!({"mode": "txt2img", "family": "moss", "model": "moss_image_sft_int8_convrot.safetensors", "prompt": "a cat", "negative": "",
                           "seed": 1, "width": 768, "height": 1024, "steps": 20, "cfg": 3, "sampler": "euler", "scheduler": "sgm_uniform", "moss_te": "4b"});
        let (n, _) = build(&p, &dir, 0).unwrap();
        let ld = &by_class(&n, "AnimaMOSS4BCLIPLoader")[0]["inputs"];
        assert_eq!((ld["clip_name"].as_str(), ld["adapter_name"].as_str()), (Some(MOSS_TE_4B), Some(MOSS_4B_ADAPTER)));
        assert!(by_class(&n, "CLIPLoader").is_empty());
        // 預設 9B 照舊；別的家族不理這個設定
        p["moss_te"] = json!("9b");
        let (n, _) = build(&p, &dir, 0).unwrap();
        assert!(by_class(&n, "AnimaMOSS4BCLIPLoader").is_empty());
        p["moss_te"] = json!("4b");
        p["family"] = json!("anima");
        let (n, _) = build(&p, &dir, 0).unwrap();
        assert!(by_class(&n, "AnimaMOSS4BCLIPLoader").is_empty());
    }

    #[test]
    fn outpaint_graph() {
        let dir = play_dir("outpaint", 640, 480, &[]);
        let base = json!({"mode": "outpaint", "family": "anima", "model": "anima-turbo-v1.1.safetensors", "prompt": "a beach", "negative": "",
                          "seed": 3, "steps": 8, "cfg": 1, "sampler": "euler", "scheduler": "simple", "init_image": "in.png",
                          "outpaint": {"left": 100, "right": 0, "top": 0, "bottom": 64}, "inpaint": {"method": "lllite"}});
        let (n, info) = build(&base, &dir, 0).unwrap();
        let pad = &by_class(&n, "ImagePadForOutpaint")[0]["inputs"];
        // 100 → 104（8 的倍數往上取）
        assert_eq!((pad["left"].as_i64(), pad["bottom"].as_i64(), pad["feathering"].as_i64()), (Some(104), Some(64), Some(40)));
        assert_eq!((info["width"].as_i64(), info["height"].as_i64()), (Some(744), Some(544)));
        assert!(by_class(&n, "LoadImageMask").is_empty(), "擴圖不用遮罩檔");
        assert!(by_class(&n, "ImageCrop").is_empty(), "擴圖整張重畫");
        assert_eq!(by_class(&n, "KSampler")[0]["inputs"]["denoise"], 1.0);
        assert_eq!(info["prompt"], "a beach");
        // 遮罩接 ImagePadForOutpaint 的第 2 個輸出
        let comp = &by_class(&n, "ImageCompositeMasked")[0]["inputs"];
        assert_eq!(comp["destination"][1], 0);
        // 沒選邊：報錯
        let mut none = base.clone();
        none["outpaint"] = json!({});
        assert!(build(&none, &dir, 0).is_err());
        // Qwen 2.1：節點圖補延伸場景的句子，圖庫記的提示詞不變
        let mut q = base.clone();
        q["family"] = json!("qwen21");
        let (n, info) = build(&q, &dir, 0).unwrap();
        let te = by_class(&n, "TextEncodeQwenImage21");
        assert!(te[0]["inputs"]["prompt"].as_str().unwrap().starts_with(OUTPAINT_HINT));
        assert_eq!(info["prompt"], "a beach");
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn detail_graph() {
        let dir = play_dir("detail", 1024, 1024, &[(400, 200, 500, 320), (100, 800, 140, 860), (0, 0, 0, 0)]);
        let p = json!({"mode": "detail", "family": "anima", "model": "anima-turbo-v1.1.safetensors", "prompt": "1girl", "negative": "",
                       "seed": 9, "steps": 8, "cfg": 1, "sampler": "euler", "scheduler": "simple", "init_image": "in.png",
                       "detail": {"masks": ["m0.png", "m1.png", "m2.png"], "extra": "detailed face"}});
        let (n, info) = build(&p, &dir, 0).unwrap();
        // 空遮罩那張跳過：兩段
        let ks = by_class(&n, "KSampler");
        assert_eq!(ks.len(), 2);
        assert_eq!(ks[0]["inputs"]["denoise"], 0.4);
        assert_ne!(ks[0]["inputs"]["seed"], ks[1]["inputs"]["seed"]);
        assert_eq!(by_class(&n, "UNETLoader").len(), 1, "共用一組模型");
        assert_eq!(by_class(&n, "CLIPTextEncode")[0]["inputs"]["text"], DEFAULT_FACE_DETAIL_PROMPT);
        // 第一塊：外框 100×120，四周留 max(24, 120/3=40)
        let crop = &by_class(&n, "ImageCrop")[0]["inputs"];
        assert_eq!((crop["x"].as_i64(), crop["y"].as_i64(), crop["width"].as_i64(), crop["height"].as_i64()), (Some(360), Some(160), Some(180), Some(200)));
        // 第二段貼在第一段的結果上
        let comps = by_class(&n, "ImageCompositeMasked");
        assert_eq!(comps.len(), 2);
        let last = by_class(&n, "SaveImage")[0]["inputs"]["images"][0].as_str().unwrap().to_string();
        assert_eq!(n[&last]["class_type"], "ImageCompositeMasked");
        let prev = n[&last]["inputs"]["destination"][0].as_str().unwrap().to_string();
        assert_eq!(n[&prev]["class_type"], "ImageCompositeMasked");
        assert_eq!((info["width"].as_i64(), info["height"].as_i64()), (Some(1024), Some(1024)));
        let mut empty = p.clone();
        empty["detail"]["masks"] = json!([]);
        assert!(build(&empty, &dir, 0).is_err());
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn rembg_diff_detect_graphs() {
        let dir = play_dir("rembg", 512, 768, &[]);
        let p = json!({"mode": "rembg", "family": "anima", "model": "x.safetensors", "prompt": "", "negative": "", "seed": 1, "init_image": "in.png"});
        let (n, info) = build(&p, &dir, 0).unwrap();
        assert_eq!(by_class(&n, "LoadBackgroundRemovalModel")[0]["inputs"]["bg_removal_name"], BG_MODEL);
        assert_eq!(by_class(&n, "JoinImageWithAlpha").len(), 1);
        assert!(by_class(&n, "UNETLoader").is_empty() && by_class(&n, "KSampler").is_empty());
        assert_eq!((info["width"].as_i64(), info["height"].as_i64()), (Some(512), Some(768)));

        let d = json!({"mode": "diff", "family": "anima", "model": "anima-turbo-v1.1.safetensors", "prompt": "", "negative": "", "seed": 1,
                       "init_image": "in.png", "diff": {"req": "把表情改成开心的大笑"}});
        let (n, info) = build(&d, &dir, 0).unwrap();
        assert_eq!(by_class(&n, "UNETLoader")[0]["inputs"]["unet_name"], STRIP_QWEN);
        let te = by_class(&n, "TextEncodeQwenImage21");
        assert!(te[0]["inputs"]["prompt"].as_str().unwrap().contains("开心的大笑") && te[0]["inputs"]["prompt"].as_str().unwrap().contains("保持要求"));
        assert_eq!(info["family"], "qwen21");
        let mut e = d.clone();
        e["diff"] = json!({"req": "  "});
        assert!(build(&e, &dir, 0).is_err());

        let g = detect_graph("in.png", &["face", "hand"], 0.5);
        let det = g.values().find(|v| v["class_type"] == "SAM3_Detect").unwrap();
        assert_eq!(det["inputs"]["individual_masks"], true);
        assert_eq!(g.values().filter(|v| v["class_type"] == "PreviewImage").count(), 2);
        assert_eq!(g.values().filter(|v| v["class_type"] == "CheckpointLoaderSimple").count(), 1);
        // SAM3 的詞沒寫「:N」只回 1 個（ComfyUI sam3_clip._parse_prompts）→ 一張圖好幾張臉、兩隻手都要找到
        let words: Vec<&str> = g.values().filter(|v| v["class_type"] == "CLIPTextEncode").filter_map(|v| v["inputs"]["text"].as_str()).collect();
        assert!(words.contains(&"face:8") && words.contains(&"hand:8"), "{words:?}");
        let g = detect_graph("in.png", &["head:3"], 0.5);
        assert!(g.values().any(|v| v["inputs"]["text"] == "head:3"), "自己寫了上限就照用");
        assert!(!g.values().any(|v| v["class_type"] == "SaveImage"), "偵測結果不能進 output");
        let mut m = image::GrayImage::new(50, 40);
        assert_eq!(bbox_of(&m), None);
        m.put_pixel(10, 5, image::Luma([255]));
        m.put_pixel(20, 30, image::Luma([200]));
        assert_eq!(bbox_of(&m), Some((10, 5, 21, 31)));
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn depth_remap_and_custom_control_models() {
        let (g, _) = build(
            &json!({
                "mode": "txt2img",
                "model": "janima29b.safetensors",
                "prompt": "1girl",
                "width": 1024,
                "height": 1536,
                "control": {
                    "enabled": true,
                    "type": "depth_remap",
                    "preprocess": "depth_anything",
                    "model": "Anima-LLLite\\depth-v2.safetensors",
                    "preprocess_model": "depth_anything_vitb14.pth",
                    "strength": 0.9,
                    "start": 0.0,
                    "end": 1.0,
                    "image": "ref.png"
                }
            }),
            Path::new("."),
            0,
        )
        .unwrap();
        let remap: Vec<_> = g.values().filter(|v| v["class_type"] == "AnimaLLLiteRemapApply").collect();
        assert_eq!(remap.len(), 1);
        assert_eq!(remap[0]["inputs"]["lllite_name"], "Anima-LLLite\\depth-v2.safetensors");
        assert_eq!(remap[0]["inputs"]["auto_remap"], true);
        assert_eq!(remap[0]["inputs"]["manifest"], REMAP_AUTO_MANIFEST);
        assert_eq!(remap[0]["inputs"]["strength"], 0.9);
        assert_eq!(remap[0]["inputs"]["end_percent"], 1.0);
        assert!(g.values().all(|v| v["class_type"] != "AnimaLLLiteApply"));
        let da: Vec<_> = g.values().filter(|v| v["class_type"] == "DepthAnythingPreprocessor").collect();
        assert_eq!(da.len(), 1);
        assert_eq!(da[0]["inputs"]["ckpt_name"], "depth_anything_vitb14.pth");
        assert_eq!(da[0]["inputs"]["resolution"], 512);
    }

    #[test]
    fn krea2_hybrid_graph() {
        let (g, info) = build(
            &json!({
                "mode": "krea2_hybrid",
                "prompt": "anime illustration of a girl",
                "width": 1728,
                "height": 2304,
                "seed": 42,
                "sampler": "euler",
                "scheduler": "simple",
                "loras": [{"name": "krea2_style.safetensors", "strength": 0.6}],
                "krea2_hybrid": {
                    "raw_model": "krea2_anime_tuned_raw_fp8_scaled.safetensors",
                    "turbo_model": "krea2_anime_tuned_turbo_fp8_scaled.safetensors",
                    "steps": 8,
                    "split_step": 2,
                    "raw_cfg": 2.5,
                    "turbo_cfg": 1.0,
                    "shift": 1.15
                }
            }),
            Path::new("."),
            0,
        )
        .unwrap();
        assert_eq!(info["family"], "krea2");
        assert_eq!(info["width"], 1728);
        assert_eq!(info["height"], 2304);
        let vae_orig: Vec<_> = g.values().filter(|v| v["class_type"] == "VAELoader").collect();
        assert_eq!(vae_orig[0]["inputs"]["vae_name"], VAE);
        let (g_uwu, _) = build(
            &json!({
                "mode": "krea2_hybrid",
                "prompt": "anime illustration of a girl",
                "width": 1728,
                "height": 2304,
                "seed": 42,
                "krea2_hybrid": {
                    "raw_model": "krea2_anime_tuned_raw_fp8_scaled.safetensors",
                    "turbo_model": "Krea2 Anime_cgi_semireal  UWUv3.1 compact.safetensors",
                    "steps": 8,
                    "split_step": 2,
                    "raw_cfg": 2.5,
                    "turbo_cfg": 1.0,
                    "shift": 1.15
                }
            }),
            Path::new("."),
            0,
        )
        .unwrap();
        let vae_uwu: Vec<_> = g_uwu.values().filter(|v| v["class_type"] == "VAELoader").collect();
        assert_eq!(vae_uwu[0]["inputs"]["vae_name"], KREA2_UWU_VAE);
        let unets: Vec<_> = g.values().filter(|v| v["class_type"] == "UNETLoader").collect();
        assert_eq!(unets.len(), 2);
        let shifts: Vec<_> = g.values().filter(|v| v["class_type"] == "ModelSamplingFlux").collect();
        assert_eq!(shifts.len(), 2);
        assert!(shifts.iter().all(|s| s["inputs"]["base_shift"] == 1.15 && s["inputs"]["max_shift"] == 1.15));
        let ksa: Vec<_> = g.values().filter(|v| v["class_type"] == "KSamplerAdvanced").collect();
        assert_eq!(ksa.len(), 2);
        let s1 = ksa.iter().find(|k| k["inputs"]["start_at_step"] == 0).unwrap();
        let s2 = ksa.iter().find(|k| k["inputs"]["start_at_step"] == 2).unwrap();
        assert_eq!(s1["inputs"]["end_at_step"], 2);
        assert_eq!(s1["inputs"]["cfg"], 2.5);
        assert_eq!(s1["inputs"]["add_noise"], "enable");
        assert_eq!(s1["inputs"]["return_with_leftover_noise"], "enable");
        assert_eq!(s2["inputs"]["end_at_step"], 8);
        assert_eq!(s2["inputs"]["cfg"], 1.0);
        assert_eq!(s2["inputs"]["add_noise"], "disable");
        assert_eq!(s2["inputs"]["return_with_leftover_noise"], "disable");
        assert_eq!(s1["inputs"]["noise_seed"], s2["inputs"]["noise_seed"]);
        assert_eq!(g.values().filter(|v| v["class_type"] == "LoraLoaderModelOnly").count(), 2);
    }

    #[test]
    fn img2img_original_size_and_empty_fixed_fallback() {
        let dir = std::env::temp_dir().join("paintdeck_test_img2img_orig");
        let _ = std::fs::create_dir_all(&dir);
        let exact_name = "orig_exact_1728x2304.png";
        let odd_name = "orig_odd_1000x1500.png";
        image::RgbImage::new(1728, 2304).save(dir.join(exact_name)).unwrap();
        image::RgbImage::new(1000, 1500).save(dir.join(odd_name)).unwrap();

        // 1. size_mode: "original" 且原圖已對齊 16 倍數 → 保持原尺寸、不插多餘 ImageScale，且超過 2.4MP 自動切 Tiled VAE
        let (g1, info1) = build(
            &json!({
                "mode": "img2img",
                "model": "anima-preview.safetensors",
                "init_image": exact_name,
                "size_mode": "original",
                "prompt": "1girl",
                "negative": "",
                "steps": 20,
                "cfg": 5,
                "denoise": 0.4,
                "seed": 7
            }),
            &dir,
            0,
        )
        .unwrap();
        assert_eq!((info1["width"].as_i64(), info1["height"].as_i64()), (Some(1728), Some(2304)));
        assert_eq!(g1.values().filter(|v| v["class_type"] == "ImageScale").count(), 0);
        assert_eq!(g1.values().filter(|v| v["class_type"] == "VAEEncodeTiled").count(), 1);
        assert_eq!(g1.values().filter(|v| v["class_type"] == "VAEDecodeTiled").count(), 1);

        // 2. size_mode: "original" 且原圖非 16 倍數 → 對齊到 16 倍數（round_ties_even：1000/16=62.5→62→992, 1500/16=93.75→94→1504）並走 ImageScale
        let (g2, info2) = build(
            &json!({
                "mode": "img2img",
                "model": "anima-preview.safetensors",
                "init_image": odd_name,
                "size_mode": "original",
                "prompt": "1girl",
                "negative": "",
                "steps": 20,
                "cfg": 5,
                "denoise": 0.4,
                "seed": 8
            }),
            &dir,
            0,
        )
        .unwrap();
        assert_eq!((info2["width"].as_i64(), info2["height"].as_i64()), (Some(992), Some(1504)));
        let sc2: Vec<_> = g2.values().filter(|v| v["class_type"] == "ImageScale").collect();
        assert_eq!(sc2.len(), 1);
        assert_eq!((sc2[0]["inputs"]["width"].as_i64(), sc2[0]["inputs"]["height"].as_i64()), (Some(992), Some(1504)));

        // 3. size_mode: "fixed" 但寬高未填／為 0 → 自動回退原圖尺寸（不再掉回 256×256）
        let (g3, info3) = build(
            &json!({
                "mode": "img2img",
                "model": "anima-preview.safetensors",
                "init_image": exact_name,
                "size_mode": "fixed",
                "width": 0,
                "height": null,
                "prompt": "1girl",
                "negative": "",
                "steps": 20,
                "cfg": 5,
                "denoise": 0.4,
                "seed": 9
            }),
            &dir,
            0,
        )
        .unwrap();
        assert_eq!((info3["width"].as_i64(), info3["height"].as_i64()), (Some(1728), Some(2304)));
        assert_eq!(g3.values().filter(|v| v["class_type"] == "ImageScale").count(), 0);

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn face_bbox_and_sam3_boxes_detect_graphs() {
        let gb = face_bbox_detect_graph("in.png", FACE_BBOX_MODEL, 0.4);
        let prov: Vec<_> = gb.values().filter(|v| v["class_type"] == "UltralyticsDetectorProvider").collect();
        assert_eq!(prov.len(), 1);
        assert_eq!(prov[0]["inputs"]["model_name"], FACE_BBOX_MODEL);
        let segs: Vec<_> = gb.values().filter(|v| v["class_type"] == "BboxDetectorSEGS").collect();
        assert_eq!(segs.len(), 1);
        assert_eq!(segs[0]["inputs"]["threshold"], 0.4);
        assert_eq!(segs[0]["inputs"]["dilation"], 0);
        assert_eq!(segs[0]["inputs"]["crop_factor"], 1.0);
        assert_eq!(gb.values().filter(|v| v["class_type"] == "ImpactSEGSToMaskList").count(), 1);
        assert_eq!(gb.values().filter(|v| v["class_type"] == "PreviewImage").count(), 1);

        let (gs, crops) = sam3_boxes_detect_graph("in.png", &[(100, 80, 120, 140), (420, 90, 110, 130)], 1024, 1536, 0.4);
        assert_eq!(gs.values().filter(|v| v["class_type"] == "CheckpointLoaderSimple").count(), 1);
        assert_eq!(gs.values().filter(|v| v["class_type"] == "ImageCrop").count(), 2, "應先局部裁切再進 SAM3");
        assert_eq!(crops.len(), 2);
        assert_eq!(crops[0], (30, 10, 260, 280));
        let bbs: Vec<_> = gs.values().filter(|v| v["class_type"] == "PrimitiveBoundingBox").collect();
        assert_eq!(bbs.len(), 2);
        let dets: Vec<_> = gs.values().filter(|v| v["class_type"] == "SAM3_Detect").collect();
        assert_eq!(dets.len(), 2);
        for d in &dets {
            assert!(d["inputs"].get("bboxes").is_some(), "SAM3_Detect 應接 PrimitiveBoundingBox");
            assert!(d["inputs"].get("conditioning").is_none(), "走框提示精修時不應帶文字 conditioning");
            assert_eq!(d["inputs"]["refine_iterations"], 1);
            assert_eq!(d["inputs"]["individual_masks"], true);
        }
        assert_eq!(gs.values().filter(|v| v["class_type"] == "PreviewImage").count(), 2);
    }

    #[test]
    fn sam3_grounded_detect_graph_wires_points_and_crops() {
        let reg = crate::pe::VlGroundingRegion {
            bbox: (120, 800, 620, 1000),
            pos_points: vec![(430, 1300), (520, 1500)],
            neg_points: vec![(760, 1100), (10, 10)], // (10,10) 在裁切區外應自動過濾
        };
        let (g, crops) = sam3_grounded_detect_graph("girl.png", &[reg], 1254, 2000, 0.35, true, Some("black stockings"));
        assert_eq!(crops.len(), 1);
        assert_eq!(g.values().filter(|v| v["class_type"] == "ImageCrop").count(), 1);
        assert_eq!(g.values().filter(|v| v["class_type"] == "PrimitiveBoundingBox").count(), 1);
        let strs: Vec<_> = g.values().filter(|v| v["class_type"] == "PrimitiveString").collect();
        assert_eq!(strs.len(), 2, "正負點應各自透過 PrimitiveString 接入 SAM3_Detect");
        let det = g.values().find(|v| v["class_type"] == "SAM3_Detect").unwrap();
        assert!(det["inputs"].get("bboxes").is_some());
        assert!(det["inputs"].get("positive_coords").is_some());
        assert!(det["inputs"].get("negative_coords").is_some());
        assert!(det["inputs"].get("conditioning").is_some());
        assert_eq!(det["inputs"]["individual_masks"], false);
        assert_eq!(det["inputs"]["refine_iterations"], 2);
    }

    #[test]
    fn sam3_mask_validation_and_krea2_detail_quality() {
        // 1. 模擬 SAM3 挖空雙眼只剩月牙下巴 + 孤立耳尖 → 必須自動退回完整覆蓋眼部的橢圓 YOLO 臉框
        let (iw, ih) = (1024u32, 1536u32);
        let yolo_box = (400u32, 200u32, 200u32, 160u32);
        let mut broken = image::GrayImage::new(iw, ih);
        for py in 300..355 {
            for px in 450..560 {
                broken.put_pixel(px, py, image::Luma([255]));
            }
        }
        for py in 240..270 {
            for px in 405..430 {
                broken.put_pixel(px, py, image::Luma([255]));
            }
        }
        let fixed = select_face_mask(Some(broken), yolo_box, iw, ih);
        // 橢圓兜底應覆蓋臉框中心眼部位置 (500, 255)
        assert_eq!(fixed.get_pixel(500, 255).0[0], 255, "殘缺 SAM3 遮罩應退回橢圓臉框保住雙眼");
        // 矩形四個外角不應為白（證明是柔和橢圓而非生硬矩形）
        assert_eq!(fixed.get_pixel(400, 200).0[0], 0);

        // 2. 模擬完整的 SAM3 人臉遮罩中間僅有一個小洞 → 掃描線填洞後保留 SAM3 精細輪廓
        let mut good = make_elliptical_box_mask(yolo_box, iw, ih);
        for py in 250..270 {
            for px in 490..510 {
                good.put_pixel(px, py, image::Luma([0]));
            }
        }
        let healed = select_face_mask(Some(good), yolo_box, iw, ih);
        assert_eq!(healed.get_pixel(500, 260).0[0], 255, "內部小洞應被填平");

        // 3. Krea 2 Turbo 修臉：一律採用通用局部精修提示詞（即使原圖有超長全身詞也不混入）、低 denoise=0.3 有效步數補償、小裁切區限制過度 lanczos 虛拉
        let dir = play_dir("krea2_detail", 1024, 1536, &[(434, 236, 662, 385)]);
        let long_prompt = "Wide full-length mid-low angle anime character illustration of Lovely Labrynth of the Silver Castle from Yu-Gi-Oh! heeled shoes. ".repeat(5);
        let p = json!({
            "mode": "detail",
            "family": "krea2",
            "model": "krea2_anime_tuned_turbo_fp8_scaled.safetensors",
            "prompt": long_prompt,
            "negative": "",
            "seed": 42,
            "steps": 8,
            "cfg": 1.0,
            "denoise": 0.3,
            "sampler": "euler",
            "scheduler": "simple",
            "init_image": "in.png",
            "detail": {"masks": ["m0.png"], "what": "face", "extra": ""}
        });
        let (n, _) = build(&p, &dir, 0).unwrap();
        let ks = &by_class(&n, "KSampler")[0]["inputs"];
        assert!(ks["steps"].as_i64().unwrap() >= 14, "denoise=0.3 時應補償至至少 14 步保證有效步數 >= 4");
        let clips = by_class(&n, "CLIPTextEncode");
        let clip_text = clips[0]["inputs"]["text"].as_str().unwrap();
        assert!(clip_text.starts_with(DEFAULT_FACE_DETAIL_PROMPT), "未傳 face_prompt 時應兜底預設通用眼部詞：{clip_text}");
        assert!(!clip_text.contains("heeled shoes"), "不應帶入全身長詞：{clip_text}");
        assert!(clip_text.contains("no shadow crossing the face"), "Krea 2 應自動補齊均勻打光尾句");
        // 裁切區約 380×301，限制單邊最多 2×，放大寬度應明顯小於原本虛拉的 1200
        let up_scale = &by_class(&n, "ImageScale")[0]["inputs"];
        assert!(up_scale["width"].as_i64().unwrap() <= 832, "不應將 380px 小臉暴力 lanczos 拉到 1200px");

        // 4. 修手（hand）與臉手同修（both）：同樣嚴格採用通用局部精修提示詞，且臉／手各自獨立編碼不互污染
        let mut p_hand = p.clone();
        p_hand["detail"] = json!({"masks": ["m0.png"], "what": "hand", "hand_prompt": ""});
        let (nh, _) = build(&p_hand, &dir, 0).unwrap();
        let ch = by_class(&nh, "CLIPTextEncode");
        let th = ch[0]["inputs"]["text"].as_str().unwrap();
        assert!(th.starts_with(DEFAULT_HAND_DETAIL_PROMPT), "修手留空應兜底預設通用手部詞：{th}");
        assert!(th.contains("five well-proportioned fingers"), "Krea 2 修手應自動補齊手部特寫尾句");

        let p_anima_generic = json!({
            "mode": "detail",
            "family": "anima",
            "model": "anima-turbo-v1.1.safetensors",
            "prompt": "1girl, full body, castle background, dress, boots",
            "negative": "",
            "seed": 7,
            "steps": 8,
            "cfg": 1.0,
            "denoise": 0.4,
            "sampler": "euler",
            "scheduler": "simple",
            "init_image": "in.png",
            "detail": {"masks": ["m0.png"], "what": "face", "face_prompt": "detailed eyes"}
        });
        let (na, _) = build(&p_anima_generic, &dir, 0).unwrap();
        let ca = by_class(&na, "CLIPTextEncode");
        assert_eq!(ca[0]["inputs"]["text"].as_str().unwrap(), "detailed eyes");

        // 5. 放大流水線後段順序：2. AI 精修細節 → 3. 模型放大 → 4. N 卡放大，且允許單開 AI 精修細節
        let p_up_all = json!({
            "mode": "upscale",
            "family": "krea2",
            "model": "krea2_anime_tuned_turbo_fp8_scaled.safetensors",
            "prompt": "1girl, silver hair, white dress",
            "negative": "",
            "seed": 99,
            "steps": 8,
            "cfg": 1.0,
            "sampler": "euler",
            "scheduler": "simple",
            "init_image": "in.png",
            "upscale": {"refine": true, "denoise": 0.3, "model_on": true, "scale": 2, "nv_on": true, "nv_scale": 2, "nv_quality": "ULTRA", "nv_style": "none"}
        });
        let (nu, _) = build(&p_up_all, &dir, 0).unwrap();
        let dec_id = nu.iter().find(|(_, v)| v["class_type"] == "VAEDecode").unwrap().0.clone();
        let up_node = nu.iter().find(|(_, v)| v["class_type"] == "ImageUpscaleWithModel").unwrap();
        assert_eq!(up_node.1["inputs"]["image"], json!([dec_id, 0]), "模型放大必須接在 AI 精修細節（VAEDecode）之後");
        let scale_id = nu.iter().find(|(_, v)| v["class_type"] == "ImageScale").unwrap().0.clone();
        let vsr_node = nu.iter().find(|(_, v)| v["class_type"] == "RTXVideoSuperResolution").unwrap();
        assert_eq!(vsr_node.1["inputs"]["images"], json!([scale_id, 0]), "N 卡放大必須接在模型放大之後");
        let up_ks = &by_class(&nu, "KSampler")[0]["inputs"];
        assert!(up_ks["steps"].as_i64().unwrap() >= 14, "Krea 2 Turbo 精修低 denoise=0.3 應補償有效步數");

        let p_refine_only = json!({
            "mode": "upscale",
            "family": "anima",
            "model": "anima-turbo-v1.1.safetensors",
            "prompt": "1girl, solo",
            "negative": "",
            "seed": 11,
            "steps": 8,
            "cfg": 1.0,
            "sampler": "euler",
            "scheduler": "simple",
            "init_image": "in.png",
            "upscale": {"refine": true, "denoise": 0.3, "model_on": false, "nv_on": false}
        });
        let (nr, info_r) = build(&p_refine_only, &dir, 0).unwrap();
        assert_eq!(by_class(&nr, "KSampler").len(), 1);
        assert!(by_class(&nr, "ImageUpscaleWithModel").is_empty());
        assert!(by_class(&nr, "RTXVideoSuperResolution").is_empty());
        assert_eq!((info_r["width"].as_i64(), info_r["height"].as_i64()), (Some(1024), Some(1536)));
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn mosstard_uses_loader_and_prompt_encode() {
        let dir = Path::new(".");
        // 1. 帶獨立 mosstard.artists 與 layout：應走 MossTardLoader + MossTardPromptEncode，負向仍走原始 CLIPLoader
        let (g1, _) = build(
            &json!({
                "mode": "txt2img",
                "family": "moss",
                "model": "MossTard_v1_int8_convrot.safetensors",
                "prompt": "1girl, solo, standing on rooftop",
                "negative": "watermark",
                "steps": 22,
                "cfg": 3.2,
                "width": 864,
                "height": 1152,
                "seed": 42,
                "mosstard": {
                    "artists": "by chen bin, (by wlop:0.75)",
                    "mix_mode": "blend",
                    "strength": 1.1
                },
                "layout": [
                    {"type": "character", "desc": "anime girl", "box": [0.2, 0.1, 0.8, 0.9]}
                ]
            }),
            dir,
            0,
        )
        .unwrap();
        assert_eq!(g1.values().filter(|v| v["class_type"] == "UNETLoader").count(), 0);
        let loaders: Vec<_> = g1.iter().filter(|(_, v)| v["class_type"] == "MossTardLoader").collect();
        assert_eq!(loaders.len(), 1);
        let loader_id = loaders[0].0.clone();
        assert_eq!(loaders[0].1["inputs"]["unet_name"], "MossTard_v1_int8_convrot.safetensors");
        assert_eq!(loaders[0].1["inputs"]["mix_mode"], "blend");
        assert_eq!(loaders[0].1["inputs"]["engram_strength"], 1.1);

        let encs: Vec<_> = g1.values().filter(|v| v["class_type"] == "MossTardPromptEncode").collect();
        assert_eq!(encs.len(), 1);
        assert_eq!(encs[0]["inputs"]["artists"], "by chen bin, (by wlop:0.75)");
        assert_eq!(encs[0]["inputs"]["mix_mode"], "blend");
        assert_eq!(encs[0]["inputs"]["engram_strength"], 1.1);
        assert_eq!(encs[0]["inputs"]["mosstard_table"], json!([loader_id, 2]));
        assert!(encs[0]["inputs"]["text"].as_str().unwrap().contains("\"abs_centralized\""));

        let clips: Vec<_> = g1.iter().filter(|(_, v)| v["class_type"] == "CLIPLoader").collect();
        assert_eq!(clips.len(), 1);
        let raw_clip_id = clips[0].0.clone();
        let neg_encs: Vec<_> = g1.values().filter(|v| v["class_type"] == "CLIPTextEncode").collect();
        assert_eq!(neg_encs.len(), 1);
        assert_eq!(neg_encs[0]["inputs"]["text"], "watermark");
        assert_eq!(neg_encs[0]["inputs"]["clip"], json!([raw_clip_id, 0]));

        // 2. mosstard.artists 為空時：仍走 MossTardLoader，正向用 patched CLIP 接 CLIPTextEncode（支援內聯 by artist）
        let (g2, _) = build(
            &json!({
                "mode": "txt2img",
                "family": "moss",
                "model": "MossTard_v1_int8_convrot.safetensors",
                "prompt": "by wlop, 1girl",
                "negative": "",
                "steps": 22,
                "cfg": 3.2,
                "width": 864,
                "height": 1152,
                "seed": 43,
                "mosstard": { "artists": "", "mix_mode": "concat", "strength": 1.0 }
            }),
            dir,
            0,
        )
        .unwrap();
        let loader2_id = g2.iter().find(|(_, v)| v["class_type"] == "MossTardLoader").unwrap().0.clone();
        assert_eq!(g2.values().filter(|v| v["class_type"] == "MossTardPromptEncode").count(), 0);
        let pos2 = g2.values().find(|v| v["class_type"] == "CLIPTextEncode" && v["inputs"]["text"] == "by wlop, 1girl").unwrap();
        assert_eq!(pos2["inputs"]["clip"], json!([loader2_id, 1]));

        // 3. 一般 MOSS 模型未填畫師時不受影響，繼續走 UNETLoader + CLIPTextEncode
        let (g3, _) = build(
            &json!({
                "mode": "txt2img",
                "family": "moss",
                "model": "OneObsession_BASE_v2-INT8.safetensors",
                "prompt": "1girl",
                "negative": "",
                "steps": 25,
                "cfg": 3.0,
                "width": 864,
                "height": 1152,
                "seed": 44
            }),
            dir,
            0,
        )
        .unwrap();
        assert_eq!(g3.values().filter(|v| v["class_type"] == "UNETLoader").count(), 1);
        assert_eq!(g3.values().filter(|v| v["class_type"] == "MossTardLoader").count(), 0);
        assert_eq!(g3.values().filter(|v| v["class_type"] == "MossTardPromptEncode").count(), 0);

        // 4. 一般 MOSS 模型（OneObsession）填寫畫師 + external_table：底模維持 UNETLoader，正向走 MossTardPromptEncode(external_table)
        let (g4, _) = build(
            &json!({
                "mode": "txt2img",
                "family": "moss",
                "model": "OneObsession_BASE_v2-INT8.safetensors",
                "prompt": "1girl, solo",
                "negative": "lowres",
                "steps": 25,
                "cfg": 3.5,
                "width": 864,
                "height": 1152,
                "seed": 45,
                "mosstard": {
                    "artists": "by chen bin, (by wlop:0.75)",
                    "mix_mode": "concat",
                    "strength": 1.5,
                    "external_table": "diffusion_models/MossTard_v1_int8_convrot.safetensors"
                }
            }),
            dir,
            0,
        )
        .unwrap();
        assert_eq!(g4.values().filter(|v| v["class_type"] == "UNETLoader").count(), 1);
        assert_eq!(g4.values().filter(|v| v["class_type"] == "MossTardLoader").count(), 0);
        let enc4: Vec<_> = g4.values().filter(|v| v["class_type"] == "MossTardPromptEncode").collect();
        assert_eq!(enc4.len(), 1);
        assert_eq!(enc4[0]["inputs"]["artists"], "by chen bin, (by wlop:0.75)");
        assert_eq!(enc4[0]["inputs"]["engram_strength"], 1.5);
        assert_eq!(enc4[0]["inputs"]["external_table"], "diffusion_models/MossTard_v1_int8_convrot.safetensors");
        assert!(enc4[0]["inputs"].get("mosstard_table").is_none());
        let neg4: Vec<_> = g4.values().filter(|v| v["class_type"] == "CLIPTextEncode").collect();
        assert_eq!(neg4.len(), 1);
        assert_eq!(neg4[0]["inputs"]["text"], "lowres");

        // 5. MOSS Turbo（CFG=1）外掛畫師表：維持 UNETLoader + MossTardPromptEncode + ConditioningZeroOut
        let (g5, _) = build(
            &json!({
                "mode": "txt2img",
                "family": "moss",
                "model": "moss_base_turbo_v1.1_int8_convrot.safetensors",
                "prompt": "1girl",
                "negative": "",
                "steps": 10,
                "cfg": 1.0,
                "width": 1024,
                "height": 1024,
                "seed": 46,
                "mosstard": {
                    "artists": "by wlop",
                    "mix_mode": "blend",
                    "strength": 1.5,
                    "external_table": "MossTard_v1_engrams_only_bf16.safetensors"
                }
            }),
            dir,
            0,
        )
        .unwrap();
        assert_eq!(g5.values().filter(|v| v["class_type"] == "UNETLoader").count(), 1);
        assert_eq!(g5.values().filter(|v| v["class_type"] == "MossTardPromptEncode").count(), 1);
        assert_eq!(g5.values().filter(|v| v["class_type"] == "ConditioningZeroOut").count(), 1);
    }

    #[test]
    fn moss_anypaint_inpaint_graph() {
        let dir = play_dir("moss_anypaint", 896, 1152, &[(200, 500, 700, 1080)]);
        // 1. 預設走 MOSS AnyPaint：自動補掛 moss_anypaint_rank32.safetensors、走 Prepare/Encode/ModelPatch、不走 ImageCompositeMasked
        let (g1, _) = build(
            &json!({
                "mode": "inpaint",
                "family": "moss",
                "model": "OneObsession_BASE_v2-INT8.safetensors",
                "init_image": "in.png",
                "mask": "m0.png",
                "prompt": "1girl wearing sheer black pantyhose",
                "negative": "",
                "steps": 25,
                "cfg": 3.5,
                "seed": 77,
                "inpaint": {"method": "anypaint", "grow": 10, "boundary_redraw_px": 24}
            }),
            &dir,
            0,
        )
        .unwrap();
        let prep = by_class(&g1, "MOSSAnyPaintPrepare");
        assert_eq!(prep.len(), 1);
        assert_eq!(prep[0]["inputs"]["boundary_redraw_px"], 24);
        assert_eq!(by_class(&g1, "MOSSAnyPaintEncode").len(), 1);
        assert_eq!(by_class(&g1, "MOSSAnyPaintModelPatch").len(), 1);
        assert_eq!(by_class(&g1, "ImageCompositeMasked").len(), 0);
        assert_eq!(by_class(&g1, "GrowMask").len(), 1);
        let loras = by_class(&g1, "LoraLoaderModelOnly");
        assert_eq!(loras.len(), 1);
        assert_eq!(loras[0]["inputs"]["lora_name"], MOSS_ANYPAINT_LORA);
        assert_eq!(by_class(&g1, "KSampler")[0]["inputs"]["denoise"], 1.0);

        // 2. 使用者已手動掛載 AnyPaint LoRA：不得重複補掛
        let (g2, _) = build(
            &json!({
                "mode": "inpaint",
                "family": "moss",
                "model": "mossImage_base_pruned_int8.safetensors",
                "init_image": "in.png",
                "mask": "m0.png",
                "prompt": "1girl wearing white stockings",
                "negative": "",
                "steps": 8,
                "cfg": 1.0,
                "seed": 78,
                "loras": [{"name": "moss/moss_anypaint_rank32.safetensors", "strength": 1.0}],
                "inpaint": {"method": "anypaint", "grow": 0}
            }),
            &dir,
            0,
        )
        .unwrap();
        assert_eq!(by_class(&g2, "LoraLoaderModelOnly").len(), 1);
        assert_eq!(by_class(&g2, "GrowMask").len(), 0);
        assert_eq!(by_class(&g2, "ConditioningZeroOut").len(), 1);

        // 3. 明確選 latent：走一般遮罩重繪（SetLatentNoiseMask + ImageCompositeMasked）
        let (g3, _) = build(
            &json!({
                "mode": "inpaint",
                "family": "moss",
                "model": "OneObsession_BASE_v2-INT8.safetensors",
                "init_image": "in.png",
                "mask": "m0.png",
                "prompt": "black stockings",
                "negative": "",
                "steps": 25,
                "cfg": 3.5,
                "denoise": 0.75,
                "seed": 79,
                "inpaint": {"method": "latent", "area": "full", "grow": 8, "blur": 12}
            }),
            &dir,
            0,
        )
        .unwrap();
        assert_eq!(by_class(&g3, "MOSSAnyPaintPrepare").len(), 0);
        assert_eq!(by_class(&g3, "SetLatentNoiseMask").len(), 1);
        assert_eq!(by_class(&g3, "ImageCompositeMasked").len(), 1);
    }

    #[test]
    fn krea2_anypaint_inpaint_graph() {
        let dir = play_dir("krea2_anypaint", 1024, 1536, &[(220, 620, 760, 1440)]);
        // 1. 預設走 Krea 2 AnyPaint：自動補掛 krea2_anypaint_rank32.safetensors、vlm_reference=true、不走 ImageCompositeMasked
        let (g1, _) = build(
            &json!({
                "mode": "inpaint",
                "family": "krea2",
                "model": "Krea2_Anime_Key_Visual_turbo_int8_convrot.safetensors",
                "init_image": "in.png",
                "mask": "m0.png",
                "prompt": "anime girl wearing black sheer pantyhose",
                "negative": "",
                "steps": 8,
                "cfg": 1.0,
                "seed": 88,
                "inpaint": {"method": "anypaint", "grow": 12, "boundary_redraw_px": 28}
            }),
            &dir,
            0,
        )
        .unwrap();
        let prep = by_class(&g1, "Krea2AnyPaintPrepare");
        assert_eq!(prep.len(), 1);
        assert_eq!(prep[0]["inputs"]["boundary_redraw_px"], 28);
        let enc = by_class(&g1, "Krea2AnyPaintEncode");
        assert_eq!(enc.len(), 1);
        assert_eq!(enc[0]["inputs"]["vlm_reference"], true);
        assert_eq!(by_class(&g1, "Krea2AnyPaintModelPatch").len(), 1);
        assert_eq!(by_class(&g1, "ImageCompositeMasked").len(), 0);
        assert_eq!(by_class(&g1, "ConditioningZeroOut").len(), 1);
        let loras = by_class(&g1, "LoraLoaderModelOnly");
        assert_eq!(loras.len(), 1);
        assert_eq!(loras[0]["inputs"]["lora_name"], KREA2_ANYPAINT_LORA);
        assert_eq!(by_class(&g1, "KSampler")[0]["inputs"]["denoise"], 1.0);

        // 2. 手動已掛載 Krea2 AnyPaint LoRA：不得重複補掛
        let (g2, _) = build(
            &json!({
                "mode": "inpaint",
                "family": "krea2",
                "model": "krea2_anime_tuned_turbo_fp8_scaled.safetensors",
                "init_image": "in.png",
                "mask": "m0.png",
                "prompt": "anime girl wearing white stockings",
                "negative": "",
                "steps": 8,
                "cfg": 1.0,
                "seed": 89,
                "loras": [{"name": "krea2/krea2_anypaint_rank32.safetensors", "strength": 1.0}],
                "inpaint": {"method": "dedicated", "grow": 0}
            }),
            &dir,
            0,
        )
        .unwrap();
        assert_eq!(by_class(&g2, "LoraLoaderModelOnly").len(), 1);
        assert_eq!(by_class(&g2, "GrowMask").len(), 0);

        // 3. 明確選 latent：走一般遮罩重繪
        let (g3, _) = build(
            &json!({
                "mode": "inpaint",
                "family": "krea2",
                "model": "Krea2_Anime_Key_Visual_turbo_int8_convrot.safetensors",
                "init_image": "in.png",
                "mask": "m0.png",
                "prompt": "black stockings",
                "negative": "",
                "steps": 8,
                "cfg": 1.0,
                "denoise": 0.7,
                "seed": 90,
                "inpaint": {"method": "latent", "area": "full", "grow": 8, "blur": 12}
            }),
            &dir,
            0,
        )
        .unwrap();
        assert_eq!(by_class(&g3, "Krea2AnyPaintPrepare").len(), 0);
        assert_eq!(by_class(&g3, "SetLatentNoiseMask").len(), 1);
        assert_eq!(by_class(&g3, "ImageCompositeMasked").len(), 1);
    }
}
