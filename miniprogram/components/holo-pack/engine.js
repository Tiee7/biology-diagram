'use strict';

/**
 * 拆卡动画引擎 —— 移植并改写自 alphenex.com/lab/holo-card-pack 的 Canvas 2D 机制
 *
 * 与参考实现一一对应的部分：
 *   1. 卡包贴图：锯齿封边、压纹（crimp ridges）、枕形明暗、斜向高光、封边阴影与褶皱（paintPack）
 *   2. 撕口：锯齿撕线 jag，按住顶部封条横向拖动，撕口跟手（带弹性追赶）+ 包体抖动
 *   3. 撕开：附着部分留在包上，剥离部分沿卷曲脊线（stripChain）逐片旋转，彩虹光从裂口外泄
 *   4. 撕满（78%）：纸条脱落成飘带（ribbon，Verlet 绳约束），0.06s 后卡包炸开
 *   5. 爆发：彩虹射线（rays，波浪飘带扇面）、三波彩纸（confetti）、光缕（wisps）、卡包坠落翻转
 *   6. 卡牌：从袋口射出 → 上方扇形展开 → 旋转飞向各自卡位（Spring 归位），全部落定后触发 settled
 *
 * 视觉换成博物志自己的深绿金配色；卡牌使用真实插画；3D 小怪兽替换为全息棱星。
 */

const DEG = Math.PI / 180;
const PW = 356;
const PH = 498;
const TEAR_Y = 54;
const PQ = 2; // 卡包贴图超采样
const STRIP_H = TEAR_Y + 10;
const STRIP_PH = STRIP_H * PQ;

const PACK_SCALE = 1.36; // 卡包在 750 逻辑宽度舞台里的缩放
const FX = 1.45; // 粒子尺寸/速度相对参考舞台的放大系数
const RS = 0.62; // 彩虹射线几何缩放
const SLOW = 1.5; // 爆发阶段整体放慢，和参考一致

const PALETTE = ['#ff3b6b', '#ff8a1f', '#ffcf1f', '#2ed47a', '#2fa8ff', '#7a5cff', '#ff4fd8', '#ffffff', '#ff2d55', '#18c6a3', '#ffb800', '#4b6bff'];
const RAY_COLS = ['#ff6b9a', '#ff9d52', '#ffd95a', '#86e39a', '#62d4f4', '#7389ff', '#b386ff', '#ff82d6'];
const RAINBOW = ['#ff4f8b', '#ffb03a', '#ffe14a', '#5ff08a', '#4fd6ff', '#8a6bff', '#ff6bd6'];

const CARD_RATIO = 0.639; // 卡面 500×782

function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

class Spring {
  constructor(v, k, c) {
    this.v = v;
    this.t = v;
    this.vel = 0;
    this.k = k === undefined ? 150 : k;
    this.c = c === undefined ? 20 : c;
  }

  step(dt) {
    const a = this.k * (this.t - this.v) - this.c * this.vel;
    this.vel += a * dt;
    this.v += this.vel * dt;
  }

  set(v) {
    this.v = v;
    this.t = v;
    this.vel = 0;
  }
}

function rrPath(c, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  c.beginPath();
  c.moveTo(x + rad, y);
  c.lineTo(x + w - rad, y);
  c.quadraticCurveTo(x + w, y, x + w, y + rad);
  c.lineTo(x + w, y + h - rad);
  c.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  c.lineTo(x + rad, y + h);
  c.quadraticCurveTo(x, y + h, x, y + h - rad);
  c.lineTo(x, y + rad);
  c.quadraticCurveTo(x, y, x + rad, y);
  c.closePath();
}

function mixCol(hex, k) {
  const n = parseInt(hex.slice(1), 16);
  const r = n >> 16;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return 'rgb(' + ((r * k) | 0) + ',' + ((g * k) | 0) + ',' + ((b * k) | 0) + ')';
}

/* =====================================================================
   卡包贴图
   ===================================================================== */

function packOutline(c) {
  const n = 34;
  const tw = PW / n;
  c.beginPath();
  c.moveTo(0, 8);
  for (let i = 0; i < n; i++) {
    c.lineTo(i * tw + tw / 2, 0);
    c.lineTo((i + 1) * tw, 8);
  }
  c.lineTo(PW, 40);
  c.quadraticCurveTo(PW - 7, 46, PW - 8, 60);
  c.lineTo(PW - 10, 446);
  c.quadraticCurveTo(PW - 8, 456, PW, 460);
  c.lineTo(PW, 490);
  for (let i = n; i > 0; i--) {
    c.lineTo(i * tw - tw / 2, PH);
    c.lineTo((i - 1) * tw, 490);
  }
  c.lineTo(0, 460);
  c.quadraticCurveTo(8, 456, 9, 446);
  c.lineTo(7, 60);
  c.quadraticCurveTo(6, 46, 0, 40);
  c.closePath();
}

function drawHoloStar(c, cx, cy, R) {
  c.save();
  c.translate(cx, cy);

  let g = c.createRadialGradient(0, 0, R * 0.2, 0, 0, R * 2.05);
  g.addColorStop(0, 'rgba(190,255,235,0.28)');
  g.addColorStop(0.55, 'rgba(190,255,235,0.09)');
  g.addColorStop(1, 'rgba(190,255,235,0)');
  c.fillStyle = g;
  c.beginPath();
  c.arc(0, 0, R * 2.05, 0, Math.PI * 2);
  c.fill();

  c.rotate(-8 * DEG);
  const N = 160;
  c.beginPath();
  for (let i = 0; i <= N; i++) {
    const t = (i / N) * Math.PI * 2;
    const x = R * Math.pow(Math.cos(t), 3);
    const y = R * Math.pow(Math.sin(t), 3);
    if (i === 0) c.moveTo(x, y);
    else c.lineTo(x, y);
  }
  c.closePath();

  const lg = c.createLinearGradient(-R, -R, R, R);
  lg.addColorStop(0, '#fff2d4');
  lg.addColorStop(0.22, '#ffb7e0');
  lg.addColorStop(0.44, '#bcffe4');
  lg.addColorStop(0.66, '#a6dcff');
  lg.addColorStop(0.84, '#d0b6ff');
  lg.addColorStop(1, '#ffe4a6');
  c.fillStyle = lg;
  c.fill();

  c.save();
  c.clip();
  const hg = c.createLinearGradient(-R, -R * 0.4, R, R * 0.4);
  hg.addColorStop(0, 'rgba(255,255,255,0)');
  hg.addColorStop(0.42, 'rgba(255,255,255,0.55)');
  hg.addColorStop(0.52, 'rgba(255,255,255,0.12)');
  hg.addColorStop(0.62, 'rgba(255,255,255,0.38)');
  hg.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = hg;
  c.fillRect(-R, -R, R * 2, R * 2);

  c.strokeStyle = 'rgba(255,255,255,0.3)';
  c.lineWidth = 1.1;
  c.beginPath();
  c.moveTo(0, -R);
  c.lineTo(0, R);
  c.moveTo(-R, 0);
  c.lineTo(R, 0);
  c.stroke();
  c.restore();

  c.strokeStyle = 'rgba(255,255,255,0.72)';
  c.lineWidth = 1.4;
  c.stroke();
  c.restore();

  // 小星点
  const sparks = [
    [R * 0.92, -R * 0.78, R * 0.13],
    [-R * 0.86, -R * 0.52, R * 0.09],
    [R * 0.6, R * 0.82, R * 0.1],
  ];
  for (let i = 0; i < sparks.length; i++) {
    const sp = sparks[i];
    c.save();
    c.translate(cx + sp[0], cy + sp[1]);
    c.fillStyle = 'rgba(255,255,255,0.9)';
    c.beginPath();
    const r = sp[2];
    c.moveTo(0, -r);
    c.quadraticCurveTo(r * 0.16, -r * 0.16, r, 0);
    c.quadraticCurveTo(r * 0.16, r * 0.16, 0, r);
    c.quadraticCurveTo(-r * 0.16, r * 0.16, -r, 0);
    c.quadraticCurveTo(-r * 0.16, -r * 0.16, 0, -r);
    c.fill();
    c.restore();
  }
}

