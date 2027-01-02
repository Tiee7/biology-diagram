# 卡面与内容库存放与加载

卡面和内容分两层存放，小程序包内不放任何图片：

| 位置 | 内容 | 是否进小程序包 |
| --- | --- | --- |
| Google Drive | 全尺寸制作源图、合成 PNG 和版本记录 | 否，见[图片归档规则](image-archive.md) |
| `cards/<卡号>/` | 本地合成 PNG，用于生成审核和托管图 | 否，PNG 已被 Git 忽略 |
| `card-cdn/cards/` | 高清卡面 WebP（760px 宽），构建产物，上传到对象存储 | 否 |
| `card-cdn/content/bundle.json` | 公开内容库：展馆、稀有度、26 张卡的知识文案、78 道小测、13 组卡面资产映射 | 否 |
| 微信云托管「对象存储」 | 上线资源：`cards/*.webp` + `content/bundle.json` | 否，走 `cloud://` 文件 ID |

**为什么改用微信云托管对象存储**：WorkBuddy 云服务的 `runtime` 桶只支持登录用户访问，没有公共读，不能放未登录也要看的卡面。原先的 WorkBuddy 静态站（`bio-museum-cards.app.workbuddy.host`）是 HTTPS 域名，拆卡 `wx.downloadFile` 与内容包 `wx.request` 都要求进服务器域名白名单，而本小程序的域名权限已托管给第三方，自己加不了。微信云托管对象存储产出 `cloud://` 文件 ID，走微信私有协议，`<image>` 与 `wx.cloud.downloadFile` 都不校验服务器域名，无需解绑授权、无需域名备案、无需平台配合。

**别用「静态资源存储」当图床**：它在云托管控制台的「拓展功能」里，给的是 HTTPS 默认域名、全读访问，适合放 `card-cdn/index.html` 这类审核抽查页或 H5；`wx.downloadFile` 拉它仍需白名单，会重演原先的困境。

## 托管信息

- **云托管环境 ID**：`prod-d8g6j48acb2728f10`（`asset-config.js` 的 `env`），只用于 `wx.cloud.init({ env })` 和 `wx.cloud.downloadFile` 的 `config.env`
- **CloudID 前缀**：`cloud://prod-d8g6j48acb2728f10.7072-prod-d8g6j48acb2728f10-1594554513`（`asset-config.js` 的 `base`）。**环境 ID 与 CloudID 前缀不是一回事**——官方《API和组件使用》：「cloud://werun-id/ 为示例，每个环境都不同，你可以在控制台上传一个文件看到 CloudID」。前缀以控制台文件详情里的 FileID 为准，不要凭环境 ID 猜
- **CloudID 样例**：`cloud://prod-d8g6j48acb2728f10.7072-prod-d8g6j48acb2728f10-1594554513/cards/001-1-front.webp`
- **cloudPath 规则**：对象存储根目录相对路径，不要以 `/` 开头；与 `card-cdn/` 下相对路径一致（`cards/xxx.webp`、`content/bundle.json`）。官方：无论层级文件还是根目录文件，cloudid 前缀都不变，变化的只有后面的路径
- **入口**：微信云托管控制台 →「对象存储」→「存储管理」上传（支持多选文件、拖入文件夹）；「存储配置」可看桶名、地域、安全域名与缓存配置；点文件名称在右侧详情看 FileID、上传者 OpenID、下载地址
- **存储权限必须设公开读**：切到「存储权限」选「所有用户可读（仅管理员可写）」。权限设置仅对前端（小程序端/网页 SDK）生效，控制台始终有全部读写权限——控制台能预览不代表小程序能读；卡池未登录也要看。该预设为 `read: true`，不依赖元数据校验
- 需上传 26 张 WebP + `content/bundle.json`；`index.html`、`manifest.json`、`.DS_Store` 不上传。原因：小程序代码零引用它们——`manifest.json` 是 `scripts/build-card-assets.mjs` 生成、`scripts/build-content-bundle.mjs` 读取的本地构建中间产物；`index.html` 是给浏览器看的卡面抽查页（`<img src="cards/...">` 相对路径），属静态站入口而非运行时资源。两者留在本地供构建和抽查即可；若确需浏览器抽查页，可放「拓展功能 → 静态资源存储」，但那要另传一份卡图，没必要
- 官方提醒「文件缺少元数据时，小程序端无法访问」：控制台上传后先在小程序里试读一张，再批量传；用 `wx.cloud.uploadFile` / CLI 上传会带元数据，更稳

## 内容库与「一卡面多内容」

内容库路径为 `content/bundle.json`（约 48KB），包含：

- `version` / `schema` / `generatedAt`：版本与生成时间
- `rarity` / `rarityOrder` / `halls`：四档稀有度与概率、展馆配置
- `visuals`：卡面资产库，键为 `visualId`，每项含正反面高清相对路径
- `cards`：26 张内容卡的知识文案、观察问题、知识点、延伸认识、稀有度、所属展馆、`visualId`
- `quiz`：26 张卡 × 3 题，含题干、选项、答案与解析

