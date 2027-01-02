#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import layout from './card-compositor/layout.cjs';

const { WIDTH, HEIGHT, LOGO, COLORS, validateCard, outputCanvas, artTransform, buildOverlay, overlaySvg } = layout;
const root = fileURLToPath(new URL('../', import.meta.url));
const local = path.join(root, '.biology-card-local');
const requireFont = createRequire(new URL('./card-compositor/package.json', import.meta.url));
const defaultFrame = path.join(root, 'scripts', 'card-compositor', 'n-front-1.0.svg');
const options = Object.fromEntries(['card', 'art', 'out', 'side', 'frame', 'logo', 'chinese-font', 'latin-font'].map(key => [key, { type: 'string' }]));
options.help = { type: 'boolean' };
options.print = { type: 'boolean' };
options['source-bleed'] = { type: 'boolean' };

function run(argv) {
  const { values } = parseArgs({ args: argv, options });
  if (values.help) {
    console.log('node scripts/compose-card.mjs --card CARD.json --art ART.png [--side front|back] [--source-bleed] [--print] [--out CARD.png]');
    console.log('--source-bleed 表示源图已包含四边出血区域。');
    console.log('可选：--logo LOGO.png --frame FRAME.svg --chinese-font FONT.ttf --latin-font FONT.ttf');
    return;
  }
  if (!values.card || !values.art) throw new Error('需提供 --card 和 --art，查看 --help 获取用法。');
  const side = values.side ?? 'front';
  if (!Object.hasOwn(COLORS, side)) throw new Error('--side 仅接受 front 或 back。');
  const card = validateCard(JSON.parse(fs.readFileSync(values.card, 'utf8')));
  const artFile = fs.realpathSync(values.art);
  const canvas = outputCanvas(values.print);
  const suffix = values.print ? '-print.png' : '.png';
  const output = path.resolve(values.out ?? path.join(root, 'cards', card.id, card.id + '-' + side + suffix));
  if (!/\.png$/i.test(output)) throw new Error('合成输出须使用 .png 后缀。');
  if (artFile === output || (fs.existsSync(output) && fs.realpathSync(output) === artFile)) {
    throw new Error('原图和合成成品需要不同路径。');
  }

  const chineseFile = values['chinese-font'] ?? path.join(local, 'fonts', 'gbsn00lp.ttf');
  const latinFile = values['latin-font'] ?? path.join(local, 'fonts', 'EBGaramond-Regular.ttf');
  let openType;
  try { openType = requireFont('opentype.js'); }
  catch { throw new Error('请先运行 npm install --prefix scripts/card-compositor 安装字体解析依赖。'); }
  const loadFont = (font) => {
    if (!fs.existsSync(font)) throw new Error('找不到字体 ' + font + '。可通过字体参数指定 OTF 或 TTF。');
    const bytes = fs.readFileSync(font);
    return openType.parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  };
  const layers = buildOverlay(card, side, { chinese: loadFont(chineseFile), latin: loadFont(latinFile) });
  const frameFile = path.resolve(values.frame ?? defaultFrame);
  const selectedLogo = path.resolve(values.logo ?? path.join(local, 'logo.png'));
  if (values.logo && !fs.existsSync(selectedLogo)) throw new Error('找不到指定的 Logo 文件：' + selectedLogo);
  let frameSvg = fs.readFileSync(frameFile, 'utf8');
  if (side === 'back' && !values.frame) {
    frameSvg = frameSvg.replace(/<g class="emblem">[\s\S]*?<\/g>/, '').replace(/fill="#[a-f\d]{6}"/gi, 'fill="#68774f"');
  }

  function magick(args) {
    try { return execFileSync('magick', args, { stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8' }); }
    catch (error) {
      if (error.code === 'ENOENT') throw new Error('找不到 ImageMagick 的 magick 命令。');
      throw new Error(error.stderr?.toString().trim() || error.message);
    }
  }

  fs.mkdirSync(path.dirname(output), { recursive: true });
  const scratch = fs.mkdtempSync(path.join(path.dirname(output), '.compose-'));
  try {
    const textSvgPath = path.join(scratch, 'text.svg');
    const frameSvgPath = path.join(scratch, 'frame.svg');
    const pngPath = path.join(scratch, 'card.png');
    fs.writeFileSync(textSvgPath, overlaySvg(layers));
    fs.writeFileSync(frameSvgPath, frameSvg);
    const trimSize = WIDTH + 'x' + HEIGHT;
    const size = canvas.width + 'x' + canvas.height;
    const trimOffset = '+' + canvas.bleed + '+' + canvas.bleed;
    const [sourceWidth, sourceHeight] = magick(['identify', '-ping', '-format', '%w %h', artFile + '[0]']).trim().split(/\s+/).map(Number);
    const { scale, x, y } = artTransform(sourceWidth, sourceHeight, side === 'front' ? card.frontArtScale : 1, {
      canvas,
      sourceBleed: values['source-bleed'],
    });
    const transform = [scale, 0, 0, scale, x, y].join(',');
    const args = [
      artFile + '[0]', '-background', COLORS[side], '-alpha', 'remove', '-alpha', 'off',
      '-virtual-pixel', 'mirror', '-define', 'distort:viewport=' + size + '+0+0',
      '-distort', 'AffineProjection', transform, '+repage',
      '-gravity', 'northwest',
      '(', '-background', 'none', frameSvgPath, '-resize', trimSize + '!', ')', '-geometry', trimOffset, '-compose', 'over', '-composite',
      '(', '-background', 'none', textSvgPath, ')', '-geometry', trimOffset, '-compose', 'over', '-composite',
    ];
    if (fs.existsSync(selectedLogo)) {
      args.push('(', selectedLogo + '[0]', '-alpha', 'on', '-trim', '+repage',
        '-resize', LOGO.width + 'x' + LOGO.height + '>', ')',
        '-gravity', 'southeast', '-geometry', '+' + (WIDTH - LOGO.right + canvas.bleed) + '+' + (HEIGHT - LOGO.bottom + canvas.bleed),
        '-compose', 'over', '-composite');
    } else {
      console.warn('本地没有透明 Logo，已保留右下角位置。');
    }
    args.push('-strip');
    if (canvas.dpi) args.push('-units', 'PixelsPerInch', '-density', String(canvas.dpi));
    magick([...args, 'PNG24:' + pngPath]);
    fs.renameSync(pngPath, output);
    console.log(output);
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}

try { run(process.argv.slice(2)); }
catch (error) { console.error(error.message); process.exitCode = 1; }
