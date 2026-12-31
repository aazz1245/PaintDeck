//! 內建 Colab L4 雲端算力控制台與「本機 RTX 4070 ↔ 雲端 Colab L4」熱切換 API（方案 A 獨立模組）。
//!   GET  /api/colab/status    → 查本機透明橋 (127.0.0.1:18188) 狀態、L4 顯存/佇列/閒置倒數與目前繪匣路由
//!   POST /api/colab/connect   → 智能解析貼上文字中的 URL 與 TOKEN，拉起透明橋並綁定 moss/krea2 至 Colab L4
//!   POST /api/colab/route     → 不關機秒切繪匣預設算力：local（本機 RTX 4070）↔ colab（雲端 Colab L4）
//!   POST /api/colab/free      → 釋放遠端 Colab L4 顯存（POST 127.0.0.1:18188/free）
//!   POST /api/colab/stage     → 按需提前熱裝 Drive 中的底模或 LoRA 到 Colab 本地 SSD
//!   POST /api/colab/shutdown  → 一鍵遠端釋放 Colab L4 停扣、停掉代理橋並切回本機 RTX 4070
//!   POST /api/colab/open      → 以系統預設瀏覽器安全打開白名單網址（Colab 筆記本或 127.0.0.1:18188 原生畫布）

use super::{bad, ok, ApiResult, Body, Shared};
use crate::nodes::Cfg;
use axum::extract::State;
use serde_json::{json, Value};
use std::path::PathBuf;
use std::time::Duration;

pub const BRIDGE_URL: &str = "http://127.0.0.1:18188";
pub const COLAB_NOTEBOOK_URL: &str = "https://colab.research.google.com/drive/1jSovAAYHPV0sYqs8-StxbOjV5J-CuzQW";
const COLAB_NODE_NAME: &str = "Colab L4 GPU";

fn local_http(timeout_secs: u64) -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .no_proxy()
        .timeout(Duration::from_secs(timeout_secs))
        .build()
        .map_err(|e| format!("建立 HTTP client 失敗：{e}"))
}

fn strip_win_verbatim(p: PathBuf) -> PathBuf {
    #[cfg(windows)]
    {
        let s = p.to_string_lossy();
        if let Some(rest) = s.strip_prefix(r"\\?\") {
            return PathBuf::from(rest);
        }
    }
    p
}

fn find_connect_script(app: &Shared) -> Result<PathBuf, String> {
    let mut candidates: Vec<PathBuf> = vec![];
    if let Some(p) = app.paths.web.parent() {
        candidates.push(p.join("tools").join("colab").join("connect-colab-node.ps1"));
    }
    candidates.push(app.paths.root.join("tools").join("colab").join("connect-colab-node.ps1"));
    if let Ok(exe) = std::env::current_exe() {
        if let Some(p) = exe.parent() {
            candidates.push(p.join("tools").join("colab").join("connect-colab-node.ps1"));
        }
    }
    for c in &candidates {
        if c.is_file() {
            return Ok(strip_win_verbatim(c.clone()));
        }
    }
    Err("找不到 tools\\colab\\connect-colab-node.ps1，請確認 Colab 工具檔存在。".into())
}

