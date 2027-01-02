#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { parseArgs } = require('node:util');
const { compile } = require('../.agents/skills/biology-card/scripts/brief.cjs');

const ROOT = path.resolve(__dirname, '..');
const UNITS = new Map([
  ['生物和细胞', '01-cells.md'],
  ['植物的多样性', '02-plants.md'],
  ['动物的多样性', '03-animals.md'],
  ['微生物', '04-microorganisms.md'],
  ['生物分类', '05-classification.md'],
]);

function normalizeNo(value) {
  const match = /^(\d{1,3})-([1-9]\d?)$/.exec(value);
  if (!match || Number(match[1]) < 1) throw new Error('卡号格式示例 001-1');
  return match[1].padStart(3, '0') + '-' + match[2];
}

function promptSections(entry) {
  const { id, title } = entry.card;
  return [
    '## ' + id + ' · ' + title,
    '',
    '### 正面',
    '',
    '```text',
    entry.front.trimEnd(),
    '```',
    '',
    '### 背面',
    '',
    '```text',
    entry.back.trimEnd(),
    '```',
  ].join('\n');
}

function renderVolumes(entries) {
  const groups = new Map();
  for (const entry of entries) {
    const unit = entry.card.unit;
    if (!UNITS.has(unit)) throw new Error('未知板块 ' + unit);
    if (!groups.has(unit)) groups.set(unit, []);
    groups.get(unit).push(entry);
  }

  return Array.from(groups, ([unit, rows]) => {
    const header = [
      '# ' + unit + '卡牌提示词',
      '',
      rows.length + ' 张卡，' + rows.length * 2 + ' 份提示词。每次复制一面的代码块生成一张源图。',
      '固定标题、编号、系列名、边框和 Logo 由合成脚本处理。使用方法见[提示词索引](../README.md)。',
      '',
    ].join('\n');
    return [UNITS.get(unit), header + '\n' + rows.map(promptSections).join('\n\n') + '\n'];
  });
}

function makeEntries(cards, readTemplate) {
  if (!Array.isArray(cards) || !cards.length) throw new Error('卡牌资料必须为非空数组。');
  const ids = new Set();
  return cards.map((card) => {
    const id = normalizeNo(card.id);
    if (ids.has(id)) throw new Error('重复卡号 ' + id);
    ids.add(id);
    const record = { ...card, id };
    const { front, back } = compile(record, readTemplate);
    return { card: record, front, back };
  });
}

function main(argv) {
  const { values } = parseArgs({
    args: argv,
    options: {
      term: { type: 'string', default: '07a' },
      card: { type: 'string' },
      side: { type: 'string' },
      spec: { type: 'boolean' },
      write: { type: 'boolean' },
      help: { type: 'boolean' },
    },
  });
  if (values.help) {
    process.stdout.write('用法：node scripts/export-card-prompts.cjs [--term 07a] [--card 001-4 [--side front|back | --spec] | --write]\n');
    return;
  }
  if (!/^\d{2}[ab]$/.test(values.term)) throw new Error('册次格式示例 07a');
  if (values.side && !['front', 'back'].includes(values.side)) throw new Error('--side 只接受 front 或 back。');
  if ((values.side || values.spec) && !values.card) throw new Error('--side 和 --spec 需要指定 --card。');
  if ((values.card && values.write) || (values.spec && values.side)) throw new Error('请分别使用单卡、单面、资料导出和文档构建选项。');

  const cardsPath = path.join(ROOT, 'data', 'card-prompts', values.term + '.json');
  const cards = JSON.parse(fs.readFileSync(cardsPath, 'utf8'));
  const dir = path.join(ROOT, '.agents', 'skills', 'biology-card', 'templates');
  const templates = Object.fromEntries(['front', 'back'].map((side) => [side, fs.readFileSync(path.join(dir, side + '.txt'), 'utf8')]));
  const entries = makeEntries(cards, (side) => templates[side]);

  if (values.card) {
    const id = normalizeNo(values.card);
    const entry = entries.find((item) => item.card.id === id);
    if (!entry) throw new Error('册次内没有卡 ' + id);
    if (values.spec) process.stdout.write(JSON.stringify(entry.card, null, 2) + '\n');
    else if (values.side) process.stdout.write(entry[values.side]);
    else process.stdout.write(promptSections(entry) + '\n');
  } else if (values.write) {
    const dest = path.join(ROOT, 'docs', 'card-prompts', values.term);
    fs.mkdirSync(dest, { recursive: true });
    for (const [name, content] of renderVolumes(entries)) fs.writeFileSync(path.join(dest, name), content);
    process.stdout.write('已导出 ' + entries.length * 2 + ' 份提示词。\n');
  } else {
    const output = entries.map(({ card, front, back }) => ({ id: card.id, title: card.title, front, back }));
    process.stdout.write(JSON.stringify(output, null, 2) + '\n');
  }
}

module.exports = { makeEntries, renderVolumes, main };
if (require.main === module) {
  try { main(process.argv.slice(2)); }
  catch (error) { process.stderr.write(error.message + '\n'); process.exitCode = 1; }
}
