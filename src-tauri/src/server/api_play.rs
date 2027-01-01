//! 生圖玩法裡要後端幫忙的部分（2026-10-20）：
//!   GET  /api/play/models   修臉用的 SAM3、去背用的 BiRefNet 裝了沒（ComfyUI 的模型清單）
//!   POST /api/detail        修臉／修手：SAM3 找出每張臉（手）的遮罩 → 存進 input → 排一張 mode=detail 的生圖任務
//!   POST /api/play/save_grid X/Y 對照表在網頁拼好的格子圖存進圖庫（multipart：image＝PNG、meta＝JSON {prompt, xy}）
//! 擴圖、差分、去背直接走 /api/generate（mode outpaint／diff／rembg，節點圖在 graphs.rs）。
use super::api_director::random_seed;
use super::{api_gen, api_models, bad, blocking, ok, ApiResult, Body, Shared};
use crate::graphs;
use crate::py::truthy;
use axum::extract::{Multipart, State};
use base64::Engine as _;
use serde_json::{json, Value};
use std::sync::{LazyLock, Mutex};
use std::time::{Duration, Instant};

/// 追蹤透過 /api/mask/vl/download 發起的 Qwen3-VL-4B (INT8 + F16 mmproj) 下載任務 ID
static VL_DL_IDS: LazyLock<Mutex<Vec<u64>>> = LazyLock::new(|| Mutex::new(vec![]));

/// 偵測任務最多等多久（前面可能還排著別的圖）
const DETECT_WAIT: Duration = Duration::from_secs(900);
/// 一次最多修幾個地方（graphs.rs 的 detail 也只收 8 個）
const MAX_PARTS: usize = 8;

/// ComfyUI 的清單裡有沒有生圖站要的這個檔（或同一家改過名字的版本，見 comfy::pick_alternative）；沒有的話 Err 是講清楚缺什麼、放哪、去哪下載的白話
fn have(list: &[Value], name: &str) -> Result<(), String> {
    let names: Vec<String> = list.iter().filter_map(|v| v.as_str().map(str::to_owned)).collect();
    crate::comfy::pick_alternative(name, &names).map(|_| ())
}

/// 在 ComfyUI UltralyticsDetectorProvider 清單裡找二次元專用人臉框模型（bbox/99coins_anime_girl_face_box.pt）
fn find_face_bbox_model(list: &[Value]) -> Option<String> {
    let want = graphs::FACE_BBOX_MODEL.to_lowercase();
    let want_base = want.rsplit('/').next().unwrap_or(&want);
    let mut base_match = None;
    for v in list {
        let Some(raw) = v.as_str() else { continue };
        let norm = raw.replace('\\', "/").to_lowercase();
        if norm == want {
            return Some(raw.to_string());
        }
        if base_match.is_none() && norm.rsplit('/').next() == Some(want_base) {
            base_match = Some(raw.to_string());
        }
    }
    base_match
}

async fn collect_preview_pngs(app: &Shared, h: &Value) -> Result<Vec<Vec<u8>>, super::ApiError> {
    let mut outs: Vec<(i64, Value)> = h["outputs"]
        .as_object()
        .map(|o| o.iter().map(|(k, v)| (k.parse().unwrap_or(0), v.clone())).collect())
        .unwrap_or_default();
    outs.sort_by_key(|x| x.0);
    let mut pngs = vec![];
    for (_, o) in outs {
        for im in o["images"].as_array().into_iter().flatten() {
            let s = |k: &str| im[k].as_str().unwrap_or("").to_string();
            pngs.push(app.comfy.view(&s("filename"), &s("subfolder"), &s("type")).await.map_err(|e| bad(e.0))?);
        }
    }
    Ok(pngs)
}

fn decode_mask_luma(bytes: &[u8], iw: u32, ih: u32) -> Result<image::GrayImage, String> {
    let img = image::load_from_memory(bytes)
        .map_err(|e| format!("讀不了偵測結果：{e}"))?
        .to_luma8();
    Ok(if img.dimensions() == (iw, ih) {
        img
    } else {
        image::imageops::resize(&img, iw, ih, image::imageops::FilterType::Nearest)
    })
}

