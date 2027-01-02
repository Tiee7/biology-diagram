#!/usr/bin/env node
/**
 * 生成分组卡牌审核页（review/index.html）及配套移动端压缩预览图（review/images/*.webp）
 *
 * 用法：
 *   node scripts/build-review.mjs [--force]
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compressOne } from './compress-card.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CSV_PATH = path.join(ROOT, 'data', 'illustrations.csv');
const README_PATH = path.join(ROOT, 'cards', 'README.md');
const CARDS_DIR = path.join(ROOT, 'cards');
const REVIEW_DIR = path.join(ROOT, 'review');
const REVIEW_IMG_DIR = path.join(REVIEW_DIR, 'images');

const force = process.argv.includes('--force');

function parseCsv(text) {
  const lines = text.trim().split(/\r?\n/);
  const rows = [];
  for (let i = 1; i < lines.length; i += 1) {
    const line = lines[i].trim();
    if (!line) continue;
    const cols = [];
    let cur = '';
    let inQuotes = false;
    for (let j = 0; j < line.length; j += 1) {
      const ch = line[j];
      if (ch === '"') {
        if (inQuotes && line[j + 1] === '"') {
          cur += '"';
          j += 1;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        cols.push(cur);
        cur = '';
      } else {
        cur += ch;
      }
    }
    cols.push(cur);
    rows.push({
      rawNo: cols[0],
      batch: cols[1],
      unit: cols[2],
      topic: cols[3],
      question: cols[4],
      kind: cols[5],
      scene: cols[6],
    });
  }
  return rows;
}

function parseReadmeTitles() {
  const titles = new Map();
  if (!fs.existsSync(README_PATH)) return titles;
  const md = fs.readFileSync(README_PATH, 'utf8');
  for (const m of md.matchAll(/\|\s*\*\*(\d{3}-\d+)\*\*<br>([^<]+)<br>([^|]+)\|/g)) {
    titles.set(m[1], { title: m[2].trim(), meta: m[3].trim() });
  }
  return titles;
}

function padCardNo(rawNo) {
  const [a, b] = rawNo.split('-');
  return `${a.padStart(3, '0')}-${b}`;
}

fs.mkdirSync(REVIEW_IMG_DIR, { recursive: true });

const csvRows = parseCsv(fs.readFileSync(CSV_PATH, 'utf8'));
const readmeTitles = parseReadmeTitles();

const compressOpts = {
  width: 750,
  quality: 76,
  maxKb: 160,
  minQuality: 52,
  format: 'webp',
  force,
};

let totalWebpBytes = 0;
let newlyCompressed = 0;

const cards = csvRows.map((row) => {
  const no = padCardNo(row.rawNo);
  const meta = readmeTitles.get(no);
  const cardData = {
    no,
    rawNo: row.rawNo,
    batch: row.batch,
    unit: row.unit,
    topic: row.topic,
    title: meta ? meta.title : row.scene,
    metaText: meta ? meta.meta : '',
    question: row.question,
    kind: row.kind,
    scene: row.scene,
    front: null,
    back: null,
  };

  for (const side of ['front', 'back']) {
    const src = path.join(CARDS_DIR, no, `${no}-${side}.png`);
    const dest = path.join(REVIEW_IMG_DIR, `${no}-${side}.webp`);
    if (fs.existsSync(src)) {
      const res = compressOne(src, dest, compressOpts);
      totalWebpBytes += res.destBytes;
      if (!res.skipped) newlyCompressed += 1;
      cardData[side] = {
        webp: `images/${no}-${side}.webp`,
        raw: `../cards/${no}/${no}-${side}.png`,
        srcKb: Number((res.srcBytes / 1024).toFixed(1)),
        webpKb: Number((res.destBytes / 1024).toFixed(1)),
      };
    } else if (fs.existsSync(dest)) {
      const bytes = fs.statSync(dest).size;
      totalWebpBytes += bytes;
      cardData[side] = {
        webp: `images/${no}-${side}.webp`,
        raw: null,
        srcKb: null,
        webpKb: Number((bytes / 1024).toFixed(1)),
      };
    }
  }
  return cardData;
});

const summary = {
  generatedAt: new Date().toISOString(),
  totalCards: cards.length,
  totalWebpMb: Number((totalWebpBytes / (1024 * 1024)).toFixed(1)),
};

const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<title>生物博物志 · 卡牌分组审核台（${cards.length} 张）</title>
<style>
  :root {
    --bg: #0b1f17;
    --panel: #122d22;
    --card: #16382a;
    --border: rgba(230, 187, 100, 0.22);
    --gold: #e6bb64;
    --text: #f3ecd9;
    --muted: #9eb7a9;
    --ok: #34c77b;
    --warn: #f5a623;
    --bad: #f25f5c;
    --info: #5aa9e6;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    background: var(--bg);
    color: var(--text);
    font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
    line-height: 1.5;
  }
  header {
    position: sticky;
    top: 0;
    z-index: 30;
    background: rgba(11, 31, 23, 0.94);
    backdrop-filter: blur(10px);
    border-bottom: 1px solid var(--border);
    padding: 12px 16px;
  }
  .top-row {
    max-width: 1400px;
    margin: 0 auto;
    display: flex;
    flex-wrap: wrap;
    gap: 10px 16px;
    align-items: center;
    justify-content: space-between;
  }
  h1 {
    margin: 0;
    font-size: 18px;
    color: var(--gold);
    letter-spacing: 0.5px;
  }
  .sub {
    font-size: 12px;
    color: var(--muted);
  }
  .stats {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    font-size: 12px;
  }
  .pill {
    padding: 4px 10px;
    border-radius: 999px;
    background: var(--panel);
    border: 1px solid var(--border);
  }
  .pill.ok { border-color: rgba(52,199,123,0.5); color: #7ef2b2; }
  .pill.bad { border-color: rgba(242,95,92,0.5); color: #ff9c9a; }
  .pill.pending { color: var(--muted); }

  .toolbar {
    max-width: 1400px;
    margin: 10px auto 0;
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }
  .tabs {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  button, select, input[type="search"] {
    background: var(--panel);
    color: var(--text);
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 6px 10px;
    font-size: 13px;
    cursor: pointer;
  }
  button:hover { border-color: var(--gold); }
  button.active {
    background: var(--gold);
    color: #0b1f17;
    font-weight: 600;
    border-color: var(--gold);
  }
  input[type="search"] {
    cursor: text;
    min-width: 180px;
    flex: 1 1 180px;
    max-width: 280px;
  }
  .actions {
    margin-left: auto;
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  main {
    max-width: 1400px;
    margin: 16px auto 60px;
    padding: 0 16px;
  }
  .unit-section {
    margin-bottom: 28px;
  }
  .unit-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 8px 4px;
    margin-bottom: 12px;
    border-bottom: 2px solid var(--border);
  }
  .unit-title {
    font-size: 17px;
    font-weight: 700;
    color: var(--gold);
  }
  .topic-group {
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: 12px;
    margin-bottom: 16px;
    overflow: hidden;
  }
  .topic-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 12px 14px;
    background: rgba(230, 187, 100, 0.06);
    cursor: pointer;
    user-select: none;
  }
  .topic-head-left {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 8px;
  }
  .topic-name {
    font-size: 15px;
    font-weight: 600;
    color: var(--text);
  }
  .topic-q {
    font-size: 12px;
    color: var(--muted);
  }
  .topic-head-right {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 12px;
    color: var(--muted);
  }
  .topic-body {
    padding: 14px;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(360px, 1fr));
    gap: 14px;
  }
  .topic-group.collapsed .topic-body { display: none; }

  .card-box {
    background: var(--card);
    border: 1px solid var(--border);
    border-radius: 10px;
    padding: 12px;
    display: flex;
    flex-direction: column;
    gap: 10px;
    transition: border-color 0.15s;
  }
  .card-box.st-ok { border-color: rgba(52,199,123,0.65); }
  .card-box.st-front, .card-box.st-back { border-color: rgba(245,166,35,0.75); }
  .card-box.st-redo { border-color: rgba(242,95,92,0.8); }

  .card-meta {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 8px;
  }
  .card-no {
    font-weight: 700;
    color: var(--gold);
    font-size: 14px;
  }
  .card-title {
    font-size: 14px;
    font-weight: 600;
  }
  .card-desc {
    font-size: 12px;
    color: var(--muted);
  }
  .size-badge {
    font-size: 11px;
    color: var(--muted);
    white-space: nowrap;
  }

  .pair {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
  }
  .img-wrap {
    position: relative;
    border-radius: 6px;
    overflow: hidden;
    background: #06140f;
    aspect-ratio: 1003 / 1569;
    cursor: zoom-in;
  }
  .img-wrap img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
  .side-tag {
    position: absolute;
    left: 6px;
    top: 6px;
    font-size: 11px;
    padding: 2px 6px;
    border-radius: 4px;
    background: rgba(0,0,0,0.65);
    color: #fff;
  }
  .kb-tag {
    position: absolute;
    right: 6px;
    bottom: 6px;
    font-size: 10px;
    padding: 1px 5px;
    border-radius: 4px;
    background: rgba(0,0,0,0.65);
    color: #d8e6df;
  }

  .review-bar {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
  }
  .review-bar button {
    flex: 1 1 auto;
    padding: 5px 6px;
    font-size: 12px;
  }
  .review-bar button.sel-ok { background: var(--ok); color: #052012; border-color: var(--ok); font-weight: 600; }
  .review-bar button.sel-front, .review-bar button.sel-back { background: var(--warn); color: #241500; border-color: var(--warn); font-weight: 600; }
  .review-bar button.sel-redo { background: var(--bad); color: #fff; border-color: var(--bad); font-weight: 600; }

  .note-input {
    width: 100%;
    background: rgba(0,0,0,0.22);
    border: 1px solid rgba(255,255,255,0.12);
    border-radius: 6px;
    color: var(--text);
    padding: 6px 8px;
    font-size: 12px;
  }
  .note-input::placeholder { color: rgba(158,183,169,0.55); }

  /* Lightbox */
  .lightbox {
    position: fixed;
    inset: 0;
    z-index: 100;
    background: rgba(4, 12, 9, 0.94);
    display: none;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 14px;
  }
  .lightbox.open { display: flex; }
  .lb-top {
    width: 100%;
    max-width: 960px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 10px;
    margin-bottom: 10px;
    font-size: 13px;
  }
  .lb-img-box {
    flex: 1 1 auto;
    min-height: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    max-width: 100%;
  }
  .lb-img-box img {
    max-height: calc(100vh - 135px);
    max-width: 94vw;
    border-radius: 8px;
    box-shadow: 0 12px 40px rgba(0,0,0,0.6);
  }
  .lb-controls {
    margin-top: 10px;
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    justify-content: center;
  }

  /* Modal */
  .modal {
    position: fixed;
    inset: 0;
    z-index: 110;
    background: rgba(0,0,0,0.75);
    display: none;
    align-items: center;
    justify-content: center;
    padding: 16px;
  }
  .modal.open { display: flex; }
  .modal-card {
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: 12px;
    width: 100%;
    max-width: 720px;
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .modal-card textarea {
    width: 100%;
    height: 300px;
    background: #081711;
    color: var(--text);
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 10px;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 12px;
  }

  @media (max-width: 640px) {
    .topic-body { grid-template-columns: 1fr; padding: 10px; }
    header { padding: 10px 12px; }
    main { padding: 0 10px; }
  }
</style>
</head>
<body>
<header>
  <div class="top-row">
    <div>
      <h1>生物博物志 · 卡牌分组审核台</h1>
      <div class="sub">共 ${summary.totalCards} 张卡（审核图 ${summary.totalWebpMb} MiB）· 点击卡面可放大查看细节</div>
    </div>
    <div class="stats" id="stats"></div>
  </div>
  <div class="toolbar">
    <div class="tabs" id="unitTabs"></div>
    <select id="statusFilter">
      <option value="all">全部状态</option>
      <option value="pending">待审核</option>
      <option value="ok">已通过</option>
      <option value="issue">需修改（含正/背/重画）</option>
      <option value="front">仅修正面</option>
      <option value="back">仅修背面</option>
      <option value="redo">需重画</option>
    </select>
    <input type="search" id="searchInput" placeholder="搜索卡号 / 专题 / 画面...">
    <div class="actions">
      <button id="toggleAllBtn">全部折叠</button>
      <button id="exportMdBtn">导出修改清单</button>
      <button id="exportJsonBtn">备份JSON</button>
    </div>
  </div>
</header>

<main id="app"></main>

<div class="lightbox" id="lightbox">
  <div class="lb-top">
    <div id="lbTitle"></div>
    <div style="display:flex;gap:8px;align-items:center">
      <a id="lbRawLink" hidden target="_blank" rel="noopener" style="color:var(--gold);text-decoration:none;font-size:12px">打开本地合成 PNG ↗</a>
      <button id="lbClose">关闭 (Esc)</button>
    </div>
  </div>
  <div class="lb-img-box"><img id="lbImg" src="" alt=""></div>
  <div class="lb-controls">
    <button id="lbPrev">← 上一张</button>
    <button id="lbFlip">翻面 (Space)</button>
    <button id="lbNext">下一张 →</button>
    <button id="lbMarkOk">✓ 通过 (1)</button>
    <button id="lbMarkFront">修正面 (2)</button>
    <button id="lbMarkBack">修背面 (3)</button>
    <button id="lbMarkRedo">重画 (4)</button>
  </div>
</div>

<div class="modal" id="exportModal">
  <div class="modal-card">
    <div style="display:flex;justify-content:space-between;align-items:center">
      <strong id="modalTitle" style="color:var(--gold)">导出修改清单</strong>
      <button id="modalClose">关闭</button>
    </div>
    <textarea id="exportText" readonly></textarea>
    <div style="display:flex;gap:8px;justify-content:flex-end">
      <button id="copyBtn">复制到剪贴板</button>
      <button id="downloadBtn">下载文件</button>
    </div>
  </div>
</div>

<script>
const CARDS = ${JSON.stringify(cards)};
const STORAGE_KEY = 'bio_card_review_v1';
const STATUS_LABELS = {
  pending: '待审核',
  ok: '已通过',
  front: '仅修正面',
  back: '仅修背面',
  redo: '需重画',
};

let state = {};
try {
  state = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
} catch { state = {}; }

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function getReview(no) {
  return state[no] || { status: 'pending', note: '' };
}

function setReview(no, patch) {
  state[no] = { ...getReview(no), ...patch };
  saveState();
  renderStats();
  const box = document.querySelector(\`.card-box[data-no="\${no}"]\`);
  if (box) {
    box.className = 'card-box st-' + state[no].status;
    box.querySelectorAll('.review-bar button').forEach((btn) => {
      const st = btn.dataset.st;
      btn.className = state[no].status === st ? 'sel-' + st : '';
    });
  }
  updateTopicBadges();
}

const units = ['全部', ...Array.from(new Set(CARDS.map((c) => c.unit)))];
let activeUnit = '全部';
let activeStatus = 'all';
let query = '';
let allCollapsed = false;
let flatVisible = [];
let lbIndex = -1;
let lbSide = 'front';

function renderUnitTabs() {
  const wrap = document.getElementById('unitTabs');
  wrap.innerHTML = units.map((u) => {
    const count = u === '全部' ? CARDS.length : CARDS.filter((c) => c.unit === u).length;
    return \`<button class="\${u === activeUnit ? 'active' : ''}" data-unit="\${u}">\${u} (\${count})</button>\`;
  }).join('');
  wrap.querySelectorAll('button').forEach((btn) => {
    btn.onclick = () => {
      activeUnit = btn.dataset.unit;
      renderUnitTabs();
      renderMain();
    };
  });
}

function renderStats() {
  let ok = 0, issue = 0, pending = 0;
  for (const c of CARDS) {
    const st = getReview(c.no).status;
    if (st === 'ok') ok += 1;
    else if (st === 'pending') pending += 1;
    else issue += 1;
  }
  document.getElementById('stats').innerHTML = \`
    <span class="pill ok">已通过 \${ok} / \${CARDS.length}</span>
    <span class="pill bad">需修改 \${issue}</span>
    <span class="pill pending">待审核 \${pending}</span>
  \`;
}

function updateTopicBadges() {
  document.querySelectorAll('.topic-group').forEach((grp) => {
    const nos = grp.dataset.nos.split(',');
    const ok = nos.filter((n) => getReview(n).status === 'ok').length;
    const issue = nos.filter((n) => ['front','back','redo'].includes(getReview(n).status)).length;
    const badge = grp.querySelector('.topic-progress');
    if (badge) badge.textContent = \`通过 \${ok}/\${nos.length}\${issue ? \` · 需改 \${issue}\` : ''}\`;
  });
}

function matchesFilter(c) {
  if (activeUnit !== '全部' && c.unit !== activeUnit) return false;
  const st = getReview(c.no).status;
  if (activeStatus === 'issue') {
    if (!['front', 'back', 'redo'].includes(st)) return false;
  } else if (activeStatus !== 'all' && st !== activeStatus) {
    return false;
  }
  if (query) {
    const hay = \`\${c.no} \${c.unit} \${c.topic} \${c.title} \${c.scene} \${c.question} \${getReview(c.no).note}\`.toLowerCase();
    if (!hay.includes(query)) return false;
  }
  return true;
}

function renderMain() {
  const filtered = CARDS.filter(matchesFilter);
  flatVisible = filtered;
  const app = document.getElementById('app');
  if (filtered.length === 0) {
    app.innerHTML = '<p style="text-align:center;color:var(--muted);padding:48px 0">当前筛选条件下没有匹配的卡牌。</p>';
    return;
  }

  // 按 板块 -> 专题 分组
  const byUnit = new Map();
  for (const c of filtered) {
    if (!byUnit.has(c.unit)) byUnit.set(c.unit, new Map());
    const tMap = byUnit.get(c.unit);
    if (!tMap.has(c.topic)) tMap.set(c.topic, []);
    tMap.get(c.topic).push(c);
  }

  let html = '';
  for (const [unitName, topicMap] of byUnit) {
    const unitCount = Array.from(topicMap.values()).reduce((s, arr) => s + arr.length, 0);
    html += \`<section class="unit-section">
      <div class="unit-header">
        <div class="unit-title">\${unitName}</div>
        <div class="sub">\${topicMap.size} 个专题 · \${unitCount} 张卡</div>
      </div>\`;
    for (const [topicName, list] of topicMap) {
      const nos = list.map((x) => x.no).join(',');
      html += \`<div class="topic-group \${allCollapsed ? 'collapsed' : ''}" data-nos="\${nos}">
        <div class="topic-head">
          <div class="topic-head-left">
            <span class="topic-name">\${topicName}</span>
            <span class="topic-q">\${list[0].question}</span>
          </div>
          <div class="topic-head-right">
            <span class="topic-progress"></span>
            <button class="pass-group-btn" data-nos="\${nos}" style="padding:3px 8px;font-size:11px">本组全通过</button>
          </div>
        </div>
        <div class="topic-body">\`;
      for (const c of list) {
        const rev = getReview(c.no);
        const fHtml = c.front
          ? \`<div class="img-wrap" data-no="\${c.no}" data-side="front">
              <img src="\${c.front.webp}" loading="lazy" alt="\${c.no} 正面">
              <span class="side-tag">正面</span>
              <span class="kb-tag">\${c.front.webpKb} KB</span>
            </div>\`
          : '<div class="img-wrap" style="display:flex;align-items:center;justify-content:center;color:var(--bad)">缺正面</div>';
        const bHtml = c.back
          ? \`<div class="img-wrap" data-no="\${c.no}" data-side="back">
              <img src="\${c.back.webp}" loading="lazy" alt="\${c.no} 背面">
              <span class="side-tag">背面</span>
              <span class="kb-tag">\${c.back.webpKb} KB</span>
            </div>\`
          : '<div class="img-wrap" style="display:flex;align-items:center;justify-content:center;color:var(--bad)">缺背面</div>';
        html += \`<div class="card-box st-\${rev.status}" data-no="\${c.no}">
          <div class="card-meta">
            <div>
              <div><span class="card-no">\${c.no}</span> <span class="card-title">\${c.title}</span></div>
              <div class="card-desc">\${c.kind} · \${c.scene}</div>
            </div>
            <div class="size-badge">\${c.batch}</div>
          </div>
          <div class="pair">\${fHtml}\${bHtml}</div>
          <div class="review-bar">
            <button data-st="ok" class="\${rev.status==='ok'?'sel-ok':''}">✓ 通过</button>
            <button data-st="front" class="\${rev.status==='front'?'sel-front':''}">修正面</button>
            <button data-st="back" class="\${rev.status==='back'?'sel-back':''}">修背面</button>
            <button data-st="redo" class="\${rev.status==='redo'?'sel-redo':''}">需重画</button>
          </div>
          <input class="note-input" type="text" value="\${(rev.note || '').replace(/"/g, '&quot;')}" placeholder="记录问题（如：错字、引线偏移、生物结构不对）...">
        </div>\`;
      }
      html += '</div></div>';
    }
    html += '</section>';
  }
  app.innerHTML = html;

  // Bind events
  app.querySelectorAll('.topic-head').forEach((head) => {
    head.onclick = (e) => {
      if (e.target.closest('.pass-group-btn')) return;
      head.parentElement.classList.toggle('collapsed');
    };
  });
  app.querySelectorAll('.pass-group-btn').forEach((btn) => {
    btn.onclick = (e) => {
      e.stopPropagation();
      btn.dataset.nos.split(',').forEach((no) => setReview(no, { status: 'ok' }));
    };
  });
  app.querySelectorAll('.card-box').forEach((box) => {
    const no = box.dataset.no;
    box.querySelectorAll('.review-bar button').forEach((btn) => {
      btn.onclick = () => {
        const cur = getReview(no).status;
        setReview(no, { status: cur === btn.dataset.st ? 'pending' : btn.dataset.st });
      };
    });
    const input = box.querySelector('.note-input');
    input.oninput = () => setReview(no, { note: input.value });
    box.querySelectorAll('.img-wrap[data-no]').forEach((el) => {
      el.onclick = () => openLightbox(el.dataset.no, el.dataset.side);
    });
  });
  updateTopicBadges();
}

function openLightbox(no, side) {
  lbIndex = flatVisible.findIndex((c) => c.no === no);
  lbSide = side;
  renderLightbox();
  document.getElementById('lightbox').classList.add('open');
}

function renderLightbox() {
  if (lbIndex < 0 || lbIndex >= flatVisible.length) return;
  const c = flatVisible[lbIndex];
  const imgData = c[lbSide];
  const rev = getReview(c.no);
  document.getElementById('lbTitle').textContent =
    \`\${c.no} \${c.title}（\${lbSide === 'front' ? '正面' : '背面'} · \${STATUS_LABELS[rev.status]}） [\${lbIndex + 1}/\${flatVisible.length}]\`;
  const image = document.getElementById('lbImg');
  const link = document.getElementById('lbRawLink');
  if (imgData) image.src = imgData.webp;
  else image.removeAttribute('src');
  link.hidden = !imgData?.raw;
  if (imgData?.raw) link.href = imgData.raw;
  else link.removeAttribute('href');
}

document.getElementById('lbClose').onclick = () => document.getElementById('lightbox').classList.remove('open');
document.getElementById('lbFlip').onclick = () => { lbSide = lbSide === 'front' ? 'back' : 'front'; renderLightbox(); };
document.getElementById('lbPrev').onclick = () => { if (lbIndex > 0) { lbIndex -= 1; renderLightbox(); } };
document.getElementById('lbNext').onclick = () => { if (lbIndex < flatVisible.length - 1) { lbIndex += 1; renderLightbox(); } };
document.getElementById('lbMarkOk').onclick = () => { setReview(flatVisible[lbIndex].no, { status: 'ok' }); renderLightbox(); };
document.getElementById('lbMarkFront').onclick = () => { setReview(flatVisible[lbIndex].no, { status: 'front' }); renderLightbox(); };
document.getElementById('lbMarkBack').onclick = () => { setReview(flatVisible[lbIndex].no, { status: 'back' }); renderLightbox(); };
document.getElementById('lbMarkRedo').onclick = () => { setReview(flatVisible[lbIndex].no, { status: 'redo' }); renderLightbox(); };

document.addEventListener('keydown', (e) => {
  const lb = document.getElementById('lightbox');
  if (!lb.classList.contains('open')) return;
  if (e.key === 'Escape') lb.classList.remove('open');
  else if (e.key === 'ArrowLeft') document.getElementById('lbPrev').click();
  else if (e.key === 'ArrowRight') document.getElementById('lbNext').click();
  else if (e.key === ' ') { e.preventDefault(); document.getElementById('lbFlip').click(); }
  else if (e.key === '1') document.getElementById('lbMarkOk').click();
  else if (e.key === '2') document.getElementById('lbMarkFront').click();
  else if (e.key === '3') document.getElementById('lbMarkBack').click();
  else if (e.key === '4') document.getElementById('lbMarkRedo').click();
});

document.getElementById('statusFilter').onchange = (e) => { activeStatus = e.target.value; renderMain(); };
document.getElementById('searchInput').oninput = (e) => { query = e.target.value.trim().toLowerCase(); renderMain(); };
document.getElementById('toggleAllBtn').onclick = (e) => {
  allCollapsed = !allCollapsed;
  e.target.textContent = allCollapsed ? '全部展开' : '全部折叠';
  document.querySelectorAll('.topic-group').forEach((g) => g.classList.toggle('collapsed', allCollapsed));
};

let exportFileName = 'review-report.md';
function showModal(title, text, fileName) {
  exportFileName = fileName;
  document.getElementById('modalTitle').textContent = title;
  document.getElementById('exportText').value = text;
  document.getElementById('exportModal').classList.add('open');
}
document.getElementById('modalClose').onclick = () => document.getElementById('exportModal').classList.remove('open');
document.getElementById('copyBtn').onclick = () => {
  navigator.clipboard.writeText(document.getElementById('exportText').value);
  document.getElementById('copyBtn').textContent = '已复制 ✓';
  setTimeout(() => { document.getElementById('copyBtn').textContent = '复制到剪贴板'; }, 1500);
};
document.getElementById('downloadBtn').onclick = () => {
  const blob = new Blob([document.getElementById('exportText').value], { type: 'text/plain;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = exportFileName;
  a.click();
};

document.getElementById('exportMdBtn').onclick = () => {
  const issues = CARDS.filter((c) => ['front', 'back', 'redo'].includes(getReview(c.no).status));
  const okCount = CARDS.filter((c) => getReview(c.no).status === 'ok').length;
  const lines = [
    \`# 生物博物志卡牌审核修改清单\`,
    \`\`,
    \`- 总卡数：\${CARDS.length}｜已通过：\${okCount}｜需修改：\${issues.length}\`,
    \`\`,
  ];
  if (issues.length === 0) {
    lines.push('当前没有标记“需修改”的卡牌。');
  } else {
    for (const c of issues) {
      const r = getReview(c.no);
      lines.push(\`- **\${c.no} \${c.title}**（\${c.unit} / \${c.topic}）— [\${STATUS_LABELS[r.status]}]\${r.note ? '：' + r.note : ''}\`);
    }
  }
  showModal('导出修改清单（Markdown）', lines.join('\\n'), 'card-review-issues.md');
};

document.getElementById('exportJsonBtn').onclick = () => {
  showModal('导出完整审核记录（JSON）', JSON.stringify(state, null, 2), 'card-review-backup.json');
};

renderUnitTabs();
renderStats();
renderMain();
</script>
</body>
</html>
`;

fs.writeFileSync(path.join(REVIEW_DIR, 'index.html'), html);
console.log(`审核页已生成：review/index.html（共 ${cards.length} 张卡）`);
console.log(`审核图已就绪：新压缩 ${newlyCompressed} 张，总体积 ${summary.totalWebpMb} MiB`);
