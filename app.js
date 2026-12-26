/* 专八星标词汇 · 标注与查询
 * 纯静态前端：无构建、无依赖安装、无后端。词表由 vocab.js 内嵌提供。
 * 所有文件平铺在仓库根目录，便于直接上传到 GitHub。
 */
(function () {
  'use strict';

  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const ENTRIES = (window.VOCAB_DATA || []).map((r, i) => ({
    id: i, forms: r[0], ph: r[1], pos: r[2], def: r[3], extra: r[4], w: r[0][0]
  }));
  // PDF / DOCX 解析组件已随仓库附带，CDN 仅作兜底；图片 OCR 组件首次需联网
  const CDN = {
    pdf: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
    pdfWorker: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js',
    mammoth: 'https://cdn.jsdelivr.net/npm/mammoth@1.6.0/mammoth.browser.min.js',
    tesseract: 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js'
  };
  const VENDOR = {
    pdf: 'pdf.min.js', pdfWorker: 'pdf.worker.min.js',
    mammoth: 'mammoth.browser.min.js'
  };
  const PRESETS = {
    deepseek: { base: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
    openai: { base: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
    moonshot: { base: 'https://api.moonshot.cn/v1', model: 'moonshot-v1-8k' },
    zhipu: { base: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-4-flash' },
    custom: { base: '', model: '' }
  };
  const DEFAULTS = {
    inflect: true, minLen: 3, hlStyle: 'both', dark: false, sort: 'count',
    api: { enabled: false, preset: 'deepseek', base: PRESETS.deepseek.base, model: PRESETS.deepseek.model, key: '', saveKey: false, ocrLang: 'eng' }
  };

  const state = {
    settings: null, stars: new Set(), text: '', marks: [], tokens: [], hits: new Map(),
    view: 'mark', popIds: null, busy: false, aiNoteText: ''
  };
  const IDX = { exact: new Map(), variants: new Map(), phrases: [], phraseStarts: new Map() };

  /* ---------------- 基础工具 ---------------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function fold(s) {
    return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[’‘‛`´]/g, "'").replace(/[‐-―]/g, '-')
      .replace(/[^a-z0-9'\- ]/g, '').replace(/\s+/g, ' ').trim();
  }
  function readJSON(k, fallback) { try { return JSON.parse(localStorage.getItem(k)) || fallback; } catch (e) { return fallback; } }
  function writeJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { toast('本地存储不可用'); } }
  function loadSettings() {
    const raw = readJSON('vm_settings', {});
    const s = Object.assign({}, DEFAULTS, raw);
    s.api = Object.assign({}, DEFAULTS.api, raw.api || {});
    if (!s.api.saveKey) s.api.key = '';
    return s;
  }
  function saveSettings() {
    const s = JSON.parse(JSON.stringify(state.settings));
    if (!s.api.saveKey) s.api.key = '';
    writeJSON('vm_settings', s);
  }
  function toast(msg, ms) {
    const t = $('#toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toast._t); toast._t = setTimeout(() => { t.hidden = true; }, ms || 2200);
  }
  function setStatus(msg) { $('#extractStatus').textContent = msg || ''; }
  function download(name, content, mime) {
    const blob = new Blob([content], { type: mime || 'text/plain;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  function copyText(txt) {
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(txt).then(() => toast('已复制')).catch(() => fallbackCopy(txt));
    } else fallbackCopy(txt);
  }
  function fallbackCopy(txt) {
    const ta = document.createElement('textarea');
    ta.value = txt; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); toast('已复制'); } catch (e) { toast('复制失败，请手动选择'); }
    ta.remove();
  }
  const scriptLoads = new Map();
  function loadScript(url, check) {
    if (check()) return Promise.resolve();
    if (scriptLoads.has(url)) return scriptLoads.get(url);
    const p = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = url; s.async = true;
      s.onload = () => check() ? resolve() : reject(new Error('组件加载异常'));
      s.onerror = () => reject(new Error('组件下载失败，请检查网络'));
      document.head.appendChild(s);
      setTimeout(() => { if (!check()) reject(new Error('组件加载超时，请检查网络')); }, 20000);
    });
    scriptLoads.set(url, p);
    p.catch(() => scriptLoads.delete(url));
    return p;
  }

  /* ---------------- 词形索引 ---------------- */
  function addMap(map, k, v) {
    let a = map.get(k);
    if (!a) map.set(k, a = []);
    if (!a.includes(v)) a.push(v);
  }
  function inflections(w) {
    const out = new Set([w]);
    const add = x => { if (x && x.length > 1) out.add(x); };
    const V = 'aeiou';
    const n = w.length;
    if (n < 2 || w.includes(' ')) return out;
    const last = w[n - 1], prev = w[n - 2], prev2 = w[n - 3];
    const isCVC = n > 2 && !V.includes(last) && V.includes(prev) && !V.includes(prev2 || '');
    const eEnd = last === 'e';
    const yEnd = last === 'y' && n > 2 && !V.includes(prev);
    const sib = /(s|x|z|ch|sh|o)$/.test(w);
    add(w + 's'); add(w + (sib ? 'es' : ''));
    if (yEnd) {
      const b = w.slice(0, -1);
      add(b + 'ies'); add(b + 'ied'); add(b + 'ier'); add(b + 'iest'); add(b + 'ily'); add(b + 'iness');
    }
    add(w + 'ed'); if (eEnd) add(w + 'd'); if (isCVC) add(w + last + 'ed');
    add(w + 'ing'); if (eEnd) add(w.slice(0, -1) + 'ing'); if (isCVC) add(w + last + 'ing');
    if (w.endsWith('ie')) add(w.slice(0, -2) + 'ying');
    add(w + 'er'); add(w + 'est'); if (eEnd) { add(w.slice(0, -1) + 'er'); add(w.slice(0, -1) + 'est'); }
    add(w + 'ly'); add(w + 'ness');
    if (w.endsWith('ic')) add(w + 'ally');
    if (w.endsWith('le')) add(w.slice(0, -1) + 'ly');
    return Array.from(out);
  }
  function stems(w) {
    const out = [];
    const push = x => { if (x && x.length > 1) out.push(x); };
    const unDouble = s => (s.length > 3 && s[s.length - 1] === s[s.length - 2]) ? s.slice(0, -1) : null;
    if (w.endsWith('ies')) push(w.slice(0, -3) + 'y');
    if (w.endsWith('ied')) push(w.slice(0, -3) + 'y');
    if (w.endsWith('ily')) push(w.slice(0, -3) + 'y');
    if (w.endsWith('iness')) push(w.slice(0, -5) + 'y');
    if (w.endsWith('es')) { push(w.slice(0, -2)); push(w.slice(0, -1)); }
    if (w.endsWith('s')) push(w.slice(0, -1));
    if (w.endsWith('ed')) {
      const b = w.slice(0, -2);
      push(b); push(w.slice(0, -1)); push(b + 'e');
      const u = unDouble(b); if (u) push(u);
    }
    if (w.endsWith('ing')) {
      const b = w.slice(0, -3);
      push(b); push(b + 'e');
      const u = unDouble(b); if (u) push(u);
    }
    if (w.endsWith('ally')) push(w.slice(0, -4) + 'ic');
    if (w.endsWith('ly')) { const b = w.slice(0, -2); push(b); if (b.endsWith('i')) push(b.slice(0, -1) + 'y'); }
    if (w.endsWith('ness')) push(w.slice(0, -4));
    if (w.endsWith('er')) { push(w.slice(0, -2)); push(w.slice(0, -1)); }
    if (w.endsWith('est')) { push(w.slice(0, -3)); push(w.slice(0, -2)); }
    return out;
  }
  function buildIndex() {
    IDX.exact = new Map(); IDX.variants = new Map(); IDX.phrases = []; IDX.phraseStarts = new Map();
    ENTRIES.forEach((e, i) => {
      for (const form of e.forms) {
        const f = fold(form);
        if (!f) continue;
        if (f.includes(' ')) {
          const toks = f.split(' ');
          const p = { toks, ids: [i], text: form };
          IDX.phrases.push(p);
          addMap(IDX.phraseStarts, toks[0], IDX.phrases.length - 1);
        } else {
          addMap(IDX.exact, f, i);
          if (state.settings.inflect) {
            for (const v of inflections(f)) if (v !== f) addMap(IDX.variants, v, i);
          }
        }
      }
    });
    // 同一短语的多个义项合并，长短语优先
    const merged = new Map();
    IDX.phrases.forEach(p => {
      const k = p.toks.join(' ');
      const q = merged.get(k);
      if (q) { if (!q.ids.includes(p.ids[0])) q.ids.push(p.ids[0]); }
      else merged.set(k, p);
    });
    IDX.phrases = Array.from(merged.values()).sort((a, b) => b.toks.length - a.toks.length);
    IDX.phraseStarts = new Map();
    IDX.phrases.forEach((p, j) => addMap(IDX.phraseStarts, p.toks[0], j));
  }
  function lookupWord(f) {
    let r = IDX.exact.get(f);
    if (r) return r;
    if (state.settings.inflect) {
      r = IDX.variants.get(f);
      if (r) return r;
      for (const c of stems(f)) {
        r = IDX.exact.get(c) || IDX.variants.get(c);
        if (r) return r;
      }
    }
    return null;
  }

  /* ---------------- 标注 ---------------- */
  function annotate(text) {
    const re = /[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ'’\-]*/g;
    const tokens = []; let m;
    while ((m = re.exec(text))) {
      const f = fold(m[0]);
      if (f) tokens.push({ start: m.index, end: m.index + m[0].length, raw: m[0], f });
    }
    const spans = [];
    let i = 0;
    while (i < tokens.length) {
      const t = tokens[i];
      let matched = false;
      const cand = IDX.phraseStarts.get(t.f);
      if (cand) {
        for (const j of cand) {
          const p = IDX.phrases[j], n = p.toks.length;
          if (i + n > tokens.length) continue;
          let ok = true;
          for (let k = 1; k < n; k++) {
            if (tokens[i + k].f !== p.toks[k] || !/^\s+$/.test(text.slice(tokens[i + k - 1].end, tokens[i + k].start))) { ok = false; break; }
          }
          if (!ok) continue;
          spans.push({ start: t.start, end: tokens[i + n - 1].end, ids: p.ids.slice(), form: p.toks.join(' '), raw: text.slice(t.start, tokens[i + n - 1].end) });
          i += n; matched = true; break;
        }
      }
      if (matched) continue;
      if (t.f.length >= state.settings.minLen) {
        const ids = lookupWord(t.f);
        if (ids) spans.push({ start: t.start, end: t.end, ids, form: t.f, raw: t.raw });
      }
      i++;
    }
    return { spans, tokens };
  }
  function sentenceAt(text, pos) {
    let a = 0, b = text.length;
    const head = text.slice(0, pos).search(/[^\n.!?]*$/);
    if (head >= 0) a = head;
    const tail = text.slice(pos).search(/[.!?\n]/);
    if (tail >= 0) b = pos + tail + 1;
    return text.slice(a, b).replace(/\s+/g, ' ').trim().slice(0, 400);
  }
  function buildSegments() {
    const segs = []; let pos = 0;
    state.marks.forEach((s, k) => {
      if (s.start > pos) segs.push({ t: 'text', s: state.text.slice(pos, s.start), at: pos });
      segs.push({ t: 'mark', m: s, k }); pos = s.end;
    });
    if (pos < state.text.length) segs.push({ t: 'text', s: state.text.slice(pos), at: pos });
    return segs;
  }
  function hitRanges() {
    const b = [0], re = /[.!?]+(?=\s|$)|\n+/g;
    let m; while ((m = re.exec(state.text))) b.push(m.index + m[0].length);
    b.push(state.text.length);
    const keep = new Set();
    state.marks.forEach(s => {
      let i = 0; while (i < b.length - 1 && !(s.start >= b[i] && s.start < b[i + 1])) i++;
      keep.add(i);
    });
    return Array.from(keep).sort((x, y) => x - y).map(i => [b[i], b[i + 1]]);
  }
  function renderMarked() {
    const box = $('#markedText');
    box.textContent = '';
    box.style.fontSize = ($('#optFont').value || 17) + 'px';
    box.classList.toggle('nohl', !$('#optHighlight').checked);
    const only = $('#optOnlyHits').checked;
    const ranges = only ? hitRanges() : null;
    const frag = document.createDocumentFragment();
    buildSegments().forEach(seg => {
      if (seg.t === 'mark') {
        const el = document.createElement('mark');
        el.textContent = seg.m.raw;
        el.dataset.occ = seg.k; el.dataset.ids = seg.m.ids.join(','); el.dataset.form = seg.m.form;
        el.tabIndex = 0; el.title = '点击查看释义';
        frag.appendChild(el);
      } else if (!ranges) {
        frag.appendChild(document.createTextNode(seg.s));
      } else {
        const end = seg.at + seg.s.length;
        ranges.forEach(r => {
          const a = Math.max(r[0], seg.at), b = Math.min(r[1], end);
          if (b > a) frag.appendChild(document.createTextNode(seg.s.slice(a - seg.at, b - seg.at)));
        });
      }
    });
    box.appendChild(frag);
  }
  function runMark(silent) {
    const text = $('#textInput').value;
    if (!text.trim()) { toast('先粘贴文章或上传文件'); return; }
    state.text = text;
    const r = annotate(text);
    state.marks = r.spans; state.tokens = r.tokens;
    state.hits = new Map();
    r.spans.forEach((s, k) => {
      s.sentence = sentenceAt(text, s.start);
      const id = s.ids[0];
      const h = state.hits.get(id);
      if (h) { h.count++; } else state.hits.set(id, { id, count: 1, occ: k, form: s.form, sentence: s.sentence });
    });
    $('#resultCard').hidden = false;
    const uniq = state.hits.size;
    $('#statBar').innerHTML =
      '<span><b>' + r.tokens.length + '</b> 词</span>' +
      '<span><b>' + r.spans.length + '</b> 处命中</span>' +
      '<span><b>' + uniq + '</b> 个重点词</span>' +
      '<span>覆盖率 <b>' + (r.tokens.length ? (r.spans.length / r.tokens.length * 100).toFixed(1) : 0) + '%</b></span>' +
      '<span>词表 ' + ENTRIES.length + ' 条</span>';
    $('#hitCount').textContent = uniq;
    $('#emptyResult').hidden = r.spans.length > 0;
    $('#btnAiNote').hidden = !(state.settings.api.enabled && state.settings.api.key);
    renderMarked(); renderHits();
    if (!silent) {
      toast(r.spans.length ? '标注完成，命中 ' + r.spans.length + ' 处' : '未发现词表中的重点词汇');
      if (r.spans.length) $('#resultCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }
  function sortedHits() {
    let arr = Array.from(state.hits.values());
    const sort = $('#optSort').value;
    if (sort === 'count') arr.sort((a, b) => b.count - a.count || ENTRIES[a.id].w.localeCompare(ENTRIES[b.id].w));
    else if (sort === 'alpha') arr.sort((a, b) => ENTRIES[a.id].w.localeCompare(ENTRIES[b.id].w));
    else arr.sort((a, b) => a.id - b.id);
    return arr;
  }
  function renderHits() {
    const box = $('#hitList'); box.textContent = '';
    const q = $('#hitFilter').value.trim().toLowerCase();
    const onlyStar = $('#optOnlyStar').checked;
    const arr = sortedHits().filter(h => {
      const e = ENTRIES[h.id];
      if (onlyStar && !state.stars.has(h.id)) return false;
      if (q && !(e.w.toLowerCase().includes(q) || e.def.toLowerCase().includes(q))) return false;
      return true;
    });
    if (!arr.length) { box.innerHTML = '<div class="empty">' + (state.hits.size ? '没有符合条件的词' : '标注后这里会列出命中的重点词') + '</div>'; return; }
    const frag = document.createDocumentFragment();
    arr.forEach(h => {
      const e = ENTRIES[h.id];
      const btn = document.createElement('button');
      btn.className = 'hititem';
      btn.dataset.occ = h.occ; btn.dataset.ids = h.ids || h.id; btn.dataset.id = h.id;
      btn.innerHTML = '<span class="n">' + h.count + '</span><span class="w">' + esc(e.w) + '</span>' +
        (state.stars.has(h.id) ? '<span class="star">★</span>' : '') +
        '<span class="ph">/' + esc(e.ph) + '/</span>' +
        '<div class="d">' + esc((e.pos ? e.pos + ' ' : '') + e.def) + '</div>';
      frag.appendChild(btn);
    });
    box.appendChild(frag);
  }

  /* ---------------- 释义卡 ---------------- */
  function hidePop() { $('#popover').hidden = true; $$('#markedText mark.active').forEach(el => el.classList.remove('active')); }
  function showPop(anchor, ids, sentence, raw) {
    const p = $('#popover');
    p.textContent = '';
    const head = document.createElement('div'); head.className = 'pop-head';
    const e0 = ENTRIES[ids[0]];
    head.innerHTML = '<span class="w">' + esc(e0.w) + '</span>' +
      (e0.ph ? '<span class="ph">/' + esc(e0.ph) + '/</span>' : '') +
      (e0.pos ? '<span class="pos">' + esc(e0.pos) + '</span>' : '') +
      (raw && fold(raw) !== fold(e0.w) ? '<span class="ph">文中：' + esc(raw) + '</span>' : '');
    const close = document.createElement('button'); close.className = 'iconbtn pop-close'; close.textContent = '✕';
    close.onclick = hidePop; head.appendChild(close); p.appendChild(head);
    const body = document.createElement('div'); body.className = 'pop-def';
    ids.slice(0, 6).forEach(id => {
      const e = ENTRIES[id];
      const d = document.createElement('div'); d.className = 'sense';
      d.innerHTML = (ids.length > 1 ? '<span class="alt">' + esc(e.w) + ' · </span>' : '') +
        (e.pos ? '<span class="pos">' + esc(e.pos) + '</span> ' : '') + esc(e.def || e.extra || '（原词表未给出释义）');
      body.appendChild(d);
    });
    p.appendChild(body);
    const extras = ids.slice(0, 6).map(id => ENTRIES[id].extra).filter(Boolean);
    if (extras.length) {
      const x = document.createElement('div'); x.className = 'pop-extra';
      x.textContent = '搭配/短语：' + extras.join('  ||  '); p.appendChild(x);
    }
    const acts = document.createElement('div'); acts.className = 'pop-actions';
    const star = document.createElement('button'); star.className = 'btn ghost small';
    const upd = () => { star.textContent = state.stars.has(ids[0]) ? '★ 已收藏' : '☆ 收藏'; };
    upd();
    star.onclick = () => { toggleStar(ids[0]); upd(); };
    const cp = document.createElement('button'); cp.className = 'btn ghost small'; cp.textContent = '复制释义';
    cp.onclick = () => copyText(ids.map(id => {
      const e = ENTRIES[id]; return e.w + (e.ph ? ' /' + e.ph + '/' : '') + ' ' + (e.pos || '') + ' ' + e.def + (e.extra ? ' || ' + e.extra : '');
    }).join('\n'));
    acts.appendChild(star); acts.appendChild(cp);
    if (state.settings.api.enabled && state.settings.api.key) {
      const ai = document.createElement('button'); ai.className = 'btn ghost small'; ai.textContent = 'AI 详解';
      ai.onclick = () => aiExplain(ai, e0.w, sentence || '');
      acts.appendChild(ai);
    }
    p.appendChild(acts);
    p.hidden = false;
    const r = anchor.getBoundingClientRect();
    const w = p.offsetWidth, h = p.offsetHeight;
    let x = window.scrollX + r.left, y = window.scrollY + r.bottom + 8;
    x = Math.max(8, Math.min(x, window.scrollX + window.innerWidth - w - 12));
    if (window.scrollY + window.innerHeight < y + h) y = Math.max(8, window.scrollY + r.top - h - 8);
    p.style.left = x + 'px'; p.style.top = y + 'px';
  }
  function onMarkActivate(el) {
    $$('#markedText mark.active').forEach(x => x.classList.remove('active'));
    el.classList.add('active');
    const k = Number(el.dataset.occ), s = state.marks[k];
    showPop(el, s.ids, s.sentence, s.raw);
  }

  /* ---------------- 收藏 ---------------- */
  function toggleStar(id) {
    if (state.stars.has(id)) { state.stars.delete(id); toast('已取消收藏'); }
    else { state.stars.add(id); toast('已收藏'); }
    writeJSON('vm_stars', Array.from(state.stars));
    updateStarUI();
  }
  function updateStarUI() {
    const n = state.stars.size;
    $('#starBadge').textContent = n; $('#starBadge').hidden = !n;
    $('#starCount').textContent = n;
    renderHits(); if (state.view === 'lookup') doSearch(); if (state.view === 'star') renderStars();
  }
  function renderStars() {
    const box = $('#starList'); box.textContent = '';
    const ids = Array.from(state.stars).sort((a, b) => a - b);
    $('#starEmpty').hidden = ids.length > 0;
    ids.forEach(id => box.appendChild(buildSearchItem(id, true)));
  }

  /* ---------------- 查词 ---------------- */
  function buildSearchItem(id, expanded) {
    const e = ENTRIES[id];
    const item = document.createElement('div'); item.className = 'sitem';
    item.innerHTML = '<div class="line1"><span class="w">' + esc(e.w) + '</span>' +
      (e.ph ? '<span class="ph">/' + esc(e.ph) + '/</span>' : '') +
      (e.pos ? '<span class="pos">' + esc(e.pos) + '</span>' : '') +
      (e.forms.length > 1 ? '<span class="ph">亦作 ' + esc(e.forms.slice(1).join(' / ')) + '</span>' : '') +
      '<button class="starbtn" title="收藏/取消">' + (state.stars.has(id) ? '★' : '☆') + '</button></div>' +
      '<div class="d">' + esc((e.def || '') + (e.extra ? '   || ' + e.extra : '')) + '</div>';
    $('.starbtn', item).onclick = ev => { ev.stopPropagation(); toggleStar(id); };
    const toggle = () => {
      const old = $('.detail', item);
      if (old) { old.remove(); return; }
      const d = document.createElement('div'); d.className = 'detail';
      d.appendChild(buildDetail([id], '', true));
      item.appendChild(d);
    };
    $('.w', item).onclick = toggle; $('.d', item).onclick = toggle;
    if (expanded) { const d = document.createElement('div'); d.className = 'detail'; d.appendChild(buildDetail([id], '', true)); item.appendChild(d); }
    return item;
  }
  function buildDetail(ids, sentence, inlineBtns) {
    const wrap = document.createElement('div');
    ids.slice(0, 8).forEach(id => {
      const e = ENTRIES[id];
      const p = document.createElement('div');
      p.innerHTML = '<b>' + esc(e.w) + '</b> ' + (e.ph ? '<span class="ph">/' + esc(e.ph) + '/</span> ' : '') +
        (e.pos ? '<span class="pos">' + esc(e.pos) + '</span> ' : '') + esc(e.def) +
        (e.extra ? '<div class="extra">搭配/短语：' + esc(e.extra) + '</div>' : '');
      wrap.appendChild(p);
    });
    if (inlineBtns) {
      const acts = document.createElement('div'); acts.className = 'detail-actions';
      const st = document.createElement('button'); st.className = 'btn ghost small';
      const upd = () => st.textContent = state.stars.has(ids[0]) ? '★ 已收藏' : '☆ 收藏'; upd();
      st.onclick = () => { toggleStar(ids[0]); upd(); };
      acts.appendChild(st);
      if (state.settings.api.enabled && state.settings.api.key) {
        const ai = document.createElement('button'); ai.className = 'btn ghost small'; ai.textContent = 'AI 详解';
        ai.onclick = () => aiExplain(ai, ENTRIES[ids[0]].w, sentence || '');
        acts.appendChild(ai);
      }
      wrap.appendChild(acts);
      const out = document.createElement('div'); out.className = 'ai-out'; out.hidden = true; wrap.appendChild(out);
    }
    return wrap;
  }
  function doSearch() {
    const q = $('#searchInput').value.trim();
    const fq = fold(q);
    const onlyStar = $('#optLookupStar').checked;
    let scored = [];
    const stemIds = new Set(fq.length >= 3 ? (lookupWord(fq) || []) : []);
    ENTRIES.forEach(e => {
      if (onlyStar && !state.stars.has(e.id)) return;
      let score = 0;
      if (!q) score = 1;
      else {
        const forms = e.forms.map(fold);
        if (fq && forms.some(f => f === fq)) score = 5;
        else if (fq && forms.some(f => f.startsWith(fq))) score = 4;
        else if (fq.length >= 3 && forms.some(f => f.includes(fq))) score = 3;
        else if (e.def.includes(q) || e.extra.includes(q)) score = 2;
        else if (stemIds.has(e.id)) score = 1;
      }
      if (score) scored.push([score, e.id]);
    });
    scored.sort((a, b) => b[0] - a[0] || a[1] - b[1]);
    const total = scored.length, lim = 200;
    $('#searchMeta').textContent = q ? ('“' + q + '” 共 ' + total + ' 条' + (total > lim ? '，显示前 ' + lim + ' 条' : ''))
      : ('词表共 ' + ENTRIES.length + ' 条' + (total > lim ? '，显示前 ' + lim + ' 条（输入关键词缩小范围）' : ''));
    const box = $('#searchList'); box.textContent = '';
    const frag = document.createDocumentFragment();
    scored.slice(0, lim).forEach(x => frag.appendChild(buildSearchItem(x[1], false)));
    if (!total) { const d = document.createElement('div'); d.className = 'empty'; d.textContent = '没有匹配的词条'; frag.appendChild(d); }
    box.appendChild(frag);
  }

  /* ---------------- 文件提取 ---------------- */
  const TEXT_EXT = ['txt', 'text', 'md', 'markdown', 'csv', 'log', 'html', 'htm'];
  const IMG_EXT = ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif'];
  function extOf(f) { return (f.name.split('.').pop() || '').toLowerCase(); }
  function readAsText(f) {
    return new Promise((res, rej) => {
      const r = new FileReader(); r.onload = () => res(r.result || ''); r.onerror = () => rej(new Error('读取失败'));
      r.readAsText(f, 'utf-8');
    });
  }
  function stripHtml(s) {
    try {
      const doc = new DOMParser().parseFromString(s, 'text/html');
      $$('script,style,noscript', doc).forEach(x => x.remove());
      return (doc.body.textContent || '').replace(/\n{3,}/g, '\n\n');
    } catch (e) { return s.replace(/<[^>]+>/g, ' '); }
  }
  async function readPdf(f) {
    setStatus('加载 PDF 组件…');
    await loadScript(VENDOR.pdf, () => window.pdfjsLib).catch(() => loadScript(CDN.pdf, () => window.pdfjsLib));
    const lib = window.pdfjsLib;
    // file:// 下浏览器禁止本地 worker / fetch，改用 CDN worker（需联网）
    lib.GlobalWorkerOptions.workerSrc = location.protocol === 'file:' ? CDN.pdfWorker : VENDOR.pdfWorker;
    const doc = await lib.getDocument({ data: await f.arrayBuffer() }).promise;
    const pages = [];
    for (let i = 1; i <= doc.numPages; i++) {
      setStatus('解析 PDF：第 ' + i + ' / ' + doc.numPages + ' 页…');
      const page = await doc.getPage(i);
      const tc = await page.getTextContent();
      let s = '';
      tc.items.forEach(it => { s += (it.str || '') + (it.hasEOL ? '\n' : ' '); });
      pages.push(s.replace(/[ \t]+/g, ' '));
    }
    return pages.join('\n\n');
  }
  async function readDocx(f) {
    setStatus('加载 DOCX 组件…');
    await loadScript(VENDOR.mammoth, () => window.mammoth).catch(() => loadScript(CDN.mammoth, () => window.mammoth));
    const r = await window.mammoth.extractRawText({ arrayBuffer: await f.arrayBuffer() });
    return r.value || '';
  }
  async function readImage(f) {
    setStatus('加载 OCR 组件（首次需联网，约数十 MB 语言包）…');
    await loadScript(CDN.tesseract, () => window.Tesseract);
    const lang = state.settings.api.ocrLang || 'eng';
    const r = await window.Tesseract.recognize(f, lang, {
      logger: m => {
        if (m.status === 'recognizing text') setStatus('OCR 识别中 ' + Math.round(m.progress * 100) + '%…');
        else setStatus('OCR：' + m.status + '…');
      }
    });
    return (r.data && r.data.text) || '';
  }
  async function extractFiles(files, append) {
    if (state.busy) return;
    state.busy = true;
    const chunks = [], chips = [];
    for (const f of files) {
      const ext = extOf(f);
      try {
        setStatus('正在处理 ' + f.name + ' …');
        let t = '';
        if (TEXT_EXT.includes(ext)) t = await readAsText(f);
        else if (ext === 'pdf') t = await readPdf(f);
        else if (ext === 'docx') t = await readDocx(f);
        else if (IMG_EXT.includes(ext)) t = await readImage(f);
        else { toast('不支持的类型：' + f.name); continue; }
        if (ext === 'html' || ext === 'htm') t = stripHtml(t);
        if (!t.trim()) { toast(f.name + ' 未提取到文字（扫描版 PDF / 图片请用图片上传或 OCR）'); continue; }
        chunks.push('【' + f.name + '】\n' + t.trim());
        chips.push(f.name);
      } catch (e) {
        toast(f.name + '：' + (e && e.message ? e.message : '处理失败'));
        console.error(e);
      }
    }
    state.busy = false;
    if (chunks.length) {
      const joined = chunks.join('\n\n');
      const ta = $('#textInput');
      ta.value = append && ta.value.trim() ? ta.value.trim() + '\n\n' + joined : joined;
      const box = $('#fileChips'); box.textContent = ''; box.hidden = false;
      chips.forEach(n => { const s = document.createElement('span'); s.className = 'chip'; s.textContent = n; box.appendChild(s); });
      setStatus('已提取 ' + chunks.length + ' 个文件，共 ' + ta.value.length + ' 字符。点「开始标注」。');
      toast('提取完成，点「开始标注」');
    } else setStatus('');
  }

  /* ---------------- 导出 ---------------- */
  function hitEntries() { return sortedHits().map(h => ENTRIES[h.id]); }
  function entryLine(e) { return e.w + (e.ph ? ' /' + e.ph + '/' : '') + '  ' + (e.pos || '') + ' ' + e.def + (e.extra ? '  || ' + e.extra : ''); }
  function markedHtml() {
    let out = '', pos = 0;
    state.marks.forEach(s => {
      out += esc(state.text.slice(pos, s.start)) + '<mark>' + esc(s.raw) + '</mark>';
      pos = s.end;
    });
    return out + esc(state.text.slice(pos));
  }
  function exportHtml() {
    if (!state.text) { toast('还没有标注结果'); return; }
    const list = hitEntries().map(e => '<li><b>' + esc(e.w) + '</b> ' + esc('/' + e.ph + '/ ' + (e.pos || '') + ' ' + e.def) + '</li>').join('');
    const html = '<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><title>专八词汇标注结果</title>' +
      '<style>body{max-width:760px;margin:40px auto;padding:0 20px;font:17px/1.9 -apple-system,"Segoe UI","PingFang SC",sans-serif;color:#1f2937}' +
      'h1{font-size:20px}mark{background:#fff0b3;border-bottom:2px solid #d97706;padding:0 2px}' +
      '.doc{white-space:pre-wrap}h2{font-size:16px;margin-top:36px}li{margin:4px 0;font-size:14px;color:#374151}</style></head><body>' +
      '<h1>专八星标词汇 · 标注结果</h1><p style="color:#6b7280;font-size:13px">命中 ' + state.marks.length + ' 处 / ' + state.hits.size + ' 个重点词 · 词表 ' + ENTRIES.length + ' 条</p>' +
      '<div class="doc">' + markedHtml() + '</div><h2>命中词汇</h2><ul>' + list + '</ul></body></html>';
    download('专八词汇标注结果.html', html, 'text/html;charset=utf-8');
  }
  function exportTxt() {
    if (!state.text) { toast('还没有标注结果'); return; }
    download('专八词汇标注结果.txt', state.text + '\n\n===== 命中词汇 =====\n' + hitEntries().map(entryLine).join('\n'), 'text/plain;charset=utf-8');
  }
  function exportMarkdown() {
    if (!state.text) { toast('还没有标注结果'); return; }
    let out = '', pos = 0;
    state.marks.forEach(s => { out += state.text.slice(pos, s.start) + '**' + s.raw + '**'; pos = s.end; });
    out += state.text.slice(pos);
    out += '\n\n## 命中词汇\n\n' + hitEntries().map(e => '- **' + e.w + '** /' + e.ph + '/ ' + (e.pos || '') + ' ' + e.def).join('\n');
    download('专八词汇标注结果.md', out, 'text/markdown;charset=utf-8');
  }
  function exportHitList() {
    const arr = sortedHits();
    if (!arr.length) { toast('没有命中的词'); return; }
    const rows = ['单词,音标,词性,释义,搭配,出现次数'];
    arr.forEach(h => {
      const e = ENTRIES[h.id];
      rows.push([e.w, e.ph, e.pos, e.def, e.extra, h.count].map(x => '"' + String(x || '').replace(/"/g, '""') + '"').join(','));
    });
    download('命中词汇表.csv', '\ufeff' + rows.join('\r\n'), 'text/csv;charset=utf-8');
  }
  function exportStars() {
    if (!state.stars.size) { toast('还没有收藏'); return; }
    download('我的收藏.txt', Array.from(state.stars).sort((a, b) => a - b).map(i => entryLine(ENTRIES[i])).join('\n'));
  }
  function showExportMenu() {
    const opts = [
      ['自包含 HTML（含高亮与词汇表）', exportHtml],
      ['Markdown（**重点词** + 词汇表）', exportMarkdown],
      ['TXT（原文 + 词汇表）', exportTxt],
      ['复制标注结果为 Markdown', () => {
        let out = '', pos = 0;
        state.marks.forEach(s => { out += state.text.slice(pos, s.start) + '**' + s.raw + '**'; pos = s.end; });
        copyText(out + state.text.slice(pos));
      }]
    ];
    openModal('导出结果', opts.map((o, i) =>
      '<div class="setrow"><div><div class="lab">' + esc(o[0]) + '</div></div><button class="btn ghost small" data-exp="' + i + '">下载/复制</button></div>'
    ).join(''), box => {
      $$('[data-exp]', box).forEach(b => b.onclick = () => { closeModal(); opts[Number(b.dataset.exp)][1](); });
    });
  }

  /* ---------------- AI（可选，OpenAI 兼容） ---------------- */
  function apiConf() { return state.settings.api; }
  function chatUrl(base) {
    const b = (base || '').replace(/\/+$/, '');
    return /\/chat\/completions$/.test(b) ? b : b + '/chat/completions';
  }
  async function callLLM(messages) {
    const a = apiConf();
    if (!a.enabled || !a.key || !a.base || !a.model) throw new Error('请先在「设置」中启用并填写 API 信息');
    const r = await fetch(chatUrl(a.base), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + a.key },
      body: JSON.stringify({ model: a.model, messages, temperature: 0.3 })
    });
    if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + (await r.text()).slice(0, 160));
    const d = await r.json();
    const t = d.choices && d.choices[0] && d.choices[0].message && d.choices[0].message.content;
    if (!t) throw new Error('接口未返回内容');
    return t;
  }
  async function aiExplain(btn, word, sentence) {
    const old = btn.textContent; btn.textContent = 'AI 思考中…'; btn.disabled = true;
    let out = btn.closest('.popover, .detail');
    let box = out && $('.ai-out', out);
    if (!box) { box = document.createElement('div'); box.className = 'ai-out'; (out || btn.parentNode).appendChild(box); }
    box.hidden = false; box.textContent = '正在请求模型…';
    try {
      const txt = await callLLM([
        { role: 'system', content: '你是英语专业八级词汇教师。用简洁中文讲解单词，包含：语境义、词性与构词、常见搭配、易混词、一个贴合原句的例句及翻译。不要编造词表以外的释义。' },
        { role: 'user', content: '单词：' + word + '\n所在句子：' + (sentence || '（无上下文，请讲解该词的常用义与用法）') }
      ]);
      box.textContent = txt;
    } catch (e) { box.textContent = 'AI 调用失败：' + e.message; }
    btn.textContent = old; btn.disabled = false;
  }
  async function aiNote() {
    const arr = sortedHits();
    if (!arr.length) { toast('还没有命中词'); return; }
    const words = arr.slice(0, 60).map(h => ENTRIES[h.id].w + '（出现 ' + h.count + ' 次，词表释义：' + ENTRIES[h.id].def + '）').join('\n');
    openModal('AI 讲解笔记', '<div class="notice">正在根据命中词与文章生成中文讲解笔记…</div><div id="aiNoteOut" class="ai-out" style="max-height:none;white-space:pre-wrap"></div>' +
      '<div class="row end"><button class="btn ghost small" id="dlNote">下载 Markdown</button></div>');
    try {
      const txt = await callLLM([
        { role: 'system', content: '你是英语专业八级辅导老师。根据文章与命中的重点词汇，输出中文学习笔记：1) 文章大意 2) 重点词汇逐条讲解（词性、语境义、搭配、例句）3) 复习建议。使用 Markdown，简明扼要。' },
        { role: 'user', content: '命中词汇：\n' + words + '\n\n文章（可能截断）：\n' + state.text.slice(0, 6000) }
      ]);
      state.aiNoteText = txt;
      const out = $('#aiNoteOut'); if (out) out.textContent = txt;
      const n = $('.modal-body .notice'); if (n) n.textContent = '生成完成，可下载保存。';
      const b = $('#dlNote'); if (b) b.onclick = () => download('专八词汇AI笔记.md', txt, 'text/markdown;charset=utf-8');
    } catch (e) {
      const out = $('#aiNoteOut'); if (out) out.textContent = 'AI 调用失败：' + e.message;
    }
  }
  async function testApi() {
    const a = apiConf();
    if (!a.key || !a.base || !a.model) { toast('先填写 Base URL、Key 和模型名'); return; }
    toast('正在测试连接…');
    try {
      const t = await callLLM([{ role: 'user', content: '回复两个字：正常' }]);
      toast('连接成功：' + t.slice(0, 40));
    } catch (e) { toast('连接失败：' + e.message, 4000); }
  }

  /* ---------------- 弹窗：设置 / 帮助 / 导出 ---------------- */
  function openModal(title, html, after) {
    $('#modalTitle').textContent = title;
    $('#modalBody').innerHTML = html;
    $('#modal').hidden = false;
    if (after) after($('#modalBody'));
  }
  function closeModal() { $('#modal').hidden = true; }
  function openSettings() {
    const s = state.settings, a = s.api;
    const presetOpts = Object.keys(PRESETS).map(k => '<option value="' + k + '"' + (a.preset === k ? ' selected' : '') + '>' +
      ({ deepseek: 'DeepSeek', openai: 'OpenAI', moonshot: 'Moonshot / Kimi', zhipu: '智谱 GLM', custom: '自定义（OpenAI 兼容）' }[k]) + '</option>').join('');
    openModal('设置', '' +
      '<h3>匹配与显示</h3>' +
      '<div class="setrow"><div><div class="lab">识别词形变化</div><div class="desc">把 abated / abating / abbreviations 等还原到词表词条</div></div>' +
      '<div class="ctl"><label class="toggle"><input type="checkbox" id="sInflect"' + (s.inflect ? ' checked' : '') + '> 开启</label></div></div>' +
      '<div class="setrow"><div><div class="lab">最短匹配词长</div><div class="desc">过滤过短的单词，默认 3</div></div>' +
      '<div class="ctl"><input type="number" id="sMinLen" min="2" max="10" value="' + s.minLen + '" style="min-width:70px"></div></div>' +
      '<div class="setrow"><div><div class="lab">高亮样式</div></div><div class="ctl"><select id="sHl">' +
      '<option value="both"' + (s.hlStyle === 'both' ? ' selected' : '') + '>底色 + 下划线</option>' +
      '<option value="bg"' + (s.hlStyle === 'bg' ? ' selected' : '') + '>仅底色</option>' +
      '<option value="line"' + (s.hlStyle === 'line' ? ' selected' : '') + '>仅下划线</option></select></div></div>' +
      '<div class="setrow"><div><div class="lab">深色模式</div></div><div class="ctl"><label class="toggle"><input type="checkbox" id="sDark"' + (s.dark ? ' checked' : '') + '> 开启</label></div></div>' +
      '<h3>图片 OCR（可选）</h3>' +
      '<div class="setrow"><div><div class="lab">识别语言</div><div class="desc">截图多为英文文章时选「英文」，识别更快；语言包首次需联网下载</div></div>' +
      '<div class="ctl"><select id="sOcr"><option value="eng"' + (a.ocrLang === 'eng' ? ' selected' : '') + '>英文</option>' +
      '<option value="eng+chi_sim"' + (a.ocrLang === 'eng+chi_sim' ? ' selected' : '') + '>英文 + 简体中文</option></select></div></div>' +
      '<h3>可选：AI 接口（OpenAI 兼容）</h3>' +
      '<div class="api-block">' +
      '<label class="toggle"><input type="checkbox" id="sApiOn"' + (a.enabled ? ' checked' : '') + '> 启用 AI 详解 / 讲解笔记（不启用则完全离线使用）</label>' +
      '<div class="fields">' +
      '<div><label>服务商预设</label><select id="sPreset" class="full">' + presetOpts + '</select></div>' +
      '<div><label>Base URL</label><input type="text" id="sBase" class="full" value="' + esc(a.base) + '" placeholder="https://api.example.com/v1"></div>' +
      '<div><label>API Key</label><input type="password" id="sKey" class="full" value="' + esc(a.key) + '" placeholder="sk-…（默认只保存在当前页面内存）"></div>' +
      '<div><label>模型名</label><input type="text" id="sModel" class="full" value="' + esc(a.model) + '" placeholder="如 deepseek-chat"></div>' +
      '<div class="row" style="margin-top:0"><label class="toggle"><input type="checkbox" id="sSaveKey"' + (a.saveKey ? ' checked' : '') + '> 记住 Key 到本机浏览器</label>' +
      '<button class="btn ghost small" id="sTest">测试连接</button></div>' +
      '</div></div>' +
      '<div class="notice">API Key 默认不写入本地存储。若勾选「记住」，仅保存在你自己浏览器的 localStorage；请勿把 Key 写进仓库文件或分享给他人。密钥由浏览器直连服务商，本站不上传、不代理任何数据。注意部分服务商未开放浏览器跨域调用（CORS），此时可只使用内置的离线功能。</div>' +
      '<div class="row end"><button class="btn primary" id="sSave">保存设置</button></div>', box => {
        $('#sPreset', box).onchange = e => {
          const p = PRESETS[e.target.value];
          if (p && e.target.value !== 'custom') { $('#sBase', box).value = p.base; $('#sModel', box).value = p.model; }
        };
        $('#sTest', box).onclick = () => { collectSettings(box); testApi(); };
        $('#sSave', box).onclick = () => {
          collectSettings(box); saveSettings(); applySettings();
          closeModal(); toast('设置已保存');
          if (state.text) runMark(true);
        };
      });
  }
  function collectSettings(box) {
    const s = state.settings;
    s.inflect = $('#sInflect', box).checked;
    s.minLen = Math.max(2, Math.min(10, Number($('#sMinLen', box).value) || 3));
    s.hlStyle = $('#sHl', box).value;
    s.dark = $('#sDark', box).checked;
    s.api.enabled = $('#sApiOn', box).checked;
    s.api.preset = $('#sPreset', box).value;
    s.api.base = $('#sBase', box).value.trim();
    s.api.model = $('#sModel', box).value.trim();
    s.api.key = $('#sKey', box).value.trim();
    s.api.saveKey = $('#sSaveKey', box).checked;
    s.api.ocrLang = $('#sOcr', box).value;
  }
  function applySettings() {
    document.body.classList.toggle('dark', !!state.settings.dark);
    const st = state.settings.hlStyle;
    const s = document.body.style;
    if (st === 'bg') { s.setProperty('--hl-line', 'transparent'); s.removeProperty('--hl-bg'); s.removeProperty('--hl-text'); }
    else if (st === 'line') { s.setProperty('--hl-bg', 'transparent'); s.setProperty('--hl-text', 'inherit'); s.removeProperty('--hl-line'); }
    else { s.removeProperty('--hl-bg'); s.removeProperty('--hl-line'); s.removeProperty('--hl-text'); }
    $('#btnAiNote').hidden = !(state.settings.api.enabled && state.settings.api.key);
    buildIndex();
  }
  function openHelp() {
    openModal('使用说明', '' +
      '<h3>三步开始</h3><ol><li>在「标注文章」里拖入 / 选择文件，或直接粘贴英文文本。</li>' +
      '<li>点「开始标注」，词表中的重点词自动高亮。</li>' +
      '<li>点击高亮词或右侧词条，查看音标、词性、中文释义与搭配；点 ☆ 收藏。</li></ol>' +
      '<h3>支持的文件</h3><ul>' +
      '<li>TXT / MD / CSV / LOG / HTML：本地读取，完全离线。</li>' +
      '<li>PDF（文字版）：PDF.js 组件已随网页附带；扫描版 PDF 请另存为图片上传。</li>' +
      '<li>DOCX：mammoth 组件已随网页附带（旧版 .doc 请先另存为 .docx）。</li>' +
      '<li>PNG / JPG / WEBP 等截图：首次需联网加载 OCR 组件与语言包，识别后自动填入文本框。</li></ul>' +
      '<h3>其他功能</h3><ul>' +
      '<li>「查词」：英文拼写、前缀、中文释义均可搜索；支持「随机一词」。</li>' +
      '<li>「导出」：自包含 HTML、Markdown、TXT、命中词 CSV；也可复制标注结果。</li>' +
      '<li>「设置」：词形变化识别、最短词长、高亮样式、深色模式、OCR 语言、可选 AI 接口。</li>' +
      '<li>启用 AI 后可对单词做语境详解，并生成整篇「AI 讲解笔记」；此功能完全可选。</li></ul>' +
      '<h3>隐私与数据</h3><p>词表（' + ENTRIES.length + ' 条）已嵌入网页，查词与标注不需要网络、不需要账号、不上传文章。收藏和设置只保存在当前浏览器。启用 AI 时，命中的词与文章片段会由你的浏览器直接发送给你填写的服务商。</p>' +
      '<h3>部署</h3><p>把本目录所有文件上传到 GitHub 仓库根目录，在 Settings → Pages 选择 <code>main / root</code> 即可获得在线地址；也可以直接双击本地 <code>index.html</code> 使用。</p>' +
      '<div class="notice">完整说明见仓库中的 README.md。</div>');
  }

  /* ---------------- 事件绑定 ---------------- */
  const SAMPLE = 'The committee decided to abdicate its authority after the aberrant report was published. ' +
    'Many analysts abhor such abject attempts to abbreviate complex findings, and the acrimony ' +
    'that ensued was wholly predictable. An adept administrator would have sought to assuage ' +
    'the acrimonious debate, accentuate the verifiable data, and abate the pervasive anxiety. ' +
    'Instead, the abstruse wording of the statement only exacerbated the ambiguity, ' +
    'while a few acolytes continued to acquiesce in the decision with conspicuous alacrity.';
  function switchView(v) {
    state.view = v;
    ['mark', 'lookup', 'star'].forEach(k => { $('#view-' + k).hidden = k !== v; });
    $$('.navbtn[data-view]').forEach(b => b.classList.toggle('active', b.dataset.view === v));
    hidePop();
    if (v === 'lookup') doSearch();
    if (v === 'star') renderStars();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  function bind() {
    $$('.navbtn[data-view]').forEach(b => b.onclick = () => switchView(b.dataset.view));
    $('#btnSettings').onclick = openSettings;
    $('#btnHelp').onclick = openHelp;
    $('#modalClose').onclick = closeModal;
    $('#modal').onclick = e => { if (e.target.id === 'modal') closeModal(); };
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') { if (!$('#modal').hidden) closeModal(); else hidePop(); }
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); runMark(); }
    });
    document.addEventListener('click', e => {
      const p = $('#popover');
      if (!p.hidden && !p.contains(e.target) && !(e.target.closest && e.target.closest('#markedText mark,.hititem'))) hidePop();
    });

    const dz = $('#dropzone'), fi = $('#fileInput');
    dz.onclick = () => fi.click();
    dz.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fi.click(); } };
    fi.onchange = () => { if (fi.files.length) extractFiles(Array.from(fi.files), true); fi.value = ''; };
    ['dragenter', 'dragover'].forEach(t => dz.addEventListener(t, e => { e.preventDefault(); dz.classList.add('over'); }));
    ['dragleave', 'drop'].forEach(t => dz.addEventListener(t, e => { e.preventDefault(); dz.classList.remove('over'); }));
    dz.addEventListener('drop', e => { const fs = Array.from(e.dataTransfer.files || []); if (fs.length) extractFiles(fs, true); });
    // 整页拖放
    document.addEventListener('dragover', e => e.preventDefault());
    document.addEventListener('drop', e => {
      if (e.target && e.target.closest && e.target.closest('#dropzone')) return;
      e.preventDefault(); const fs = Array.from((e.dataTransfer && e.dataTransfer.files) || []); if (fs.length) extractFiles(fs, true);
    });

    $('#btnMark').onclick = () => runMark();
    $('#btnSample').onclick = () => { $('#textInput').value = SAMPLE; setStatus('已载入示例并完成标注。'); runMark(); };
    $('#btnClear').onclick = () => {
      $('#textInput').value = ''; $('#resultCard').hidden = true; $('#fileChips').hidden = true;
      state.text = ''; state.marks = []; state.hits = new Map(); state.tokens = [];
      setStatus(''); renderHits(); hidePop();
    };
    $('#markedText').addEventListener('click', e => {
      const el = e.target.closest('mark');
      if (el) { e.stopPropagation(); onMarkActivate(el); }
    });
    $('#markedText').addEventListener('keydown', e => {
      if ((e.key === 'Enter' || e.key === ' ') && e.target.tagName === 'MARK') { e.preventDefault(); onMarkActivate(e.target); }
    });
    $('#hitList').addEventListener('click', e => {
      const b = e.target.closest('.hititem'); if (!b) return;
      e.stopPropagation();
      const id = Number(b.dataset.id), occ = Number(b.dataset.occ);
      const el = $('#markedText mark[data-occ="' + occ + '"]');
      if (el) {
        $$('#markedText mark.active').forEach(x => x.classList.remove('active'));
        el.classList.add('active'); el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        showPop(el, state.marks[occ].ids, state.marks[occ].sentence, state.marks[occ].raw);
      } else showPop(b, [id], (state.hits.get(id) || {}).sentence || '');
    });
    ['#optHighlight', '#optOnlyHits', '#optFont'].forEach(s => $(s).onchange = () => { if (state.text) renderMarked(); });
    $('#hitFilter').oninput = renderHits;
    $('#optSort').onchange = renderHits;
    $('#optOnlyStar').onchange = renderHits;
    $('#btnExport').onclick = showExportMenu;
    $('#btnExportList').onclick = exportHitList;
    $('#btnExportStars').onclick = exportStars;
    $('#btnAiNote').onclick = aiNote;
    $('#searchInput').oninput = doSearch;
    $('#optLookupStar').onchange = doSearch;
    $('#btnRandom').onclick = () => {
      const id = Math.floor(Math.random() * ENTRIES.length);
      $('#searchInput').value = ENTRIES[id].w; $('#optLookupStar').checked = false; doSearch();
    };
    window.addEventListener('resize', () => { if (!$('#popover').hidden) hidePop(); });
  }

  /* ---------------- 启动 ---------------- */
  state.settings = loadSettings();
  const savedStars = readJSON('vm_stars', []);
  state.stars = new Set(Array.isArray(savedStars) ? savedStars : []);
  $('#brandSub').textContent = '内置 ' + ENTRIES.length + ' 条词条 · 离线可用 · 无需登录';
  applySettings();
  bind();
  updateStarUI();
  renderHits();
})();
