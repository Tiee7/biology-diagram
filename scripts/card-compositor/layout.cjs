'use strict';

const WIDTH = 982;
const HEIGHT = 1602;
const PRINT_DPI = 300;
const BLEED_MM = 3;
// Round up pixel margins so the print file provides at least 3 mm per edge.
const PRINT_BLEED_PX = Math.ceil(BLEED_MM * PRINT_DPI / 25.4);
const FRONT_INK = '#efd7a3';
const BACK_INK = '#12391e';
const LOGO = { width: 401, height: 126, right: 864, bottom: 1530 };
const COLORS = { front: '#032416', back: '#fff6e3' };
const RARITIES = ['N', 'R', 'SR', 'SSR'];

function validateCard(card) {
  const id = /^(\d{1,3})-([1-9]\d?)$/.exec(card?.id);
  if (!id || Number(id[1]) === 0) throw new Error('卡号格式示例 001-1');
  const clean = (key, max) => {
    const value = card[key];
    if (typeof value !== 'string' || !value.trim() || /[\r\n]/u.test(value) || [...value.trim()].length > max) {
      throw new Error('卡片资料缺少有效的 ' + key + ' 字段');
    }
    return value.trim();
  };
  const rarity = card.rarity ?? 'N';
  if (!RARITIES.includes(rarity)) throw new Error('稀有度须为 N、R、SR 或 SSR');
  return {
    id: id[1].padStart(3, '0') + '-' + id[2],
    series: clean('series', 16),
    title: clean('title', 20),
    english: clean('english', 64).toUpperCase(),
    rarity,
    frontArtScale: card.frontArtScale ?? 1,
  };
}

function outputCanvas(print = false) {
  const bleed = print ? PRINT_BLEED_PX : 0;
  return {
    width: WIDTH + 2 * bleed,
    height: HEIGHT + 2 * bleed,
    bleed,
    dpi: print ? PRINT_DPI : null,
  };
}

function artTransform(sourceWidth, sourceHeight, artScale = 1, { canvas = outputCanvas(), sourceBleed = false } = {}) {
  if (![sourceWidth, sourceHeight, artScale].every((value) => Number.isFinite(value) && value > 0)) throw new Error('插画尺寸或缩放无效');
  const sourceCanvas = outputCanvas(sourceBleed);
  const scale = Math.max(sourceCanvas.width / sourceWidth, sourceCanvas.height / sourceHeight) * (sourceBleed ? 1 : artScale);
  // The same source pixels land on the trim area in both outputs.
  const offset = canvas.bleed - sourceCanvas.bleed;
  return {
    scale,
    x: (sourceCanvas.width - sourceWidth * scale) / 2 + offset,
    y: (sourceCanvas.height - sourceHeight * scale) / 2 + offset,
  };
}

function textPath(font, text, { x, y, width, height, tracking = 0, align = 'left' }) {
  const glyphs = font.stringToGlyphs(text);
  if (glyphs.some((glyph) => glyph.index === 0)) throw new Error('字体缺少字形，请检查字库：' + text);
  const size = 100;
  const unitScale = size / font.unitsPerEm;
  const commands = [];
  let pen = 0;
  for (let index = 0; index < glyphs.length; index++) {
    const glyph = glyphs[index];
    commands.push(...glyph.getPath(pen, 0, size, { hinting: false }, font).commands);
    pen += glyph.advanceWidth * unitScale + tracking;
    if (index + 1 < glyphs.length) pen += font.getKerningValue(glyph, glyphs[index + 1]) * unitScale;
  }
  const bounds = font.getPath('', 0, 0, size);
  bounds.commands = commands;
  const box = bounds.getBoundingBox();
  const scale = Math.min(width / (box.x2 - box.x1), height / (box.y2 - box.y1));
  const startX = align === 'center' ? x - (box.x2 + box.x1) * scale / 2 : x - box.x1 * scale;
  const startY = y - (box.y2 + box.y1) * scale / 2;
  const map = (cmd) => {
    const out = { type: cmd.type };
    for (const key of ['x', 'x1', 'x2']) if (key in cmd) out[key] = cmd[key] * scale + startX;
    for (const key of ['y', 'y1', 'y2']) if (key in cmd) out[key] = cmd[key] * scale + startY;
    return out;
  };
  return { ...box, commands: commands.map(map), right: startX + box.x2 * scale, left: startX + box.x1 * scale };
}

