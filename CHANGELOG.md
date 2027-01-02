# 更新记录

## v0.2.4（2027-01-02）· 卡面与内容包改走微信云托管对象存储

### 为什么改
WorkBuddy 静态站 `bio-museum-cards.app.workbuddy.host` 需要 `request` / `downloadFile` 合法域名，而本小程序服务器域名由第三方平台托管、无法自行添加；WorkBuddy 云服务 Storage 又只支持登录用户访问。微信云托管「对象存储」产出 `cloud://` 文件 ID，走微信私有协议，`<image>` 与 `wx.cloud.downloadFile` 都不校验服务器域名。

### 改动
- `utils/asset-config.js`：改为 `env`（`prod-d8g6j48acb2728f10`）+ `cloudIdPrefix`，`url()` 产出 `cloud://<前缀>/<cloudPath>`；不再有 `sharecode`。
- `app.js`：`onLaunch` 里 `wx.cloud.init({ env })`，各调用点仍显式传 `config.env`。
- `utils/content.js`：内容包由 `wx.request` 改为 `wx.cloud.downloadFile` + `readFileSync` 解析 JSON。
- `utils/asset-loader.js`：`cloud://` 走 `wx.cloud.downloadFile`，HTTPS 仍走 `wx.downloadFile` 兼容；缓存上限 80 → 200，淘汰缓存项时顺带删磁盘旧文件。
- `catalog.js` 的 `remoteRel()` 以 `assetConfig.base` 切分，换成 `cloud://` 后自动得到正确 cloudPath，无需改动。
- 包内零图片；`docs/assets.md`、`docs/roadmap.md`、`docs/image-archive.md`、README 与构建脚本注释同步为对象存储方案。
- 回归测试桩适配 `wx.cloud.downloadFile`，新增 fileID / config.env / cloud:// 前缀 / HTTPS 兼容分支断言，10 套测试全过。

### 上线前待办（需微信云托管控制台）
- 把 `card-cdn/cards/*.webp`（26 张）与 `card-cdn/content/bundle.json` 按同名 cloudPath 上传；「存储权限」设为「所有用户可读（仅管理员可写）」。
- 先在小程序里试读一张，确认控制台上传带元数据、前端可访问，再批量传。
- 唯一仍需域名的是 `mp-api.app.workbuddy.host`（WorkBuddy 云服务登录/进度同步，走 `wx.request`），由第三方平台代管，真机正式版验证一次。

## v0.2.3（2027-01-02）· 内容库上线 + 卡面资产解耦 + 私人博物馆改版

### 内容库与卡面库一并上传
- 新增 `scripts/build-content-bundle.mjs`，从 `catalog.js` / `quiz.js` / `card-cdn/manifest.json` 生成 `card-cdn/content/bundle.json`（约 53KB）：包含四档稀有度与概率、展馆、13 组卡面资产、26 张内容卡知识文案与 78 道小测。
- 与卡面库一起发布到 `https://bio-museum-cards.app.workbuddy.host/`（sharecode 不变），线上 `/content/bundle.json` 已验证 200 返回 0.2.3 内容包。
- 新增 `utils/content.js`：`app.js` 启动先应用本地缓存 `bio_content_bundle_v1`，再后台 `wx.request` 拉取最新内容包；版本与 `CLIENT_VERSION` 一致才生效，避免旧内容覆盖新代码；离线/失败自动回退缓存或包内默认内容。
- `catalog.js` 新增 `reload()`、`quiz.js` 新增不可枚举的 `reload()`，原地替换模块数据，所有页面与 `store` 立即读到新内容，改知识/题目不必发版。

### 一卡面多内容（数据结构支持）
- 新增 `VISUALS` 卡面资产库与 `visualId` 引用机制：多个内容卡可共用同一组正反面卡面与缩略图，知识、编号、题库、稀有度与收录状态各自独立。
- 现有 13 组卡面各自保留独立 `visualId`，不浪费已画好的美术；后续同专题新增内容卡只需声明 `visualId` 即可复用，用法见 `docs/assets.md`。

### 视觉与概率
- 「我的 / 私人博物馆」分类从圆点+横条改为 2×2 展馆卡片：圆形徽记、馆名与副标题、进度数字、金色进度条与点亮/集齐/筹备中三种状态；第 4 个「隐秘生命馆」以筹备中形态展示，点击提示不跳转。已用无头浏览器核对版面。
- 抽卡概率改为 **N 普通 70% / R 稀有 18% / SR 珍稀 9% / SSR 传说 3%**，`catalog.RARITY.rate`、`store.rollRarity`、概率说明面板与内容包同步。

### 验证
- 新增 `/tmp/test_content.js`（内容包结构、版本保护、离线回退、一卡面多内容复用）与 `/tmp/test_mine.js`（展馆卡片、进度、点击、概率），全过；原有经济 / 页面 / 锁卡 / 引擎 / 资源测试与 75 文件静态校验全过。
- 上线前需在微信公众平台同时配置 downloadFile 与 request 合法域名（见 `docs/assets.md`）。

## v0.2.2（2027-01-02）· 答题答错锁卡 + 稀有度定名

### 答题机制重做
- 答错不再允许当场改对，也不允许继续答本卡后面的题：立即记录「题号 / 所选错误选项 / 正确答案」，并在页面上同时标出红标错选与绿标正确答案、显示解析。
- 以**凌晨 4:00 为日界**：`quizDayKey()` 把 04:00 前归到前一逻辑日；过 04:00 后 `getQuizView()` 自动清除错误记录并解锁，已答对题目与已发积分保留。
- `submitQuiz()` 锁卡期间统一返回 `LOCKED`；答错不扣分、不给分，错误记录写入 `quiz[cardId].mistake`，随 `quiz jsonb` 云同步。
- 卡片页新增锁卡横幅、暂锁题提示与冻结态样式；首页规则弹层、抽卡页与我的页概率说明、积分文档同步新规则。
- 签到仍按自然日 00:00 重置，不受 4 点日界影响。

