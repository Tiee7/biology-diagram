const catalog = require('../../utils/catalog');
const store = require('../../utils/store');

function titleFor(count) {
  if (count >= catalog.OPEN_CARDS.length) {
    return '荣誉馆员';
  }
  if (count >= 10) {
    return '博物学家';
  }
  if (count >= 4) {
    return '自然观察者';
  }
  return '见习探索者';
}

Page({
  data: {
    points: 0,
    fragments: 0,
    ownedCount: 0,
    total: 0,
    draws: 0,
    title: '见习探索者',
    halls: [],
    showRates: false,
    rates: [],
    cloudLoggedIn: false,
    cloudStatus: 'signed_out',
    cloudText: '未登录 · 进度仅保存在本机',
    cloudBusy: false,
    loggingIn: false,
  },

  onLoad() {
    this._unsub = store.onSyncChange(() => {
      this.render();
      this.renderCloud();
    });
  },

  onUnload() {
    if (this._unsub) {
      this._unsub();
      this._unsub = null;
    }
  },

  onShow() {
    this.render();
    this.renderCloud();
  },

  renderCloud() {
    const s = store.getSyncState();
    let text = '未登录 · 进度仅保存在本机';
    if (s.loggedIn) {
      if (s.status === 'synced') text = '云端已同步';
      else if (s.status === 'syncing') text = '正在同步…';
      else if (s.status === 'pending') text = '有改动待同步…';
      else if (s.status === 'error') text = '同步失败' + (s.error ? '：' + s.error : '');
      else text = '';
    }
    this.setData({
      cloudLoggedIn: s.loggedIn,
      cloudStatus: s.loggedIn ? s.status : 'signed_out',
      cloudText: text,
    });
  },

  onLogin() {
    if (this.data.loggingIn) {
      return;
    }
    this.setData({ loggingIn: true });
    store.loginWithWechat().then((res) => {
      this.setData({ loggingIn: false });
      if (!res.ok) {
        wx.showToast({ title: res.error || '登录失败', icon: 'none' });
        return;
      }
      this.render();
      this.renderCloud();
      wx.showToast({ title: '已登录，进度保存到云端', icon: 'none' });
    });
  },

  onSync() {
    if (this.data.cloudBusy) {
      return;
    }
    this.setData({ cloudBusy: true });
    const done = () => {
      this.setData({ cloudBusy: false });
      this.render();
      this.renderCloud();
    };
    store.syncNow().then(done, done);
  },

  render() {
    const state = store.read();
    const halls = catalog.HALLS.map((h) => {
      const cards = catalog.cardsOfHall(h.id);
      const owned = cards.filter((c) => state.owned[c.id]).length;
      return {
        id: h.id,
        name: h.name,
        badge: h.name.charAt(0),
        tagline: h.tagline,
        open: h.open,
        owned,
        total: cards.length,
        pct: cards.length ? Math.round((owned * 100) / cards.length) : 0,
        lit: owned > 0,
        full: h.open && cards.length > 0 && owned === cards.length,
      };
    });
    const ownedCount = store.ownedCount(state);
    const rates = catalog.RARITY_ORDER.map((key) => ({
      key,
      name: catalog.RARITY[key].name,
      rate: catalog.RARITY[key].rate,
    }));
    this.setData({
      points: state.points,
      fragments: state.fragments,
      ownedCount,
      total: catalog.OPEN_CARDS.length,
      draws: state.totalDraws,
      title: titleFor(ownedCount),
      halls,
      rates,
    });
  },

  goHall(e) {
    const open = e.currentTarget.dataset.open;
    if (open === false || open === 'false') {
      wx.showToast({ title: '展柜正在布置中', icon: 'none' });
      return;
    }
    wx.navigateTo({ url: '/pages/hall/hall?id=' + e.currentTarget.dataset.id });
  },

  openRates() {
    this.setData({ showRates: true });
  },

  closeRates() {
    this.setData({ showRates: false });
  },

  noop() {},

  handleReset() {
    wx.showModal({
      title: '重置进度',
      content: this.data.cloudLoggedIn
        ? '将清空积分、已收录卡牌与星尘碎片，云端记录也会一并清空，此操作不可恢复。'
        : '将清空积分、已收录卡牌与星尘碎片，此操作不可恢复。',
      confirmText: '重置',
      confirmColor: '#B4472F',
      success: (res) => {
        if (res.confirm) {
          store.reset();
          this.render();
          wx.showToast({ title: '已重置', icon: 'none' });
        }
      },
    });
  },
});