function line(x1, x2, y, color) {
  return { kind: 'line', x1, x2, y, color };
}

function buildOverlay(rawCard, side, { chinese, latin }) {
  if (!Object.hasOwn(COLORS, side)) throw new Error('卡面只能为 front 或 back');
  const card = validateCard(rawCard);
  const color = side === 'front' ? FRONT_INK : BACK_INK;
  const layers = [];
  const set = (font, text, position, stroke = 0) => {
    const path = { kind: 'text', text, color, stroke, ...textPath(font, text, position) };
    layers.push(path);
    return path;
  };
  if (side === 'front') {
    const series = set(chinese, card.series, { x: 212, y: 85, width: 330, height: 42, tracking: 3 }, 0.5);
    const lineEnd = card.rarity === 'N' ? 846 : 735;
    layers.push(line(series.right + 15, lineEnd, 86, color));
    set(chinese, card.title, { x: 491, y: 1201, width: 700, height: 135, tracking: 4, align: 'center' }, 1.25);
    const english = set(latin, card.english, { x: 491, y: 1314, width: 534, height: 35, tracking: 16, align: 'center' }, 0.25);
    layers.push(line(english.left - 80, english.left - 19, 1317, color), line(english.right + 19, english.right + 80, 1317, color));
  } else {
    set(chinese, card.title, { x: 57, y: 105, width: 695, height: 86, tracking: 2 }, 0.8);
  }
  set(latin, 'No. ' + card.id, { x: 135, y: 1490, width: 196, height: 33, tracking: 1 });
  if (card.rarity !== 'N') {
    layers.push({ kind: 'diamond', x: 822, y: 86, radius: 34, color });
    set(latin, card.rarity, { x: 822, y: 87, width: 36, height: 22, align: 'center' });
  }
  return layers;
}

function overlaySvg(layers) {
  const fmt = (n) => Number(n.toFixed(2));
  const pathCommand = (c) => {
    switch (c.type) {
      case 'M': case 'L': return c.type + fmt(c.x) + ' ' + fmt(c.y);
      case 'Q': return 'Q' + [c.x1, c.y1, c.x, c.y].map(fmt).join(' ');
      case 'C': return 'C' + [c.x1, c.y1, c.x2, c.y2, c.x, c.y].map(fmt).join(' ');
      case 'Z': return 'Z';
      default: throw new Error('不支持的字体路径命令 ' + c.type);
    }
  };
  const svgLayers = layers.map((l) => {
    if (l.kind === 'line') return '<path d="M' + fmt(l.x1) + ' ' + l.y + 'H' + fmt(l.x2) + '" stroke="' + l.color + '" stroke-width="2"/>';
    if (l.kind === 'diamond') {
      const { x, y, radius } = l;
      const points = [[x, y-radius], [x+radius, y], [x, y+radius], [x-radius, y]];
      return '<polygon points="' + points.map((p) => p.join(',')).join(' ') + '" fill="none" stroke="' + l.color + '" stroke-width="2"/>';
    }
    const stroke = l.stroke ? ' stroke="' + l.color + '" stroke-width="' + l.stroke + '" stroke-linejoin="round"' : '';
    return '<path d="' + l.commands.map(pathCommand).join(' ') + '" fill="' + l.color + '"' + stroke + '/>';
  });
  return '<svg xmlns="http://www.w3.org/2000/svg" width="' + WIDTH + '" height="' + HEIGHT + '" viewBox="0 0 ' + WIDTH + ' ' + HEIGHT + '">\n' + svgLayers.join('\n') + '\n</svg>\n';
}

module.exports = { WIDTH, HEIGHT, LOGO, COLORS, validateCard, outputCanvas, artTransform, buildOverlay, overlaySvg };
