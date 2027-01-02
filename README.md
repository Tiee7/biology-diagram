# 小初高生物博物志

面向青少年的中文生物图鉴。每张图从一个观察问题出发，用水彩插画、中文标注和简短解释介绍一种生物、一个结构或一个生命过程。图片可以单独保存、转发和打印。

第一阶段面向七年级上学期，参考人教版 2024 年《生物学》七年级上册的「生物和细胞」和「生物的多样性」两个单元。选题尚未逐页核对教材。

## 小程序 / 产品文档

- [版本路线图](docs/roadmap.md)（v0.2–v0.6，按 T0–T3 分级）
- [积分机制设计](docs/points.md)（签到 6 抽、未收录卡 10 张 = 1 抽、每卡小测 0.7 抽）
- [图片归档规则](docs/image-archive.md)（Google Drive 源图、合成成品与版本管理）
- [卡面图片存放与加载](docs/assets.md)（Google Drive 源图 / 云托管对象存储 cloud:// 卡面）
- [更新记录](CHANGELOG.md)

## 从哪里开始

- [收藏卡图册](cards/README.md) 可预览全部 96 张卡的正反面 WebP。全尺寸源图和合成 PNG 按[归档规则](docs/image-archive.md)保存。
- [卡牌审核台](review/index.html) 按专题浏览正反面、记录返修并导出出图任务。备份、导入和版本复核见[审核流程](docs/review.md)。
- [七年级上册选题清单](docs/topics.md) 按专题查找观察问题和每幅图要画的内容。
- [逐图制作表](data/illustrations.csv) 每幅图占一行，可按批次、主题和图别筛选。
- [七上卡牌提示词](docs/card-prompts/README.md) 收录 96 张卡的正反面生图提示词。
- [图解制作规范](docs/production.md) 说明画幅、标注、无水印原图和品牌版的排版要求。
- [《植物细胞》和《裸子植物》样稿](docs/examples.md) 收录两张样图的中文文案、引线位置与构图说明。

## 移动端压缩图与审核目录（Agent / 协作约定）

- **移动端压缩图目录**：`review/images/`（相对仓库根目录），存放全部卡牌的手机清晰版 WebP，命名与原图一致：`<卡号>-front.webp`、`<卡号>-back.webp`（例如 `review/images/004-1-front.webp`）。
- **压缩规格**：750px 宽、WebP（`-sharp_yuv`、默认 `q=76`、单张上限 `160 KB` 自动微调），手机上可清晰看清背面小字与引线；全部 96 张卡（192 幅）均有审核图，总计约 18.5 MiB。全尺寸源图和合成 PNG 统一归档到 Google Drive。重画的 011-1 和 030-1 保留 750 px 宽，审核 WebP 暂以高画质版本入库。
- **审核页面**：`review/index.html`，直接读取 `review/images/` 预览。构建时存在的本地合成 PNG 可从放大视图打开。
- **常用命令**：
  ```sh
  # 压缩单张图片（默认在同目录生成 *.mobile.webp，可用 --out-dir 指定到 review/images）
  node scripts/compress-card.mjs cards/004-1/004-1-front.png --out-dir review/images

  # 压缩单张卡的正反面
  node scripts/compress-card.mjs --card 004-1 --out-dir review/images

  # 全量压缩全部卡牌到 review/images/
  node scripts/compress-card.mjs --all --out-dir review/images

  # 增量压缩并重建分组审核页 review/index.html
  node scripts/build-review.mjs
  ```

## 制作双面收藏卡

正面插画和固定文字分层制作。系列名、中英文标题与编号由脚本合成。背面省去系列名，保留图解和标注。见[收藏卡合成说明](docs/card-composition.md)。

项目内的 [`$biology-card`](.agents/skills/biology-card/SKILL.md) 以「森林秘境 · 裸子植物 · SR · No. 014-1」为基准。新卡默认普通级 N（内部分类），普通卡正反面不印 N 或任何稀有度徽章；只有已指定的 R、SR、SSR 才在两面标注等级。正面采用深松绿标本画，背面采用象牙白水彩科普图。收藏卡和 9∶16 单页图鉴分别排版。

在支持仓库技能的 Codex 会话中打开此项目后，可使用以下指令。

> $biology-card 沿用《裸子植物》的版式制作普通 N 卡 13-1《蕨类植物》，以肾蕨为例，正反面各一张。检查两面的编号、版框与标注。

普通卡 001-1 和 SR 卡 014-1 的正反面可在[审核页](review/index.html)查看。独立的原始透明 Logo 可放在本地 `.biology-card-local/logo.png`，该目录已被 Git 忽略。

查看[版式与验收标准](.agents/skills/biology-card/references/style.md)或在仓库根目录用 Node.js 18+ 运行下面的命令，检查示例的两份生图提示词。此命令不生成图片。

```sh
node .agents/skills/biology-card/scripts/brief.cjs .agents/skills/biology-card/examples/001-1.json
```

## 制作计划

| 内容 | 专题 | 计划图数 |
| --- | ---: | ---: |
| 生物和细胞 | 10 | 34 |
| 植物的多样性 | 6 | 19 |
| 动物的多样性 | 9 | 28 |
| 微生物 | 4 | 12 |
| 生物分类 | 1 | 3 |
| **合计** | **30** | **96** |

首批为显微镜、植物细胞、动物细胞、草履虫、蕨类植物和蝗虫，计划 24 幅。其余 24 个专题各 3 幅，共 72 幅。数字表示预计工作量，同一幅图的不同画风、带标识版和无水印版均不重复计数。

收藏卡保留画面中的品牌标识。独立 Logo、二维码和未选用的试稿不在图册中。
