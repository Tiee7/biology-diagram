const catalog = require('../../utils/catalog');
const store = require('../../utils/store');

const GUIDE_KEY = 'bio_guide_v1';

const GUIDE_STEPS = [
  { title: '抽卡 · 开启博物秘典', desc: '用探索积分拆开卡包，收集双面生物卡牌。' },
  { title: '博物志 · 收进你的博物馆', desc: '抽到的新卡自动收录，在博物志和私人展馆里查看进度。' },
  { title: '知识 · 永久免费', desc: '所有知识页免费开放。看完未收录卡、答对小测，还能赚回抽卡积分。' },
];

const POINT_RULES = [
  { key: '每日签到', value: '每天 +' + store.DAILY_POINTS + ' 积分，刚好可以抽 6 次' },
  { key: '查看未收录卡', value: '首次查看 +' + store.UNKNOWN_READ_POINTS + ' 积分，10 张 = 1 次单抽' },
  {
    key: '知识小测',
    value: '每张卡 3 题，每题首次答对 +' + store.QUIZ_POINTS + '，全对再 +' + store.QUIZ_ALL_BONUS + '，每卡共 ' + (store.QUIZ_POINTS * 3 + store.QUIZ_ALL_BONUS) + ' = 0.7 次单抽',
  },
  {
    key: '答错怎么办',
    value: '不扣积分，但会记录错误与正确答案并暂停本卡答题，次日过凌晨 4 点自动解锁，已答对的题目保留',
  },
  { key: '抽卡消耗', value: '单抽 ' + store.SINGLE_COST + ' 积分，十连 ' + store.TEN_COST + ' 积分' },
  { key: '新人礼', value: '初见 +' + store.NEWCOMER_POINTS + ' 积分' },
];

Page({
  data: {
    points: 0,
    ownedCount: 0,
    total: 0,
    halls: [],
    signedToday: false,
    dailyPoints: store.DAILY_POINTS,
    guides: GUIDE_STEPS,
    rules: POINT_RULES,
    showRules: false,
    guide: false,
  },

  onLoad() {
    let seen = '';
    try {
      seen = wx.getStorageSync(GUIDE_KEY) || '';
    } catch (e) {
      seen = '';
    }
    this._guideSeen = !!seen;
  },

  onShow() {
    this.render(store.read());
    if (!this._guideSeen) {
      this.setData({ guide: true });
    }
  },

  render(state) {
    const halls = catalog.HALLS.map((h, index) => {
      const cards = catalog.cardsOfHall(h.id);
      const owned = cards.filter((c) => !!state.owned[c.id]).length;
      return {
        id: h.id,
        index,
        name: h.name,
        tagline: h.tagline,
        desc: h.desc,
        open: h.open,
        total: cards.length,
        owned,
        pct: cards.length ? Math.round((owned * 100) / cards.length) : 0,
      };
    });
    this.setData({
      points: state.points,
      ownedCount: store.ownedCount(state),
      total: catalog.OPEN_CARDS.length,
      halls,
      signedToday: state.lastDaily === store.todayKey(),
    });
  },

  onSignIn() {
    const res = store.signIn();
    if (!res.signed) {
      wx.showToast({ title: '今天已经签到过了', icon: 'none' });
      return;
    }
    this.render(res.state);
    wx.showToast({ title: '签到成功 · 积分 +' + res.gained, icon: 'none' });
  },

  openRules() {
    this.setData({ showRules: true });
  },

  closeRules() {
    this.setData({ showRules: false });
  },

  noop() {},

  closeGuide() {
    this._guideSeen = true;
    this.setData({ guide: false });
    try {
      wx.setStorageSync(GUIDE_KEY, '1');
    } catch (e) {
      // 忽略缓存失败，下次启动再展示引导
    }
  },

  goHall(e) {
    const id = e.currentTarget.dataset.id;
    const hall = catalog.getHall(id);
    if (!hall || !hall.open) {
      wx.showToast({ title: '展馆筹备中，敬请期待', icon: 'none' });
      return;
    }
    wx.navigateTo({ url: '/pages/hall/hall?id=' + id });
  },

  goGacha() {
    wx.switchTab({ url: '/pages/gacha/gacha' });
  },

  goJournal() {
    wx.switchTab({ url: '/pages/journal/journal' });
  },
});
