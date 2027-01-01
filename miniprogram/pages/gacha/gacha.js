const catalog = require('../../utils/catalog');
const store = require('../../utils/store');

function decorate(results) {
  return results.map((r, i) => {
    const hall = catalog.getHall(r.card.hall);
    return {
      uid: r.card.id + '_' + i,
      card: r.card,
      name: r.card.name,
      rarity: r.rarity,
      hallName: hall ? hall.name : '',
      isNew: r.isNew,
      frag: r.frag,
      tagText: r.isNew
        ? '首次收录' + (r.bonus > 0 ? ' · 积分 +' + r.bonus : '')
        : '重复卡 · 星尘 +' + r.frag,
    };
  });
}

Page({
  data: {
    points: 0,
    freeDraw: store.FREE_DRAW,
    singleCost: store.SINGLE_COST,
    tenCost: store.TEN_COST,
    pitySrText: '',
    pitySsrText: '',
    stage: 'idle',
    runId: 0,
    packCount: 1,
    results: [],
    summary: { newCount: 0, dupCount: 0, fragGain: 0, bonus: 0 },
    showRates: false,
    rates: [],
    pool: [],
  },

  onShow() {
    this.refresh();
  },

  refresh() {
    const state = store.read();
    const srLeft = Math.max(1, store.PITY_SR - state.pity.sr);
    const ssrLeft = Math.max(1, store.PITY_SSR - state.pity.ssr);
    const rates = catalog.RARITY_ORDER.map((key) => ({
      key: key,
      name: catalog.RARITY[key].name,
      rate: catalog.RARITY[key].rate,
    }));
    const poolIds = ['eyepiece', 'gymnosperm', 'microscope'];
    const pool = poolIds.map((id) => {
      const c = catalog.getCard(id);
      return { id: id, art: c ? c.art : '' };
    });
    this.setData({
      points: state.points,
      pitySrText: '距 SR 保底 ' + srLeft + ' 抽',
      pitySsrText: '距 SSR 保底 ' + ssrLeft + ' 抽',
      rates: rates,
      pool: pool,
    });
  },

  noop() {},

  openRates() {
    this.setData({ showRates: true });
  },

  closeRates() {
    this.setData({ showRates: false });
  },

  handleSingle() {
    this.startDraw(1);
  },

  handleTen() {
    this.startDraw(10);
  },

  startDraw(count) {
    if (this.data.stage !== 'idle') {
      return;
    }
    const cost = count === 10 ? store.TEN_COST : store.SINGLE_COST;
    if (!store.FREE_DRAW && this.data.points < cost) {
      wx.showToast({ title: '积分不足，去签到或答卡片小测攒积分吧', icon: 'none' });
      return;
    }
    const res = store.drawMany(count);
    if (res.error) {
      wx.showToast({ title: '积分不足', icon: 'none' });
      return;
    }
    const results = decorate(res.results);
    let newCount = 0;
    let fragGain = 0;
    let bonus = 0;
    results.forEach((r) => {
      if (r.isNew) {
        newCount += 1;
        bonus += r.bonus;
      } else {
        fragGain += r.frag;
      }
    });

    this.setData({
      stage: 'opening',
      runId: this.data.runId + 1,
      packCount: count,
      results: results,
      summary: {
        newCount: newCount,
        dupCount: count - newCount,
        fragGain: fragGain,
        bonus: bonus,
      },
    });
    this.refresh();
    if (wx.vibrateShort) {
      wx.vibrateShort({ type: 'light' });
    }
  },

  // 拆卡动画结束、卡牌全部落位
  onSettled() {
    if (this.data.stage !== 'opening') {
      return;
    }
    this.setData({ stage: this.data.packCount === 10 ? 'ten' : 'single' });
    this.refresh();
    if (wx.vibrateShort) {
      wx.vibrateShort({ type: 'medium' });
    }
  },

  // 轻点已落位的卡牌：直接进入该卡知识页
  onCardTap(e) {
    const id = e && e.detail ? e.detail.id : '';
    if (!id) {
      return;
    }
    wx.navigateTo({ url: '/pages/card/card?id=' + id });
  },

  finishDraw() {
    this.setData({
      stage: 'idle',
      results: [],
      summary: { newCount: 0, dupCount: 0, fragGain: 0, bonus: 0 },
    });
    this.refresh();
  },

  againSingle() {
    if (this.data.stage !== 'single') {
      return;
    }
    this.setData({ stage: 'idle' });
    this.startDraw(1);
  },

  againTen() {
    if (this.data.stage !== 'ten') {
      return;
    }
    this.setData({ stage: 'idle' });
    this.startDraw(10);
  },
});