pub async fn models(State(app): State<Shared>) -> ApiResult {
    let sam = app.comfy.options("CheckpointLoaderSimple", "ckpt_name").await.unwrap_or_default();
    let bg = app.comfy.options("LoadBackgroundRemovalModel", "bg_removal_name").await.unwrap_or_default();
    let ultra = app.comfy.options("UltralyticsDetectorProvider", "model_name").await.unwrap_or_default();
    let face_bbox = find_face_bbox_model(&ultra).is_some();
    ok(json!({
        "sam3": have(&sam, graphs::SAM3_CKPT).is_ok(),
        "bg": have(&bg, graphs::BG_MODEL).is_ok(),
        "face_bbox": face_bbox,
        "sam3_name": graphs::SAM3_CKPT,
        "face_bbox_name": graphs::FACE_BBOX_MODEL,
        "bg_name": graphs::BG_MODEL
    }))
}

/// 等 ComfyUI 的 /history 出現這個任務，回傳那一筆（失敗回 ComfyUI 的錯誤訊息）；what＝錯誤訊息開頭（「偵測」「TTS」）
pub(super) async fn wait_history(app: &Shared, pid: &str, what: &str) -> Result<Value, String> {
    let start = Instant::now();
    loop {
        if let Ok(h) = app.comfy.get(&format!("/history/{pid}")).await {
            if let Some(e) = h.get(pid) {
                let st = &e["status"];
                if st["status_str"] == "error" {
                    let msg = st["messages"]
                        .as_array()
                        .into_iter()
                        .flatten()
                        .find(|m| m[0] == "execution_error")
                        .and_then(|m| m[1]["exception_message"].as_str())
                        .unwrap_or("請看 ComfyUI 視窗的訊息")
                        .trim()
                        .to_string();
                    return Err(format!("{what}失敗：{msg}"));
                }
                if truthy(st.get("completed")) || st["status_str"] == "success" {
                    return Ok(e.clone());
                }
            }
        }
        if start.elapsed() > DETECT_WAIT {
            let _ = app.comfy.post("/queue", &json!({"delete": [pid]})).await;
            return Err(format!("{what}等太久了（ComfyUI 前面排了很多張）：等佇列空一點再試"));
        }
        tokio::time::sleep(Duration::from_millis(700)).await;
    }
}

