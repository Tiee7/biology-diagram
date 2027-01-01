// 进度存储：本地缓存 + 云服务同步
// 页面仍以同步方式读写本机缓存（read / save），云端同步在后台按需推送、拉取。
// 数据表 public.bios_progress 以 owner_id = auth.uid() 做行级隔离，客户端不发送 owner_id。
const catalog = require('./catalog');
const quizMap = require('./quiz');
const { cloud } = require('./cloud');

const KEY = 'bio_museum_state_v1';
const META_KEY = 'bio_museum_cloud_v1';
const TABLE = 'bios_progress';

// 积分经济（正式规则，见 docs/points.md）
// 测试期免积分开关已关闭
const FREE_DRAW = false;
// 单抽 100；十连 900（9 折，等于 10 抽）
const SINGLE_COST = 100;
const TEN_COST = 900;
// 每日签到 +600 = 刚好 6 次单抽
const DAILY_POINTS = 600;
// 首次查看「未收录卡」知识页 +10；10 张未收录卡 = 100 = 1 次单抽
const UNKNOWN_READ_POINTS = 10;
// 卡片小测：每卡 3 题，每题首次答对 +20；三题首次全对再 +10 → 每卡 70 = 0.7 次单抽
const QUIZ_POINTS = 20;
const QUIZ_ALL_BONUS = 10;
// 答错后当天锁住整张卡的小测，过凌晨 4 点才算「第二天」并解锁
const QUIZ_DAY_START_HOUR = 4;
// 抽到新卡不再额外送积分，保证各项比例不被稀释
const NEW_CARD_POINTS = 0;
// 新人礼 300 = 3 次单抽
const NEWCOMER_POINTS = 300;
const PITY_SR = 60;
const PITY_SSR = 100;

function freshState() {
  return {
    version: 2,
    points: NEWCOMER_POINTS,
    fragments: 0,
    owned: {},
    reads: {},
    // 小测进度：{ [cardId]: { done: [bool, bool, bool], bonus: bool,
    //   mistake?: { day, q, choice, answer } } } —— mistake 存在即当天锁卡
    quiz: {},
    pity: { sr: 0, ssr: 0 },
    totalDraws: 0,
    lastDaily: '',
    updatedAt: 0,
  };
}

/* ── 本机缓存 ── */

function read() {
  try {
    const raw = wx.getStorageSync(KEY);
    if (raw && typeof raw === 'object') {
      const state = freshState();
      state.points = typeof raw.points === 'number' ? raw.points : state.points;
      state.fragments = typeof raw.fragments === 'number' ? raw.fragments : 0;
      state.owned = raw.owned && typeof raw.owned === 'object' ? raw.owned : {};
      state.reads = raw.reads && typeof raw.reads === 'object' ? raw.reads : {};
      state.quiz = raw.quiz && typeof raw.quiz === 'object' ? raw.quiz : {};
      state.pity = {
        sr: raw.pity && typeof raw.pity.sr === 'number' ? raw.pity.sr : 0,
        ssr: raw.pity && typeof raw.pity.ssr === 'number' ? raw.pity.ssr : 0,
      };
      state.totalDraws = typeof raw.totalDraws === 'number' ? raw.totalDraws : 0;
      state.lastDaily = typeof raw.lastDaily === 'string' ? raw.lastDaily : '';
      if (raw.version !== 2) {
        // 旧积分规则升级：清掉旧版签到日期，按新规则重新签到一次
        state.lastDaily = '';
      }
      state.updatedAt = typeof raw.updatedAt === 'number' ? raw.updatedAt : 0;
      return state;
    }
  } catch (e) {
    // 读取失败时回退到全新进度，交由页面提示
  }
  return freshState();
}

function writeLocal(state) {
  try {
    wx.setStorageSync(KEY, state);
    return true;
  } catch (e) {
    return false;
  }
}

function readMeta() {
  try {
    const raw = wx.getStorageSync(META_KEY);
    if (raw && typeof raw === 'object') {
      return {
        ownerId: typeof raw.ownerId === 'string' ? raw.ownerId : '',
        remoteId: raw.remoteId || null,
        pending: !!raw.pending,
        hasLocal: !!raw.hasLocal,
      };
    }
  } catch (e) {
    // 忽略，按首次使用处理
  }
  return { ownerId: '', remoteId: null, pending: false, hasLocal: false };
}

function writeMeta(meta) {
  try {
    wx.setStorageSync(META_KEY, meta);
  } catch (e) {
    // 元信息写入失败不影响业务读写
  }
}

/* ── 同步状态 ── */

