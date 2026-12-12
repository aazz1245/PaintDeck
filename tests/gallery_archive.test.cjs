const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const indexHtml = fs.readFileSync(path.join(root, "ui", "index.html"), "utf8");
const galleryJs = fs.readFileSync(path.join(root, "ui", "js", "gallery.js"), "utf8");

function loadGalleryHelpers() {
  const start = galleryJs.indexOf("function dayStart");
  const end = galleryJs.indexOf("function syncScopeUI");
  assert.ok(start >= 0 && end > start, "gallery archive/date helpers should exist in gallery.js");
  const snippet = galleryJs.slice(start, end).replace(/export\s+function\s+/g, "function ");
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(snippet, ctx);
  return ctx;
}

test("index.html renders #galArchive dropdown with newest default and keeps fav/trash controls", () => {
  const m = indexHtml.match(/<select id="galArchive"[\s\S]*?<\/select>/);
  assert.ok(m, "#galArchive select should exist");
  const sel = m[0];
  assert.match(sel, /<option value="newest" selected>Newest（全部）<\/option>/);
  assert.match(sel, /<option value="anima">Anima<\/option>/);
  assert.match(sel, /<option value="krea2">Krea 2<\/option>/);
  assert.match(sel, /<option value="moss">MOSS<\/option>/);
  assert.match(sel, /<option value="upscaled">放大後成圖<\/option>/);

  const filterBar = indexHtml.match(/id="galFilter"[\s\S]*?<\/div>/);
  assert.ok(filterBar, "#galFilter should exist");
  assert.match(filterBar[0], /data-f="fav"/);
  assert.match(filterBar[0], /data-f="trash"/);

  const dateSel = indexHtml.match(/<select id="galDate"[\s\S]*?<\/select>/);
  assert.ok(dateSel, "#galDate select should exist in gallery top toolbar");
  assert.match(dateSel[0], /<option value="" selected>全部時間<\/option>/);
  assert.match(dateSel[0], /<option value="today">今天<\/option>/);
  assert.match(dateSel[0], /<option value="7">最近 7 天<\/option>/);
  assert.match(dateSel[0], /<option value="30">最近 30 天<\/option>/);
  assert.match(dateSel[0], /<option value="90">最近 3 個月<\/option>/);
  assert.match(dateSel[0], /<option value="month">本月<\/option>/);
  assert.match(dateSel[0], /<option value="custom">自訂時間區間…<\/option>/);
  assert.match(indexHtml, /<div class="toolbar sub-toolbar gal-date-bar" id="galDateCustom" hidden>[\s\S]*?id="galFrom"[\s\S]*?id="galTo"[\s\S]*?id="galDateClear"/);

  const famSel = indexHtml.match(/<select id="galFamily"[\s\S]*?<\/select>/);
  assert.ok(famSel, "#galFamily should exist");
  assert.match(famSel[0], /value="krea2"/);
  assert.match(famSel[0], /value="sdxl"/);
});

