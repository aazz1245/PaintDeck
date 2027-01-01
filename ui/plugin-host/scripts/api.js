// 繪匣原生外掛 UI 宿主橋接：模擬 ComfyUI scripts/api.js
function normalizeUrl(path) {
  const s = String(path || "");
  if (/^https?:\/\//i.test(s)) return s;
  return s.startsWith("/") ? s : "/" + s;
}

export const api = window.__pdComfyApi || (window.__pdComfyApi = {
  apiURL(path) {
    return normalizeUrl(path);
  },
  async fetchApi(path, options) {
    const url = normalizeUrl(path);
    const resp = await window.fetch(url, options);
    try {
      const isWardrobeRoll = url.includes("/anima-wardrobe-v6/roll");
      const isK2Build = url.includes("/k2ed/build");
      const isMossBuild = url.includes("/mossed/build");
      if (resp.ok && (isWardrobeRoll || isK2Build || isMossBuild)) {
        resp.clone().json().then((data) => {
          if (data && typeof data.text === "string" && data.text.trim()) {
            const src = isMossBuild ? "moss" : isK2Build ? "krea2" : "anima";
            window.__pdOnPluginPrompt?.(data.text, src, data);
          }
        }).catch(() => {});
      }
    } catch { /* ignore clone/parse errors */ }
    return resp;
  },
});