/// 從貼上的整行命令、URL/TOKEN 片段中提取 trycloudflare 網址與 Bearer Token（純標準庫實作，零額外依賴）
pub fn parse_url_token(raw: &str) -> (Option<String>, Option<String>) {
    let mut url: Option<String> = None;
    let mut token: Option<String> = None;

    // 1. 提取 https://xxx.trycloudflare.com
    let mut search = raw;
    while let Some(idx) = search.find("https://") {
        let rest = &search[idx..];
        let end = rest
            .find(|c: char| !(c.is_ascii_alphanumeric() || matches!(c, ':' | '/' | '.' | '-' | '_')))
            .unwrap_or(rest.len());
        let cand = rest[..end].trim_end_matches('/');
        if cand.ends_with(".trycloudflare.com") {
            url = Some(cand.to_string());
            break;
        }
        search = &rest[8..];
    }

    // 2. 優先提取 pd_colab_... 標記的 token
    if let Some(idx) = raw.find("pd_colab_") {
        let rest = &raw[idx..];
        let end = rest
            .find(|c: char| !(c.is_ascii_alphanumeric() || matches!(c, '_' | '-')))
            .unwrap_or(rest.len());
        if end > "pd_colab_".len() {
            token = Some(rest[..end].to_string());
        }
    }

    // 3. 回退：查找 -Token / TOKEN: 後緊接的值（支援使用者自訂 CUSTOM_TOKEN）
    if token.is_none() {
        for marker in ["-Token", "-token", "TOKEN:", "TOKEN :", "TOKEN=", "token:", "token="] {
            if let Some(idx) = raw.find(marker) {
                let after = raw[idx + marker.len()..].trim_start_matches([' ', '\t', ':', '=']);
                let stripped = after.trim_start_matches(['"', '\'', '`']);
                let end = stripped
                    .find(|c: char| c.is_whitespace() || matches!(c, '"' | '\'' | '`'))
                    .unwrap_or(stripped.len());
                let cand = &stripped[..end];
                if !cand.is_empty() && !cand.starts_with("http") {
                    token = Some(cand.to_string());
                    break;
                }
            }
        }
    }

    (url, token)
}

async fn run_connect_ps1(script: PathBuf, args: Vec<String>) -> Result<(bool, String), String> {
    tokio::task::spawn_blocking(move || {
        let mut cmd = std::process::Command::new("pwsh");
        cmd.args(["-NoProfile", "-ExecutionPolicy", "Bypass", "-File"])
            .arg(&script)
            .args(&args);
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            const CREATE_NO_WINDOW: u32 = 0x08000000;
            cmd.creation_flags(CREATE_NO_WINDOW);
        }
        let out = cmd.output().map_err(|e| format!("啟動 pwsh 失敗（請確認已安裝 PowerShell 7）：{e}"))?;
        let mut text = String::from_utf8_lossy(&out.stdout).to_string();
        let err = String::from_utf8_lossy(&out.stderr);
        if !err.trim().is_empty() {
            if !text.is_empty() {
                text.push('\n');
            }
            text.push_str(err.trim());
        }
        Ok((out.status.success(), text.trim().to_string()))
    })
    .await
    .map_err(|e| format!("背景執行失敗：{e}"))?
}

fn colab_node_id(cfg: &Cfg) -> Option<String> {
    cfg.nodes
        .iter()
        .find(|n| n.url.trim_end_matches('/') == BRIDGE_URL || n.name == COLAB_NODE_NAME)
        .map(|n| n.id.clone())
}

fn is_routed_to_colab(cfg: &Cfg) -> bool {
    let Some(id) = colab_node_id(cfg) else { return false };
    let enabled = cfg.get(&id).is_some_and(|n| n.enabled);
    if !enabled {
        return false;
    }
    ["moss", "krea2"]
        .iter()
        .any(|fam| cfg.bind.get(*fam).is_some_and(|ids| ids.contains(&id)))
}

async fn probe_bridge_status() -> Option<Value> {
    let http = local_http(3).ok()?;
    let r = http.get(format!("{BRIDGE_URL}/_colab/status")).send().await.ok()?;
    if !r.status().is_success() {
        return None;
    }
    let v: Value = r.json().await.ok()?;
    v.get("ok").and_then(Value::as_bool).unwrap_or(false).then_some(v)
}

pub async fn status(State(app): State<Shared>) -> ApiResult {
    let colab = probe_bridge_status().await;
    let online = colab.is_some();
    let cfg = app.pool.cfg();
    let bound = is_routed_to_colab(&cfg);
    let route = if online && bound { "colab" } else { "local" };
    ok(json!({
        "ok": true,
        "online": online,
        "route": route,
        "bound": bound,
        "colab": colab,
        "notebook_url": COLAB_NOTEBOOK_URL,
        "comfy_ui_url": BRIDGE_URL,
    }))
}

