const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const indexHtml = fs.readFileSync(path.join(root, "ui", "index.html"), "utf8");
const appCss = fs.readFileSync(path.join(root, "ui", "css", "app.css"), "utf8");
const galleryJs = fs.readFileSync(path.join(root, "ui", "js", "gallery.js"), "utf8");

function loadZoomHelpers() {
  const start = galleryJs.indexOf("const LB_ZOOM_MIN");
  const end = galleryJs.indexOf("function applyLbZoom");
  assert.ok(start >= 0 && end > start, "lightbox zoom helpers should exist in gallery.js");
  const snippet = galleryJs
    .slice(start, end)
    .replace(/export\s+function\s+/g, "function ");
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(snippet, ctx);
  return ctx;
}

test("index.html and app.css configure lightbox zoom container, badge, and stacking", () => {
  assert.match(indexHtml, /<img id="lbImg"[^>]*draggable="false"/);
  assert.match(indexHtml, /id="lbZoomBadge"[^>]*hidden/);
  assert.match(appCss, /\.lb-img\s*\{[^}]*overflow:\s*hidden;/);
  assert.match(appCss, /\.lb-img\.zoomed img\s*\{\s*cursor:\s*grab;\s*\}/);
  assert.match(appCss, /\.lb-zoom-badge\s*\{/);
});

test("calcLightboxZoom zooms around cursor, clamps to [1, 8], and snaps back to 1x", () => {
  const { calcLightboxZoom, clampLightboxPan } = loadZoomHelpers();

  // 1x -> scroll up (deltaY < 0) at right-bottom quadrant (dx=200, dy=100)
  const z1 = calcLightboxZoom({ scale: 1, tx: 0, ty: 0 }, -100, 200, 100, 1000, 800, 1000, 800);
  assert.ok(Math.abs(z1.scale - 1.18) < 1e-6);
  // Cursor was to the right/bottom of center, so image must shift left/up (negative tx/ty) to keep point under cursor
  assert.ok(z1.tx < 0 && z1.ty < 0);

  // Scroll down back from 1.18x snaps cleanly to 1x centered
  const zBack = calcLightboxZoom(z1, 100, 200, 100, 1000, 800, 1000, 800);
  assert.deepEqual({ ...zBack }, { scale: 1, tx: 0, ty: 0 });

  // Double-click targetScale=2 clamps pan within bounds
  const z2 = calcLightboxZoom({ scale: 1, tx: 0, ty: 0 }, -1, 400, 300, 1000, 800, 1000, 800, 2);
  assert.equal(z2.scale, 2);
  assert.equal(z2.tx, -400);
  assert.equal(z2.ty, -300);

  // Excessive pan is clamped to image edge
  const clamped = clampLightboxPan(9999, -9999, 2, 1000, 800, 1000, 800);
  assert.deepEqual({ ...clamped }, { tx: 500, ty: -400 });

  // Max zoom cap at 8x
  const zMax = calcLightboxZoom({ scale: 7.5, tx: 0, ty: 0 }, -100, 0, 0, 1000, 800, 1000, 800);
  assert.equal(zMax.scale, 8);
});

test("gallery.js wires wheel/drag/dblclick/0-key zoom and resets on openLightbox & renderLb", () => {
  assert.match(galleryJs, /initLightboxZoom\(\);/);
  assert.match(galleryJs, /wrap\.addEventListener\("wheel",[\s\S]*?\{\s*passive:\s*false\s*\}\);/);
  assert.match(galleryJs, /else if \(e\.key === "0" && !e\.ctrlKey && !e\.altKey\) resetLbZoom\(\);/);
  assert.match(galleryJs, /async function renderLb\(\) \{\s*resetLbZoom\(\);/);
});