let session = null;
let remoteId = null;
let pendingPush = false;
let pushing = false;
let status = 'signed_out'; // signed_out | pending | syncing | synced | error
let lastError = '';
let pushTimer = null;
const listeners = [];

function ownerOf(sess) {
  return sess && sess.user && sess.user.id ? sess.user.id : '';
}

function getSyncState() {
  return {
    status: status,
    error: lastError,
    pending: pendingPush,
    loggedIn: !!session,
  };
}

function setStatus(next, err) {
  status = next;
  lastError = err || '';
  const snapshot = getSyncState();
  listeners.forEach((fn) => {
    try {
      fn(snapshot);
    } catch (e) {
      // 单个订阅者异常不影响其它订阅者
    }
  });
}

function onSyncChange(fn) {
  if (typeof fn !== 'function') {
    return function () {};
  }
  listeners.push(fn);
  return function () {
    const i = listeners.indexOf(fn);
    if (i >= 0) {
      listeners.splice(i, 1);
    }
  };
}

/* ── 行数据映射 ── */

function toRow(state) {
  return {
    points: state.points,
    fragments: state.fragments,
    owned: state.owned,
    reads: state.reads,
    quiz: state.quiz || {},
    pity_sr: state.pity.sr,
    pity_ssr: state.pity.ssr,
    total_draws: state.totalDraws,
    last_daily: state.lastDaily,
    updated_at: new Date(state.updatedAt || Date.now()).toISOString(),
  };
}

function fromRow(row) {
  const state = freshState();
  state.points = typeof row.points === 'number' ? row.points : NEWCOMER_POINTS;
  state.fragments = typeof row.fragments === 'number' ? row.fragments : 0;
  state.owned = row.owned && typeof row.owned === 'object' ? row.owned : {};
  state.reads = row.reads && typeof row.reads === 'object' ? row.reads : {};
  state.quiz = row.quiz && typeof row.quiz === 'object' ? row.quiz : {};
  state.pity = {
    sr: typeof row.pity_sr === 'number' ? row.pity_sr : 0,
    ssr: typeof row.pity_ssr === 'number' ? row.pity_ssr : 0,
  };
  state.totalDraws = typeof row.total_draws === 'number' ? row.total_draws : 0;
  state.lastDaily = typeof row.last_daily === 'string' ? row.last_daily : '';
  state.updatedAt = row.updated_at ? Date.parse(row.updated_at) || Date.now() : 0;
  return state;
}

function errorText(e, fallback) {
  if (e && typeof e.message === 'string' && e.message) {
    return e.message;
  }
  return fallback;
}

/* ── 云端读写 ── */

async function insertRemote(row) {
  let res = await cloud.database.from(TABLE).insert(row).select('id');
  if (res.error && res.error.code === '23505') {
    // 该用户已有记录（例如另一台设备先建好了）：读回 id 后改为更新
    const found = await cloud.database.from(TABLE).select('id').limit(1);
    if (found.error) {
      return found;
    }
    const hit = found.data && found.data[0];
    if (hit) {
      remoteId = hit.id;
      res = await cloud.database.from(TABLE).update(row).eq('id', remoteId).select('id');
      return res;
    }
  }
  if (!res.error) {
    const created = res.data && res.data[0];
    if (!created || !created.id) {
      return { data: null, error: { message: '云端保存失败，请稍后重试' } };
    }
    remoteId = created.id;
  }
  return res;
}

async function writeRemote(state) {
  const row = toRow(state);
  if (remoteId) {
    let res = await cloud.database.from(TABLE).update(row).eq('id', remoteId).select('id');
    if (res.error) {
      return res;
    }
    if (Array.isArray(res.data) && res.data.length === 0) {
      // 行已不存在或不再属于当前用户：重新写入
      remoteId = null;
      res = await insertRemote(row);
    }
    return res;
  }
  return insertRemote(row);
}

async function pushNow() {
  if (!session) {
    setStatus('signed_out');
    return { ok: false, error: 'signed_out' };
  }
  if (pushing) {
    pendingPush = true;
    return { ok: false, error: 'busy' };
  }
  pushing = true;
  setStatus('syncing');
  try {
    const state = read();
    const res = await writeRemote(state);
    if (res.error) {
      pendingPush = true;
      pushing = false;
      setStatus('error', errorText(res.error, '云端同步失败'));
      return { ok: false, error: res.error };
    }
    const again = pendingPush;
    pendingPush = false;
    const meta = readMeta();
    meta.ownerId = ownerOf(session);
    meta.remoteId = remoteId;
    meta.pending = false;
    meta.hasLocal = true;
    writeMeta(meta);
    pushing = false;
    setStatus('synced');
    if (again) {
      schedulePush();
    }
    return { ok: true };
  } catch (e) {
    pushing = false;
    pendingPush = true;
    setStatus('error', errorText(e, '云端同步失败'));
    return { ok: false, error: e };
  }
}

