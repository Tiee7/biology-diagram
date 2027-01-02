#!/usr/bin/env node
// 从 cards/<卡号>/<卡号>-front.png|back.png 生成高清卡面：
//   card-cdn/cards/*.webp  高清卡面（760px 宽），构建产物，上传到云托管对象存储
// 用法: node scripts/build-card-assets.mjs [--only 001-4,002-1]
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'cards');
const CDN = path.join(ROOT, 'card-cdn');

const FULL_W = 760;
const FULL_Q = 74;
const CARD_RE = /^\d{3}-\d$/;

const onlyArg = process.argv.indexOf('--only');
const only = onlyArg > -1 && process.argv[onlyArg + 1]
  ? new Set(process.argv[onlyArg + 1].split(',').map((s) => s.trim()))
  : null;

fs.mkdirSync(path.join(CDN, 'cards'), { recursive: true });

function hasCwebp() {
  try {
    execFileSync('cwebp', ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

function encode(src, dest, width, quality) {
  execFileSync('cwebp', ['-quiet', '-q', String(quality), '-resize', String(width), '0', src, '-o', dest]);
}

function kb(n) {
  return (n / 1024).toFixed(1) + 'KB';
}

if (!hasCwebp()) {
  console.error('需要 cwebp（webp 工具），请先安装：brew install webp');
  process.exit(1);
}

const allIds = fs.readdirSync(SRC).filter((d) => CARD_RE.test(d) && fs.statSync(path.join(SRC, d)).isDirectory()).sort();
// 默认只构建 catalog.js 已接入的卡，避免 cards/ 里尚未入库的原图把小程序包撑大；
// 传 --all 才处理 cards/ 下全部卡号。
const includeAll = process.argv.includes('--all');
let linked = null;
if (!includeAll) {
  const catalogSrc = fs.readFileSync(path.join(ROOT, 'miniprogram', 'utils', 'catalog.js'), 'utf8');
  linked = new Set();
  // 以 catalog.js 中实际挂了高清卡面的卡为准（VISUALS 是运行时派生，不是字面量）
  for (const m of catalogSrc.matchAll(/art:\s*cdn\('\/cards\/(\d{3}-\d)-front\.webp'\)/g)) {
    linked.add(m[1]);
  }
}
const ids = linked ? allIds.filter((id) => linked.has(id)) : allIds;
if (only) {
  for (const id of only) {
    if (!ids.includes(id)) {
      console.error('找不到卡目录 cards/' + id);
      process.exit(1);
    }
  }
}

const manifest = { generatedAt: new Date().toISOString(), cards: {} };
let changed = 0;
let fullBytes = 0;

for (const id of ids) {
  if (only && !only.has(id)) {
    // 未重建的卡沿用已有 webp，仍写入 manifest
    const rec = {};
    for (const side of ['front', 'back']) {
      const rel = `cards/${id}-${side}.webp`;
      if (fs.existsSync(path.join(CDN, rel))) {
        rec[side] = rel;
        fullBytes += fs.statSync(path.join(CDN, rel)).size;
      }
    }
    if (rec.front || rec.back) manifest.cards[id] = rec;
    continue;
  }
  const rec = {};
  for (const side of ['front', 'back']) {
    const src = path.join(SRC, id, `${id}-${side}.png`);
    if (!fs.existsSync(src)) continue;
    const fullOut = path.join(CDN, 'cards', `${id}-${side}.webp`);
    encode(src, fullOut, FULL_W, FULL_Q);
    rec[side] = `cards/${id}-${side}.webp`;
    fullBytes += fs.statSync(fullOut).size;
    changed += 1;
  }
  if (rec.front || rec.back) manifest.cards[id] = rec;
}

fs.writeFileSync(path.join(CDN, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');

// 构建产物抽查页：便于人工核对已生成的卡面，不上传到对象存储
const rows = Object.keys(manifest.cards).sort().map((id) => {
  const c = manifest.cards[id];
  return `<figure><img src="${c.front}" loading="lazy" alt="${id} 正面"><figcaption>${id} · 正面 / 背面</figcaption></figure>`;
}).join('\n');
const html = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>生物博物志 · 卡面与内容资源库</title>
<style>body{margin:0;padding:24px;background:#0f2e23;color:#f4e7c6;font-family:-apple-system,"PingFang SC",sans-serif}h1{font-size:18px;font-weight:600;letter-spacing:2px}p{color:#9db8a8;font-size:13px;line-height:1.8}.grid{display:flex;flex-wrap:wrap;gap:16px}figure{margin:0;width:140px}img{width:100%;border-radius:8px;display:block}figcaption{font-size:12px;color:#9db8a8;margin-top:6px}</style>
</head><body><h1>生物博物志 · 卡面与内容资源库</h1><p>共 ${Object.keys(manifest.cards).length} 组卡面资产。程序内路径：/cards/&lt;卡号&gt;-front.webp；卡面清单见 <a style="color:#e8c877" href="manifest.json">manifest.json</a>，知识内容与题库见 <a style="color:#e8c877" href="content/bundle.json">content/bundle.json</a>。</p><div class="grid">${rows}</div></body></html>
`;
fs.writeFileSync(path.join(CDN, 'index.html'), html);

console.log(`生成 ${changed} 张图 → card-cdn/cards 共 ${kb(fullBytes)}`);
console.log(`manifest: ${Object.keys(manifest.cards).length} 张卡`);