/// {params: 原圖的生成參數，init_image＝input 裡的檔名, what: "face"|"hand"|"both", threshold?, denoise?, extra?}
pub async fn detail(State(app): State<Shared>, Body(b): Body) -> ApiResult {
    if !app.comfy.live().online {
        return Err(bad("ComfyUI 沒有連線。解法：重新開啟「繪匣 PaintDeck」。"));
    }
    let Some(Value::Object(mut p)) = b.get("params").cloned() else {
        return Err(bad("送來的資料格式不對：缺少 params"));
    };
    let init = p.get("init_image").and_then(Value::as_str).unwrap_or("").to_string();
    if init.is_empty() || init.contains(['/', '\\']) || init.contains("..") {
        return Err(bad("缺少要修的圖"));
    }
    let src = app.paths.input.join(&init);
    let (iw, ih) = blocking(move || image::image_dimensions(&src))
        .await
        .map_err(|_| bad("找不到要修的圖（input 裡的暫存檔可能被清掉了），請重新選一次圖"))?;
    let sam = app.comfy.options("CheckpointLoaderSimple", "ckpt_name").await.unwrap_or_default();
    // 檔名不一樣（改過名字、別的版本）也行：送出時 comfy.rs 會換成 ComfyUI 手上有的那個
    have(&sam, graphs::SAM3_CKPT).map_err(bad)?;
    let what = b.get("what").and_then(Value::as_str).unwrap_or("face");
    let th = b.get("threshold").and_then(Value::as_f64).unwrap_or(0.4);
    let ultra = if what != "hand" {
        app.comfy.options("UltralyticsDetectorProvider", "model_name").await.unwrap_or_default()
    } else {
        vec![]
    };
    let face_bbox_model = find_face_bbox_model(&ultra);
    let input = app.paths.input.clone();
    let stamp = format!("{:x}", random_seed());
    let masks = if let Some(bbox_model) = face_bbox_model {
        // 階段 A：用二次元專用 bbox/99coins_anime_girl_face_box.pt 精準框出每張人臉
        let bbox_nodes = graphs::face_bbox_detect_graph(&init, &bbox_model, th);
        let bbox_pid = app.comfy.submit(&Value::Object(bbox_nodes), &json!({})).await.map_err(|e| bad(e.0))?;
        let bbox_h = wait_history(&app, &bbox_pid, "人臉偵測").await.map_err(bad)?;
        let bbox_pngs = collect_preview_pngs(&app, &bbox_h).await?;
        let boxes: Vec<(u32, u32, u32, u32)> =
            blocking(move || -> Result<_, String> {
                let mut found = vec![];
                for bytes in &bbox_pngs {
                    let img = decode_mask_luma(bytes, iw, ih)?;
                    let Some(bb) = graphs::bbox_of(&img) else { continue };
                    let area = (bb.2 - bb.0) as u64 * (bb.3 - bb.1) as u64;
                    if area * 2000 < iw as u64 * ih as u64 {
                        continue;
                    }
                    found.push((area, (bb.0, bb.1, bb.2 - bb.0, bb.3 - bb.1)));
                }
                found.sort_by_key(|x| std::cmp::Reverse(x.0));
                found.truncate(MAX_PARTS);
                Ok(found.into_iter().map(|x| x.1).collect())
            })
            .await
            .map_err(bad)?;

        // 階段 B：對每張臉先做局部裁切再交給原生 SAM3_Detect（box_inputs 路徑）做精細輪廓分割，
        // 避免整張豎圖壓成 1008×1008 挖空雙眼；殘缺遮罩自動退回柔和橢圓 YOLO 臉框
        let (sam_pngs, sam_crops) = if !boxes.is_empty() {
            let (sam_nodes, crops) = graphs::sam3_boxes_detect_graph(&init, &boxes, iw, ih, th);
            let sam_pid = app.comfy.submit(&Value::Object(sam_nodes), &json!({})).await.map_err(|e| bad(e.0))?;
            let sam_h = wait_history(&app, &sam_pid, "SAM3 輪廓分割").await.map_err(bad)?;
            (collect_preview_pngs(&app, &sam_h).await?, crops)
        } else {
            (vec![], vec![])
        };

        let hand_pngs = if what == "both" {
            let hand_nodes = graphs::detect_graph(&init, &["hand"], th);
            let hand_pid = app.comfy.submit(&Value::Object(hand_nodes), &json!({})).await.map_err(|e| bad(e.0))?;
            let hand_h = wait_history(&app, &hand_pid, "偵測").await.map_err(bad)?;
            collect_preview_pngs(&app, &hand_h).await?
        } else {
            vec![]
        };

        blocking(move || -> Result<Vec<String>, String> {
            let mut list = vec![];
            for (k, bx) in boxes.into_iter().enumerate() {
                let sam_full = match (sam_pngs.get(k), sam_crops.get(k)) {
                    (Some(bytes), Some(&crop)) => {
                        let local = decode_mask_luma(bytes, crop.2, crop.3)?;
                        Some(graphs::paste_crop_mask(&local, crop, iw, ih))
                    }
                    _ => None,
                };
                let chosen = graphs::select_face_mask(sam_full, bx, iw, ih);
                let area = graphs::bbox_of(&chosen)
                    .map(|bb| (bb.2 - bb.0) as u64 * (bb.3 - bb.1) as u64)
                    .unwrap_or(0);
                if area * 2000 < iw as u64 * ih as u64 {
                    continue;
                }
                let name = format!("aw_detail_{stamp}_f{k}.png");
                chosen.save(input.join(&name)).map_err(|e| format!("存遮罩失敗：{e}"))?;
                list.push((area, name));
            }
            for (k, bytes) in hand_pngs.iter().enumerate() {
                let img = decode_mask_luma(bytes, iw, ih)?;
                let Some(bb) = graphs::bbox_of(&img) else { continue };
                let area = (bb.2 - bb.0) as u64 * (bb.3 - bb.1) as u64;
                if area * 2000 < iw as u64 * ih as u64 {
                    continue;
                }
                let name = format!("aw_detail_{stamp}_h{k}.png");
                img.save(input.join(&name)).map_err(|e| format!("存遮罩失敗：{e}"))?;
                list.push((area, name));
            }
            list.sort_by_key(|x| std::cmp::Reverse(x.0));
            Ok(list.into_iter().take(MAX_PARTS).map(|x| x.1).collect())
        })
        .await
        .map_err(bad)?
    } else {
        let words: Vec<(&str, &str)> = match what {
            "hand" => vec![("hand", "h")],
            "both" => vec![("face", "f"), ("hand", "h")],
            _ => vec![("face", "f")],
        };
        let mut tagged_pngs: Vec<(&'static str, Vec<u8>)> = vec![];
        for (word, tag) in words {
            let nodes = graphs::detect_graph(&init, &[word], th);
            let pid = app.comfy.submit(&Value::Object(nodes), &json!({})).await.map_err(|e| bad(e.0))?;
            let h = wait_history(&app, &pid, "偵測").await.map_err(bad)?;
            let prefix: &'static str = if tag == "h" { "h" } else { "f" };
            for bytes in collect_preview_pngs(&app, &h).await? {
                tagged_pngs.push((prefix, bytes));
            }
        }
        blocking(move || -> Result<Vec<String>, String> {
            let mut list = vec![];
            for (k, (prefix, bytes)) in tagged_pngs.iter().enumerate() {
                let img = decode_mask_luma(bytes, iw, ih)?;
                let Some(bb) = graphs::bbox_of(&img) else {
                    continue;
                };
                // 小於畫面 1/2000 的當雜點
                let area = (bb.2 - bb.0) as u64 * (bb.3 - bb.1) as u64;
                if area * 2000 < iw as u64 * ih as u64 {
                    continue;
                }
                let name = format!("aw_detail_{stamp}_{prefix}{k}.png");
                img.save(input.join(&name)).map_err(|e| format!("存遮罩失敗：{e}"))?;
                list.push((area, name));
            }
            // 大的先修
            list.sort_by_key(|x| std::cmp::Reverse(x.0));
            Ok(list.into_iter().take(MAX_PARTS).map(|x| x.1).collect())
        })
        .await
        .map_err(bad)?
    };
    if masks.is_empty() {
        let thing = match what {
            "hand" => "手",
            "both" => "臉或手",
            _ => "臉",
        };
        return Err(bad(format!("這張圖找不到{thing}（偵測門檻 {th}）。臉太小、太側面或被擋住時會找不到")));
    }

    // 生圖參數：照原圖的模型、LoRA、提示詞，換成 detail 模式；跟這次無關的欄位拿掉
    // 一鍵脫衣、四視圖、差分記的提示詞是給 Qwen 的改圖指令，不能拿來重畫臉：改用空白＋extra
    let mode = p.get("mode").and_then(Value::as_str).unwrap_or("").to_string();
    if let Some(r) = p.shift_remove("prompt_resolved") {
        if truthy(Some(&r)) {
            p.insert("prompt".into(), r);
        }
    }
    if matches!(mode.as_str(), "strip" | "sheet" | "diff" | "rembg") {
        p.insert("prompt".into(), json!(""));
    }
    for k in [
        "refs", "mask", "inpaint", "upscale", "control", "hires", "layout", "strip", "sheet", "diff", "outpaint", "pose_control",
        "video_preview", "poster", "size_mode", "pixels", "ref_pixels", "director", "agent", "comic", "idea", "pe_prompt", "detail",
    ] {
        p.shift_remove(k);
    }
    let extra = b.get("extra").and_then(Value::as_str).unwrap_or("").trim().to_string();
    // 兩個 SAM 局部裁切重繪（修臉／修手）統一採用「通用局部精修提示詞」邏輯；留空或未傳時自動兜底各自預設通用詞
    let face_prompt = b
        .get("face_prompt")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(graphs::DEFAULT_FACE_DETAIL_PROMPT);
    let hand_prompt = b
        .get("hand_prompt")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(graphs::DEFAULT_HAND_DETAIL_PROMPT);
    let n = masks.len();
    // 原圖（或純放大圖／外部匯入圖）若沒有記錄有效主模型，自動補一個 ComfyUI 現有的 UNET 模型，免得 UNETLoader 收到空字串失敗
    let model_empty = p
        .get("model")
        .and_then(Value::as_str)
        .map(|s| s.trim().is_empty() || s.starts_with("wf:"))
        .unwrap_or(true);
    if model_empty {
        let unets = app.comfy.options("UNETLoader", "unet_name").await.unwrap_or_default();
        let unet_names: Vec<&str> = unets.iter().filter_map(Value::as_str).collect();
        let picked = unet_names
            .iter()
            .copied()
            .find(|u| u.to_lowercase().contains("anima"))
            .or_else(|| unet_names.first().copied())
            .ok_or_else(|| bad("找不到可用的繪圖主模型來重畫臉部（UNETLoader 清單為空）"))?;
        p.insert("model".into(), json!(picked));
    }
    p.insert("mode".into(), json!("detail"));
    p.insert("init_image".into(), json!(init));
    p.insert("detail".into(), json!({"masks": masks, "what": what, "extra": extra, "face_prompt": face_prompt, "hand_prompt": hand_prompt, "from_mode": mode}));
    p.insert("denoise".into(), json!(b.get("denoise").and_then(Value::as_f64).unwrap_or(0.4).clamp(0.05, 1.0)));
    p.insert("seed".into(), json!(random_seed()));
    let jobs = api_gen::submit_jobs(&app, p, 1).await?;
    ok(json!({"jobs": jobs, "found": n}))
}

pub async fn save_grid(State(app): State<Shared>, mut mp: Multipart) -> ApiResult {
    let (mut png, mut meta) = (None, json!({}));
    while let Some(f) = mp.next_field().await.map_err(|e| bad(format!("讀不到上傳的資料：{e}")))? {
        match f.name() {
            Some("image") => png = Some(f.bytes().await.map_err(|e| bad(format!("讀不到上傳的圖：{e}")))?),
            Some("meta") => meta = serde_json::from_str(&f.text().await.unwrap_or_default()).unwrap_or(json!({})),
            _ => {}
        }
    }
    let png = png.ok_or_else(|| bad("沒有上傳對照表的圖"))?;
    let fname = format!("xy_{}_{:04x}_00001_.png", chrono::Local::now().format("%Y%m%d_%H%M%S"), random_seed() & 0xffff);
    let dst = app.paths.output.join("AnimaWeb").join(&fname);
    let (w, h) = blocking(move || -> Result<(u32, u32), String> {
        let im = image::load_from_memory(&png).map_err(|e| format!("不是可讀取的圖片：{e}"))?;
        std::fs::create_dir_all(dst.parent().unwrap_or(&dst)).map_err(|e| e.to_string())?;
        im.save_with_format(&dst, image::ImageFormat::Png).map_err(|e| format!("存檔失敗：{e}"))?;
        Ok((im.width(), im.height()))
    })
    .await
    .map_err(bad)?;
    let prompt = meta.get("prompt").and_then(Value::as_str).unwrap_or("").to_string();
    let params = json!({"mode": "xy", "model": "X/Y 對照表", "prompt": prompt, "seed": 0, "width": w, "height": h, "xy": meta.get("xy").cloned().unwrap_or(Value::Null)});
    let info = json!({"mode": "xy", "prompt": prompt, "negative": "", "seed": 0, "width": w, "height": h});
    let iid = app.db.add_image(&fname, "AnimaWeb", "output", &info, &params, None)?;
    let image = app.db.image(iid)?.map(Value::Object).unwrap_or(Value::Null);
    app.hub.send(json!({"type": "image", "job": Value::Null, "image": image}));
    ok(image)
}

/// GET /api/mask/vl/status → 回報遮罩精準選區專用 Qwen3-VL-4B (INT8 + F16 mmproj) 的安裝與下載進度
pub async fn vl_mask_status(State(app): State<Shared>) -> ApiResult {
    let mut st = app.pe.vl_grounding_status();
    let installed = st.get("installed").and_then(Value::as_bool).unwrap_or(false);
    let ids = VL_DL_IDS.lock().unwrap_or_else(|e| e.into_inner()).clone();
    let mut downloading = false;
    let mut dl_done = 0u64;
    let mut dl_total = 0u64;
    let mut dl_err: Option<String> = None;

    if installed {
        if !ids.is_empty() {
            VL_DL_IDS.lock().unwrap_or_else(|e| e.into_inner()).clear();
        }
    } else if !ids.is_empty() {
        let (done, total, over, fails) = api_models::progress_of(&ids);
        dl_done = done;
        dl_total = total;
        if !over {
            downloading = true;
        } else {
            if !fails.is_empty() {
                dl_err = Some(fails.join("；"));
            }
            VL_DL_IDS.lock().unwrap_or_else(|e| e.into_inner()).clear();
        }
    }

    let pct = if dl_total > 0 {
        ((dl_done as f64 / dl_total as f64) * 1000.0).round() / 10.0
    } else {
        0.0
    };
    if let Some(o) = st.as_object_mut() {
        o.insert("downloading".into(), json!(downloading));
        o.insert("done".into(), json!(dl_done));
        o.insert("total".into(), json!(dl_total));
        o.insert("pct".into(), json!(pct));
        if let Some(e) = dl_err {
            o.insert("download_error".into(), json!(e));
        }
    }
    ok(st)
}

/// POST /api/mask/vl/download → 一鍵下載 Qwen3-VL-4B-Instruct (Q8_0) 與 mmproj (F16) 至 ComfyUI\models\LLM\
pub async fn vl_mask_download(State(app): State<Shared>) -> ApiResult {
    let missing = app.pe.vl_grounding_missing_downloads().map_err(bad)?;
    if missing.is_empty() {
        VL_DL_IDS.lock().unwrap_or_else(|e| e.into_inner()).clear();
        return ok(json!({"ok": true, "have": true, "ids": []}));
    }
    let mut ids = vec![];
    let mut total = 0u64;
    let mut names = vec![];
    for (dest, url, size, sha) in missing {
        let name = dest
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_default();
        let id = api_models::download_to(url, dest, size, sha);
        ids.push(id);
        total += size;
        names.push(name);
    }
    *VL_DL_IDS.lock().unwrap_or_else(|e| e.into_inner()) = ids.clone();
    ok(json!({"ok": true, "have": false, "ids": ids, "names": names, "total": total}))
}

/// POST /api/mask/auto {image: input 裡的檔名, prompt: "legs, stockings" 或中文描述, threshold?: 0.35, mode?: "sam"|"vl"}
/// 支援兩檔選區：
/// - mode="sam"（預設）：原生 SAM 3.1 開放詞表快速分割；
/// - mode="vl"：先以本機 Qwen3-VL-4B (INT8) 輸出精準框與正負引導點並自動釋放顯存，再以局部裁切送交原生 SAM 3.1 精摳邊緣。
pub async fn auto_mask(State(app): State<Shared>, Body(b): Body) -> ApiResult {
    if !app.comfy.live().online {
        return Err(bad("ComfyUI 沒有連線，無法執行自動選區"));
    }
    let init = b.get("image").and_then(Value::as_str).unwrap_or("").trim().to_string();
    if init.is_empty() || init.contains(['/', '\\']) || init.contains("..") {
        return Err(bad("缺少輸入圖，請先放一張圖"));
    }
    let mode = b.get("mode").and_then(Value::as_str).unwrap_or("sam").trim().to_lowercase();
    let raw_prompt = b.get("prompt").and_then(Value::as_str).unwrap_or("").trim().to_string();
    if raw_prompt.is_empty() {
        return Err(bad(if mode == "vl" {
            "請輸入要精準選取的中／英文部位描述（例如：只選兩條腿上的黑絲，不要裙子和靴子）"
        } else {
            "請輸入要自動選取的英文部位詞（例如 legs、stockings）"
        }));
    }
    let src = app.paths.input.join(&init);
    let (iw, ih) = blocking(move || image::image_dimensions(&src))
        .await
        .map_err(|_| bad("找不到輸入圖（input 暫存檔可能已被清掉），請重新選圖"))?;
    let sam = app.comfy.options("CheckpointLoaderSimple", "ckpt_name").await.unwrap_or_default();
    have(&sam, graphs::SAM3_CKPT).map_err(bad)?;
    let th = b.get("threshold").and_then(Value::as_f64).unwrap_or(0.35).clamp(0.05, 0.95);

    if mode == "vl" {
        // 階段 1：Qwen3-VL-4B (INT8) 視覺定位（完成後自動釋放 llama-server 顯存）
        let grounded = app
            .pe
            .vl_grounding_locate(&init, &raw_prompt, iw, ih)
            .await
            .map_err(bad)?;
        let label_opt = (!grounded.sam_label.is_empty()).then_some(grounded.sam_label.as_str());
        let boxes_json: Vec<Value> = grounded
            .targets
            .iter()
            .map(|t| json!([t.bbox.0, t.bbox.1, t.bbox.2, t.bbox.3]))
            .collect();

        // 階段 2：先以 局部裁切 + BBox + 正負引導點 跑 SAM 3.1 精摳
        let (sam_nodes, crops) = graphs::sam3_grounded_detect_graph(
            &init,
            &grounded.targets,
            iw,
            ih,
            th,
            true,
            None,
        );
        let pid = app.comfy.submit(&Value::Object(sam_nodes), &json!({})).await.map_err(|e| bad(e.0))?;
        let h = wait_history(&app, &pid, "SAM 3.1 精摳").await.map_err(bad)?;
        let pngs = collect_preview_pngs(&app, &h).await?;

        let merge_crops = move |pngs: Vec<Vec<u8>>, crops: Vec<(u32, u32, u32, u32)>| -> Result<(Vec<u8>, usize, u64), String> {
            let mut merged = image::GrayImage::new(iw, ih);
            let mut found = 0usize;
            let total = (iw as u64).saturating_mul(ih as u64).max(1);
            for (k, bytes) in pngs.iter().enumerate() {
                let Some(&crop) = crops.get(k) else { break };
                let local = decode_mask_luma(bytes, crop.2, crop.3)?;
                let full = graphs::paste_crop_mask(&local, crop, iw, ih);
                let Some(bb) = graphs::bbox_of(&full) else { continue };
                let area = (bb.2 - bb.0) as u64 * (bb.3 - bb.1) as u64;
                if area * 2000 < total {
                    continue;
                }
                found += 1;
                for (dst, src) in merged.pixels_mut().zip(full.pixels()) {
                    if src.0[0] > dst.0[0] {
                        dst.0[0] = src.0[0];
                    }
                }
            }
            let lit = merged.pixels().filter(|p| p.0[0] >= 128).count() as u64;
            let mut out = std::io::Cursor::new(Vec::new());
            image::DynamicImage::ImageLuma8(merged)
                .write_to(&mut out, image::ImageFormat::Png)
                .map_err(|e| format!("編碼遮罩失敗：{e}"))?;
            Ok((out.into_inner(), found, lit))
        };

        let mut merged_res = blocking(move || merge_crops(pngs, crops)).await.map_err(bad)?;

        // 兜底重試：若正負點過嚴導致空遮罩，降門檻並改以純 BBox + sam_label 再精摳一次
        if merged_res.1 == 0 || merged_res.2 == 0 {
            let fallback_th = (th * 0.7).max(0.15);
            let (fb_nodes, fb_crops) = graphs::sam3_grounded_detect_graph(
                &init,
                &grounded.targets,
                iw,
                ih,
                fallback_th,
                false,
                label_opt,
            );
            let fb_pid = app.comfy.submit(&Value::Object(fb_nodes), &json!({})).await.map_err(|e| bad(e.0))?;
            let fb_h = wait_history(&app, &fb_pid, "SAM 3.1 兜底精摳").await.map_err(bad)?;
            let fb_pngs = collect_preview_pngs(&app, &fb_h).await?;
            merged_res = blocking(move || merge_crops(fb_pngs, fb_crops)).await.map_err(bad)?;
        }

        let (png_bytes, found, lit) = merged_res;
        if found == 0 || lit == 0 {
            return Err(bad(format!(
                "Qwen3-VL 已定位到 {} 處，但 SAM 3.1 無法摳出有效輪廓（門檻 {th:.2}），可試著調低門檻或微調描述",
                grounded.targets.len()
            )));
        }
        let total = (iw as u64).saturating_mul(ih as u64).max(1);
        let b64 = base64::engine::general_purpose::STANDARD.encode(png_bytes);
        let coverage = (lit as f64 / total as f64 * 1000.0).round() / 10.0;
        return ok(json!({
            "data_url": format!("data:image/png;base64,{b64}"),
            "found": found,
            "coverage": coverage,
            "width": iw,
            "height": ih,
            "mode": "vl",
            "sam_label": grounded.sam_label,
            "boxes": boxes_json
        }));
    }

    let mut words: Vec<String> = vec![];
    for part in raw_prompt.split([',', '，', '+', ';', '；', '\n']) {
        let w = part.trim();
        if !w.is_empty() && !words.iter().any(|x| x.eq_ignore_ascii_case(w)) {
            words.push(w.to_string());
            if words.len() >= 6 {
                break;
            }
        }
    }
    if words.is_empty() {
        return Err(bad("請輸入要自動選取的英文部位詞（例如 legs、stockings）"));
    }
    let refs: Vec<&str> = words.iter().map(String::as_str).collect();
    let nodes = graphs::detect_graph(&init, &refs, th);
    let pid = app.comfy.submit(&Value::Object(nodes), &json!({})).await.map_err(|e| bad(e.0))?;
    let h = wait_history(&app, &pid, "自動選區").await.map_err(bad)?;
    let pngs = collect_preview_pngs(&app, &h).await?;

    let (b64, found, coverage) = blocking(move || -> Result<(String, usize, f64), String> {
        let mut merged = image::GrayImage::new(iw, ih);
        let mut found = 0usize;
        let total = (iw as u64).saturating_mul(ih as u64).max(1);
        for bytes in &pngs {
            let img = decode_mask_luma(bytes, iw, ih)?;
            let Some(bb) = graphs::bbox_of(&img) else { continue };
            let area = (bb.2 - bb.0) as u64 * (bb.3 - bb.1) as u64;
            if area * 2000 < total {
                continue;
            }
            found += 1;
            for (dst, src) in merged.pixels_mut().zip(img.pixels()) {
                if src.0[0] > dst.0[0] {
                    dst.0[0] = src.0[0];
                }
            }
        }
        let lit = merged.pixels().filter(|p| p.0[0] >= 128).count() as u64;
        if found == 0 || lit == 0 {
            return Err(format!("找不到符合「{raw_prompt}」的區域（門檻 {th:.2}），可試著調低門檻或換更通用的詞（例如 legs）"));
        }
        let mut out = std::io::Cursor::new(Vec::new());
        image::DynamicImage::ImageLuma8(merged)
            .write_to(&mut out, image::ImageFormat::Png)
            .map_err(|e| format!("編碼遮罩失敗：{e}"))?;
        let b64 = base64::engine::general_purpose::STANDARD.encode(out.into_inner());
        let coverage = (lit as f64 / total as f64 * 1000.0).round() / 10.0;
        Ok((b64, found, coverage))
    })
    .await
    .map_err(bad)?;

    ok(json!({
        "data_url": format!("data:image/png;base64,{b64}"),
        "found": found,
        "coverage": coverage,
        "width": iw,
        "height": ih,
        "mode": "sam"
    }))
}
