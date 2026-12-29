//! 「隨機」頁的 MOSS 隨機產生器：
//! 用 Comfyui-MOSS-Editorial（作者灵冻不冻）當引擎。它是 ComfyUI 外掛，自己在 ComfyUI 上掛了
//! /mossed/* 的 HTTP API（/manifest、/chars、/outfits、/layout、/poses、/pose/img/...、/build…）。
//! 繪匣負責檢查／裝外掛並原樣轉送 /mossed/* 與 js/* 資源給原生面板宿主頁。
use super::api_refmod::{clone_pinned, installed_commit};
use super::api_wardrobe::{safe_segments, serve_plugin_js};
use super::{bad, blocking, ok, ApiError, ApiResult, Shared};
use axum::body::Bytes;
use axum::extract::{Path as UrlPath, RawQuery, State};
use axum::http::{header, HeaderMap, Method, StatusCode};
use axum::response::{IntoResponse, Response};
use serde_json::json;
use std::path::PathBuf;

pub const REPO: &str = "https://github.com/lingdongbudong/Comfyui-MOSS-Editorial";
pub const COMMIT: &str = "4e563dd046c399fa298ae19fb0c2864447a86c9c";
pub const DIR: &str = "Comfyui-MOSS-Editorial";
const PREFIX: &str = "/mossed/";

fn node_dir(app: &Shared) -> PathBuf {
    app.paths.comfy_root.join("custom_nodes").join(DIR)
}

pub(crate) fn cache_control_for(rest: &str) -> &'static str {
    if rest.starts_with("thumb/") || rest.starts_with("pose/img/") {
        "max-age=86400"
    } else {
        "no-store"
    }
}

async fn loaded(app: &Shared) -> bool {
    let Ok(url) = reqwest::Url::parse(&format!("{}{PREFIX}manifest", app.comfy.url())) else {
        return false;
    };
    matches!(app.comfy.forward(reqwest::Method::GET, url, None).await, Ok((200, _, _)))
}

/// GET /api/mossed/status → {installed, same, loaded, online, remote, repo, commit}
pub async fn status(State(app): State<Shared>) -> ApiResult {
    let dir = node_dir(&app);
    let (installed, head) = blocking(move || (dir.join("__init__.py").is_file(), installed_commit(&dir))).await;
    let online = app.comfy.live().online;
    let loaded = online && loaded(&app).await;
    ok(json!({
        "installed": installed,
        "same": head.as_deref() == Some(COMMIT),
        "loaded": loaded,
        "online": online,
        "remote": app.comfy.is_remote(),
        "repo": REPO,
        "commit": COMMIT,
    }))
}

/// POST /api/mossed/install → 裝到本機 ComfyUI 的 custom_nodes，回 {installed, fresh, restart}
pub async fn install(State(app): State<Shared>) -> ApiResult {
    static INSTALLING: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());
    let _g = INSTALLING.lock().await;
    if app.comfy.is_remote() {
        return Err(bad("現在連的是雲端的 ComfyUI：MOSS 隨機產生器只能裝在本機的 ComfyUI"));
    }
    let dest = node_dir(&app);
    let fresh = blocking(move || clone_pinned(&dest, REPO, COMMIT, DIR)).await.map_err(bad)?;
    ok(json!({
        "installed": true,
        "fresh": fresh,
        "restart": fresh || !loaded(&app).await,
    }))
}

/// GET／POST /api/mossed/x/<路徑> 或 /mossed/<路徑> → 本機 ComfyUI 的 /mossed/<路徑>
pub async fn forward(
    State(app): State<Shared>,
    method: Method,
    UrlPath(rest): UrlPath<String>,
    RawQuery(query): RawQuery,
    headers: HeaderMap,
    body: Bytes,
) -> Result<Response, ApiError> {
    let segs = safe_segments(&rest).ok_or_else(|| bad("路徑不對"))?;
    if !app.comfy.live().online {
        return Err(ApiError(
            StatusCode::SERVICE_UNAVAILABLE,
            "本機的 ComfyUI 沒有連線：MOSS 隨機產生器要 ComfyUI 開著".into(),
        ));
    }
    let mut url = reqwest::Url::parse(&format!("{}{PREFIX}", app.comfy.url())).map_err(|e| bad(e.to_string()))?;
    url.path_segments_mut().map_err(|_| bad("ComfyUI 網址不對"))?.pop_if_empty().extend(segs);
    url.set_query(query.as_deref());
    let m = if method == Method::POST { reqwest::Method::POST } else { reqwest::Method::GET };
    let send = (m == reqwest::Method::POST).then(|| {
        let ct = headers.get(header::CONTENT_TYPE).and_then(|v| v.to_str().ok()).unwrap_or("application/json").to_string();
        (body.to_vec(), ct)
    });
    let (code, ct, bytes) = app.comfy.forward(m, url, send).await.map_err(|e| ApiError(StatusCode::BAD_GATEWAY, e.0))?;
    if code == 404 && !loaded(&app).await {
        return Err(ApiError(
            StatusCode::NOT_FOUND,
            "本機 ComfyUI 還沒有 MOSS 隨機產生器（Comfyui-MOSS-Editorial 外掛）：到「隨機 → MOSS 隨機」安裝後重開 ComfyUI".into(),
        ));
    }
    let status = StatusCode::from_u16(code).unwrap_or(StatusCode::BAD_GATEWAY);
    let cache = cache_control_for(&rest);
    Ok((status, [(header::CONTENT_TYPE, ct), (header::CACHE_CONTROL, cache.to_string())], bytes).into_response())
}

/// GET /api/mossed/ext/<file> → 讀取本機 Comfyui-MOSS-Editorial/js/<file>
pub async fn ext_file(State(app): State<Shared>, UrlPath(rest): UrlPath<String>) -> Result<Response, ApiError> {
    serve_plugin_js(node_dir(&app), rest).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mossed_cache_control_caches_thumbs_and_pose_images() {
        assert_eq!(cache_control_for("thumb/motifs/a.webp"), "max-age=86400");
        assert_eq!(cache_control_for("pose/img/thumb/001"), "max-age=86400");
        assert_eq!(cache_control_for("pose/img/full/001"), "max-age=86400");
        assert_eq!(cache_control_for("build"), "no-store");
        assert_eq!(cache_control_for("manifest"), "no-store");
        assert_eq!(cache_control_for("layout"), "no-store");
    }
}