**客户端如何生效**：`app.js` 在 `onLaunch` 先 `wx.cloud.init({ env })`，再跑 `utils/content.js` 的 `applyLocal()`（读 `bio_content_bundle_v1` 缓存立即渲染），然后后台 `fetchRemote()` 用 `wx.cloud.downloadFile` 下载 `content/bundle.json`、读文本解析；只有 `bundle.version === CLIENT_VERSION` 才调用 `catalog.reload()` 和 `quiz.reload()` 原地替换模块数据，所有页面与 `store` 立即读到新内容，无需发版。离线或下载失败时保留上次缓存，再失败则用包内默认数据。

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

并在 `miniprogram/utils/quiz.js` 补 3 道题即可。`catalog.reload()` 会按 `visualId` 自动填齐 `art / backArt`。内容包里的 `cards` 不带冗余图片 URL，资产复用关系由 `visuals` + `visualId` 明确表达。`catalog.js` 的 `remoteRel()` 以 `assetConfig.base` 为前缀做切分，换成 `cloud://` 后自动得到正确的 cloudPath，无需改动。

**更新内容流程**：改 `catalog.js` / `quiz.js` → 同步升 `package.json` 与 `content.js` 的 `CLIENT_VERSION` → 跑 `node scripts/build-card-assets.mjs`（若改了图）和 `node scripts/build-content-bundle.mjs` → 把刷新后的文件上传到对象存储同一 cloudPath（覆盖写），不发版即可生效。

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
5. 把新 WebP 按 `cards/<卡号>-front.webp` / `cards/<卡号>-back.webp` 与刷新后的 `content/bundle.json` 上传到对象存储，覆盖同名 cloudPath。
6. 环境 ID 不变时 `asset-config.js` 无需改动；只有换环境才改 `env`。

> 单张预算：高清图 ≤ 110KB。脚本固定 760px/q74，13 张高清合计约 2.3MB。

## 小程序里怎么加载

- **全站统一高清图**：`card-face` 的所有模式（`mini` / `mid` / `full` / `result`）、抽卡页卡池 `<image>` 都用 `card.art` / `card.backArt`，即 `cloud://` 文件 ID。微信官方把 `image src` 列在「支持传入云文件 ID」的组件清单里，组件不校验服务器域名。加载失败时 `binderror` 清空 `src`，显示占位卡背，不留白。
- **拆卡 Canvas**：`holo-pack` 把 `env.resolveImage` 接给 `utils/asset-loader.js`：`cloud://` 地址先查本地缓存 → 没有则 `wx.cloud.downloadFile({ fileID, config: { env } })` 下载 → `FileSystemManager.copyFileSync` 存到 `wx.env.USER_DATA_PATH/bio-assets/<文件名>` → 映射写进 `wx.getStorageSync('bio_asset_cache_v1')`（上限 200 条，淘汰时顺带删磁盘旧文件）。之后 `canvas.createImage()` 的 `src` 用本地文件路径。同一地址并发请求会合并为一次下载；下载失败返回空串，Canvas 先显示占位卡背，不中断拆卡流程。
- 引擎在开始拆包时就并行拉取卡面，通常撕开前已下完；未下完时按原逻辑先显示占位卡背，图到了自动替换。

## 上线前必须配置

图床与内容包已不需要任何服务器域名配置：`cloud://` 走微信私有协议，`<image>`、`wx.cloud.downloadFile` 均不校验白名单。

唯一仍需关注的域名是 `mp-api.app.workbuddy.host`——`utils/store.js` 的微信登录与云端进度同步走 WorkBuddy 云服务 SDK，属 `wx.request` 类，需要 request 合法域名。该域名由 WorkBuddy 作为第三方平台代管，我们无法自行添加，只能在发布后的真机正式版验证一次。实读 `store.js`：`initCloud()` 与 `loginWithWechat()` 都有异常兜底，页面 `read()/save()` 同步读写本机缓存，故漏配的最坏后果是微信登录与跨设备进度同步失效，不影响抽卡、拆卡与内容展示。

本地开发者工具开发期可把 `project.config.json` 的 `setting.urlCheck` 关掉（当前已设为 `false`），不要把它当作上线配置的替代。

## 体积现状（13 组有图卡）

- 小程序包内：不含图片，代码约 216KB，加云 SDK 约 300KB，合计约 0.5MB，远低于主包 2MB 上限。
- 对象存储侧：高清卡面 2.3MB + 内容包约 48KB，按需下载不占包体。每多 1 组卡，托管侧增加约 180KB。
- 依赖与边界：本机缓存由 `bio_asset_cache_v1` + 用户目录文件负责，对象存储另有一层 CDN 缓存（默认回源 2 分钟，可按文件类型配到 365 天）；日后换环境只改 `asset-config.js` 的 `env`。
