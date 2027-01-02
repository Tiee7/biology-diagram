# 收藏卡提示词索引

当前提示词覆盖审核台已编号的七年级上册卡片，共 **96 张卡、192 份独立正反面提示词**。

| 板块 | 卡号 | 卡片 | 提示词 |
| --- | --- | ---: | ---: |
| [生物和细胞](07a/01-cells.md) | 001-1 至 010-4 | 34 | 68 |
| [植物的多样性](07a/02-plants.md) | 011-1 至 016-3 | 19 | 38 |
| [动物的多样性](07a/03-animals.md) | 017-1 至 025-3 | 28 | 56 |
| [微生物](07a/04-microorganisms.md) | 026-1 至 029-3 | 12 | 24 |
| [生物分类](07a/05-classification.md) | 030-1 至 030-3 | 3 | 6 |

## 重画时怎么用

1. 找到对应卡号，从文档里复制需要返修的那一面的完整提示词。每次生图只画一面。可参考审核通过的同卡插画或同系列插画局部。
2. 源图按 **1054 × 1674 px** 的含出血画幅构图。四边各 **36 px** 留连续纸纹。需要展示的内容留在 **982 × 1602 px** 的中心裁切区内。显微镜倒像的字母属于观察标本，可以出现在插画中。
3. 正面只画插画和背景。背面按提示词画科普正文、标签、引线和图解，给中文标题和编号留位。系列名、双语正面标题、编号、边框和 Logo 从同一份卡片资料经[合成脚本](../card-composition.md)叠加。内容面省略系列名和英文标题。
4. 对照观察问题检查结构、标签落点与步骤，再用 `--source-bleed` 合成裁切版。印刷时再加 `--print`。源图、成品和印刷版按[图片归档规则](../image-archive.md)保存。

## 按卡号与面别取用

在仓库根目录运行。

```sh
# 只输出 001-4 正面的完整提示词
node scripts/export-card-prompts.cjs --card 001-4 --side front

# 只输出 001-4 背面的完整提示词
node scripts/export-card-prompts.cjs --card 001-4 --side back

# 给资料和批量输出准备本地目录
mkdir -p .biology-card-local

# 导出同一卡的资料 JSON，供合成脚本读取
node scripts/export-card-prompts.cjs --card 001-4 --spec > .biology-card-local/001-4.json

# 导出全册正文 JSON，供批量流程读取
node scripts/export-card-prompts.cjs > .biology-card-local/07a-prompts.json
```

统一资料保存在 [data/card-prompts/07a.json](../../data/card-prompts/07a.json)。修改资料或[通用提示词模板](../../.agents/skills/biology-card/templates)后，运行 `node scripts/export-card-prompts.cjs --write` 刷新上面的五份文档。
