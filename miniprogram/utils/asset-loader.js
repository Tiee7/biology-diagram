// 卡面高清图加载器：卡面存于微信云托管对象存储（cloud:// 文件 ID），
// 首次使用时用 wx.cloud.downloadFile 下载并保存到用户目录，之后直接走本地缓存；
// 下载失败返回空串，由调用方显示占位卡背。
// cloud:// 走微信私有协议，不经过服务器域名白名单校验。
const assetConfig = require('./asset-config');
const STORE_KEY = 'bio_asset_cache_v1';
const MAX_ENTRIES = 200;
const inflight = {};

function hasWx() {
  return typeof wx !== 'undefined';
}

function hasUserDataPath() {
  return hasWx() && !!(wx.env && wx.env.USER_DATA_PATH);
}

function dir() {
  return wx.env.USER_DATA_PATH + '/bio-assets';
}

function isRemote(src) {
  return /^(https?|cloud):\/\//i.test(src || '');
}

function isCloudFileID(src) {
  return /^cloud:\/\//i.test(src || '');
}

function unlinkQuietly(p) {
  if (!p || !hasWx()) return;
  try {
    const fs = wx.getFileSystemManager && wx.getFileSystemManager();
    if (fs && fs.unlinkSync) fs.unlinkSync(p);
  } catch (e) {
    // 文件已被覆盖或不存在，忽略
  }
}

// 统一返回带 tempFilePath 的结果：cloud:// 走 wx.cloud.downloadFile，HTTPS 走 wx.downloadFile
function download(src, success, fail) {
  try {
    if (isCloudFileID(src)) {
      if (!wx.cloud || !wx.cloud.downloadFile) {
        fail();
        return;
      }
      wx.cloud.downloadFile({
        fileID: src,
        config: { env: assetConfig.env },
        success: success,
        fail: fail,
      });
      return;
    }
    wx.downloadFile({ url: src, success: success, fail: fail });
  } catch (e) {
    fail();
  }
}

// 不再有包内缩略图兜底，保留接口兼容调用方
function fallbackFor() {
  return '';
}

function nameOf(src) {
  const clean = (src || '').split('?')[0];
  const parts = clean.split('/');
  return parts[parts.length - 1] || 'asset.webp';
}

function readCache() {
  if (!hasWx()) return {};
  try {
    const v = wx.getStorageSync(STORE_KEY);
    return v && typeof v === 'object' ? v : {};
  } catch (e) {
    return {};
  }
}

function writeCache(map) {
  if (!hasWx()) return;
  try {
    wx.setStorageSync(STORE_KEY, map);
  } catch (e) {
    // 缓存写入失败不影响本次显示
  }
}

function exists(p) {
  if (!p || !hasWx()) return false;
  try {
    wx.getFileSystemManager().accessSync(p);
    return true;
  } catch (e) {
    return false;
  }
}

function persist(tempPath, dest, cb) {
  if (!tempPath) {
    cb('');
    return;
  }
  let fs = null;
  try {
    fs = hasWx() && wx.getFileSystemManager ? wx.getFileSystemManager() : null;
  } catch (e) {
    fs = null;
  }
  if (!fs) {
    cb(tempPath);
    return;
  }
  try {
    if (fs.mkdirSync) fs.mkdirSync(dir(), true);
  } catch (e) {
    // 目录已存在或接口不支持，交给下面的失败分支处理
  }
  if (fs.copyFileSync) {
    try {
      fs.copyFileSync(tempPath, dest);
      cb(dest);
      return;
    } catch (e) {
      // 退回 wx.saveFile 或直接用临时文件
    }
  }
  if (wx.saveFile) {
    wx.saveFile({
      tempFilePath: tempPath,
      filePath: dest,
      success: function (r) {
        cb((r && r.savedFilePath) || dest);
      },
      fail: function () {
        cb(tempPath);
      },
    });
    return;
  }
  cb(tempPath);
}

// 把图片来源解析为可直接加载的本地路径。
// 本地路径原样返回；远程地址命中缓存直接返回，否则下载并缓存；失败返回空串。
function resolve(src, cb) {
  if (!src || !isRemote(src)) {
    cb(src || '');
    return;
  }
  if (!hasWx()) {
    cb(fallbackFor(src));
    return;
  }
  const cache = readCache();
  const cached = cache[src];
  if (cached && exists(cached)) {
    cb(cached);
    return;
  }
  if (inflight[src]) {
    inflight[src].push(cb);
    return;
  }
  inflight[src] = [cb];

  const finish = function (res) {
    const list = inflight[src] || [];
    delete inflight[src];
    for (let i = 0; i < list.length; i++) {
      try {
        list[i](res);
      } catch (e) {
        // 单个回调异常不影响其他等待者
      }
    }
  };
  const fail = function () {
    finish(fallbackFor(src));
  };

  download(src, function (r) {
    if (!r || (r.statusCode && r.statusCode !== 200) || !r.tempFilePath) {
      fail();
      return;
    }
    if (!hasUserDataPath()) {
      finish(r.tempFilePath);
      return;
    }
    persist(r.tempFilePath, dir() + '/' + nameOf(src), function (saved) {
      if (saved && saved.indexOf(dir()) === 0) {
        const map = readCache();
        map[src] = saved;
        const keys = Object.keys(map);
        if (keys.length > MAX_ENTRIES) {
          for (let i = 0; i < keys.length - MAX_ENTRIES; i++) {
            unlinkQuietly(map[keys[i]]);
            delete map[keys[i]];
          }
        }
        writeCache(map);
      }
      finish(saved || r.tempFilePath);
    });
  }, fail);
}

module.exports = {
  resolve: resolve,
  fallbackFor: fallbackFor,
  isRemote: isRemote,
  STORE_KEY: STORE_KEY,
};
