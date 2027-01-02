#!/usr/bin/env node
/**
 * 生成分组卡牌审核页（review/index.html）及配套移动端压缩预览图（review/images/*.webp）
 *
 * 用法：
 *   node scripts/build-review.mjs [--force]
 */

import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { compressOne } from './compress-card.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CSV_PATH = path.join(ROOT, 'data', 'illustrations.csv');
const README_PATH = path.join(ROOT, 'cards', 'README.md');
const CARDS_DIR = path.join(ROOT, 'cards');
const REVIEW_DIR = path.join(ROOT, 'review');
const REVIEW_IMG_DIR = path.join(REVIEW_DIR, 'images');
const TEMPLATE_PATH = path.join(ROOT, 'scripts', 'review-template.html');
const CLIENT_PATH = path.join(ROOT, 'scripts', 'review-client.js');

function imageRevision(file) {
  const bytes = fs.readFileSync(file);
  return createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex').slice(0, 12);
}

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
        revision: imageRevision(dest),
        webpKb: Number((res.destBytes / 1024).toFixed(1)),
      };
    } else if (fs.existsSync(dest)) {
      const bytes = fs.statSync(dest).size;
      totalWebpBytes += bytes;
      cardData[side] = {
        webp: `images/${no}-${side}.webp`,
        raw: null,
        revision: imageRevision(dest),
        webpKb: Number((bytes / 1024).toFixed(1)),
      };
    }
  }
  return cardData;
});

const data = {
  term: '07a',
  totalWebpMiB: Number((totalWebpBytes / (1024 * 1024)).toFixed(1)),
  cards,
};
const embedded = JSON.stringify(data).replaceAll('<', '\\u003c');
const html = fs.readFileSync(TEMPLATE_PATH, 'utf8')
  .replace('<!-- REVIEW_SCRIPT -->', () => fs.readFileSync(CLIENT_PATH, 'utf8'))
  .replace('<!-- REVIEW_DATA -->', () => embedded);

fs.writeFileSync(path.join(REVIEW_DIR, 'index.html'), html);
console.log(`审核页已生成：review/index.html（共 ${cards.length} 张卡，新压缩 ${newlyCompressed} 张）`);
