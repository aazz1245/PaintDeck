// 畫師版 MOSS（MOSS-T.A.R.D v1.0）模型偵測與 5,002 畫師離線模糊補全。

export const isMossTardModel = (name) => /mosstard/i.test(String(name || ""));

let catalogPromise = null;
let catalogCache = null;

function norm(s) {
  let t = String(s || "").trim().toLowerCase()
    .replace(/\\\(/g, "(").replace(/\\\)/g, ")").replace(/\\_/g, "_");
  while (true) {
    const m = t.match(/^(?:by\s+|by\s*:\s*|artist\s*:\s*|@)(.+)$/i);
    if (!m) break;
    t = m[1].trim();
  }
  return t.replace(/_/g, " ").replace(/\s+/g, " ").trim();
}

function compact(s) {
  return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
}

export function buildCatalog(raw) {
  const list = Array.isArray(raw?.artists) ? raw.artists : (Array.isArray(raw) ? raw : []);
  const counts = (raw && typeof raw.counts === "object" && !Array.isArray(raw.counts)) ? raw.counts : {};
  return list.map((name, idx) => {
    const n = norm(name);
    const c = compact(n);
    const aliases = new Set([n, c]);
    const base = n.replace(/\([^()]+\)/g, "").trim();
    if (base && base !== n) {
      aliases.add(base);
      aliases.add(compact(base));
    }
    for (const m of n.matchAll(/\(([^()]+)\)/g)) {
      const g = m[1].trim();
      if (g) {
        aliases.add(g);
        aliases.add(compact(g));
      }
    }
    return {
      rank: idx + 1,
      name,
      norm: n,
      compact: c,
      aliases,
      count: Number(counts[name] || 0),
    };
  });
}

export async function loadCatalog() {
  if (catalogCache) return catalogCache;
  if (!catalogPromise) {
    catalogPromise = fetch("data/mosstard_artists.json")
      .then((r) => (r.ok ? r.json() : null))
      .then((raw) => {
        catalogCache = raw ? buildCatalog(raw) : [];
        return catalogCache;
      })
      .catch(() => {
        catalogPromise = null;
        return [];
      });
  }
  return catalogPromise;
}

export function searchArtists(catalog, query, limit = 12) {
  if (!Array.isArray(catalog) || !catalog.length) return [];
  const raw = String(query || "").trim();
  if (!raw || raw === "@" || /^by$/i.test(raw)) {
    return [...catalog]
      .sort((a, b) => (b.count - a.count) || (a.rank - b.rank))
      .slice(0, limit);
  }
  const q = norm(raw);
  const qc = compact(q);
  if (!q) return [];
  const hits = [];
  for (const e of catalog) {
    let score = 0;
    if (q === e.norm || (qc && qc === e.compact)) score = 100;
    else if (e.aliases.has(q) || (qc && e.aliases.has(qc))) score = 96;
    else if (e.norm.startsWith(q) || (qc && e.compact.startsWith(qc))) score = 90;
    else if (e.norm.includes(q) || (qc.length >= 3 && e.compact.includes(qc))) score = 80;
    else if (qc.length >= 3) {
      // 輕量順序子序列匹配（容忍漏字/簡拼）
      let qi = 0;
      for (let i = 0; i < e.compact.length && qi < qc.length; i++) {
        if (e.compact[i] === qc[qi]) qi++;
      }
      if (qi === qc.length) score = 65 + Math.round((qc.length / Math.max(e.compact.length, 1)) * 12);
    }
    if (score > 0) hits.push({ score, entry: e });
  }
  hits.sort((a, b) => (b.score - a.score) || (b.entry.count - a.entry.count) || (a.entry.rank - b.entry.rank));
  return hits.slice(0, limit).map((x) => x.entry);
}