pub async fn connect(State(app): State<Shared>, Body(b): Body) -> ApiResult {
    let explicit_url = b["url"].as_str().unwrap_or("").trim().to_string();
    let explicit_tok = b["token"].as_str().unwrap_or("").trim().to_string();
    let raw_text = b["text"].as_str().unwrap_or("");
    let (parsed_url, parsed_tok) = parse_url_token(raw_text);

    let url = if !explicit_url.is_empty() { Some(explicit_url) } else { parsed_url };
    let token = if !explicit_tok.is_empty() { Some(explicit_tok) } else { parsed_tok };

    let (Some(url), Some(token)) = (url, token) else {
        return Err(bad("無法從輸入內容中辨識出完整的 trycloudflare.com 網址與 TOKEN，請直接複製 Colab Cell 5 輸出的整行命令或 URL+TOKEN 貼上。"));
    };

    let script = find_connect_script(&app).map_err(bad)?;
    let (success, output) = run_connect_ps1(script, vec!["-Url".into(), url.clone(), "-Token".into(), token])
        .await
        .map_err(bad)?;
    if !success {
        return Err(bad(if output.is_empty() { "連線 Colab L4 失敗".into() } else { output }));
    }
    ok(json!({ "ok": true, "url": url, "output": output }))
}

pub async fn route(State(app): State<Shared>, Body(b): Body) -> ApiResult {
    let target = b["target"].as_str().unwrap_or("").trim().to_ascii_lowercase();
    if target != "local" && target != "colab" {
        return Err(bad("target 僅支援 local（本機 RTX 4070）或 colab（雲端 Colab L4）"));
    }

    let bridge_online = probe_bridge_status().await.is_some();
    if target == "colab" && !bridge_online {
        return Err(bad("Colab L4 目前未開機或未連線，請先在 Colab 控制台完成連線後再切換。"));
    }

    let mut cfg = app.pool.cfg();
    let cid = match colab_node_id(&cfg) {
        Some(id) => id,
        None if target == "colab" => {
            return Err(bad("找不到 Colab L4 遠端節點，請先點「一鍵連線 Colab L4」。"));
        }
        None => {
            return ok(json!({
                "ok": true,
                "route": "local",
                "output": "目前已經使用【本機 RTX 4070】"
            }));
        }
    };

    if let Some(node) = cfg.nodes.iter_mut().find(|n| n.id == cid) {
        node.enabled = if target == "colab" { true } else { bridge_online };
    }

    if target == "colab" {
        cfg.bind.insert("moss".into(), vec![cid.clone()]);
        cfg.bind.insert("krea2".into(), vec![cid.clone()]);
    } else {
        for fam in ["moss", "krea2"] {
            if let Some(ids) = cfg.bind.get_mut(fam) {
                ids.retain(|x| x != &cid);
                if ids.is_empty() {
                    cfg.bind.remove(fam);
                }
            }
        }
    }

    app.pool.reload(cfg).map_err(bad)?;
    let msg = if target == "colab" {
        "已切換至【雲端 Colab L4】（MOSS 與 Krea 2 預設走雲端 L4）"
    } else {
        "已切換至【本機 RTX 4070】（Colab 連線仍保留不斷線，隨時可切回）"
    };
    ok(json!({ "ok": true, "route": target, "output": msg }))
}

pub async fn free_vram() -> ApiResult {
    let http = local_http(15).map_err(bad)?;
    let r = http
        .post(format!("{BRIDGE_URL}/free"))
        .json(&json!({"unload_models": true, "free_memory": true}))
        .send()
        .await
        .map_err(|e| bad(format!("無法連線 Colab L4 代理橋：{e}")))?;
    if !r.status().is_success() {
        return Err(bad(format!("釋放 Colab L4 顯存失敗：HTTP {}", r.status())));
    }
    ok(json!({ "ok": true, "output": "已釋放雲端 Colab L4 顯存" }))
}

