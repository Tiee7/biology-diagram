const engineModule = require('./engine');
const assetLoader = require('../../utils/asset-loader');

const PW = engineModule.PW;
const PH = engineModule.PH;
const PQ = engineModule.PQ;
const TEAR_Y = engineModule.TEAR_Y;

// 兜底：即使引擎异常，提示条也不会一直挂着
const HINT_FALLBACK_MS = 5200;

Component({
  properties: {
    cards: { type: Array, value: [] },
    count: { type: Number, value: 1 },
    runId: { type: Number, value: 0 },
  },

  data: {
    hint: true,
  },

  observers: {
    // 注意：observers 可能早于 attached 触发，所以 attached 里绝不能清空 _pending
    'runId, cards, count': function (runId, cards, count) {
      if (!runId || !cards || !cards.length) {
        return;
      }
      this._pending = { runId: runId, items: cards, count: count };
      this.tryStart();
    },
  },

  lifetimes: {
    attached() {
      if (this._engine === undefined) {
        this._engine = null;
      }
      if (this._canvas === undefined) {
        this._canvas = null;
      }
      if (!this._startedRun) {
        this._startedRun = 0;
      }
      if (!this._unit) {
        this._unit = 0.5;
      }
      this._tries = 0;
      this._detached = false;
      this._errLogged = false;
      if (this._hintTimer) {
        clearTimeout(this._hintTimer);
      }
      this._hintTimer = setTimeout(() => {
        this._hintTimer = null;
        if (!this._detached && this.data.hint) {
          this.setData({ hint: false });
        }
      }, HINT_FALLBACK_MS);
    },

    ready() {
      this.initCanvas();
    },

    detached() {
      this._detached = true;
      if (this._hintTimer) {
        clearTimeout(this._hintTimer);
        this._hintTimer = null;
      }
      if (this._engine) {
        this._engine.stop();
      }
      this._engine = null;
      this._canvas = null;
    },
  },

  methods: {
    initCanvas() {
      if (this._detached || this._canvas) {
        return;
      }
      const query = this.createSelectorQuery();
      query
        .select('#stage')
        .fields({ node: true, size: true })
        .exec((res) => {
          if (this._detached) {
            return;
          }
          const node = res && res[0] ? res[0].node : null;
          if (!node) {
            // 节点尚未就绪：短暂重试
            if (this._tries < 20) {
              this._tries += 1;
              setTimeout(() => this.initCanvas(), 80);
            } else if (!this._errLogged) {
              this._errLogged = true;
              console.error('[holo-pack] canvas 节点获取失败');
            }
            return;
          }
          this.setupCanvas(node, res[0].width, res[0].height);
        });
    },

    setupCanvas(canvas, width, height) {
      try {
        const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
        const cssW = width || info.windowWidth;
        const cssH = height || info.windowHeight;
        const dpr = Math.min(2, info.pixelRatio || 2);
        // 控制画布像素宽度，避免高分屏上逐帧绘制过重
        const pxW = Math.min(1080, Math.round(cssW * dpr));

        canvas.width = pxW;
        canvas.height = Math.round((pxW * cssH) / cssW);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          this.onEngineError(new Error('canvas 2d context unavailable'));
          return;
        }

        const W = 750;
        const H = (750 * cssH) / cssW;

        const makeOffscreen = (w, h) => {
          if (typeof wx !== 'undefined' && wx.createOffscreenCanvas) {
            try {
              const oc = wx.createOffscreenCanvas({ type: '2d', width: w, height: h });
              const octx = oc && oc.getContext ? oc.getContext('2d') : null;
              if (octx) {
                return { canvas: oc, ctx: octx };
              }
            } catch (e) {
              // 某些运行环境不支持离屏 2D，走后备方案
            }
          }
          if (typeof document !== 'undefined' && document.createElement) {
            const dc = document.createElement('canvas');
            dc.width = w;
            dc.height = h;
            return { canvas: dc, ctx: dc.getContext('2d') };
          }
          return { canvas: null, ctx: null };
        };

        const createImage = () => {
          if (canvas.createImage) {
            return canvas.createImage();
          }
          if (typeof wx !== 'undefined' && wx.createImage) {
            return wx.createImage();
          }
          if (typeof Image !== 'undefined') {
            return new Image();
          }
          return null;
        };

        const raf = (cb) => {
          if (canvas.requestAnimationFrame) {
            return canvas.requestAnimationFrame(cb);
          }
          if (typeof requestAnimationFrame === 'function') {
            return requestAnimationFrame(cb);
          }
          return setTimeout(() => cb(Date.now()), 16);
        };

        const caf = (id) => {
          if (!id) {
            return;
          }
          if (canvas.cancelAnimationFrame) {
            canvas.cancelAnimationFrame(id);
          } else if (typeof cancelAnimationFrame === 'function') {
            cancelAnimationFrame(id);
          } else {
            clearTimeout(id);
          }
        };

        const env = {
          W: W,
          H: H,
          ctx: ctx,
          pxPerUnit: canvas.width / W,
          textures: {
            full: makeOffscreen(PW * PQ, PH * PQ),
            body: makeOffscreen(PW * PQ, PH * PQ),
            strip: makeOffscreen(PW * PQ, (TEAR_Y + 10) * PQ),
          },
          createImage: createImage,
          // 高清卡面在云托管对象存储：按 cloud:// 文件 ID 下载并缓存成本地文件后再交给 Canvas
          resolveImage: (src, cb) => {
            try {
              assetLoader.resolve(src, cb);
            } catch (e) {
              cb('');
            }
          },
          raf: raf,
          caf: caf,
          onHint: (visible) => {
            if (!this._detached && this.data.hint !== visible) {
              this.setData({ hint: visible });
            }
          },
          onSettled: () => {
            if (!this._detached) {
              this.triggerEvent('settled');
            }
          },
          onCardTap: (item, index) => {
            if (this._detached) {
              return;
            }
            const card = item && item.card ? item.card : item;
            this.triggerEvent('cardtap', {
              index: index,
              id: card ? card.id : '',
              name: card ? card.name : '',
              uid: item ? item.uid : '',
            });
          },
          onError: (err) => {
            this.onEngineError(err);
          },
        };

        this._canvas = canvas;
        this._unit = cssW / W;
        this._engine = engineModule.createEngine(env);
        this.tryStart();
      } catch (err) {
        this.onEngineError(err);
      }
    },

    onEngineError(err) {
      if (!this._errLogged) {
        this._errLogged = true;
        console.error('[holo-pack] engine error', err);
      }
      // 引擎挂了也要把提示条收起来，避免一直挡在屏幕上
      if (!this._detached && this.data.hint) {
        this.setData({ hint: false });
      }
    },

    tryStart() {
      if (!this._engine || !this._pending) {
        return;
      }
      const p = this._pending;
      if (p.runId === this._startedRun) {
        return;
      }
      this._startedRun = p.runId;
      this._pending = null;
      try {
        this._engine.start(p.items, p.count);
      } catch (err) {
        this.onEngineError(err);
      }
    },

    point(e) {
      const t = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]);
      if (!t) {
        return null;
      }
      const x = t.x !== undefined ? t.x : t.clientX;
      const y = t.y !== undefined ? t.y : t.clientY;
      return { x: x / this._unit, y: y / this._unit };
    },

    onTouchStart(e) {
      if (!this._engine) {
        return;
      }
      const p = this.point(e);
      if (p) {
        this._engine.touchStart(p.x, p.y);
      }
    },

    onTouchMove(e) {
      if (!this._engine) {
        return;
      }
      const p = this.point(e);
      if (p) {
        this._engine.touchMove(p.x, p.y);
      }
    },

    onTouchEnd(e) {
      if (!this._engine) {
        return;
      }
      const p = this.point(e);
      if (p) {
        this._engine.touchEnd(p.x, p.y);
      } else {
        this._engine.touchEnd();
      }
    },
  },
});