/** 取得目前游標所在的逗號分段（含起始與結束索引） */
function currentSegment(val, caret) {
  const s = String(val || "");
  const pos = typeof caret === "number" ? caret : s.length;
  let start = pos;
  while (start > 0 && !/[,，\n]/.test(s[start - 1])) start--;
  let end = pos;
  while (end < s.length && !/[,，\n]/.test(s[end])) end++;
  const raw = s.slice(start, end);
  // 拆出可能的前導左括號與尾隨冒號權重
  const lead = raw.match(/^(\s*\(?\s*)/)?.[1] || "";
  const trail = raw.match(/(\s*:\s*[0-9]*\.?[0-9]*\s*\)?\s*)$/)?.[1] || "";
  const core = raw.slice(lead.length, raw.length - trail.length).trim();
  return { start, end, lead, trail, core };
}

export function attachArtistAutocomplete(inputEl, listEl, { onSelect } = {}) {
  if (!inputEl || !listEl) return;
  let items = [];
  let active = -1;

  const close = () => {
    items = [];
    active = -1;
    listEl.replaceChildren();
    listEl.classList.remove("on");
  };

  const pick = (entry) => {
    const val = inputEl.value;
    const seg = currentSegment(val, inputEl.selectionStart);
    const hasOpenParen = seg.lead.includes("(");
    const hasWeight = seg.trail.includes(":");
    const hasCloseParen = seg.trail.includes(")");
    let replacement = entry.name;
    if (hasOpenParen) {
      replacement = seg.lead.trimStart() + entry.name + (hasWeight ? seg.trail.trimEnd() : (hasCloseParen ? ")" : ":0.8)"));
    } else if (hasWeight) {
      replacement = entry.name + seg.trail.trimEnd();
    }
    const before = val.slice(0, seg.start);
    const after = val.slice(seg.end);
    const needSpace = before.length > 0 && /[,，]$/.test(before);
    const prefix = needSpace ? " " : "";
    const suffix = after.trim().length ? "" : ", ";
    const nextVal = before + prefix + replacement + suffix + after;
    inputEl.value = nextVal;
    const nextPos = before.length + prefix.length + replacement.length + suffix.length;
    inputEl.setSelectionRange(nextPos, nextPos);
    inputEl.focus();
    close();
    inputEl.dispatchEvent(new Event("input", { bubbles: true }));
    onSelect?.(entry);
  };

  const render = () => {
    if (!items.length) return close();
    listEl.replaceChildren(...items.map((it, idx) => {
      const row = document.createElement("div");
      row.className = "ac-item" + (idx === active ? " on" : "");
      row.onmousedown = (e) => { e.preventDefault(); pick(it); };
      const tag = document.createElement("span");
      tag.className = "ac-tag";
      tag.textContent = it.name;
      const cnt = document.createElement("span");
      cnt.className = "ac-cnt muted sm";
      cnt.textContent = it.count ? `${it.count}` : `#${it.rank}`;
      row.append(tag, cnt);
      return row;
    }));
    listEl.classList.add("on");
  };

  const update = async () => {
    const seg = currentSegment(inputEl.value, inputEl.selectionStart);
    if (!seg.core && !inputEl.value.trim().endsWith("@")) return close();
    const cat = await loadCatalog();
    items = searchArtists(cat, seg.core, 10);
    active = items.length ? 0 : -1;
    render();
  };

  inputEl.addEventListener("focus", () => { loadCatalog(); });
  inputEl.addEventListener("input", () => { update(); });
  inputEl.addEventListener("blur", () => { setTimeout(close, 120); });
  inputEl.addEventListener("keydown", (e) => {
    if (!items.length) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      active = (active + 1) % items.length;
      render();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      active = (active - 1 + items.length) % items.length;
      render();
    } else if (e.key === "Enter" || e.key === "Tab") {
      if (active >= 0 && items[active]) {
        e.preventDefault();
        pick(items[active]);
      }
    } else if (e.key === "Escape") {
      e.preventDefault();
      close();
    }
  });
}
