// 卡面高清图静态托管配置：由项目根目录 card-cdn/ 发布得到（见 docs/assets.md）。
// 全部卡面（760px）走这里的地址，按需下载并在本机缓存，小程序包内不放图。
// 重新发布 card-cdn/ 后如果 sharecode 有变化，同步更新这里。
const base = 'https://bio-museum-cards.app.workbuddy.host';
const sharecode = '47RHCYL7XT';

function url(path) {
  const p = path.charAt(0) === '/' ? path : '/' + path;
  return base + p + (sharecode ? '?sharecode=' + sharecode : '');
}

module.exports = {
  base: base,
  sharecode: sharecode,
  url: url,
};