let jag = [];
let texRand = Math.random;
function makeJag() {
  jag = [];
  for (let x = 0; x <= PW; x += 5) jag.push([x, TEAR_Y + (texRand() * 6.4 - 3.2)]);
}
function jagPath(c, above) {
  c.beginPath();
  if (above) {
    c.moveTo(-5, -20);
    c.lineTo(PW + 5, -20);
  } else {
    c.moveTo(PW + 5, PH + 20);
    c.lineTo(-5, PH + 20);
  }
  const pts = above ? jag.slice().reverse() : jag;
  if (above) c.lineTo(PW + 5, pts[0][1]);
  else c.lineTo(-5, pts[0][1]);
  for (let i = 0; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
  if (above) c.lineTo(-5, pts[pts.length - 1][1]);
  else c.lineTo(PW + 5, pts[pts.length - 1][1]);
  c.closePath();
}

function paintPack(c, region, countLabel) {
  c.save();
  if (c.setTransform) c.setTransform(PQ, 0, 0, PQ, 0, 0);
  else c.scale(PQ, PQ);
  c.clearRect(0, 0, PW, PH);
  packOutline(c);
  c.clip();
  if (region === 'body') {
    jagPath(c, false);
    c.clip();
  } else if (region === 'strip') {
    jagPath(c, true);
    c.clip();
  }

  // 底色
  c.fillStyle = '#16402F';
  c.fillRect(0, 0, PW, PH);

  // 枕形明暗（横向）
  let g = c.createLinearGradient(0, 0, PW, 0);
  g.addColorStop(0, 'rgba(255,255,255,0.3)');
  g.addColorStop(0.035, 'rgba(255,255,255,0.13)');
  g.addColorStop(0.09, 'rgba(255,255,255,0)');
  g.addColorStop(0.86, 'rgba(0,0,20,0)');
  g.addColorStop(0.965, 'rgba(0,0,20,0.16)');
  g.addColorStop(1, 'rgba(255,255,255,0.1)');
  c.fillStyle = g;
  c.fillRect(0, 0, PW, PH);

  // 纵向
  g = c.createLinearGradient(0, 0, 0, PH);
  g.addColorStop(0, 'rgba(0,0,20,0.14)');
  g.addColorStop(0.12, 'rgba(0,0,0,0)');
  g.addColorStop(0.85, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(0,0,20,0.2)');
  c.fillStyle = g;
  c.fillRect(0, 0, PW, PH);

  // 宽幅斜向高光
  g = c.createLinearGradient(0, 0, PW, PH * 0.6);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.09)');
  g.addColorStop(0.5, 'rgba(255,255,255,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, PW, PH);

  // 压纹（上下封边）
  const crimps = [[0, 40], [458, PH]];
  for (let ci = 0; ci < crimps.length; ci++) {
    const y0 = crimps[ci][0];
    const y1 = crimps[ci][1];
    const step = PW / 34;
    for (let x = 0; x < PW; x += step) {
      const gg = c.createLinearGradient(x, 0, x + step, 0);
      gg.addColorStop(0, 'rgba(255,255,255,0.16)');
      gg.addColorStop(0.45, 'rgba(255,255,255,0)');
      gg.addColorStop(0.55, 'rgba(0,0,20,0)');
      gg.addColorStop(1, 'rgba(0,0,20,0.26)');
      c.fillStyle = gg;
      c.fillRect(x, y0, step, y1 - y0);
    }
    const sg = c.createLinearGradient(0, y0, 0, y1);
    sg.addColorStop(0, 'rgba(0,0,20,0.06)');
    sg.addColorStop(1, 'rgba(0,0,20,0.2)');
    c.fillStyle = sg;
    c.fillRect(0, y0, PW, y1 - y0);
  }

  // 封边阴影线
  c.fillStyle = 'rgba(0,0,20,0.16)';
  c.fillRect(0, 40, PW, 2);
  c.fillRect(0, 456, PW, 2);
  c.fillStyle = 'rgba(255,255,255,0.1)';
  c.fillRect(0, 42, PW, 1);

  // 压纹下的褶皱
  for (let x = 14; x < PW - 10; x += 9) {
    const a = 0.05 + 0.06 * Math.abs(Math.sin(x * 1.7));
    const gg = c.createLinearGradient(0, 42, 0, 92);
    gg.addColorStop(0, 'rgba(255,255,255,' + a + ')');
    gg.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = gg;
    c.fillRect(x, 42, 3, 50);
  }
  for (let x = 14; x < PW - 10; x += 11) {
    const a = 0.04 + 0.05 * Math.abs(Math.sin(x * 2.3));
    const gg = c.createLinearGradient(0, 456, 0, 420);
    gg.addColorStop(0, 'rgba(0,0,20,' + a + ')');
    gg.addColorStop(1, 'rgba(0,0,20,0)');
    c.fillStyle = gg;
    c.fillRect(x, 420, 3, 36);
  }

  // 全息棱星
  drawHoloStar(c, PW / 2, 262, 98);

  // 文字
  c.textBaseline = 'alphabetic';
  c.textAlign = 'left';
  c.fillStyle = 'rgba(243,230,194,0.86)';
  c.font = '600 11px sans-serif';
  c.fillText('撕 开 →', 32, 49);

  c.textAlign = 'right';
  c.font = '600 14px "Songti SC", "STSong", "SimSun", serif';
  c.fillStyle = 'rgba(217,196,142,0.82)';
  c.fillText('秘 典', 326, 104);
  c.textAlign = 'left';

  c.fillStyle = '#F4E8C6';
  c.font = 'bold 42px "Songti SC", "STSong", "SimSun", serif';
  c.fillText('生物博物志', 28, 134);

  c.fillStyle = 'rgba(243,230,194,0.62)';
  c.font = '600 10px sans-serif';
  c.fillText('B I O   M U S E U M', 30, 154);

  c.fillStyle = 'rgba(243,230,194,0.88)';
  c.font = '600 14px "Songti SC", "STSong", "SimSun", serif';
  c.fillText('秘典卡包', 29, 447);

  c.textAlign = 'right';
  c.fillStyle = 'rgba(243,230,194,0.82)';
  c.font = '600 13px "Songti SC", "STSong", "SimSun", serif';
  c.fillText(countLabel, 326, 446);
  c.textAlign = 'left';

  if (region !== 'full') {
    // 撕裂处的白色箔边
    c.strokeStyle = 'rgba(255,255,255,0.85)';
    c.lineWidth = 1.5;
    c.beginPath();
    for (let i = 0; i < jag.length; i++) {
      if (i === 0) c.moveTo(jag[i][0], jag[i][1]);
      else c.lineTo(jag[i][0], jag[i][1]);
    }
    c.stroke();
  }
  c.restore();
}

/* =====================================================================
   引擎
   ===================================================================== */

function createEngine(env) {
  const W = env.W;
  const H = env.H;
  const c = env.ctx;

  let rand = mulberry32((Math.random() * 1e9) | 0);
  const rr = (a, b) => a + (b - a) * rand();

  /* ---------------- 状态 ---------------- */

  let T = 0;
  let state = 'pack'; // pack | burst | row
  let alive = false;
  let rafId = 0;
  let lastNow = 0;

  const packY = H * 0.4;
  const pack = {
    x: new Spring(W / 2, 180, 22),
    y: new Spring(packY, 180, 22),
    rx: new Spring(0, 90, 12),
    ry: new Spring(0, 90, 12),
    rz: new Spring(0, 90, 12),
    sc: new Spring(1, 200, 18),
    fy: 0,
    fall: false,
    frot: 0,
    shake: 0,
    enter: -1,
  };

  const tear = { active: false, target: 0, x: 0, done: false, wispAcc: 0 };

  const input = { x: -500, y: -500, down: false };
  const timers = [];
  let ribbon = null;
  let confetti = [];
  let wisps = [];
  const rays = { ox: 0, oy: 0, spark: [], clipL: 0, clipR: 0 };
  let burstT = -1;
  let autoTearAt = -1;
  let autoTearing = false;

  let cards = [];
  let slots = [];
  let cardCount = 1;
  let textures = env.textures || { full: null, body: null, strip: null };
  let texBodyIsCut = false;
  let rowSettled = false;
  let settledFired = false;
  let hintShown = true;

  let downX = 0;
  let downY = 0;
  let downT = 0;
  let downMoved = false;
  let tearingOnDown = false;

  /* ---------------- 贴图准备 ---------------- */

  function buildTextures(label) {
    makeJag();
    paintPack(textures.full.ctx, 'full', label);
    paintPack(textures.body.ctx, 'body', label);
    paintPack(textures.strip.ctx, 'strip', label);
    texBodyIsCut = false;
  }

  /* ---------------- 卡牌与槽位 ---------------- */

  function layoutSlots() {
    slots = [];
    if (cardCount === 1) {
      const w = 452;
      slots.push({ x: W / 2, y: H * 0.435, rz: 0, ry: 0, w: w, h: w / CARD_RATIO });
    } else {
      const w = 132;
      const h = w / CARD_RATIO;
      const gap = 10;
      const top = H * 0.285;
      for (let i = 0; i < cardCount; i++) {
        const row = Math.floor(i / 5);
        const col = i % 5;
        slots.push({
          x: W / 2 + (col - 2) * (w + gap),
          y: top + row * (h + 26),
          rz: (col - 2) * 1.5,
          ry: -(col - 2) * 4,
          w: w,
          h: h,
        });
      }
    }
  }

  function loadImage(src, cb) {
    if (!src) {
      cb(null);
      return;
    }
    const begin = function (realSrc) {
      if (!realSrc) {
        cb(null);
        return;
      }
      const img = env.createImage ? env.createImage() : null;
      if (!img) {
        cb(null);
        return;
      }
      let done = false;
      img.onload = function () {
        if (done) return;
        done = true;
        cb(img);
      };
      img.onerror = function () {
        if (done) return;
        done = true;
        cb(null);
      };
      img.src = realSrc;
    };
    // 远程高清图需要先解析成本地路径（下载并缓存），本地路径直接加载
    if (env.resolveImage) {
      try {
        env.resolveImage(src, function (local) {
          begin(local || '');
        });
      } catch (e) {
        begin(src);
      }
    } else {
      begin(src);
    }
  }

  function buildCards(items) {
    cards = [];
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const card = it.card || it;
      const slot = slots[i] || slots[0];
      const ec = {
        item: it,
        k: i,
        slot: slot,
        w: slot.w,
        h: slot.h,
        rad: cardCount === 1 ? 24 : 12,
        x: new Spring(slot.x, 140, 19),
        y: new Spring(slot.y, 140, 19),
        rz: new Spring(slot.rz, 120, 15),
        rx: new Spring(0, 120, 14),
        ry: new Spring(slot.ry, 120, 14),
        sc: new Spring(1, 160, 18),
        vis: false,
        startX: W / 2,
        startY: packY,
        topX: W / 2,
        topY: packY - 100,
        topRz: 0,
        spin: rr(-1, 1),
        flip: 0,
        flipTarget: 0,
        front: null,
        back: null,
        hasBack: !!card.backArt,
      };
      loadImage(card.art, function (img) {
        ec.front = img;
      });
      if (ec.hasBack) {
        loadImage(card.backArt, function (img) {
          ec.back = img;
        });
      }
      cards.push(ec);
    }
  }

  /* ---------------- 几何 ---------------- */

  function packRect() {
    return { l: pack.x.v - (PW * PACK_SCALE) / 2, t: pack.y.v - (PH * PACK_SCALE) / 2 };
  }

  function stripChain(tx) {
    // 脊线：从铰链 (tx, TEAR_Y) 向左延伸长度 tx，并向上卷曲
    const p = clamp(tx / PW, 0, 1);
    const pts = [{ d: 0, x: tx, y: TEAR_Y, a: 0 }];
    const step = 3;
    let x = tx;
    let y = TEAR_Y;
    let d = 0;
    const a0 = 0.06 + p * 0.42;
    const k = 0.0012 + p * 0.0018;
    const amax = 0.85;
    while (d < tx) {
      const a = Math.min(amax, a0 + k * d);
      x -= Math.cos(a) * step;
      y -= Math.sin(a) * step;
      d += step;
      pts.push({ d: d, x: x, y: y, a: a });
    }
    return pts;
  }

  function chainAt(ch, d) {
    return ch[Math.min(ch.length - 1, Math.floor(d / 3))];
  }

  /* ---------------- 粒子：彩纸 / 光缕 / 飘带 / 射线 ---------------- */

  function spawnConfetti(x, y, big) {
    const ang = -Math.PI / 2 + rr(-1.5, 1.5);
    const sp = (big ? rr(500, 2600) : rr(200, 600)) * FX;
    const shapes = ['rect', 'rect', 'rect', 'round', 'pill', 'spark', 'spark', 'dot', 'line'];
    confetti.push({
      x: x,
      y: y,
      vx: Math.cos(ang) * sp,
      vy: Math.sin(ang) * sp * 0.42 - rr(0, 250) * FX,
      rot: rr(0, 6),
      vr: rr(-9, 9),
      flip: rr(0, 6),
      vf: rr(4, 13),
      sh: shapes[(rand() * shapes.length) | 0],
      col: PALETTE[(rand() * PALETTE.length) | 0],
      s: rr(0.6, 1.05) * FX,
      dr: rr(2.3, 4.6),
      ph: rr(0, 6),
      fl: rr(18, 60) * FX,
      life: 0,
      tw: rr(0, 6),
    });
  }

  function updConfetti(dt) {
    for (let i = confetti.length - 1; i >= 0; i--) {
      const p = confetti[i];
      p.life += dt;
      p.vy += 1100 * FX * dt;
      const dr = Math.exp(-p.dr * dt);
      p.vx *= dr;
      p.vy *= dr;
      p.x += (p.vx + Math.sin(p.life * 3 + p.ph) * p.fl) * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      p.flip += p.vf * dt;
      if (p.y > H + 80 || p.life > 9) confetti.splice(i, 1);
    }
  }

  function drawConfetti() {
    for (let i = 0; i < confetti.length; i++) {
      const p = confetti[i];
      c.save();
      c.translate(p.x, p.y);
      c.rotate(p.rot);
      const fs = Math.cos(p.flip);
      const squish = p.sh === 'spark' || p.sh === 'dot' || p.sh === 'round' ? 1 : Math.max(0.15, Math.abs(fs));
      c.scale(p.s, p.s * squish);
      c.fillStyle = p.col;
      if (p.sh === 'rect') {
        rrPath(c, -7, -4.5, 14, 9, 2.5);
        c.fill();
      } else if (p.sh === 'pill') {
        rrPath(c, -8, -3.5, 16, 7, 3.5);
        c.fill();
      } else if (p.sh === 'round') {
        c.save();
        c.scale(1, Math.max(0.3, Math.abs(fs)));
        c.beginPath();
        c.arc(0, 0, 6, 0, Math.PI * 2);
        c.fill();
        c.restore();
      } else if (p.sh === 'dot') {
        c.beginPath();
        c.arc(0, 0, 3.6, 0, Math.PI * 2);
        c.fill();
      } else if (p.sh === 'line') {
        c.fillRect(-9, -1.2, 18, 2.4);
      } else {
        const a = 9 * (0.8 + 0.35 * Math.sin(p.life * 9 + p.tw));
        const b = 2.2;
        c.beginPath();
        c.moveTo(0, -a);
        c.quadraticCurveTo(b, -b, a, 0);
        c.quadraticCurveTo(b, b, 0, a);
        c.quadraticCurveTo(-b, b, -a, 0);
        c.quadraticCurveTo(-b, -b, 0, -a);
        c.fill();
      }
      c.restore();
    }
  }

  function spawnWisp(x, y) {
    wisps.push({
      pts: [{ x: x, y: y }],
      x: x,
      y: y,
      vx: rr(-90, 60) * FX,
      vy: rr(-260, -160) * FX,
      life: 0,
      max: rr(0.45, 0.8),
      hue: rr(0, 360),
      w: rr(5, 9) * FX,
      ph: rr(0, 6),
    });
  }

  function updWisps(dt) {
    for (let i = wisps.length - 1; i >= 0; i--) {
      const w = wisps[i];
      w.life += dt;
      w.vx += Math.sin(w.life * 9 + w.ph) * 500 * FX * dt;
      w.x += w.vx * dt;
      w.y += w.vy * dt;
      w.pts.unshift({ x: w.x, y: w.y });
      if (w.pts.length > 12) w.pts.pop();
      if (w.life > w.max) wisps.splice(i, 1);
    }
  }

  function drawWisps() {
    c.save();
    c.lineCap = 'round';
    c.lineJoin = 'round';
    for (let i = 0; i < wisps.length; i++) {
      const w = wisps[i];
      const a = 1 - w.life / w.max;
      for (let j = 1; j < w.pts.length; j++) {
        const p0 = w.pts[j - 1];
        const p1 = w.pts[j];
        c.strokeStyle = 'hsla(' + ((w.hue + j * 28) % 360) + ',100%,68%,' + a * (1 - j / w.pts.length) + ')';
        c.lineWidth = w.w * (1 - (j / w.pts.length) * 0.6);
        c.beginPath();
        c.moveTo(p0.x, p0.y);
        c.lineTo(p1.x, p1.y);
        c.stroke();
      }
    }
    c.restore();
  }

  function makeRibbon() {
    const N = 24;
    const seg = (PW * PACK_SCALE) / (N - 1);
    const pts = [];
    const tx = Math.min(tear.x, PW);
    const ch = stripChain(tx);
    const r = packRect();
    for (let i = 0; i < N; i++) {
      const xs = PW - i * (PW / (N - 1));
      let px;
      let py;
      if (xs >= tx) {
        px = xs * PACK_SCALE;
        py = (TEAR_Y - 26) * PACK_SCALE;
      } else {
        const sp = chainAt(ch, tx - xs);
        px = (sp.x - Math.sin(sp.a) * 26) * PACK_SCALE;
        py = (sp.y - Math.cos(sp.a) * 26) * PACK_SCALE;
      }
      const X = r.l + px;
      const Y = r.t + py;
      pts.push({ x: X, y: Y, px: X, py: Y });
    }
    return {
      pts: pts,
      seg: seg,
      held: true,
      t: 0,
      off: { x: pts[0].x - input.x, y: pts[0].y - input.y },
      color: '#16402F',
    };
  }

  function updRibbon(dt) {
    if (!ribbon) return;
    const R = ribbon;
    const P = R.pts;
    R.t += dt;
    if (R.held && !input.down) R.held = false;
    const g = 3900 * dt * dt;
    const damp = R.held ? 0.975 : Math.exp(-2.2 * dt);
    for (let i = 0; i < P.length; i++) {
      const p = P[i];
      const vx = (p.x - p.px) * damp;
      const vy = (p.y - p.py) * damp;
      p.px = p.x;
      p.py = p.y;
      p.x += vx;
      p.y += vy + g;
    }
    if (R.held) {
      R.off.x *= Math.exp(-6 * dt);
      R.off.y *= Math.exp(-6 * dt);
      P[0].x = input.x + R.off.x + 4;
      P[0].y = input.y + R.off.y + 6;
    }
    for (let it = 0; it < 12; it++) {
      for (let i = 1; i < P.length; i++) {
        const a = P[i - 1];
        const b = P[i];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.sqrt(dx * dx + dy * dy) || 1;
        const df = (d - R.seg) / d;
        if (i === 1 && R.held) {
          b.x -= dx * df;
          b.y -= dy * df;
        } else {
          a.x += dx * df * 0.5;
          a.y += dy * df * 0.5;
          b.x -= dx * df * 0.5;
          b.y -= dy * df * 0.5;
        }
      }
      for (let i = 2; i < P.length; i++) {
        const a = P[i - 2];
        const b = P[i];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.sqrt(dx * dx + dy * dy) || 1;
        const L = R.seg * 1.82;
        if (d < L) {
          const df = ((d - L) / d) * 0.25;
          a.x += dx * df;
          a.y += dy * df;
          b.x -= dx * df;
          b.y -= dy * df;
        }
      }
      if (R.held) {
        P[0].x = input.x + R.off.x + 4;
        P[0].y = input.y + R.off.y + 6;
      }
    }
    let allOut = true;
    for (let i = 0; i < P.length; i++) {
      if (P[i].y <= H + 60) {
        allOut = false;
        break;
      }
    }
    if (!R.held && allOut) ribbon = null;
  }

  function drawRibbon() {
    if (!ribbon) return;
    const P = ribbon.pts;
    const t = ribbon.t;
    const halfW = 11 * PACK_SCALE;
    for (let i = 1; i < P.length; i++) {
      const a = P[i - 1];
      const b = P[i];
      const s0 = (i - 1) / (P.length - 1);
      const s1 = i / (P.length - 1);
      const tw0 = Math.cos(s0 * 2.6 + t * 7 + 0.4);
      const tw1 = Math.cos(s1 * 2.6 + t * 7 + 0.4);
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      const nx = -dy / d;
      const ny = dx / d;
      const w0 = halfW * tw0;
      const w1 = halfW * tw1;
      const front = tw0 + tw1 > 0;
      const shade = 0.62 + 0.38 * Math.abs((tw0 + tw1) / 2);
      c.fillStyle = front ? mixCol(ribbon.color, shade) : 'rgb(' + ((165 * shade + 50) | 0) + ',' + ((170 * shade + 50) | 0) + ',' + ((188 * shade + 50) | 0) + ')';
      c.beginPath();
      c.moveTo(a.x + nx * w0, a.y + ny * w0);
      c.lineTo(b.x + nx * w1, b.y + ny * w1);
      c.lineTo(b.x - nx * w1, b.y - ny * w1);
      c.lineTo(a.x - nx * w0, a.y - ny * w0);
      c.closePath();
      c.fill();
      c.strokeStyle = c.fillStyle;
      c.lineWidth = 0.8;
      c.stroke();
      c.strokeStyle = front ? 'rgba(0,0,40,0.3)' : 'rgba(70,70,95,0.32)';
      c.lineWidth = 1.3;
      const fs = [0.25, 0.75];
      for (let k = 0; k < 2; k++) {
        const f = fs[k];
        const x0 = lerp(a.x, b.x, f);
        const y0 = lerp(a.y, b.y, f);
        const w = lerp(w0, w1, f);
        c.beginPath();
        c.moveTo(x0 + nx * w, y0 + ny * w);
        c.lineTo(x0 - nx * w, y0 - ny * w);
        c.stroke();
      }
      const sg = Math.sign(w0 || 1);
      c.fillStyle = front ? mixCol(ribbon.color, shade * 0.92) : 'rgb(' + ((150 * shade + 50) | 0) + ',' + ((155 * shade + 50) | 0) + ',' + ((172 * shade + 50) | 0) + ')';
      const f2 = [0, 0.5];
      for (let k = 0; k < 2; k++) {
        const f = f2[k];
        const x0 = lerp(a.x, b.x, f);
        const y0 = lerp(a.y, b.y, f);
        const x1 = lerp(a.x, b.x, f + 0.5);
        const y1 = lerp(a.y, b.y, f + 0.5);
        const w = lerp(w0, w1, f + 0.25);
        c.beginPath();
        c.moveTo(x0 + nx * lerp(w0, w1, f), y0 + ny * lerp(w0, w1, f));
        c.lineTo((x0 + x1) / 2 + nx * (w + 4 * sg), (y0 + y1) / 2 + ny * (w + 4 * sg));
        c.lineTo(x1 + nx * lerp(w0, w1, f + 0.5), y1 + ny * lerp(w0, w1, f + 0.5));
        c.fill();
      }
    }
  }

  function rayPath(u, s0, s1, t, amp) {
    const th = lerp(-64, 64, u) * DEG;
    const pts = [];
    let x = rays.ox + (u - 0.5) * 230 * RS;
    let y = rays.oy + 10 * RS;
    let s = 0;
    const ds = 3 * RS;
    const A = 8 * amp * RS;
    const lam = 46 * RS;
    const om = t * 11;
    while (s <= s1) {
      const k = clamp(s / (380 * RS), 0, 1);
      const phi = th * (1 - 0.62 * (k * k * (3 - 2 * k)));
      const dx = Math.sin(phi);
      const dy = -Math.cos(phi);
      if (s >= s0) {
        const off = A * Math.min(1, s / (90 * RS)) * Math.sin((s / lam) * Math.PI * 2 - om);
        pts.push([x + -dy * off, y + dx * off]);
      }
      x += dx * ds;
      y += dy * ds;
      s += ds;
    }
    return pts;
  }

  function drawRays(tb) {
    if (tb < 0 || tb > 1.5) return;
    const grow = 1 - Math.pow(1 - clamp(tb / 0.26, 0, 1), 3);
    const retract = easeInOut(clamp((tb - 0.78) / 0.62, 0, 1));
    const amp = 0.55 + 0.45 * smooth(0, 0.3, tb);
    const sMax = 1150 * RS;
    const s1 = grow * sMax;
    const s0 = retract * sMax;
    if (s1 - s0 < 6) return;
    const K = 26;
    const B = [];
    for (let j = 0; j <= K; j++) B.push(rayPath(j / K, s0, s1, T, amp));
    c.save();
    // 彩色发光区域收在袋子下沿左右两侧之内，不向外扩散
    c.beginPath();
    c.moveTo(rays.clipL, 0);
    c.lineTo(rays.clipR, 0);
    c.lineTo(rays.clipR, H);
    c.lineTo(rays.clipL, H);
    c.closePath();
    c.clip();
    c.lineJoin = 'round';
    c.lineCap = 'round';
    for (let j = 0; j < K; j++) {
      const a = B[j];
      const b = B[j + 1];
      const n = Math.min(a.length, b.length);
      if (n < 2) continue;
      c.fillStyle = RAY_COLS[j % RAY_COLS.length];
      c.beginPath();
      c.moveTo(a[0][0], a[0][1]);
      for (let i = 1; i < n; i++) c.lineTo(a[i][0], a[i][1]);
      for (let i = n - 1; i >= 0; i--) c.lineTo(b[i][0], b[i][1]);
      c.closePath();
      c.fill();
      c.strokeStyle = 'rgba(255,255,255,0.22)';
      c.lineWidth = 4 * RS;
      c.beginPath();
      for (let i = 0; i < n; i++) {
        const X = a[i][0] * 0.62 + b[i][0] * 0.38;
        const Y = a[i][1] * 0.62 + b[i][1] * 0.38;
        if (i) c.lineTo(X, Y);
        else c.moveTo(X, Y);
      }
      c.stroke();
    }
    c.strokeStyle = 'rgba(255,255,255,0.55)';
    c.lineWidth = 1.8 * RS;
    for (let j = 1; j < K; j++) {
      const a = B[j];
      if (a.length < 2) continue;
      c.beginPath();
      c.moveTo(a[0][0], a[0][1]);
      for (let i = 1; i < a.length; i++) c.lineTo(a[i][0], a[i][1]);
      c.stroke();
    }

    // 柔化：内端 / 远端 / 最外侧
    c.globalCompositeOperation = 'destination-out';
    let g = c.createRadialGradient(rays.ox, rays.oy, Math.max(0, s0 - 30 * RS), rays.ox, rays.oy, s0 + 150 * RS);
    g.addColorStop(0, 'rgba(0,0,0,1)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
    g = c.createRadialGradient(rays.ox, rays.oy, 560 * RS, rays.ox, rays.oy, 980 * RS);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,0,0,1)');
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
    c.globalCompositeOperation = 'source-over';

    // 袋口白色光雾
    const ha = 0.9 * (1 - smooth(0.5, 1.1, tb));
    const gg = c.createRadialGradient(rays.ox, rays.oy + 20 * RS, 0, rays.ox, rays.oy + 20 * RS, 270 * RS);
    gg.addColorStop(0, 'rgba(255,255,255,' + ha + ')');
    gg.addColorStop(0.55, 'rgba(255,255,255,' + ha * 0.4 + ')');
    gg.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = gg;
    c.fillRect(0, 0, W, H);

    // 骑在彩虹上的小星芒
    if (tb < 1.1 && rand() < 0.9) {
      const u = rand();
      const sp = s0 + rand() * (s1 - s0);
      const pth = rayPath(u, sp, sp + 4, T, amp);
      if (pth.length) rays.spark.push({ x: pth[0][0], y: pth[0][1], life: 0, r: rr(5, 10) * RS * FX });
    }
    for (let i = rays.spark.length - 1; i >= 0; i--) {
      const p = rays.spark[i];
      p.life += 1 / 60;
      if (p.life > 0.5) {
        rays.spark.splice(i, 1);
        continue;
      }
      const a = Math.sin((p.life / 0.5) * Math.PI);
      const R = p.r * a;
      c.fillStyle = 'rgba(255,255,255,' + 0.95 * a + ')';
      c.beginPath();
      c.moveTo(p.x, p.y - R);
      c.quadraticCurveTo(p.x + R * 0.18, p.y - R * 0.18, p.x + R, p.y);
      c.quadraticCurveTo(p.x + R * 0.18, p.y + R * 0.18, p.x, p.y + R);
      c.quadraticCurveTo(p.x - R * 0.18, p.y + R * 0.18, p.x - R, p.y);
      c.quadraticCurveTo(p.x - R * 0.18, p.y - R * 0.18, p.x, p.y - R);
      c.fill();
    }
    c.restore();
  }

  /* ---------------- 撕开与爆发 ---------------- */

  function setTimeout0(fn, d) {
    timers.push({ t: T + d, fn: fn });
  }

  function emitHint(visible) {
    if (hintShown === visible) return;
    hintShown = visible;
    if (env.onHint) env.onHint(visible);
  }

  function beginTear(localX) {
    if (tear.done) return;
    tear.active = true;
    tearingOnDown = true;
    autoTearing = false;
    emitHint(false);
    if (localX > 0) tear.target = Math.max(tear.target, clamp(localX, 0, PW * 1.1));
  }

  function completeTear() {
    tear.done = true;
    tear.active = false;
    ribbon = makeRibbon();
    setTimeout0(function () {
      startBurst();
    }, 0.06);
  }

  function startBurst() {
    state = 'burst';
    burstT = T;
    rowSettled = false;
    settledFired = false;
    pack.fall = true;
    const mx = pack.x.v;
    const my = pack.y.v + Math.sin(T * 1.6) * 5 - (PH * PACK_SCALE) / 2 + TEAR_Y * PACK_SCALE;
    rays.ox = mx;
    rays.oy = my;
    rays.spark = [];
    rays.clipL = mx - (PW * PACK_SCALE) / 2;
    rays.clipR = mx + (PW * PACK_SCALE) / 2;
    for (let i = 0; i < 190; i++) spawnConfetti(mx + rr(-120, 120) * PACK_SCALE, my + rr(-10, 20) * PACK_SCALE, true);
    setTimeout0(function () {
      for (let i = 0; i < 70; i++) {
        spawnConfetti(mx + rr(-150, 150) * PACK_SCALE, my - 60, true);
        const q = confetti[confetti.length - 1];
        q.vx *= 1.6;
      }
    }, 0.14 * SLOW);
    setTimeout0(function () {
      for (let i = 0; i < 45; i++) spawnConfetti(mx + rr(-260, 260) * PACK_SCALE, my - 140, true);
    }, 0.34 * SLOW);

    pack.shake = 0;
    for (let i = 0; i < cards.length; i++) {
      const cd = cards[i];
      const s = cd.slot;
      cd.vis = true;
      cd.k = i;
      cd.startX = mx + rr(-5, 5);
      cd.startY = my + (262 + i * (cardCount > 5 ? 3 : 5)) * PACK_SCALE;
      cd.topX = W / 2 + (s.x - W / 2) * 0.55;
      cd.topY = cardCount === 1 ? Math.max(my - 40, H * 0.34) : my - 40 - i * 8;
      cd.topRz = s.rz * 1.6;
      cd.spin = rr(-1, 1);
      cd.flip = 0;
      cd.flipTarget = 0;
      cd.x.set(cd.startX);
      cd.y.set(cd.startY);
      cd.sc.set(0.9);
      cd.rz.set(0);
      cd.ry.set(cd.spin * 25);
      cd.rx.set(8);
    }
    emitHint(false);
  }

  function cardPose(cd, bt) {
    const k = cd.k;
    const s = cd.slot;
    const ue = clamp((bt - 0.025 * k) / 0.3, 0, 1);
    const ee = 1 - Math.pow(1 - ue, 3);
    const ex = lerp(cd.startX, cd.topX, ee);
    const ey = lerp(cd.startY, cd.topY, ee) - Math.sin(ue * Math.PI) * 40;
    const u = clamp((bt - 0.3) / 1.15, 0, 1);
    const e = 1 - Math.pow(1 - u, 2.3);
    const swing = Math.sin(e * Math.PI);
    const side = (s.x - W / 2) / (W / 2);
    const rx = lerp(cd.topX, s.x, e) + side * 64 * swing;
    const ry = lerp(cd.topY, s.y, e) - swing * (cardCount === 1 ? 34 : 24);
    const w = smooth(0.24, 0.52, bt);
    const x = lerp(ex, rx, w);
    const y = lerp(ey, ry, w);
    const sc = lerp(lerp(0.92, 1.06, ee), 1 + 0.05 * swing, w);
    const rz = lerp(cd.topRz * ee, s.rz, smooth(0.55, 1, u)) + side * 9 * swing;
    const rY = lerp(cd.spin * 32 * (1 - ee), s.ry + side * 16 * swing, w);
    const rX = lerp(8 * (1 - ee), 0, w);
    return { x: x, y: y, sc: sc, rz: rz, ry: rY, rx: rX, done: u >= 1 && bt > 1.46 };
  }

  /* ---------------- 每帧更新 ---------------- */

  function step(dt) {
    T += dt;

    for (let i = timers.length - 1; i >= 0; i--) {
      if (T >= timers[i].t) {
        const fn = timers[i].fn;
        timers.splice(i, 1);
        fn();
      }
    }

    if (autoTearing && !tear.done) {
      tear.target = Math.min(PW * 1.05, Math.max(tear.target, 1) + dt * PW * 0.95);
    }

    // 自动撕开：一段时间无操作，自己慢慢撕
    if (state === 'pack' && !tear.done && !autoTearing && autoTearAt > 0 && T > autoTearAt) {
      autoTearing = true;
      emitHint(false);
    }

    const packVisible = state === 'pack' || (state === 'burst' && pack.fy < H + 300);
    if (packVisible) {
      const t = T;
      let lx = 0;
      let ly = 0;
      if (state === 'pack') {
        lx = clamp((input.x - pack.x.v) / (400 * PACK_SCALE), -1, 1);
        ly = clamp((input.y - pack.y.v) / (400 * PACK_SCALE), -1, 1);
        if (input.x < 0) {
          lx = 0;
          ly = 0;
        }
      }
      pack.ry.t = -5 + Math.sin(t * 0.9) * 6 + lx * 10;
      pack.rx.t = Math.sin(t * 0.7 + 1) * 3 - ly * 7;
      pack.rz.t = Math.sin(t * 0.55) * 1.2 + (pack.shake || 0);
      pack.rx.step(dt);
      pack.ry.step(dt);
      pack.rz.step(dt);
      pack.x.step(dt);
      pack.y.step(dt);
      pack.sc.step(dt);

      if (tear.target > tear.x) {
        const d = tear.target - tear.x;
        tear.x += Math.min(d * (1 - Math.exp(-6.5 * dt)), Math.max(90, d * 2.2) * dt * 4.2);
      }
      if (!tear.done && tear.x > 8) {
        tear.wispAcc += dt * (18 + Math.max(0, tear.target - tear.x) * 0.6);
        while (tear.wispAcc > 1) {
          tear.wispAcc -= 1;
          const r = packRect();
          spawnWisp(r.l + rr(0, Math.min(tear.x, PW)) * PACK_SCALE, r.t + TEAR_Y * PACK_SCALE + rr(-4, 2) * PACK_SCALE);
        }
      }
      if (!tear.done && tear.x >= PW * 0.78) completeTear();
      if (!tear.done && tear.x > 2) pack.shake = Math.sin(T * 55) * 0.6 * (clamp(tear.target - tear.x, 0, 60) / 60);
      else pack.shake = 0;

      if (pack.fall) {
        const bt = Math.max(0, (T - burstT) / SLOW - 0.02);
        pack.fy = 1800 * bt + 3500 * bt * bt;
        pack.frot = bt * 14;
      }
    }

    // 卡牌
    if (state === 'burst') {
      const bt = (T - burstT) / SLOW;
      for (let i = 0; i < cards.length; i++) {
        const cd = cards[i];
        if (!cd.vis) continue;
        const P = cardPose(cd, bt);
        cd.x.set(P.x);
        cd.y.set(P.y);
        cd.sc.set(P.sc);
        cd.rz.set(P.rz);
        cd.ry.set(P.ry);
        cd.rx.set(P.rx);
      }
      if (bt > 1.5 && !rowSettled) {
        rowSettled = true;
        state = 'row';
        for (let i = 0; i < cards.length; i++) {
          const cd = cards[i];
          cd.x.t = cd.slot.x;
          cd.y.t = cd.slot.y;
          cd.sc.t = 1;
          cd.rz.t = cd.slot.rz;
          cd.ry.t = cd.slot.ry;
          cd.rx.t = 0;
        }
      }
    } else if (state === 'row') {
      for (let i = 0; i < cards.length; i++) {
        const cd = cards[i];
        cd.x.step(dt);
        cd.y.step(dt);
        cd.sc.step(dt);
        cd.rz.step(dt);
        cd.ry.step(dt);
        cd.rx.step(dt);
      }
      if (!settledFired) {
        settledFired = true;
        if (env.onSettled) env.onSettled();
      }
    }

    for (let i = 0; i < cards.length; i++) {
      const cd = cards[i];
      cd.flip += (cd.flipTarget - cd.flip) * Math.min(1, dt * 11);
    }

    const cdt = state === 'burst' ? dt / SLOW : dt;
    updConfetti(cdt);
    updWisps(dt);
    updRibbon(dt);
  }

  /* ---------------- 渲染 ---------------- */

  function drawPackShadow(cx, cy, sc, alpha) {
    if (alpha <= 0.01) return;
    c.save();
    c.translate(cx, cy);
    c.scale(1, 0.14);
    const r = 300 * PACK_SCALE;
    const g = c.createRadialGradient(0, 0, r * 0.2, 0, 0, r);
    g.addColorStop(0, 'rgba(0,0,0,' + 0.55 * alpha + ')');
    g.addColorStop(0.55, 'rgba(0,0,0,' + 0.26 * alpha + ')');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g;
    c.beginPath();
    c.arc(0, 0, r, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }

  function drawStripLocal() {
    if (tear.done) return;
    const tx = tear.x;
    if (tx <= 0.5) return;
    const sh = textures.strip;
    const stripH = STRIP_H;

    // 附着在包上的部分（撕口右侧）
    if (tx < PW) {
      c.drawImage(sh.canvas, tx * PQ, 0, (PW - tx) * PQ, STRIP_PH, tx, 0, PW - tx, stripH);
    }

    // 裂口外泄的彩虹光
    const gl = c.createLinearGradient(0, 0, tx, 0);
    for (let i = 0; i < RAINBOW.length; i++) gl.addColorStop(i / (RAINBOW.length - 1), RAINBOW[i]);
    c.save();
    const passes = [
      [0.28, 22],
      [0.5, 13],
      [0.92, 4],
    ];
    for (let pi = 0; pi < passes.length; pi++) {
      c.globalAlpha = passes[pi][0];
      c.fillStyle = gl;
      const d = passes[pi][1];
      c.beginPath();
      c.moveTo(0, TEAR_Y + 3);
      for (let i = 0; i < jag.length; i++) {
        if (jag[i][0] > tx) break;
        c.lineTo(jag[i][0], jag[i][1] - d);
      }
      c.lineTo(Math.min(tx, PW), TEAR_Y + 3);
      c.closePath();
      c.fill();
    }
    c.restore();

    // 剥离部分：沿卷曲脊线逐片旋转
    const ch = stripChain(tx);
    const sw = 3;
    for (let xs = 0; xs < tx; xs += sw) {
      const dl = tx - xs;
      const sp = chainAt(ch, dl);
      const a = sp.a;
      const X0 = Math.cos(a);
      const X1 = Math.sin(a);
      const Y0 = -Math.sin(a);
      const Y1 = Math.cos(a);
      const e = sp.x - xs * X0 - TEAR_Y * Y0;
      const f = sp.y - xs * X1 - TEAR_Y * Y1;
      c.save();
      c.transform(X0, X1, Y0, Y1, e, f);
      c.drawImage(sh.canvas, xs * PQ, 0, (sw + 0.8) * PQ, STRIP_PH, xs, 0, sw + 0.8, stripH);
      const shade = Math.sin(a) * 0.22;
      if (shade > 0.01) {
        c.fillStyle = 'rgba(0,0,20,' + shade + ')';
        c.fillRect(xs, 0, sw + 0.8, TEAR_Y + 4);
      }
      c.restore();
    }
  }

  function applyEnter() {
    let ex = 0;
    let ey = 0;
    let eRy = 0;
    let eRz = 0;
    let eSc = 1;
    if (pack.enter >= 0) {
      const k = clamp((T - pack.enter) / 0.34, 0, 1);
      const e = easeOutCubic(k);
      ex = lerp(230, 0, e);
      ey = lerp(90, 0, e);
      eRy = lerp(-420, 0, e);
      eRz = lerp(-14, 0, e);
      eSc = lerp(0.9, 1, e);
      if (k >= 1) pack.enter = -1;
    }
    return { ex: ex, ey: ey, eRy: eRy, eRz: eRz, eSc: eSc };
  }

  function drawPack() {
    const en = applyEnter();
    const bob = Math.sin(T * 1.6) * 5 * (PACK_SCALE * 0.74);
    const cx = pack.x.v + en.ex;
    const cy = pack.y.v + en.ey + bob + pack.fy;
    const ry = pack.ry.v + en.eRy;
    const rx = pack.rx.v;
    const rz = pack.rz.v + en.eRz + (pack.fall ? pack.frot : 0);
    const sc = pack.sc.v * en.eSc * PACK_SCALE;

    // 影子
    const so = pack.fall ? Math.max(0, 1 - pack.fy / 400) : 1;
    drawPackShadow(pack.x.v + en.ex, pack.y.v + (PH * PACK_SCALE) / 2 + 30 + en.ey, 1, so * (1 - bob / 26 / PACK_SCALE));

    // 贴图选择
    const showCut = tear.done || tear.x > 0.5;
    const tex = showCut ? textures.body : textures.full;

    c.save();
    c.translate(cx, cy);
    c.rotate(rz * DEG);
    let sx = sc * Math.abs(Math.cos(ry * DEG));
    let sy = sc * Math.abs(Math.cos(rx * DEG));
    if (sx < sc * 0.06) sx = sc * 0.06;
    if (sy < sc * 0.06) sy = sc * 0.06;
    c.scale(sx, sy);
    c.translate(-PW / 2, -PH / 2);
    c.drawImage(tex.canvas, 0, 0, PW, PH);
    drawStripLocal();
    c.restore();
  }

  function drawOneCard(cd) {
    if (!cd.vis) return;
    const ang = cd.flip * Math.PI;
    const fs = Math.abs(Math.cos(ang));
    if (fs < 0.04) return;
    const useBack = ang > Math.PI / 2 && cd.back;
    const img = useBack ? cd.back : cd.front;
    const x = cd.x.v;
    const y = cd.y.v;
    const sc = cd.sc.v;
    const idle =
      state === 'row'
        ? Math.sin(T * 1.3 + cd.slot.x * 0.01) * 2.5 * clamp((T - burstT) / SLOW - 1.5, 0, 1)
        : 0;
    const w = cd.w * sc;
    const h = cd.h * sc;

    // 投影
    c.save();
    c.translate(x, y + h * 0.42);
    c.scale(1, 0.22);
    const sg = c.createRadialGradient(0, 0, w * 0.1, 0, 0, w * 0.66);
    sg.addColorStop(0, 'rgba(0,0,0,0.42)');
    sg.addColorStop(0.6, 'rgba(0,0,0,0.18)');
    sg.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = sg;
    c.beginPath();
    c.arc(0, 0, w * 0.66, 0, Math.PI * 2);
    c.fill();
    c.restore();

    c.save();
    c.translate(x, y + idle);
    c.rotate((cd.rz.v * DEG));
    const xs = sc * fs * Math.abs(Math.cos((cd.ry.v * Math.PI) / 180));
    const ys = sc * Math.abs(Math.cos((cd.rx.v * Math.PI) / 180));
    c.scale(Math.max(0.02, xs), Math.max(0.02, ys));
    if (img) {
      rrPath(c, -cd.w / 2, -cd.h / 2, cd.w, cd.h, cd.rad);
      c.save();
      c.clip();
      c.drawImage(img, -cd.w / 2, -cd.h / 2, cd.w, cd.h);
      c.restore();
      rrPath(c, -cd.w / 2, -cd.h / 2, cd.w, cd.h, cd.rad);
      c.strokeStyle = 'rgba(255,255,255,0.16)';
      c.lineWidth = 1.2;
      c.stroke();
    } else {
      // 图未就绪时的占位卡背
      const pg = c.createLinearGradient(-cd.w / 2, -cd.h / 2, cd.w / 2, cd.h / 2);
      pg.addColorStop(0, '#1E513C');
      pg.addColorStop(1, '#0A2118');
      c.fillStyle = pg;
      rrPath(c, -cd.w / 2, -cd.h / 2, cd.w, cd.h, cd.rad);
      c.fill();
      c.strokeStyle = 'rgba(201,166,92,0.5)';
      c.lineWidth = 2;
      c.stroke();
      // 占位内容：纹章 + 卡名
      const label = cd.item && cd.item.name ? cd.item.name : '';
      c.save();
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillStyle = 'rgba(235,215,162,0.85)';
      c.font = 'bold ' + Math.round(cd.h * 0.3) + 'px "Songti SC", "STSong", "SimSun", serif';
      c.fillText('博', 0, -cd.h * 0.08);
      if (label) {
        c.fillStyle = 'rgba(235,215,162,0.72)';
        c.font = Math.round(cd.h * 0.075) + 'px "Songti SC", "STSong", "SimSun", serif';
        c.fillText(label, 0, cd.h * 0.22);
      }
      c.restore();
    }
    c.restore();
  }

  function render() {
    if (c.setTransform) c.setTransform(env.pxPerUnit, 0, 0, env.pxPerUnit, 0, 0);
    else {
      if (c.resetTransform) c.resetTransform();
      c.scale(env.pxPerUnit, env.pxPerUnit);
    }
    c.clearRect(0, 0, W, H);

    // 射线在卡包和卡牌后面
    if (burstT >= 0) drawRays((T - burstT) / SLOW);

    if (state === 'pack' || (state === 'burst' && pack.fy < H + 300)) drawPack();

    for (let i = 0; i < cards.length; i++) drawOneCard(cards[i]);

    drawWisps();
    drawRibbon();
    drawConfetti();
  }

  function frame() {
    if (!alive) return;
    const now = Date.now();
    let dt = (now - lastNow) / 1000;
    lastNow = now;
    if (!(dt > 0)) dt = 0.016;
    if (dt > 0.05) dt = 0.05;
    try {
      step(dt);
      render();
    } catch (e) {
      // 渲染异常不应让循环停死
      if (env.onError) env.onError(e);
    }
    if (alive) rafId = env.raf(frame);
  }

  /* ---------------- 对外接口 ---------------- */

  function start(items, count) {
    stop();
    rand = mulberry32((Math.random() * 1e9) | 0);
    cardCount = count || 1;
    T = 0;
    state = 'pack';
    alive = true;
    rowSettled = false;
    settledFired = false;
    burstT = -1;
    timers.length = 0;
    confetti = [];
    wisps = [];
    rays.spark = [];
    ribbon = null;
    tear.active = false;
    tear.target = 0;
    tear.x = 0;
    tear.done = false;
    tear.wispAcc = 0;
    autoTearing = false;
    autoTearAt = 4.8;
    input.x = -500;
    input.y = -500;
    input.down = false;
    hintShown = true;
    if (env.onHint) env.onHint(true);

    texRand = mulberry32((Math.random() * 1e9) | 0);
    buildTextures(cardCount === 10 ? '十连 · 10 张' : '单抽 · 1 张');
    layoutSlots();
    buildCards(items || []);

    pack.x.set(W / 2);
    pack.y.set(packY);
    pack.rx.set(0);
    pack.ry.set(0);
    pack.rz.set(0);
    pack.sc.set(1);
    pack.fy = 0;
    pack.fall = false;
    pack.frot = 0;
    pack.shake = 0;
    pack.enter = 0.05;

    lastNow = Date.now();
    rafId = env.raf(frame);
  }

  function stop() {
    alive = false;
    if (rafId && env.caf) env.caf(rafId);
    rafId = 0;
  }

  function toLocal(x, y) {
    return {
      x: (x - pack.x.v) / PACK_SCALE + PW / 2,
      y: (y - pack.y.v) / PACK_SCALE + PH / 2,
    };
  }

  function touchStart(x, y) {
    if (!alive) return;
    input.x = x;
    input.y = y;
    input.down = true;
    downX = x;
    downY = y;
    downT = Date.now();
    downMoved = false;
    tearingOnDown = false;
    if (state === 'pack' && !tear.done) {
      const l = toLocal(x, y);
      if (l.x > -40 && l.x < PW + 40 && l.y > -45 && l.y < TEAR_Y + 66) {
        beginTear(l.x);
      }
    }
  }

  function touchMove(x, y) {
    if (!alive) return;
    input.x = x;
    input.y = y;
    if (Math.abs(x - downX) > 6 || Math.abs(y - downY) > 6) downMoved = true;
    if (state === 'pack' && tear.active && !tear.done) {
      const l = toLocal(x, y);
      const t = clamp(l.x, 0, PW * 1.1);
      if (t > tear.target) {
        tear.target = t;
        emitHint(false);
      }
    }
  }

  function touchEnd(x, y) {
    if (!alive) return;
    if (x !== undefined) {
      input.x = x;
      input.y = y;
    }
    input.down = false;
    tear.active = false;

    if (state === 'pack' && !tear.done) {
      const quickTap = Date.now() - downT < 300 && !downMoved;
      if (quickTap && tearingOnDown) {
        // 顶部轻点：自己撕开
        autoTearing = true;
      }
      tearingOnDown = false;
      return;
    }
    if (state === 'row') {
      // 开出来的卡：轻点直接查看该卡知识页
      if (Date.now() - downT < 450 && !downMoved) {
        const hit = hitCard(input.x, input.y);
        if (hit) {
          if (typeof wx !== 'undefined' && wx.vibrateShort) wx.vibrateShort({ type: 'light' });
          if (env.onCardTap) env.onCardTap(hit.item, hit.k);
        }
      }
    }
  }

  function hitCard(x, y) {
    for (let i = cards.length - 1; i >= 0; i--) {
      const cd = cards[i];
      if (!cd.vis) continue;
      const hw = (cd.w * cd.sc.v) / 2 + 14;
      const hh = (cd.h * cd.sc.v) / 2 + 14;
      if (Math.abs(x - cd.x.v) <= hw && Math.abs(y - cd.y.v) <= hh) {
        return cd;
      }
    }
    return null;
  }

  return {
    start: start,
    stop: stop,
    touchStart: touchStart,
    touchMove: touchMove,
    touchEnd: touchEnd,
  };
}

module.exports = { createEngine: createEngine, PW: PW, PH: PH, PQ: PQ, TEAR_Y: TEAR_Y };
