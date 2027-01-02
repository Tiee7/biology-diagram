# 收藏卡源图与合成

生成画面与固定排字分开。按[归档规则](image-archive.md)保存源图、成品和所用资料的版本。

| 项目 | 正面 | 背面 |
| --- | --- | --- |
| 生图 | 主体插画、背景、属于科学对象的细节 | 科普正文、图解、标注、引线 |
| 合成 | 系列名、中文标题、英文标题、编号、边框、Logo | 中文标题、编号、边框、Logo |
| 等级 | 根据资料叠加指定等级，普通 N 卡留纸纹 | 同正面 |
| 省略 | | 系列名、英文标题 |

成品画布为 982 × 1602 px。正面系列名左对齐至 x 212，位于 y 85 附近，双语标题的中心分别为 (491, 1201) 和 (491, 1314)。背面中文标题左对齐至 x 57，位于 y 105 附近，源图知识句从下方开始。编号左对齐至 x 135，位于 y 1490 附近。两面 Logo 的右下锚点为 (864, 1530)。

## 生图时保留出血

新源图从一开始按 **1054 × 1674 px 含出血画幅**构图，四边各留 36 px 给连续的底色和纸纹。正面用深松绿纸纹，背面用象牙白纸纹。中心仍是 **982 × 1602 px** 裁切区。主体、科普文字和引线都排在裁切区内，不在源图上画裁切线或色块。如果生图工具只能输出近似比例，合成脚本按比例居中适配到约定画幅，输出尺寸仍按下表。

保存含出血的完整源图。合成时加 `--source-bleed`，这时裁切版取中心区域，印刷版保留源图四边。两个版本的标题、编号、边框和 Logo 相对裁切线的位置一致。

## 合成裁切版

需要 Node.js 18+、ImageMagick 7 的 `magick` 命令和两款本地字体。字体可通过命令参数指定，默认用 `.biology-card-local/fonts/gbsn00lp.ttf` 与 `.biology-card-local/fonts/EBGaramond-Regular.ttf`。前者可取自 [AR PL SungtiL GB](https://github.com/deepin-community/fonts-arphic-gbsn00lp)，后者可取自 [EB Garamond](https://github.com/google/fonts/tree/main/ofl/ebgaramond)，下载的可变 TTF 也可以通过 `--latin-font` 使用。把项目原始透明 Logo 放在 `.biology-card-local/logo.png`，也可以传 `--logo`。

从仓库根目录运行。先把无固定文字的正、背面源稿分别保存为示例中的 `-front-art.png` 和 `-back-art.png`。正反面共用同一份资料 JSON。

```sh
npm install --prefix scripts/card-compositor

node .agents/skills/biology-card/scripts/brief.cjs .agents/skills/biology-card/examples/001-1.json

node scripts/compose-card.mjs --card .agents/skills/biology-card/examples/001-1.json \
  --art .biology-card-local/001-1-front-art.png --side front --source-bleed

node scripts/compose-card.mjs --card .agents/skills/biology-card/examples/001-1.json \
  --art .biology-card-local/001-1-back-art.png --side back --source-bleed
```

上述两条合成命令分别生成 `cards/001-1/001-1-front.png` 和 `cards/001-1/001-1-back.png`。审核页使用这两个裁切版生成 WebP。

`--side back` 合成背面。默认写到 `cards/<卡号>/<卡号>-<面>.png`，也可用 `--out` 指定位置。`--frame` 可使用同尺寸的 SVG 边框。无出血的旧源图继续用原命令，省略 `--source-bleed`。旧版正面可以用 `frontArtScale` 调整插画留白，例如 [001-4](../.agents/skills/biology-card/examples/001-4.json) 使用 `0.93`。含出血的新源图直接以生成时的构图为准。

## 印刷出血

正反面统一四边各 **3 mm 出血**。以 **300 DPI** 导出，四边各向上取整为 **36 px**。

| 文件 | 尺寸 | 用途 |
| --- | --- | --- |
| `<卡号>-<面>.png` | 982 × 1602 px | 裁切成品、审核和屏幕展示 |
| `<卡号>-<面>-print.png` | 1054 × 1674 px | 含出血印刷文件 |

从印刷文件四边各裁掉 36 px，得到 982 × 1602 px 的成品。正反面裁切位置相同。新源图的出血直接来自生成时预留的纸纹和底色。无出血的旧源图由脚本补边。边框、正文和 Logo 均以裁切尺寸定位。印刷 PNG 内写入 300 DPI 分辨率，交付时同时注明裁切尺寸和出血。

### 导出正反面印刷版

用与裁切版相同的**源图和资料 JSON**，在正反面命令中分别加 `--print`。

```sh
node scripts/compose-card.mjs --card .agents/skills/biology-card/examples/001-1.json \
  --art .biology-card-local/001-1-front-art.png --side front --source-bleed --print

node scripts/compose-card.mjs --card .agents/skills/biology-card/examples/001-1.json \
  --art .biology-card-local/001-1-back-art.png --side back --source-bleed --print
```

输出为 `cards/001-1/001-1-front-print.png` 和 `cards/001-1/001-1-back-print.png`。印刷文件的裁切区域从左上偏移 (36, 36) px 开始，宽 982 px，高 1602 px。

### 交付检查

- 核对正反面的裁切版为 982 × 1602 px，印刷版为 1054 × 1674 px、300 DPI。
- 检查四边纸纹连续，裁切线外只有底色与延展纸纹。裁掉出血后，边框、文字、编号和 Logo 的位置与裁切版对齐。
- 对照卡号与面别。把裁切版和印刷版一起存入 Drive 的同一成品版本目录，审核页更新仍使用裁切版。
- 给印厂交付 `-print.png` 时注明每边 3 mm 出血。若印厂提供不同成品尺寸或出血要求，按供应商规格另行确认。
