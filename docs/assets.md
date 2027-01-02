# 卡面与内容库存放与加载

卡面和内容分两层存放，小程序包内不放任何图片：

| 位置 | 内容 | 是否进小程序包 |
| --- | --- | --- |
| Google Drive | 全尺寸制作源图、合成 PNG 和版本记录 | 否，见[图片归档规则](image-archive.md) |
| `cards/<卡号>/` | 本地合成 PNG，用于生成审核和托管图 | 否，PNG 已被 Git 忽略 |
| `card-cdn/cards/` | 高清卡面 WebP（760px 宽，按需下载） | 否（静态托管） |
| `card-cdn/content/bundle.json` | 公开内容库：展馆、稀有度、26 张卡的知识文案、78 道小测、13 组卡面资产映射 | 否（静态托管） |

**为什么不放云服务 Storage**：WorkBuddy 云存储的 `runtime` 桶只支持登录用户访问（`users/<uid>/…`、`shared/<uid>/…`），没有公共读，签名链接最长 3600 秒且要按用户签发。卡面是公开静态资源——未登录也要能看到卡池、抽卡和知识页，所以不能放那里。当前做法是把卡面当静态站点托管，按需下载后在小程序本机缓存。

## 托管信息

- 托管目录：`card-cdn/`（`index.html` 抽查页 + `manifest.json` 卡面清单 + `cards/*.webp` + `content/bundle.json` 内容库）
- 访问基址（写在 `miniprogram/utils/asset-config.js`）：
  `https://bio-museum-cards.app.workbuddy.host`
- 发布后的分享链接：`https://bio-museum-cards.app.workbuddy.host/?sharecode=47RHCYL7XT`
- 该域名要求带 `sharecode` 查询参数，不带会 403；`asset-config.js` 的 `url()` 会自动拼接。
- 这是独立于小程序本体的静态资源站，在「设置—数据管理—应用」里管理；重新发布会覆盖线上内容。下线用发布工具对 `card-cdn/` 执行 `unpublish`。

## 内容库与「一卡面多内容」

卡面库和内容库一起发布在同一个静态托管站，内容库路径为 `/content/bundle.json`（约 48KB），包含：

- `version` / `schema` / `generatedAt`：版本与生成时间
- `rarity` / `rarityOrder` / `halls`：四档稀有度与概率、展馆配置
- `visuals`：卡面资产库，键为 `visualId`，每项含正反面高清相对路径
- `cards`：26 张内容卡的知识文案、观察问题、知识点、延伸认识、稀有度、所属展馆、`visualId`
- `quiz`：26 张卡 × 3 题，含题干、选项、答案与解析

**客户端如何生效**：`app.js` 启动时先跑 `utils/content.js` 的 `applyLocal()`（读 `bio_content_bundle_v1` 缓存立即渲染），再后台 `fetchRemote()` 拉取最新内容包；只有 `bundle.version === CLIENT_VERSION` 才调用 `catalog.reload()` 和 `quiz.reload()` 原地替换模块数据，所有页面与 `store` 立即读到新内容，无需发版。离线或请求失败时保留上次缓存，再失败则用包内默认数据。

**一张卡面可对应多张内容卡**：内容卡只通过 `visualId` 引用一组卡面资产，知识、题号、题库、稀有度、收录状态仍按 `card.id` 独立。现有 13 组卡面各自保留独立 `visualId`；后续同专题新增内容卡时，不必再画卡面，只要在 `miniprogram/utils/catalog.js` 里写：

```js
{
  id: 'cell-wall-quiz',
  no: '002-9',
  name: '细胞壁与细胞膜',
  hall: 'micro',
  rarity: 'N',
  visualId: '002-1',   // 复用《植物细胞》的正反面卡面
  question: '…', summary: '…', points: […], related: […],
}
```

并在 `miniprogram/utils/quiz.js` 补 3 道题即可。`catalog.reload()` 会按 `visualId` 自动填齐 `art / backArt`。内容包里的 `cards` 不带冗余图片 URL，资产复用关系由 `visuals` + `visualId` 明确表达。

**更新内容流程**：改 `catalog.js` / `quiz.js` → 同步升 `package.json` 与 `content.js` 的 `CLIENT_VERSION` → 跑 `node scripts/build-card-assets.mjs`（若改了图）和 `node scripts/build-content-bundle.mjs` → 重新发布 `card-cdn/`。

## 新增 / 更新一张卡面