pub async fn stage(Body(b): Body) -> ApiResult {
    let cat = b["category"].as_str().unwrap_or("").trim();
    let rel = b["rel_path"].as_str().unwrap_or("").trim();
    if !matches!(cat, "diffusion_models" | "loras") || rel.is_empty() {
        return Err(bad("參數錯誤：需要有效的 category 與 rel_path"));
    }
    // 新版 Colab Cell 5 改為非同步後台佇列，0.1 秒內立即回傳 HTTP 202（徹底避免 Cloudflare 100s HTTP 524）；
    // 保留 25 秒逾時兼容舊版快速小檔回應。
    let http = local_http(25).map_err(bad)?;
    let r = http
        .post(format!("{BRIDGE_URL}/_colab/stage"))
        .json(&json!({ cat: [rel] }))
        .send()
        .await
        .map_err(|e| bad(format!("按需熱裝請求失敗：{e}")))?;
    let st = r.status();
    let data: Value = r.json().await.unwrap_or_else(|_| json!({"ok": false}));
    if !st.is_success() {
        return Err(bad(format!("按需熱裝失敗（HTTP {st}）：{data}")));
    }
    ok(data)
}

pub async fn shutdown(State(app): State<Shared>) -> ApiResult {
    let script = find_connect_script(&app).map_err(bad)?;
    let (success, output) = run_connect_ps1(script, vec!["-Shutdown".into()]).await.map_err(bad)?;
    if !success {
        return Err(bad(if output.is_empty() { "遠端關機失敗".into() } else { output }));
    }
    ok(json!({ "ok": true, "route": "local", "output": output }))
}

/// 僅允許打開固定白名單的本機 ComfyUI 介面或固定 Colab 筆記本網址（供 Tauri 桌面版喚起系統瀏覽器）
pub async fn open_external(Body(b): Body) -> ApiResult {
    let which = b["which"].as_str().unwrap_or("");
    let target = match which {
        "colab" => COLAB_NOTEBOOK_URL,
        "comfy" => BRIDGE_URL,
        _ => return Err(bad("僅允許開啟 colab 或 comfy")),
    };
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        let _ = std::process::Command::new("cmd")
            .args(["/C", "start", "", target])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| bad(format!("無法開啟瀏覽器：{e}")))?;
    }
    #[cfg(not(windows))]
    {
        let _ = target;
    }
    ok(json!({ "ok": true, "url": target }))
}

#[cfg(test)]
mod tests {
    use super::parse_url_token;

    #[test]
    fn parse_full_pwsh_command() {
        let s = r#"pwsh -NoProfile -ExecutionPolicy Bypass -File "E:\AI\connect-colab-node.ps1" -Url "https://abc-123.trycloudflare.com" -Token "pd_colab_0123456789abcdef""#;
        let (u, t) = parse_url_token(s);
        assert_eq!(u.as_deref(), Some("https://abc-123.trycloudflare.com"));
        assert_eq!(t.as_deref(), Some("pd_colab_0123456789abcdef"));
    }

    #[test]
    fn parse_multiline_custom_token() {
        let s = "📌 URL   : https://foo-bar.trycloudflare.com/\n🔑 TOKEN : my_secret_tok_99";
        let (u, t) = parse_url_token(s);
        assert_eq!(u.as_deref(), Some("https://foo-bar.trycloudflare.com"));
        assert_eq!(t.as_deref(), Some("my_secret_tok_99"));
    }

    #[test]
    fn parse_missing_returns_none() {
        let (u, t) = parse_url_token("hello world");
        assert!(u.is_none());
        assert!(t.is_none());
    }
}