async function pullOrCreate() {
  const res = await cloud.database.from(TABLE).select('*').limit(1);
  if (res.error) {
    setStatus('error', errorText(res.error, '读取云端进度失败'));
    return { ok: false, error: res.error };
  }
  const row = res.data && res.data[0];
  if (!row) {
    // 云端还没有当前用户的记录：把本机进度写上去
    return pushNow();
  }
  remoteId = row.id;
  const remote = fromRow(row);
  writeLocal(remote);
  pendingPush = false;
  writeMeta({
    ownerId: ownerOf(session),
    remoteId: remoteId,
    pending: false,
    hasLocal: true,
  });
  setStatus('synced');
  return { ok: true, state: remote };
}

function schedulePush() {
  if (pushTimer) {
    clearTimeout(pushTimer);
  }
  pushTimer = setTimeout(() => {
    pushTimer = null;
    pushNow();
  }, 500);
}

/* ── 会话与登录 ── */

async function bindSession(sess) {
  const ownerId = ownerOf(sess);
  const meta = readMeta();
  session = sess;
  remoteId = meta.remoteId || null;
  try {
    if (meta.ownerId && meta.ownerId !== ownerId) {
      // 换了账号：丢弃上一个账号的本机缓存，改为拉取当前账号的云端进度
      writeLocal(freshState());
      remoteId = null;
      pendingPush = false;
      writeMeta({ ownerId: ownerId, remoteId: null, pending: false, hasLocal: false });
      return await pullOrCreate();
    }
    if (meta.ownerId === ownerId && meta.pending) {
      pendingPush = true;
      return await pushNow();
    }
    return await pullOrCreate();
  } catch (e) {
    setStatus('error', errorText(e, '云端同步失败'));
    return { ok: false, error: e };
  }
}

async function initCloud() {
  try {
    const out = await cloud.auth.getSession();
    if (out.error || !out.data) {
      session = null;
      setStatus('signed_out');
      return getSyncState();
    }
    await bindSession(out.data);
    return getSyncState();
  } catch (e) {
    setStatus('signed_out');
    return getSyncState();
  }
}

function loginWithWechat() {
  return new Promise((resolve) => {
    if (!wx.login) {
      resolve({ ok: false, error: '当前环境不支持微信登录' });
      return;
    }
    wx.login({
      success: (res) => {
        const code = res && res.code;
        if (!code) {
          resolve({ ok: false, error: '未获取到微信登录凭证' });
          return;
        }
        let appid = '';
        try {
          appid = wx.getAccountInfoSync().miniProgram.appId;
        } catch (e) {
          appid = '';
        }
        if (!appid) {
          resolve({ ok: false, error: '未获取到小程序 AppID' });
          return;
        }
        cloud.auth
          .signInWithWechat(code, appid)
          .then(async (out) => {
            if (out.error || !out.data) {
              resolve({ ok: false, error: errorText(out.error, '登录失败，请稍后重试') });
              return;
            }
            await bindSession(out.data);
            resolve({ ok: true, state: getSyncState() });
          })
          .catch(() => resolve({ ok: false, error: '登录失败，请稍后重试' }));
      },
      fail: (err) => {
        console.error(
          '[WorkBuddy Cloud] login failed',
          JSON.stringify({ stage: 'wx.login', message: (err && err.errMsg) || '' })
        );
        resolve({ ok: false, error: (err && err.errMsg) || '微信登录失败' });
      },
    });
  });
}

async function syncNow() {
  if (!session) {
    return initCloud();
  }
  if (pushing) {
    return { ok: false, error: 'busy' };
  }
  if (pendingPush) {
    return pushNow();
  }
  setStatus('syncing');
  return pullOrCreate();
}

function flush() {
  if (session && pendingPush && !pushing) {
    if (pushTimer) {
      clearTimeout(pushTimer);
      pushTimer = null;
    }
    pushNow();
  }
}

/* ── 业务写入（本机立即生效，云端随后同步） ── */

function save(state) {
  state.updatedAt = Date.now();
  const ok = writeLocal(state);
  const meta = readMeta();
  meta.hasLocal = true;
  meta.pending = true;
  if (session) {
    meta.ownerId = ownerOf(session);
  }
  writeMeta(meta);
  pendingPush = true;
  if (session) {
    setStatus('pending');
    schedulePush();
  } else {
    setStatus('signed_out');
  }
  return ok;
}

