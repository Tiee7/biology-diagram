try {
  require('@tencent-ai/workbuddy-analytics').init({ applicationId: '__WORKBUDDY_APPLICATION_ID__' });
} catch (_) {}

const store = require('./utils/store');
const content = require('./utils/content');
const assetConfig = require('./utils/asset-config');

App({
  globalData: {
    appName: '小初高 生物博物志',
  },

  onLaunch() {
    // 初始化微信云托管对象存储环境（cloud:// 文件 ID 读取前提）
    // 各调用点仍显式传 config.env，避免多环境时取错
    try {
      if (wx.cloud && wx.cloud.init) wx.cloud.init({ env: assetConfig.env });
    } catch (_) {}
    // 先应用本地内容缓存，再后台拉取最新内容包（卡面 + 知识 + 题库）
    content.applyLocal();
    content.fetchRemote();
    // 启动时恢复云端登录态，并把云端进度同步到本机缓存
    store.initCloud();
  },

  onHide() {
    // 退到后台时把还没上传的进度推上去
    store.flush();
  },
});
