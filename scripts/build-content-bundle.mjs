#!/usr/bin/env node
// 生成公开内容库 card-cdn/content/bundle.json：
//   - 卡面资产库 visuals（一张卡面可被多张内容卡通过 visualId 复用）
//   - 内容卡 cards（知识文案、展馆、稀有度、题库引用）
//   - 题库 quiz（每题题干/选项/答案/解析）
// 与 card-cdn/cards/ 一起上传到云托管对象存储，小程序启动时按 cloud:// 拉取并缓存。
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CDN = path.join(ROOT, 'card-cdn');
const MP = path.join(ROOT, 'miniprogram');

const CARD_FIELDS = [
  'id', 'no', 'name', 'latin', 'hall', 'rarity', 'glyph',
  'visualId', 'question', 'summary', 'points', 'related',
];

const catalog = require(path.join(MP, 'utils', 'catalog.js'));
const quiz = require(path.join(MP, 'utils', 'quiz.js'));
const pkg = JSON.parse(fs.readFileSync(path.join(MP, 'package.json'), 'utf8'));
const manifest = JSON.parse(fs.readFileSync(path.join(CDN, 'manifest.json'), 'utf8'));

// 由卡面清单组成资产库（全部走云托管对象存储高清图）
const visuals = {};
for (const [id, rec] of Object.entries(manifest.cards || {})) {
  if (!rec.front || !rec.back) continue;
  if (!fs.existsSync(path.join(CDN, rec.front)) || !fs.existsSync(path.join(CDN, rec.back))) {
    console.error('资产不完整，跳过:', id);
    continue;
  }
  visuals[id] = { front: rec.front, back: rec.back };
}

const cards = catalog.CARDS.map((c) => {
  const out = {};
  CARD_FIELDS.forEach((k) => {
    if (c[k] !== undefined) out[k] = c[k];
  });
  // 未配置真实卡面资产的内容卡不写 visualId，保持剪影占位
  if (!out.visualId || !visuals[out.visualId]) {
    delete out.visualId;
  }
  return out;
});

const quizData = {};
Object.keys(quiz).forEach((k) => {
  if (typeof quiz[k] !== 'function') quizData[k] = quiz[k];
});

const badQuiz = cards.filter((c) => !Array.isArray(quizData[c.id]) || quizData[c.id].length !== 3);
if (badQuiz.length) {
  console.error('题库不完整:', badQuiz.map((c) => c.id).join(', '));
  process.exit(1);
}

const bundle = {
  version: pkg.version,
  schema: 1,
  generatedAt: new Date().toISOString(),
  rarity: catalog.RARITY,
  rarityOrder: catalog.RARITY_ORDER,
  halls: catalog.HALLS,
  visuals,
  cards,
  quiz: quizData,
};

fs.mkdirSync(path.join(CDN, 'content'), { recursive: true });
const outFile = path.join(CDN, 'content', 'bundle.json');
fs.writeFileSync(outFile, JSON.stringify(bundle, null, 2) + '\n');
console.log(`内容库已生成: ${outFile}`);
console.log(`版本 ${bundle.version} · 卡面资产 ${Object.keys(visuals).length} 组 · 内容卡 ${cards.length} 张 · 题目 ${Object.keys(quizData).length} 卡 × 3 题`);
const shared = cards.filter((c) => c.visualId && c.visualId !== c.no);
console.log(`复用卡面的内容卡: ${shared.length} 张`);