function dateKey() {
  const d = new Date();
  const m = d.getMonth() + 1;
  const day = d.getDate();
  return d.getFullYear() + '-' + (m < 10 ? '0' + m : m) + '-' + (day < 10 ? '0' + day : day);
}

// 每日签到：每天一次，+600（= 6 次单抽）
function isSignedToday() {
  return read().lastDaily === dateKey();
}

function signIn() {
  const state = read();
  const today = dateKey();
  if (state.lastDaily === today) {
    return { signed: false, gained: 0, state: state };
  }
  state.lastDaily = today;
  state.points += DAILY_POINTS;
  save(state);
  return { signed: true, gained: DAILY_POINTS, state: state };
}

// 查看知识页：只有「未收录卡」首次查看才给 +10；已收录卡或重复查看不给积分
function markRead(cardId) {
  const state = read();
  const first = !state.reads[cardId];
  const unknown = !state.owned[cardId];
  if (!first) {
    return { first: false, rewarded: false, gained: 0, state: state };
  }
  state.reads[cardId] = 1;
  let gained = 0;
  if (unknown) {
    gained = UNKNOWN_READ_POINTS;
    state.points += gained;
  }
  save(state);
  return { first: true, rewarded: gained > 0, gained: gained, state: state };
}

/* ── 卡片小测：答错锁卡 + 凌晨 4 点日界 ── */

// 逻辑日：04:00 前算作前一天，过 04:00 才算新的一天
function quizDayKey(now) {
  const d = now instanceof Date ? new Date(now.getTime()) : new Date();
  if (d.getHours() < QUIZ_DAY_START_HOUR) {
    d.setDate(d.getDate() - 1);
  }
  const m = d.getMonth() + 1;
  const day = d.getDate();
  return d.getFullYear() + '-' + (m < 10 ? '0' + m : m) + '-' + (day < 10 ? '0' + day : day);
}

// 读取某张卡的小测状态；若错误记录已跨过 04:00 日界，自动解开并落盘
function getQuizView(cardId) {
  const state = read();
  let rec = state.quiz[cardId];
  if (!rec || typeof rec !== 'object') {
    rec = { done: [], bonus: false };
    state.quiz[cardId] = rec;
  }
  if (!Array.isArray(rec.done)) {
    rec.done = [];
  }
  const day = quizDayKey();
  if (rec.mistake && rec.mistake.day !== day) {
    delete rec.mistake;
    save(state);
  }
  const mistake = rec.mistake && typeof rec.mistake === 'object' ? rec.mistake : null;
  return {
    done: rec.done.slice(),
    bonus: !!rec.bonus,
    day: day,
    locked: !!mistake,
    mistake: mistake,
    unlockText: '次日 04:00 后可继续答题',
    state: state,
  };
}

// 答错：记录错误选项与正确答案、锁住整张卡，不给积分，也不允许当场改对
// 答对：仅首次计分，三题首次全对再发全对奖
function submitQuiz(cardId, qIndex, choice) {
  const view = getQuizView(cardId);
  const state = view.state;
  const list = quizMap[cardId] || null;
  const q = list && list[qIndex];
  if (!q) {
    return { error: 'NO_QUIZ', correct: false, gained: 0, state: state };
  }
  if (view.locked) {
    return {
      error: 'LOCKED',
      correct: false,
      gained: 0,
      bonusGained: 0,
      locked: true,
      mistake: view.mistake,
      unlockText: view.unlockText,
      state: state,
    };
  }
  const rec = state.quiz[cardId];
  if (rec.done[qIndex]) {
    return {
      correct: true,
      already: true,
      gained: 0,
      bonusGained: 0,
      allCorrect: list.every((item, i) => !!rec.done[i]),
      locked: false,
      state: state,
    };
  }
  if (choice !== q.answer) {
    rec.mistake = { day: view.day, q: qIndex, choice: choice, answer: q.answer };
    save(state);
    return {
      correct: false,
      gained: 0,
      bonusGained: 0,
      locked: true,
      answer: q.answer,
      choice: choice,
      mistake: rec.mistake,
      unlockText: view.unlockText,
      state: state,
    };
  }
  rec.done[qIndex] = true;
  let gained = QUIZ_POINTS;
  let bonusGained = 0;
  const allCorrect = list.every((item, i) => !!rec.done[i]);
  if (allCorrect && !rec.bonus) {
    rec.bonus = true;
    bonusGained = QUIZ_ALL_BONUS;
    gained += bonusGained;
  }
  state.points += gained;
  save(state);
  return {
    correct: true,
    already: false,
    gained: gained,
    bonusGained: bonusGained,
    allCorrect: allCorrect,
    locked: false,
    state: state,
  };
}

