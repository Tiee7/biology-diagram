const catalog = require('../../utils/catalog');
const store = require('../../utils/store');

Page({
  data: {
    hall: null,
    cards: [],
    ownedCount: 0,
    total: 0,
    pct: 0,
  },

  onLoad(options) {
    this.hallId = options.id || 'micro';
  },

  onShow() {
    this.render();
  },

  render() {
    const hall = catalog.getHall(this.hallId);
    if (!hall) {
      wx.showToast({ title: '展馆不存在', icon: 'none' });
      return;
    }
    const state = store.read();
    const cards = catalog.cardsOfHall(hall.id).map((c) => ({
      id: c.id,
      card: c,
      name: c.name,
      rarity: c.rarity,
      question: c.question,
      owned: !!state.owned[c.id],
    }));
    const ownedCount = cards.filter((c) => c.owned).length;
    wx.setNavigationBarTitle({ title: hall.name });
    this.setData({
      hall,
      cards,
      ownedCount,
      total: cards.length,
      pct: cards.length ? Math.round((ownedCount * 100) / cards.length) : 0,
    });
  },

  goCard(e) {
    wx.navigateTo({ url: '/pages/card/card?id=' + e.currentTarget.dataset.id });
  },
});