### 稀有度定名
- 四档正式定名：**N 普通 / R 稀有 / SR 珍稀 / SSR 传说**（原「常见 / 少见」改为「普通 / 稀有」），基础概率 54% / 32% / 11% / 3% 与保底规则不变。
- 每张卡挂 `rarityName`，卡面徽标与概率说明面板显示中文名称；概率说明新增四档总览行。

### 验证
- 新增 `/tmp/test_quiz_lock.js`：日界边界（03:59 / 04:00）、答错锁卡与错误记录、当场改对与继续答题被拒、跨日解锁、已答对进度保留、多卡互不牵连、全对奖不重复，全部通过。
- 经济 / 页面 / 引擎 / 生命周期 / 点击 / 资源加载回归测试与 74 文件静态校验全部通过。

## v0.2.1（2027-01-02）· 卡面图片有地方存了

### 卡面存放与托管
- 新增 `scripts/build-card-assets.mjs`：从 `cards/` 原图一键生成两套 WebP——`card-cdn/cards/` 高清卡面（760px，13 卡共约 2.3MB）与 `miniprogram/assets/cards/` 缩略图（250px，26 张共 428KB），同时刷新 `card-cdn/manifest.json` 与抽查页 `index.html`。
- `card-cdn/` 发布为独立静态托管站：`https://bio-museum-cards.app.workbuddy.host`（需带 `sharecode` 参数，配置在 `miniprogram/utils/asset-config.js`）。
- 小程序包内移除全部高清卡面，只保留缩略图；包内资源从 956KB 降到 428KB，13 张卡全接入后包体约 0.95MB（含云 SDK），仍在主包 2MB 内。
- 新增 `docs/assets.md`：存放分层、为什么不放云存储、新增卡面流程、上线前域名配置。

### 图片加载与回退
- 新增 `utils/asset-loader.js`：远程高清图下载到 `USER_DATA_PATH/bio-assets/` 并缓存（`bio_asset_cache_v1`，最多 80 条）；同地址并发合并为一次下载；失败退回同卡缩略图。
- `components/card-face`：高清图加载失败自动回退缩略图，不留白。
- `components/holo-pack`：引擎新增 `env.resolveImage`，Canvas 用解析后的本地路径加载卡面。
- `project.config.json` 的 `urlCheck` 暂设为 `false`，方便开发期未配域名时调试（上线前须在微信后台配置 downloadFile 合法域名）。

### 内容
- 13 张真卡全部接入图鉴：新增《显微镜倒像》《细胞壁与细胞膜》《叶片里的细胞》《叶肉与根毛细胞》《动物细胞结构》《口腔上皮细胞》《神经与肌细胞》7 张卡（含知识点、观察问题、延伸认识）。
- 图鉴 19 → 26 张卡（微观秘境 14 张），知识小测 57 → 78 题，每张卡仍为 3 题。

## v0.2.0（2027-01-02）· 积分经济上线 + 知识小测

### 积分机制重设计
- 抽卡恢复正式积分：单抽 100，十连 900（测试期免积分开关 `FREE_DRAW` 关闭）。
- 每日签到 +600 积分，刚好 6 次单抽（首页新增签到按钮，每天一次）。
- 首次查看「未收录卡」知识页 +10，10 张 = 1 次单抽；已收录卡或重复查看不再给分。
- 每张卡 3 道知识小测：每题首次答对 +20，三题首次全对再 +10，每卡合计 70 = 0.7 次单抽；答错不扣分可重试，已答对题目不再计分。
- 抽到新卡不再额外送积分（原 +30 取消），保证比例不被稀释。
- 新人礼 300（3 抽）、重复卡星尘、兑换比例与抽卡概率 / 保底规则不变。

### 新功能
- 卡片详情页新增「知识小测」：19 张卡共 57 道单选题，答对变绿并显示解析，答错红标提示再想想；顶部显示答题进度 n/3。
- 首页新增：每日签到卡、积分规则弹层（积分怎么来、怎么用）、首次进入三屏引导（抽卡 → 博物志 → 知识免费）。
- 抽卡页 / 概率说明 / 我的页规则文案全部同步新积分来源。
- 云端 `bios_progress` 新增 `quiz jsonb` 字段，小测进度随账号云同步；旧版本地缓存自动迁移（清掉旧签到日期，可按新规则重新签到）。

### 修复与打磨（本轮此前提交）
- 修复拆卡组件生命周期导致引擎不启动（白屏只剩提示条）的问题，提示条增加 5.2 秒兜底自动消失；Canvas 离屏 / 图片 / rAF 增加后备。
- 拆出的卡落位后轻点即可进入知识详情页；十连支持按位置点中对应卡。
- 爆发彩光裁剪在袋子下沿左右边界内；抽卡页卡池换成 3 张真实卡面扇形展示。

## v0.1.0 · 内部骨架
- 原生小程序框架：大厅 / 展馆 / 抽卡 / 博物志 / 我的 / 图鉴知识页；19 张卡（4 张真实卡面）。
- Canvas 拆卡引擎（锡箔卡包、右滑撕口、飘带、彩带、射线、卡牌落位）；接入 WorkBuddy 云服务与进度同步。
