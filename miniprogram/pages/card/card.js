const catalog = require('../../utils/catalog');
const store = require('../../utils/store');
const quizMap = require('../../utils/quiz');

const NEUTRAL_TILT = 'rotateX(0deg) rotateY(0deg)';

const QUIZ_FOOT_FREE = '每题只有首次答对才计分；答错会记录错误与正确答案，次日 04:00 后可继续。';
const QUIZ_FOOT_LOCKED = '本卡今日已暂停答题，过凌晨 4 点自动解锁，已答对的题目会保留。';

// 依小测状态渲染题目：
// - done：已答对，公布正确答案与解析
// - mistake：当天答错的那题，同时标出错误选项与正确答案
// - paused：因答错被锁、尚未作答的题，不揭示答案
function buildQuiz(card, view) {
  const list = quizMap[card.id] || [];
  const done = view.done;
  const m = view.mistake;
  return list.map((q, qi) => {
    const solved = !!done[qi];
    const isMistake = !!(view.locked && m && m.q === qi);
    const paused = !!(view.locked && !solved && !isMistake);
    return {
      q: q.q,
      tip: q.tip,
      done: solved,
      wrong: false,
      mistake: isMistake,
      paused: paused,
      locked: view.locked,
      showTip: solved || isMistake,
      options: q.options.map((text, oi) => {
        let cls = '';
        let mark = '';
        if (solved && oi === q.answer) {
          cls = 'quiz-option--right';
          mark = '✓';
        } else if (isMistake && oi === m.choice) {
          cls = 'quiz-option--wrong';
          mark = '✗';
        } else if (isMistake && oi === m.answer) {
          cls = 'quiz-option--right';
          mark = '✓';
        }
        return { text: text, cls: cls, mark: mark };
      }),
    };
  });
}

