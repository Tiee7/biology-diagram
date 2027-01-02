// 卡面与内容包统一走微信云托管「对象存储」的 cloud:// 文件 ID。
// 与小程序代码包解耦：包内不放图，也不依赖任何 HTTPS 服务器域名白名单。
// 环境 prod 由小程序管理员在微信云托管控制台开通；资源在「对象存储」里按 cloudPath 上传。
//
// 注意：环境 ID 与 CloudID 前缀不是一回事。
//   env            → wx.cloud.init / downloadFile 的 config.env，用环境 ID
//   cloudIdPrefix  → 控制台文件详情里 FileID 的 cloud:// 后那一段，每个环境都不同
// 官方《API和组件使用》：「cloud://werun-id/ 为示例，每个环境都不同，你可以在控制台上传一个文件看到 CloudID」
// CloudID = cloud://<cloudIdPrefix>/<cloudPath>，cloudPath 为根目录相对路径（不要以 / 开头）。
const env = 'prod-d8g6j48acb2728f10';
const cloudIdPrefix = 'prod-d8g6j48acb2728f10.7072-prod-d8g6j48acb2728f10-1594554513';
const base = 'cloud://' + cloudIdPrefix;
const sharecode = '';

function url(path) {
  const p = typeof path === 'string' ? path.replace(/^\/+/, '') : '';
  return base + '/' + p;
}

module.exports = {
  env: env,
  cloudIdPrefix: cloudIdPrefix,
  base: base,
  sharecode: sharecode,
  url: url,
};