test("matchesArchive classifies newest/anima/krea2/moss/upscaled accurately", () => {
  const { matchesArchive } = loadGalleryHelpers();

  const recAnima = { mode: "txt2img", family: "anima", model: "anima_baseV10.safetensors", filename: "txt2img_00001_.png" };
  const recAnimaLegacy = { mode: "txt2img", family: null, model: "silvermoonmixAnimaEvolved_v2329B_bf16.safetensors", filename: "txt2img_00002_.png" };
  const recKrea = { mode: "txt2img", family: "krea2", model: "krea2_turbo_fp8_scaled.safetensors", filename: "txt2img_00003_.png" };
  const recKreaHyb = { mode: "krea2_hybrid", family: "krea2", model: "krea2_anime_tuned_turbo_fp8_scaled.safetensors", filename: "krea2_hybrid_00001_.png" };
  const recMoss = { mode: "detail", family: "moss", model: "OneObsession_MOSS_BASE_v1-INT8.safetensors", filename: "detail_00001_.png" };
  const recUpscale = { mode: "upscale", family: "anima", model: "FlanimeAnima_v20.safetensors", filename: "upscale_00001_.png" };
  const recImpUp = { mode: "imported", family: null, model: null, filename: "997883259410999_N卡放大_00001_.png" };
  const recImpOther = { mode: "imported", family: null, model: null, filename: "立繪夏.png" };

  for (const r of [recAnima, recAnimaLegacy, recKrea, recKreaHyb, recMoss, recUpscale, recImpUp, recImpOther]) {
    assert.equal(matchesArchive(r, "newest"), true);
  }

  assert.equal(matchesArchive(recAnima, "anima"), true);
  assert.equal(matchesArchive(recAnimaLegacy, "anima"), true);
  assert.equal(matchesArchive(recKrea, "anima"), false);
  assert.equal(matchesArchive(recUpscale, "anima"), false);
  assert.equal(matchesArchive(recImpUp, "anima"), false);
  assert.equal(matchesArchive(recImpOther, "anima"), false);

  assert.equal(matchesArchive(recKrea, "krea2"), true);
  assert.equal(matchesArchive(recKreaHyb, "krea2"), true);
  assert.equal(matchesArchive(recAnima, "krea2"), false);
  assert.equal(matchesArchive(recUpscale, "krea2"), false);

  assert.equal(matchesArchive(recMoss, "moss"), true);
  assert.equal(matchesArchive(recAnima, "moss"), false);

  assert.equal(matchesArchive(recUpscale, "upscaled"), true);
  assert.equal(matchesArchive(recImpUp, "upscaled"), true);
  assert.equal(matchesArchive(recImpOther, "upscaled"), false);
  assert.equal(matchesArchive(recAnima, "upscaled"), false);
});

test("computeDateRange handles presets, month, custom bounds, and reversed dates", () => {
  const { computeDateRange } = loadGalleryHelpers();
  const ref = new Date(2026, 11, 13, 15, 30, 0).getTime(); // 2026-12-13 15:30 local
  const startOf = (y, m, d) => new Date(y, m - 1, d, 0, 0, 0, 0).getTime() / 1000;

  assert.deepEqual([...computeDateRange("", "", "", ref)], [null, null]);
  assert.deepEqual([...computeDateRange("today", "", "", ref)], [startOf(2026, 12, 13), null]);
  assert.deepEqual([...computeDateRange("7", "", "", ref)], [startOf(2026, 12, 7), null]);
  assert.deepEqual([...computeDateRange("30", "", "", ref)], [startOf(2026, 11, 14), null]);
  assert.deepEqual([...computeDateRange("90", "", "", ref)], [startOf(2026, 9, 15), null]);
  assert.deepEqual([...computeDateRange("month", "", "", ref)], [startOf(2026, 12, 1), null]);

  // Custom range includes full end day (+86400)
  assert.deepEqual([...computeDateRange("custom", "2026-12-01", "2026-12-10", ref)], [startOf(2026, 12, 1), startOf(2026, 12, 10) + 86400]);
  // Reversed custom range swaps automatically
  assert.deepEqual([...computeDateRange("custom", "2026-12-10", "2026-12-01", ref)], [startOf(2026, 12, 1), startOf(2026, 12, 10) + 86400]);
  // Open-ended custom bounds
  assert.deepEqual([...computeDateRange("custom", "2026-12-05", "", ref)], [startOf(2026, 12, 5), null]);
  assert.deepEqual([...computeDateRange("custom", "", "2026-12-05", ref)], [null, startOf(2026, 12, 5) + 86400]);
});

test("gallery.js sends archive query param and supports fav toggle with archive", () => {
  assert.match(galleryJs, /F\("galArchive"\)\?\.addEventListener\("change"/);
  assert.match(galleryJs, /F\("galDateClear"\)\?\.addEventListener\("click"/);
  assert.match(galleryJs, /if \(favOnly\) qs\.set\("fav", 1\);/);
  assert.match(galleryJs, /if \(archive && archive !== "newest"\) qs\.set\("archive", archive\);/);
  assert.match(galleryJs, /!matchesArchive\(rec, archive\)/);
});