function rankOf(rarity) {
  return catalog.RARITY_ORDER.indexOf(rarity);
}

function pickAmong(list, state) {
  const weights = list.map((key) => {
    const base = catalog.RARITY[key].rate;
    // 保底时贴近原始权重
    return base;
  });
  const total = weights.reduce((a, b) => a + b, 0);
  let x = Math.random() * total;
  for (let i = 0; i < list.length; i += 1) {
    x -= weights[i];
    if (x < 0) {
      return list[i];
    }
  }
  return list[list.length - 1];
}

function rollRarity(state, forceMin) {
  if (state.pity.ssr + 1 >= PITY_SSR) {
    return 'SSR';
  }
  if (state.pity.sr + 1 >= PITY_SR) {
    return pickAmong(['SR', 'SSR'], state);
  }
  if (forceMin === 'SR') {
    return pickAmong(['SR', 'SSR'], state);
  }
  const r = Math.random() * 100;
  if (r < 70) return 'N';
  if (r < 88) return 'R';
  if (r < 97) return 'SR';
  return 'SSR';
}

function pickCard(rarity) {
  let pool = catalog.OPEN_CARDS.filter((c) => c.rarity === rarity);
  if (!pool.length) {
    pool = catalog.OPEN_CARDS.filter((c) => c.rarity === 'R');
  }
  if (!pool.length) {
    pool = catalog.OPEN_CARDS;
  }
  return pool[Math.floor(Math.random() * pool.length)];
}

function drawOne(state, forceMin) {
  const rarity = rollRarity(state, forceMin);
  const card = pickCard(rarity);

  state.totalDraws += 1;
  state.pity.ssr += 1;
  if (rarity === 'SSR') {
    state.pity.ssr = 0;
  }
  state.pity.sr += 1;
  if (rankOf(rarity) >= rankOf('SR')) {
    state.pity.sr = 0;
  }

  let isNew = false;
  let frag = 0;
  let bonus = 0;
  const own = state.owned[card.id];
  if (!own) {
    state.owned[card.id] = { count: 1, firstAt: Date.now() };
    isNew = true;
    bonus = NEW_CARD_POINTS;
    state.points += bonus;
  } else {
    own.count += 1;
    frag = catalog.RARITY[rarity].dupFrag;
    state.fragments += frag;
  }
  return { card, rarity, isNew, frag, bonus };
}

function drawMany(count) {
  const state = read();
  const cost = count === 10 ? TEN_COST : SINGLE_COST * count;
  if (!FREE_DRAW) {
    if (state.points < cost) {
      return { error: 'POINTS', state, cost };
    }
    state.points -= cost;
  }
  const results = [];
  for (let i = 0; i < count; i += 1) {
    let forceMin = null;
    if (count === 10 && i === count - 1) {
      const hasSR = results.some((r) => rankOf(r.rarity) >= rankOf('SR'));
      if (!hasSR) {
        forceMin = 'SR';
      }
    }
    results.push(drawOne(state, forceMin));
  }
  save(state);
  return { results, state };
}

function redeem(cardId) {
  const state = read();
  const card = catalog.getCard(cardId);
  if (!card) {
    return { error: 'NOT_FOUND', state };
  }
  if (state.owned[card.id]) {
    return { error: 'OWNED', state };
  }
  const cost = catalog.RARITY[card.rarity].redeem;
  if (state.fragments < cost) {
    return { error: 'FRAGMENTS', state, cost };
  }
  state.fragments -= cost;
  state.owned[card.id] = { count: 1, firstAt: Date.now() };
  save(state);
  return { ok: true, state, cost };
}

function reset() {
  save(freshState());
}

function ownedCount(state) {
  return Object.keys(state.owned).length;
}

module.exports = {
  KEY,
  FREE_DRAW,
  SINGLE_COST,
  TEN_COST,
  DAILY_POINTS,
  UNKNOWN_READ_POINTS,
  QUIZ_POINTS,
  QUIZ_ALL_BONUS,
  QUIZ_DAY_START_HOUR,
  NEW_CARD_POINTS,
  NEWCOMER_POINTS,
  PITY_SR,
  PITY_SSR,
  read,
  save,
  todayKey: dateKey,
  quizDayKey,
  getQuizView,
  isSignedToday,
  signIn,
  markRead,
  submitQuiz,
  drawMany,
  redeem,
  reset,
  ownedCount,
  initCloud,
  loginWithWechat,
  syncNow,
  flush,
  getSyncState,
  onSyncChange,
};
