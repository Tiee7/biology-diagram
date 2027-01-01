#!/usr/bin/env node
/**
 * 单张/批量卡牌图片移动端压缩脚本
 * 目标：在手机上能清晰看清背面科普小字与引线，同时将单张 ~2.4MB PNG 压缩到 ~80–150KB。
 *
 * 用法：
 *   1) 压缩单张图片（默认输出到同目录 *.mobile.webp）：
 *      node scripts/compress-card.mjs cards/004-1/004-1-front.png
 *   2) 压缩单张并指定输出路径、宽度、体积上限（KB）或格式（webp/jpg）：
 *      node scripts/compress-card.mjs cards/004-1/004-1-back.png --out /tmp/004-1-back.webp --width 750 --max-kb 150
 *      node scripts/compress-card.mjs cards/004-1/004-1-back.png --format jpg --quality 80
 *   3) 压缩指定卡号（正反面）：
 *      node scripts/compress-card.mjs --card 004-1 --out-dir review/images
 *   4) 批量压缩 cards/ 下全部卡牌：
 *      node scripts/compress-card.mjs --all --out-dir review/images
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function findBin(name, fallbacks = []) {
  const candidates = [name, ...fallbacks];
  for (const bin of candidates) {
    try {
      execFileSync(bin, name === 'cwebp' ? ['-version'] : ['--version'], { stdio: 'ignore' });
      return bin;
    } catch {
      // try next
    }
  }
  return null;
}

const CWEBP_BIN = findBin('cwebp', ['/usr/local/bin/cwebp', '/opt/homebrew/bin/cwebp']);
const SIPS_BIN = fs.existsSync('/usr/bin/sips') ? '/usr/bin/sips' : null;

function parseArgs(argv) {
  const opts = {
    inputs: [],
    card: null,
    all: false,
    width: 750,
    quality: 76,
    maxKb: 160,
    minQuality: 52,
    format: 'webp',
    out: null,
    outDir: null,
    force: false,
    quiet: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--card') opts.card = argv[++i];
    else if (a === '--all') opts.all = true;
    else if (a === '--width' || a === '-w') opts.width = Number(argv[++i]);
    else if (a === '--quality' || a === '-q') opts.quality = Number(argv[++i]);
    else if (a === '--max-kb') opts.maxKb = Number(argv[++i]);
    else if (a === '--min-quality') opts.minQuality = Number(argv[++i]);
    else if (a === '--format' || a === '-f') opts.format = String(argv[++i]).toLowerCase();
    else if (a === '--out' || a === '-o') opts.out = argv[++i];
    else if (a === '--out-dir') opts.outDir = argv[++i];
    else if (a === '--force') opts.force = true;
    else if (a === '--quiet') opts.quiet = true;
    else if (a === '--help' || a === '-h') {
      console.log(`用法:
  node scripts/compress-card.mjs <图片路径> [选项]
  node scripts/compress-card.mjs --card 004-1 [--out-dir review/images]
  node scripts/compress-card.mjs --all [--out-dir review/images]

选项:
  -w, --width <px>       目标宽度，默认 750（手机清晰阅读小字推荐 720–800）
  -q, --quality <1-100>  初始质量，默认 76
  --max-kb <KB>          单张目标上限（超限时自动降质），默认 160（设 0 关闭）
  --min-quality <1-100>  自动降质底线，默认 52
  -f, --format <fmt>     输出格式：webp（默认）或 jpg
  -o, --out <file>       单张输出文件路径
  --out-dir <dir>        批量/单卡输出目录
  --force                强制重新压缩已存在且未更新的文件`);
      process.exit(0);
    } else if (!a.startsWith('-')) {
      opts.inputs.push(a);
    }
  }
  return opts;
}

function fmtKb(bytes) {
  return bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(2)} MB`
    : `${(bytes / 1024).toFixed(1)} KB`;
}

function compressWebp(src, dest, width, quality) {
  if (!CWEBP_BIN) {
    throw new Error('未找到 cwebp，请安装：brew install webp（或改用 --format jpg）');
  }
  const args = [
    '-quiet',
    '-sharp_yuv',
    '-m', '5',
    '-q', String(quality),
  ];
  if (width > 0) {
    args.push('-resize', String(width), '0');
  }
  args.push(src, '-o', dest);
  execFileSync(CWEBP_BIN, args);
}

function compressJpg(src, dest, width, quality) {
  if (!SIPS_BIN) {
    throw new Error('未找到 macOS sips 工具，无法输出 jpg');
  }
  const args = ['-s', 'format', 'jpeg', '-s', 'formatOptions', String(quality)];
  if (width > 0) {
    args.push('--resampleWidth', String(width));
  }
  args.push(src, '--out', dest);
  execFileSync(SIPS_BIN, args, { stdio: 'ignore' });
}

export function compressOne(srcPath, destPath, opts) {
  const src = path.resolve(srcPath);
  const dest = path.resolve(destPath);
  if (!fs.existsSync(src)) {
    throw new Error(`找不到源图片：${src}`);
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true });

  const srcStat = fs.statSync(src);
  if (!opts.force && fs.existsSync(dest)) {
    const destStat = fs.statSync(dest);
    if (destStat.mtimeMs >= srcStat.mtimeMs && destStat.size > 0) {
      return {
        src,
        dest,
        srcBytes: srcStat.size,
        destBytes: destStat.size,
        quality: opts.quality,
        skipped: true,
      };
    }
  }

  let q = opts.quality;
  const maxBytes = opts.maxKb > 0 ? opts.maxKb * 1024 : Infinity;
  const run = opts.format === 'jpg' || opts.format === 'jpeg' ? compressJpg : compressWebp;

  run(src, dest, opts.width, q);
  let destBytes = fs.statSync(dest).size;

  // 若超过目标体积上限，则逐步微调质量，保证手机端加载轻快且不糊字
  while (destBytes > maxBytes && q > opts.minQuality) {
    q = Math.max(opts.minQuality, q - 6);
    run(src, dest, opts.width, q);
    destBytes = fs.statSync(dest).size;
  }

  return {
    src,
    dest,
    srcBytes: srcStat.size,
    destBytes,
    quality: q,
    skipped: false,
  };
}

function resolveTasks(opts) {
  const ext = opts.format === 'jpg' || opts.format === 'jpeg' ? '.jpg' : '.webp';
  const tasks = [];

  if (opts.all) {
    const cardsRoot = path.join(ROOT, 'cards');
    const outDir = opts.outDir ? path.resolve(opts.outDir) : path.join(ROOT, 'review', 'images');
    const dirs = fs.readdirSync(cardsRoot)
      .filter((d) => /^\d{3}-\d+$/.test(d) && fs.statSync(path.join(cardsRoot, d)).isDirectory())
      .sort();
    for (const id of dirs) {
      for (const side of ['front', 'back']) {
        const src = path.join(cardsRoot, id, `${id}-${side}.png`);
        if (fs.existsSync(src)) {
          tasks.push({ src, dest: path.join(outDir, `${id}-${side}${ext}`) });
        }
      }
    }
    return tasks;
  }

  if (opts.card) {
    const id = opts.card.trim();
    const cardDir = path.join(ROOT, 'cards', id);
    const outDir = opts.outDir ? path.resolve(opts.outDir) : cardDir;
    for (const side of ['front', 'back']) {
      const src = path.join(cardDir, `${id}-${side}.png`);
      if (fs.existsSync(src)) {
        const name = opts.outDir ? `${id}-${side}${ext}` : `${id}-${side}.mobile${ext}`;
        tasks.push({ src, dest: path.join(outDir, name) });
      }
    }
    return tasks;
  }

  for (const input of opts.inputs) {
    const src = path.resolve(input);
    const parsed = path.parse(src);
    let dest;
    if (opts.out && opts.inputs.length === 1) {
      dest = path.resolve(opts.out);
    } else if (opts.outDir) {
      dest = path.join(path.resolve(opts.outDir), `${parsed.name}${ext}`);
    } else {
      dest = path.join(parsed.dir, `${parsed.name}.mobile${ext}`);
    }
    tasks.push({ src, dest });
  }
  return tasks;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const opts = parseArgs(process.argv.slice(2));
  const tasks = resolveTasks(opts);
  if (tasks.length === 0) {
    console.error('请指定要压缩的图片路径，或使用 --card <卡号> / --all。运行 --help 查看帮助。');
    process.exit(1);
  }

  let totalSrc = 0;
  let totalDest = 0;
  let compressedCount = 0;
  let skippedCount = 0;

  for (const { src, dest } of tasks) {
    const res = compressOne(src, dest, opts);
    totalSrc += res.srcBytes;
    totalDest += res.destBytes;
    if (res.skipped) skippedCount += 1;
    else compressedCount += 1;

    if (!opts.quiet) {
      const pct = ((1 - res.destBytes / res.srcBytes) * 100).toFixed(1);
      const tag = res.skipped ? '[跳过-已最新]' : `[q=${res.quality}]`;
      console.log(
        `${tag} ${path.relative(ROOT, res.src)} → ${path.relative(ROOT, res.dest)} | ${fmtKb(res.srcBytes)} → ${fmtKb(res.destBytes)} (-${pct}%)`
      );
    }
  }

  const totalPct = totalSrc > 0 ? ((1 - totalDest / totalSrc) * 100).toFixed(1) : '0.0';
  console.log(
    `\n完成：新压缩 ${compressedCount} 张，跳过 ${skippedCount} 张 | 总计 ${fmtKb(totalSrc)} → ${fmtKb(totalDest)}（减少 ${totalPct}%）`
  );
}
