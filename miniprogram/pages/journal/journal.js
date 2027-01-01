const catalog = require('../../utils/catalog');
const store = require('../../utils/store');

Page({
  data: {
    ownedCount: 0,
    total: 0,
    pct: 0,
    fragments: 0,
    draws: 0,
    sections: [],
    showRedeem: false,
    redeemList: [],
  },

  onShow() {
    this.render();
  },

  render() {
    const state = store.read();
    const sections = catalog.HALLS.filter((h) => h.open).map((h) => {
      const cards = catalog.cardsOfHall(h.id).map((c) => ({
        id: c.id,
        card: c,
        owned: !!state.owned[c.id],
      }));
      const owned = cards.filter((c) => c.owned).length;
      return {
        id: h.id,
        name: h.name,
        owned,
        total: cards.length,
        cards,
      };
    });
    const ownedCount = store.ownedCount(state);
    const total = catalog.OPEN_CARDS.length;
    this.setData({
      ownedCount,
      total,
      pct: total ? Math.round((ownedCount * 100) / total) : 0,
      fragments: state.fragments,
      draws: state.totalDraws,
      sections,
    });
  },

  goCard(e) {
    wx.navigateTo({ url: '/pages/card/card?id=' + e.currentTarget.dataset.id });
  },

  openRedeem() {
    const state = store.read();
    const redeemList = catalog.OPEN_CARDS
      .filter((c) => !state.owned[c.id])
      .map((c) => {
        const cost = catalog.RARITY[c.rarity].redeem;
        return {
          id: c.id,
          name: c.name,
          rarity: c.rarity,
          cost,
          can: state.fragments >= cost,
        };
      });
    this.setData({ showRedeem: true, redeemList });
  },

  closeRedeem() {
    this.setData({ showRedeem: false });
  },

  noop() {},

  doRedeem(e) {
    const id = e.currentTarget.dataset.id;
    const res = store.redeem(id);
    if (res.error === 'OWNED') {
      wx.showToast({ title: '已经收录过了', icon: 'none' });
      return;
    }
    if (res.error === 'FRAGMENTS') {
      wx.showToast({ title: '星尘不足', icon: 'none' });
      return;
    }
    if (res.error) {
      wx.showToast({ title: '兑换失败', icon: 'none' });
      return;
    }
    wx.showToast({ title: '已收录进博物志', icon: 'none' });
    this.render();
    this.openRedeem();
  },
});
