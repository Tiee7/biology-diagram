// 内容库加载：知识/题库与卡面一起上传到云托管对象存储（content/bundle.json）。
// 启动先用本地缓存（或包内默认内容）立即渲染，再后台拉取最新内容包。
// 只有版本与当前客户端一致的内容包才会应用，避免旧内容覆盖新代码。
const catalog = require('./catalog');
const quiz = require('./quiz');
const assetConfig = require('./asset-config');

const CACHE_KEY = 'bio_content_bundle_v1';
const CLIENT_VERSION = '0.2.3';
const BUNDLE_PATH = 'content/bundle.json';

let appliedVersion = '';

function applyBundle(bundle) {
  if (!bundle || typeof bundle !== 'object' || !Array.isArray(bundle.cards)) {
    return false;
  }
  if (bundle.version && bundle.version !== CLIENT_VERSION) {
    return false;
  }
  const ok = catalog.reload(bundle);
  if (ok && typeof quiz.reload === 'function') {
    quiz.reload(bundle.quiz || {});
  }
  if (ok) {
    appliedVersion = bundle.version || '';
  }
  return ok;
}

function applyLocal() {
  try {
    const raw = wx.getStorageSync(CACHE_KEY);
    if (raw && typeof raw === 'object') {
      return applyBundle(raw);
    }
  } catch (e) {
    // 缓存不可读时沿用包内默认内容
  }
  return false;
}

function fetchRemote() {
  return new Promise((resolve) => {
    const fileID = assetConfig.url(BUNDLE_PATH);
    if (typeof wx === 'undefined' || !wx.cloud || !wx.cloud.downloadFile) {
      resolve({ ok: false, error: 'NO_CLOUD' });
      return;
    }
    wx.cloud.downloadFile({
      fileID: fileID,
      config: { env: assetConfig.env },
      success(res) {
        let bundle = null;
        try {
          const text = wx.getFileSystemManager().readFileSync(res.tempFilePath, 'utf8');
          bundle = JSON.parse(text);
        } catch (e) {
          resolve({ ok: false, error: 'BAD_BUNDLE' });
          return;
        }
        if (!bundle || typeof bundle !== 'object' || !Array.isArray(bundle.cards)) {
          resolve({ ok: false, error: 'BAD_BUNDLE' });
          return;
        }
        if (!applyBundle(bundle)) {
          resolve({ ok: false, error: 'VERSION_MISMATCH', version: bundle.version });
          return;
        }
        try {
          wx.setStorageSync(CACHE_KEY, bundle);
        } catch (e) {
          // 缓存失败不影响本次已应用的内容
        }
        resolve({ ok: true, version: bundle.version });
      },
      fail(e) {
        resolve({ ok: false, error: (e && e.errMsg) || 'DOWNLOAD_FAILED' });
      },
    });
  });
}

module.exports = {
  CACHE_KEY,
  CLIENT_VERSION,
  BUNDLE_PATH,
  applyBundle,
  applyLocal,
  fetchRemote,
  getAppliedVersion: function () { return appliedVersion; },
};
