//! 左側導覽列「畫風」頁（ComfyUI-RefStyleLoRA，作者 xih512750-cmd）：
//! 提供四步畫風識別、LoRA 匹配與角色標色提示詞工作台的本機透明代理與靜態腳本讀取：
//!   GET  /api/refstyle/status      外掛是否已安裝、ComfyUI 是否已載入 /refstyle/status
//!   GET  /api/refstyle/ext/{*rest} 安全讀取 custom_nodes\ComfyUI-RefStyleLoRA\web\js\<rest>
//!   GET|POST|DELETE /refstyle/{*rest} 原樣轉發至本機 ComfyUI 的 /refstyle/<rest>
//!   GET  /plugin-host/refstyle.html   讀取繪匣專用滿版外掛宿主頁
use super::api_wardrobe::safe_segments;
use super::{bad, blocking, ok, ApiError, ApiResult, Shared};
use axum::body::Bytes;
use axum::extract::{Path as UrlPath, RawQuery, State};
use axum::http::{header, HeaderMap, Method, StatusCode};
use axum::response::{IntoResponse, Response};
use serde_json::json;
use std::path::PathBuf;

pub const DIR: &str = "ComfyUI-RefStyleLoRA";
const PREFIX: &str = "/refstyle/";

fn node_dir(app: &Shared) -> PathBuf {
    app.paths.comfy_root.join("custom_nodes").join(DIR)
}

async fn loaded(app: &Shared) -> bool {
    let Ok(url) = reqwest::Url::parse(&format!("{}{PREFIX}status", app.comfy.url())) else {
        return false;
    };
    matches!(app.comfy.forward(reqwest::Method::GET, url, None).await, Ok((200, _, _)))
}

/// GET /api/refstyle/status → {installed, loaded, online, remote}
pub async fn status(State(app): State<Shared>) -> ApiResult {
    let dir = node_dir(&app);
    let installed = blocking(move || dir.join("__init__.py").is_file()).await;
    let online = app.comfy.live().online;
    let loaded = online && loaded(&app).await;
    ok(json!({
        "installed": installed,
        "loaded": loaded,
        "online": online,
        "remote": app.comfy.is_remote(),
    }))
}

/// GET / POST / DELETE /refstyle/{*rest} → 本機 ComfyUI 的 /refstyle/<rest>（query、body、content-type 原樣轉）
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
            "本機 ComfyUI 沒有連線：畫風識別工作台需要 ComfyUI 執行中".into(),
        ));
    }
    let mut url = reqwest::Url::parse(&format!("{}{PREFIX}", app.comfy.url())).map_err(|e| bad(e.to_string()))?;
    url.path_segments_mut()
        .map_err(|_| bad("ComfyUI 網址不對"))?
        .pop_if_empty()
        .extend(segs);
    url.set_query(query.as_deref());
    let m = match method {
        Method::POST => reqwest::Method::POST,
        Method::DELETE => reqwest::Method::DELETE,
        _ => reqwest::Method::GET,
    };
    let send = (m == reqwest::Method::POST).then(|| {
        let ct = headers
            .get(header::CONTENT_TYPE)
            .and_then(|v| v.to_str().ok())
            .unwrap_or("application/json")
            .to_string();
        (body.to_vec(), ct)
    });
    let (code, ct, bytes) = app.comfy.forward(m, url, send).await.map_err(|e| ApiError(StatusCode::BAD_GATEWAY, e.0))?;
    if code == 404 && !loaded(&app).await {
        return Err(ApiError(
            StatusCode::NOT_FOUND,
            "ComfyUI 尚未載入 ComfyUI-RefStyleLoRA 外掛路由，請重新啟動 ComfyUI 後再試".into(),
        ));
    }
    let status = StatusCode::from_u16(code).unwrap_or(StatusCode::BAD_GATEWAY);
    let cache = if rest == "preview" || rest.starts_with("preview/") {
        "max-age=3600"
    } else {
        "no-store"
    };
    Ok((status, [(header::CONTENT_TYPE, ct), (header::CACHE_CONTROL, cache.to_string())], bytes).into_response())
}

/// GET /api/refstyle/ext/{*rest} → 安全讀取 custom_nodes\ComfyUI-RefStyleLoRA\web\js\<rest>
pub async fn ext_file(State(app): State<Shared>, UrlPath(rest): UrlPath<String>) -> Result<Response, ApiError> {
    let segs = safe_segments(&rest).ok_or_else(|| bad("路徑不對"))?;
    let mut path = node_dir(&app).join("web").join("js");
    for s in segs {
        path.push(s);
    }
    let bytes = blocking(move || std::fs::read(&path).map_err(|_| "找不到 RefStyleLoRA 前端檔案".to_string()))
        .await
        .map_err(|m| ApiError(StatusCode::NOT_FOUND, m))?;
    let ct = if rest.ends_with(".css") {
        "text/css; charset=utf-8"
    } else if rest.ends_with(".json") {
        "application/json; charset=utf-8"
    } else {
        "application/javascript; charset=utf-8"
    };
    Ok((
        StatusCode::OK,
        [(header::CONTENT_TYPE, ct), (header::CACHE_CONTROL, "no-store")],
        bytes,
    )
        .into_response())
}

/// GET /plugin-host/refstyle.html → 讀取 RefStyleLoRA 專用滿版宿主頁
pub async fn host_html(State(app): State<Shared>) -> Result<Response, ApiError> {
    let path = app.paths.web.join("plugin-host").join("refstyle.html");
    let bytes = blocking(move || std::fs::read(&path).map_err(|_| "找不到 RefStyleLoRA 宿主頁".to_string()))
        .await
        .map_err(|m| ApiError(StatusCode::NOT_FOUND, m))?;
    Ok((
        StatusCode::OK,
        [(header::CONTENT_TYPE, "text/html; charset=utf-8"), (header::CACHE_CONTROL, "no-store")],
        bytes,
    )
        .into_response())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn refstyle_segments_reject_traversal() {
        assert_eq!(safe_segments("status"), Some(vec!["status"]));
        assert_eq!(safe_segments("memory/abc123"), Some(vec!["memory", "abc123"]));
        assert_eq!(safe_segments("../config"), None);
        assert_eq!(safe_segments("a\\..\\b"), None);
    }
}
