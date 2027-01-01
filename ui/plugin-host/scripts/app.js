// 繪匣原生外掛 UI 宿主橋接：模擬 ComfyUI scripts/app.js（跨路徑共用單例，避免 /scripts 與 /api/scripts 分裂）
export const app = window.__pdComfyApp || (window.__pdComfyApp = {
  extensions: [],
  graph: {
    _nodes: [],
    nodes: [],
    setDirtyCanvas() {},
  },
  canvas: {
    setDirty() {},
  },
  registerExtension(ext) {
    if (ext) this.extensions.push(ext);
  },
});