1. 按[图片归档规则](image-archive.md)保存源图和全尺寸成品，再把本次发布的合成 PNG 下载到 `cards/<卡号>/<卡号>-front.png` 和 `<卡号>-back.png`。
2. 生成高清 WebP（需要 `cwebp`，macOS：`brew install webp`）：
   ```sh
   node scripts/build-card-assets.mjs              # 全量重建
   node scripts/build-card-assets.mjs --only 001-5 # 只重建某一张
   ```
   同时刷新 `card-cdn/manifest.json` 和 `card-cdn/index.html`。
3. 在 `miniprogram/utils/catalog.js` 给该卡补数据，图字段这样写：
   ```js
   art: cdn('/cards/001-5-front.webp'),
   backArt: cdn('/cards/001-5-back.webp'),
   ```
   在 `miniprogram/utils/quiz.js` 补该卡 3 道小测（`catalog` 每张卡都必须有 3 题）。
4. 生成内容库：`node scripts/build-content-bundle.mjs`，刷新 `card-cdn/content/bundle.json`。
5. 重新发布 `card-cdn/` 静态站，使新图与新内容一起上线（发布会覆盖线上，需经确认）。
6. 如果重新发布后 `sharecode` 变了，改 `miniprogram/utils/asset-config.js`。

> 单张预算：高清图 ≤ 110KB。脚本固定 760px/q74，13 张高清合计约 2.3MB。

## 小程序里怎么加载

- **全站统一高清图**：`card-face` 的所有模式（`mini` / `mid` / `full` / `result`）、抽卡页卡池 `<image>` 都用 `card.art` / `card.backArt` 直连静态托管 HTTPS 地址（`<image>` 不依赖服务器域名白名单）。加载失败时 `binderror` 清空 `src`，显示占位卡背，不留白。
- **拆卡 Canvas**：`holo-pack` 把 `env.resolveImage` 接给 `utils/asset-loader.js`：远程地址先查本地缓存 → 没有则 `wx.downloadFile` 下载 → `FileSystemManager.copyFileSync` 存到 `wx.env.USER_DATA_PATH/bio-assets/<文件名>` → 映射写进 `wx.getStorageSync('bio_asset_cache_v1')`（最多 80 条）。之后 `canvas.createImage()` 的 `src` 用本地文件路径。同一地址并发请求会合并为一次下载；下载失败返回空串，Canvas 先显示占位卡背，不中断拆卡流程。
- 引擎在开始拆包时就并行拉取卡面，通常撕开前已下完；未下完时按原逻辑先显示占位卡背，图到了自动替换。

## 上线前必须配置

微信公众平台（mp.weixin.qq.com，管理员扫码登录）→ 左侧「管理 → 开发管理 → 开发设置」（旧版为「开发 → 开发设置」）→ 页面「服务器域名」→ 点右上角**修改** → 管理员扫码确认 → 保存。只填域名，不带路径和 `?sharecode=`：

- **request 合法域名**（两个都要填）：
  ```
  https://bio-museum-cards.app.workbuddy.host
  https://mp-api.app.workbuddy.host
  ```
- **downloadFile 合法域名**：
  ```
  https://bio-museum-cards.app.workbuddy.host
  ```

- 不配 downloadFile 域名，正式版拆卡引擎里的 `wx.downloadFile` 会被拒，拆卡结果卡会显示占位卡背（没有缩略图兜底）；
- 不配 request 域名，`wx.request` 拉不到 `/content/bundle.json`，内容更新无法生效（仍能玩，但用的是包内默认内容）；`mp-api.app.workbuddy.host` 是云服务的请求域名，不配则正式版微信登录与云端进度同步会失败；
- 详情页与列表页的 `<image>` 直连不依赖这个白名单；
- 本地开发者工具开发期可把 `project.config.json` 的 `setting.urlCheck` 关掉（当前已设为 `false`），不要把它当作上线配置的替代。

## 体积现状（13 组有图卡）

- 小程序包内：不含图片，代码约 216KB，加云 SDK 约 300KB，合计约 0.5MB，远低于主包 2MB 上限。
- 托管侧：高清卡面 2.3MB（按需下载，不占包体）。每多 1 组卡，托管侧增加约 180KB。
- 依赖与边界：托管分享码若变更需同步 `asset-config.js`；WorkBuddy 静态托管不返回 `Cache-Control`，缓存由小程序本机的 `bio_asset_cache_v1` + 用户目录文件负责；日后换自有 CDN 只改 `asset-config.js` 的 `base` / `sharecode`。