Page({
  data: {
    card: null,
    hallName: '',
    owned: false,
    countText: '',
    rewardText: '',
    notFound: false,
    canFlip: false,
    flipped: false,
    // 知识小测
    quiz: [],
    quizSolved: 0,
    quizPoints: store.QUIZ_POINTS,
    quizBonus: store.QUIZ_ALL_BONUS,
    quizLocked: false,
    quizFoot: QUIZ_FOOT_FREE,
    // 卡面：跟随手指倾斜 + 虹光
    tiltTransform: NEUTRAL_TILT,
    tiltOn: false,
    sheenPos: '50% 50%',
    sheenOp: 0,
    holoOp: 0,
  },

  onLoad(options) {
    this.cardId = options.id || '';
  },

  onShow() {
    const card = catalog.getCard(this.cardId);
    if (!card) {
      this.setData({ notFound: true });
      return;
    }
    // 未收录卡首次查看 +10；已收录卡不再给阅读积分
    const info = store.markRead(card.id);
    const state = info.state;
    const hall = catalog.getHall(card.hall);
    const own = state.owned[card.id];
    const view = store.getQuizView(card.id);
    const quiz = buildQuiz(card, view);
    wx.setNavigationBarTitle({ title: card.name });
    this.setData({
      card,
      hallName: hall ? hall.name : '',
      owned: !!own,
      countText: own ? '已收录 ' + own.count + ' 张' : '尚未收录卡面',
      rewardText: info.rewarded ? '首次查看未收录卡 · 积分 +' + info.gained : '',
      notFound: false,
      canFlip: !!(card.art && card.backArt),
      flipped: false,
      quiz: quiz,
      quizSolved: quiz.filter((q) => q.done).length,
      quizLocked: view.locked,
      quizFoot: view.locked ? QUIZ_FOOT_LOCKED : QUIZ_FOOT_FREE,
      tiltTransform: NEUTRAL_TILT,
      tiltOn: false,
      sheenPos: '50% 50%',
      sheenOp: 0,
      holoOp: 0,
    });
    if (info.rewarded) {
      wx.showToast({ title: '首次查看未收录卡 · 积分 +' + info.gained, icon: 'none' });
    }
  },

  onHide() {
    this.resetTilt();
  },

  onUnload() {
    this.tx = null;
  },

  // 统一按 store 的小测状态重绘（含跨 04:00 自动解锁）
  renderQuiz(card) {
    const view = store.getQuizView(card.id);
    const quiz = buildQuiz(card, view);
    this.setData({
      quiz: quiz,
      quizSolved: quiz.filter((q) => q.done).length,
      quizLocked: view.locked,
      quizFoot: view.locked ? QUIZ_FOOT_LOCKED : QUIZ_FOOT_FREE,
    });
    return view;
  },

  chooseOption(e) {
    const qi = Number(e.currentTarget.dataset.q);
    const oi = Number(e.currentTarget.dataset.o);
    const card = this.data.card;
    const item = this.data.quiz[qi];
    // 锁卡期间任何选项都不可点：不能当场改对，也不能继续答后面的题
    if (!card || !item || item.done || item.locked || this.data.quizLocked) {
      return;
    }
    const res = store.submitQuiz(card.id, qi, oi);
    if (res.error === 'LOCKED' || (!res.correct && res.locked)) {
      this.renderQuiz(card);
      wx.showToast({ title: '答错已记录 · 次日 04:00 后可继续', icon: 'none' });
      if (wx.vibrateShort) {
        wx.vibrateShort({ type: 'light' });
      }
      return;
    }
    if (!res.correct) {
      return;
    }
    this.renderQuiz(card);
    if (res.gained > 0) {
      const title =
        res.bonusGained > 0
          ? '答对 +' + store.QUIZ_POINTS + ' · 全部答对 +' + store.QUIZ_ALL_BONUS
          : '答对 · 积分 +' + res.gained;
      wx.showToast({ title: title, icon: 'none' });
    }
  },

  flipCard() {
    if (!this.data.canFlip) {
      return;
    }
    if (this.moved) {
      this.moved = false;
      return;
    }
    this.resetTilt();
    this.setData({ flipped: !this.data.flipped });
  },

  resetTilt() {
    if (this.tx == null && !this.data.tiltOn) {
      return;
    }
    this.tx = null;
    this.lastTransform = '';
    this.lastPos = '';
    this.setData({
      tiltOn: false,
      tiltTransform: NEUTRAL_TILT,
      sheenPos: '50% 50%',
      sheenOp: 0,
      holoOp: 0,
    });
  },

  onFaceTouchStart(e) {
    const t = e.touches[0];
    this.tx = t.clientX;
    this.ty = t.clientY;
    this.moved = false;
    this.lastTransform = '';
    this.lastPos = '';
    if (!this.data.tiltOn) {
      this.setData({ tiltOn: true });
    }
  },

  onFaceTouchMove(e) {
    if (this.tx == null) {
      return;
    }
    const dx = e.touches[0].clientX - this.tx;
    const dy = e.touches[0].clientY - this.ty;
    const dist = Math.min(1, Math.sqrt(dx * dx + dy * dy) / 90);
    if (dist > 0.12) {
      this.moved = true;
    }
    const ry = Math.max(-15, Math.min(15, dx / 8));
    const rx = Math.max(-12, Math.min(12, -dy / 8));
    const gx = Math.max(4, Math.min(96, 50 + dx * 0.45));
    const gy = Math.max(4, Math.min(96, 50 + dy * 0.45));
    const transform = 'rotateX(' + rx.toFixed(1) + 'deg) rotateY(' + ry.toFixed(1) + 'deg)';
    const pos = gx.toFixed(0) + '% ' + gy.toFixed(0) + '%';
    if (transform === this.lastTransform && pos === this.lastPos) {
      return;
    }
    this.lastTransform = transform;
    this.lastPos = pos;
    this.setData({
      tiltTransform: transform,
      sheenPos: pos,
      sheenOp: Math.round(dist * 55) / 100,
      holoOp: Math.round(dist * 40) / 100,
    });
  },

  onFaceTouchEnd() {
    this.tx = null;
    this.lastTransform = '';
    this.lastPos = '';
    if (this.data.tiltOn || this.data.sheenOp > 0) {
      this.setData({
        tiltOn: false,
        tiltTransform: NEUTRAL_TILT,
        sheenPos: '50% 50%',
        sheenOp: 0,
        holoOp: 0,
      });
    }
  },

  goDraw() {
    wx.switchTab({ url: '/pages/gacha/gacha' });
  },
});
