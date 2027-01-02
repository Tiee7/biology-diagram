// 展馆与卡牌目录：首版内容占位数据，后续替换为正式插画与审核文案
const assetConfig = require('./asset-config');

// 卡面统一走微信云托管对象存储（cloud:// 文件 ID），包内不放图
function cdn(path) {
  return assetConfig.url(path);
}

const HALLS = [
  {
    id: 'micro',
    name: '微观秘境',
    tagline: '一滴水里藏着一个王国',
    desc: '显微镜、细胞与单细胞生物',
    open: true,
  },
  {
    id: 'forest',
    name: '森林秘境',
    tagline: '种子与孢子的古老约定',
    desc: '从苔藓、蕨类到种子植物',
    open: true,
  },
  {
    id: 'beasts',
    name: '万兽长廊',
    tagline: '触手、环节与节肢的世界',
    desc: '无脊椎动物的多样形态',
    open: true,
  },
  {
    id: 'hidden',
    name: '隐秘生命馆',
    tagline: '展柜正在布置中…',
    desc: '细菌、真菌与病毒',
    open: false,
  },
];

// 稀有度四档：N 普通 / R 稀有 / SR 珍稀 / SSR 传说
// rate 为基础概率（%），与 rollRarity 的 70/18/9/3 一致
const RARITY = {
  N: { label: 'N', name: '普通', rate: 70, dupFrag: 5, redeem: 20 },
  R: { label: 'R', name: '稀有', rate: 18, dupFrag: 10, redeem: 40 },
  SR: { label: 'SR', name: '珍稀', rate: 9, dupFrag: 30, redeem: 120 },
  SSR: { label: 'SSR', name: '传说', rate: 3, dupFrag: 80, redeem: 300 },
};

const RARITY_ORDER = ['N', 'R', 'SR', 'SSR'];

const CARDS = [
  // ── 微观秘境 ──
  {
    id: 'microscope',
    no: '001-1',
    name: '显微镜',
    latin: 'Microscopium',
    hall: 'micro',
    rarity: 'N',
    glyph: '镜',
    art: cdn('/cards/001-1-front.webp'),
    backArt: cdn('/cards/001-1-back.webp'),
    question: '换成高倍物镜后，视野里的细胞有什么变化？',
    summary: '显微镜让我们看见肉眼看不见的世界。它的放大倍数等于目镜倍数乘物镜倍数；换成高倍物镜后，细胞变大、数量变少，视野也会变暗。',
    points: [
      { term: '目镜', desc: '靠近眼睛的镜头，没有螺纹。' },
      { term: '物镜', desc: '装在转换器上，有螺纹，决定放大倍数。' },
      { term: '载物台', desc: '放置玻片标本的平台。' },
      { term: '反光镜', desc: '把光线反射进镜筒，照亮标本。' },
    ],
    related: ['低倍镜', '高倍镜', '倒像'],
  },
  {
    id: 'eyepiece',
    no: '001-2',
    name: '目镜与物镜',
    latin: 'Ocularis et Objectivum',
    hall: 'micro',
    rarity: 'N',
    glyph: '镜',
    art: cdn('/cards/001-2-front.webp'),
    backArt: cdn('/cards/001-2-back.webp'),
    question: '用 10× 目镜，能放大多少倍？',
    summary: '总放大倍数 = 目镜倍数 × 物镜倍数。目镜靠近眼睛，没有螺纹；物镜装在转换器上，有螺纹，用不同颜色的色环区分倍数。用 10× 目镜配 4×、10×、40× 物镜，分别放大 40 倍、100 倍、400 倍。',
    points: [
      { term: '目镜', desc: '靠近眼睛，没有螺纹，镜身上标着放大倍数。' },
      { term: '物镜', desc: '装在转换器上，有螺纹，色环颜色对应不同倍数。' },
      { term: '总放大倍数', desc: '目镜倍数乘物镜倍数。' },
      { term: '转换器', desc: '转动它，可以更换不同倍数的物镜。' },
    ],
    related: ['低倍镜', '高倍镜', '转换器'],
  },
  {
    id: 'field-of-view',
    no: '001-3',
    name: '低倍与高倍视野',
    latin: 'Campus visus',
    hall: 'micro',
    rarity: 'N',
    glyph: '倍',
    art: cdn('/cards/001-3-front.webp'),
    backArt: cdn('/cards/001-3-back.webp'),
    question: '换成高倍物镜后，视野里的细胞有什么变化？',
    summary: '放大倍数越高，看到的细胞越大，细胞数目越少，视野也越暗。从低倍换到高倍：先把要观察的物像移到视野中央，再转动转换器换上高倍物镜，最后只调细准焦螺旋，直到物像清晰。',
    points: [
      { term: '低倍视野', desc: '细胞小、数目多，视野较亮。' },
      { term: '高倍视野', desc: '细胞大、数目少，视野较暗。' },
      { term: '先移片', desc: '先把物像移到视野中央，再换高倍物镜。' },
      { term: '细准焦螺旋', desc: '换高倍镜后只用它调出清晰物像。' },
    ],
    related: ['洋葱鳞片叶', '高倍物镜', '细准焦螺旋'],
  },
  {
    id: 'inverted-image',
    no: '001-4',
    name: '显微镜倒像',
    latin: 'Imago inversa',
    hall: 'micro',
    rarity: 'N',
    glyph: '倒',
    art: cdn('/cards/001-4-front.webp'),
    backArt: cdn('/cards/001-4-back.webp'),
    question: '玻片上的字母，在显微镜视野里会变成什么样？',
    summary: '显微镜成的是倒像：上下颠倒，左右也相反。玻片上的字母“d”，在视野里看到的是“p”；要让物像移到视野中央，玻片要朝物像所在的方向移动。',
    points: [
      { term: '倒像', desc: '上下颠倒、左右相反，相当于把图像旋转 180°。' },
      { term: '举例', desc: '玻片上的“d”，在视野里看到的是“p”。' },
      { term: '移动方向', desc: '物像偏哪边，玻片就往哪边移，才能移到中央。' },
      { term: '应用', desc: '看到物像偏左上方，就向左上方移动玻片。' },
    ],
    related: ['倒像', '玻片移动', '视野中央'],
  },
  {
    id: 'plant-cell',
    no: '002-1',
    name: '植物细胞',
    latin: 'Cellula vegetabilis',
    hall: 'micro',
    rarity: 'N',
    glyph: '植',
    art: cdn('/cards/002-1-front.webp'),
    backArt: cdn('/cards/002-1-back.webp'),
    question: '大液泡占了中央，细胞核通常在哪里？',
    summary: '植物细胞最外面是细胞壁，起保护和支撑作用。成熟细胞中央有一个大液泡，把细胞核挤到了细胞边缘。',
    points: [
      { term: '细胞壁', desc: '最外层，较坚硬，支持和保护细胞。' },
      { term: '细胞膜', desc: '紧贴细胞壁内侧，控制物质进出。' },
      { term: '液泡', desc: '内含细胞液，成熟时占据细胞中央。' },
      { term: '叶绿体', desc: '光合作用的场所，绿色植物细胞才有。' },
      { term: '细胞核', desc: '遗传的控制中心，常被液泡挤到边缘。' },
    ],
    related: ['洋葱表皮', '叶肉细胞', '根毛细胞'],
  },
  {
    id: 'cell-wall-membrane',
    no: '002-2',
    name: '细胞壁与细胞膜',
    latin: 'Paries et membrana',
    hall: 'micro',
    rarity: 'N',
    glyph: '壁',
    art: cdn('/cards/002-2-front.webp'),
    backArt: cdn('/cards/002-2-back.webp'),
    question: '紧贴细胞壁内侧的那层薄膜是什么？',
    summary: '植物细胞最外面是细胞壁，较坚硬，起保护和支持作用；紧贴细胞壁内侧的是细胞膜，很薄，能控制物质进出。细胞膜紧贴细胞壁，在光学显微镜下通常不易看清。',
    points: [
      { term: '细胞壁', desc: '最外层，较坚硬，保护和支持细胞。' },
      { term: '细胞膜', desc: '紧贴细胞壁内侧，控制物质进出。' },
      { term: '控制物质进出', desc: '让有用的物质进入，把废物排出，不让有害物质随意进入。' },
      { term: '为什么看不清', desc: '细胞膜很薄又紧贴细胞壁，光学显微镜下不易辨认。' },
    ],
    related: ['细胞壁', '细胞膜', '控制物质进出'],
  },
  {
    id: 'leaf-cells',
    no: '002-3',
    name: '叶片里的细胞',
    latin: 'Cellulae folii',
    hall: 'micro',
    rarity: 'N',
    glyph: '叶',
    art: cdn('/cards/002-3-front.webp'),
    backArt: cdn('/cards/002-3-back.webp'),
    question: '一片叶子里，哪些细胞含有叶绿体？',
    summary: '叶片由表皮、叶肉和叶脉组成。叶肉细胞含大量叶绿体，是光合作用的主要场所；表皮细胞排列紧密、一般不含叶绿体，起保护作用；成对的保卫细胞围成气孔，保卫细胞里含有叶绿体。',
    points: [
      { term: '表皮', desc: '叶片最外面，细胞排列紧密，起保护作用。' },
      { term: '叶肉', desc: '含大量叶绿体，是进行光合作用的主要部位。' },
      { term: '叶脉', desc: '含导管和筛管，运输水和无机盐、运输有机物。' },
      { term: '气孔', desc: '由一对半月形的保卫细胞围成，是气体进出的门户。' },
    ],
    related: ['叶肉细胞', '表皮细胞', '气孔'],
  },
  {
    id: 'mesophyll-root-hair',
    no: '002-4',
    name: '叶肉与根毛细胞',
    latin: 'Cellula mesophylli et radicis',
    hall: 'micro',
    rarity: 'N',
    glyph: '毛',
    art: cdn('/cards/002-4-front.webp'),
    backArt: cdn('/cards/002-4-back.webp'),
    question: '叶肉细胞和根毛细胞，哪里长得不一样？',
    summary: '叶肉细胞含大量叶绿体，能进行光合作用；根毛细胞是根尖成熟区表皮细胞向外突起形成的，扩大了根吸收水分和无机盐的面积，它不见光，没有叶绿体。两者都有细胞壁、细胞膜、细胞质、细胞核和液泡。',
    points: [
      { term: '叶肉细胞', desc: '含大量叶绿体，负责光合作用。' },
      { term: '根毛细胞', desc: '表皮细胞向外突起，增大吸收面积。' },
      { term: '无叶绿体', desc: '根毛细胞长在地下不见光，没有叶绿体。' },
      { term: '共同结构', desc: '都有细胞壁、细胞膜、细胞质、细胞核和液泡。' },
    ],
    related: ['根毛细胞', '叶肉细胞', '叶绿体'],
  },
  {
    id: 'animal-cell',
    no: '003-1',
    name: '动物细胞',
    latin: 'Cellula animalis',
    hall: 'micro',
    rarity: 'N',
    glyph: '动',
    art: cdn('/cards/003-1-front.webp'),
    backArt: cdn('/cards/003-1-back.webp'),
    question: '哪一层把细胞内外分开？',
    summary: '动物细胞没有细胞壁，最外层是细胞膜。细胞膜控制物质进出，细胞核是控制中心，细胞质里还有线粒体等结构。',
    points: [
      { term: '细胞膜', desc: '最外层，薄而柔软，控制物质进出。' },
      { term: '细胞质', desc: '细胞膜以内、细胞核以外的部分。' },
      { term: '细胞核', desc: '含有遗传物质，是细胞的控制中心。' },
    ],
    related: ['口腔上皮细胞', '神经细胞', '肌细胞'],
  },
  {
    id: 'animal-cell-structure',
    no: '003-2',
    name: '动物细胞结构',
    latin: 'Structura cellulae animalis',
    hall: 'micro',
    rarity: 'N',
    glyph: '构',
    art: cdn('/cards/003-2-front.webp'),
    backArt: cdn('/cards/003-2-back.webp'),
    question: '动物细胞的细胞膜、细胞质、细胞核分别在哪里？',
    summary: '动物细胞最外层是细胞膜，薄而柔软，控制物质进出；细胞膜以内、细胞核以外的部分是细胞质，能流动，里面有线粒体等结构；细胞核含遗传物质，是细胞的控制中心。动物细胞没有细胞壁、叶绿体和大液泡。',
    points: [
      { term: '细胞膜', desc: '最外层，控制物质进出。' },
      { term: '细胞质', desc: '细胞膜以内、细胞核以外的部分，可以流动。' },
      { term: '细胞核', desc: '含遗传物质，是细胞的控制中心。' },
      { term: '线粒体', desc: '分解有机物、释放能量，是呼吸作用的场所。' },
    ],
    related: ['线粒体', '细胞核', '细胞膜'],
  },
  {
    id: 'oral-epithelial',
    no: '003-3',
    name: '口腔上皮细胞',
    latin: 'Cellula epithelialis oris',
    hall: 'micro',
    rarity: 'N',
    glyph: '口',
    art: cdn('/cards/003-3-front.webp'),
    backArt: cdn('/cards/003-3-back.webp'),
    question: '口腔上皮细胞为什么要在生理盐水里观察？',
    summary: '制作口腔上皮细胞临时装片时，先在载玻片中央滴一滴生理盐水，目的是维持细胞正常形态，防止细胞吸水涨破。刮取口腔内壁细胞后要涂抹均匀、盖上盖玻片，再用碘液染色。',
    points: [
      { term: '生理盐水', desc: '滴加 0.9% 的生理盐水，保持细胞正常形态。' },
      { term: '取材', desc: '用消毒牙签在口腔内侧壁轻刮几下。' },
      { term: '涂抹', desc: '把刮下的细胞在生理盐水滴中涂抹均匀。' },
      { term: '形态', desc: '细胞扁平、形状不规则，没有细胞壁；碘液染色后细胞核更清楚。' },
    ],
    related: ['生理盐水', '临时装片', '细胞核'],
  },
  {
    id: 'nerve-muscle-cells',
    no: '003-4',
    name: '神经与肌细胞',
    latin: 'Cellula nervosa et muscularis',
    hall: 'micro',
    rarity: 'N',
    glyph: '神',
    art: cdn('/cards/003-4-front.webp'),
    backArt: cdn('/cards/003-4-back.webp'),
    question: '神经细胞和肌细胞，外形为什么差这么多？',
    summary: '细胞分化使形态不同的细胞各自承担不同的功能。神经细胞（神经元）具有突起，能接受刺激、传导兴奋；肌细胞呈长梭形或纤维状，能收缩和舒张。形态结构与功能相适应。',
    points: [
      { term: '细胞分化', desc: '由同一来源的细胞形成形态、功能不同的细胞。' },
      { term: '神经细胞', desc: '有许多突起，能感受刺激、传导神经冲动。' },
      { term: '肌细胞', desc: '呈长梭形或纤维状，能收缩、舒张。' },
      { term: '共同点', desc: '都有细胞膜、细胞质、细胞核等结构。' },
    ],
    related: ['神经元', '肌细胞', '细胞分化'],
  },
  {
    id: 'paramecium',
    no: '004-1',
    name: '草履虫',
    latin: 'Paramecium caudatum',
    hall: 'micro',
    rarity: 'R',
    glyph: '草',
    question: '食物颗粒怎样进入草履虫体内？',
    summary: '草履虫是单细胞生物，一个细胞就能完成全部生命活动。它靠纤毛摆动旋转前进，食物由口沟进入，在食物泡中被消化。',
    points: [
      { term: '纤毛', desc: '布满体表，摆动时使身体旋转前进。' },
      { term: '口沟', desc: '食物颗粒由此进入细胞。' },
      { term: '食物泡', desc: '随细胞质流动，其中的食物被消化吸收。' },
      { term: '表膜', desc: '相当于细胞膜，负责呼吸与排出废物。' },
    ],
    related: ['变形虫', '眼虫', '单细胞生物'],
  },
  {
    id: 'cell-division',
    no: '005-1',
    name: '细胞分裂与分化',
    latin: 'Divisio et differentiatio',
    hall: 'micro',
    rarity: 'SR',
    glyph: '裂',
    question: '哪些变化让细胞数目增加，哪些让细胞各有分工？',
    summary: '细胞分裂使细胞数目增多，细胞分化使细胞在形态、结构和功能上发生差异，形成不同的组织。',
    points: [
      { term: '细胞分裂', desc: '一个细胞分成两个，数目增多。' },
      { term: '细胞分化', desc: '细胞形态、结构和功能发生差异。' },
      { term: '组织', desc: '形态相似、结构功能相同的细胞群。' },
    ],
    related: ['染色体', '组织', '器官'],
  },

  // ── 森林秘境 ──
  {
    id: 'moss',
    no: '011-1',
    name: '苔藓植物',
    latin: 'Bryophyta',
    hall: 'forest',
    rarity: 'R',
    glyph: '苔',
    question: '葫芦藓的孢子长在哪里？',
    summary: '苔藓植物有茎和叶的分化，但只有假根，没有真正的根，也没有输导组织，所以通常矮小，生活在阴湿处。',
    points: [
      { term: '孢蒴', desc: '孢子集中生长的地方，长在细长的柄顶端。' },
      { term: '假根', desc: '只有固着作用，没有吸收功能。' },
      { term: '茎和叶', desc: '有分化，但茎中没有导管。' },
    ],
    related: ['葫芦藓', '地钱'],
  },
  {
    id: 'fern',
    no: '012-1',
    name: '蕨类植物',
    latin: 'Pteridophyta',
    hall: 'forest',
    rarity: 'N',
    glyph: '蕨',
    question: '叶背规律排列的褐色小点是什么？',
    summary: '蕨类植物有真正的根、茎、叶，体内有输导组织，比苔藓高大。叶背成排的褐色小点是孢子囊群，里面能产生孢子。',
    points: [
      { term: '孢子囊群', desc: '叶背成排的褐色小点，产生孢子。' },
      { term: '根、茎、叶', desc: '有真正的根，体内有输导组织。' },
      { term: '孢子', desc: '成熟的孢子落在温暖潮湿处能萌发成新植株。' },
    ],
    related: ['肾蕨', '满江红', '卷柏'],
  },
  {
    id: 'gymnosperm',
    no: '014-1',
    name: '裸子植物',
    latin: 'Gymnospermae',
    hall: 'forest',
    rarity: 'SR',
    glyph: '松',
    art: cdn('/cards/014-1-front.webp'),
    backArt: cdn('/cards/014-1-back.webp'),
    question: '种子裸露，外面没有果皮包被。',
    summary: '裸子植物的种子裸露，外面没有果皮包被，不能形成果实。松、杉、柏、银杏、苏铁都是常见的裸子植物。',
    points: [
      { term: '种鳞', desc: '球果上的一片片鳞片，剥开可见种子。' },
      { term: '种子', desc: '裸露着生在种鳞上，没有果皮包被。' },
      { term: '球果', desc: '由许多种鳞组成，是松树的繁殖结构。' },
      { term: '针叶', desc: '细长如针，能减少水分蒸发。' },
    ],
    related: ['油松', '银杏', '苏铁', '水杉'],
  },
  {
    id: 'angiosperm',
    no: '013-1',
    name: '被子植物',
    latin: 'Angiospermae',
    hall: 'forest',
    rarity: 'R',
    glyph: '花',
    question: '番茄的种子外面包着什么？',
    summary: '被子植物的种子外有果皮包被，形成果实。它们有根、茎、叶、花、果实、种子六大器官，是植物界种类最多的一类。',
    points: [
      { term: '果皮', desc: '由子房壁发育而来，包在种子外面。' },
      { term: '果实', desc: '由果皮和种子共同组成。' },
      { term: '花', desc: '被子植物特有的生殖器官。' },
    ],
    related: ['番茄', '桃', '玉米'],
  },
  {
    id: 'seed',
    no: '015-1',
    name: '菜豆与玉米种子',
    latin: 'Semina Phaseoli et Zeae',
    hall: 'forest',
    rarity: 'R',
    glyph: '豆',
    question: '两者主要把营养物质储存在哪里？',
    summary: '菜豆种子的营养物质储存在子叶里，玉米种子的营养物质储存在胚乳里。种子中的胚是新植物的幼体。',
    points: [
      { term: '子叶', desc: '菜豆有两片肥厚的子叶，储存营养。' },
      { term: '胚乳', desc: '玉米种子里储存营养物质的部分。' },
      { term: '胚', desc: '由胚芽、胚轴、胚根和子叶组成，是新植物的幼体。' },
    ],
    related: ['双子叶植物', '单子叶植物', '种皮'],
  },
  {
    id: 'tree-of-life',
    no: '016-1',
    name: '生命之树',
    latin: 'Arbor vitae',
    hall: 'forest',
    rarity: 'SSR',
    glyph: '树',
    question: '所有生物亲缘关系怎样排成一棵树？',
    summary: '生物分类从大到小依次是界、门、纲、目、科、属、种，种是最基本的分类单位。共同特征越多，亲缘关系越近。',
    points: [
      { term: '界、门、纲', desc: '较大的分类等级，包含生物种类多。' },
      { term: '属、种', desc: '较小的分类等级，种是最基本单位。' },
      { term: '共同特征', desc: '共同特征越多，亲缘关系越近。' },
    ],
    related: ['生物分类', '界门纲目科属种', '亲缘关系'],
  },

  // ── 万兽长廊 ──
  {
    id: 'locust',
    no: '021-1',
    name: '蝗虫',
    latin: 'Locusta migratoria',
    hall: 'beasts',
    rarity: 'N',
    glyph: '蝗',
    question: '三对足分别连在哪个身体区域？',
    summary: '蝗虫身体分头、胸、腹三部分。三对足和两对翅都着生在胸部，所以胸部是蝗虫的运动中心。',
    points: [
      { term: '头', desc: '有触角、复眼、单眼和口器，是感觉和取食中心。' },
      { term: '胸', desc: '有三对足、两对翅，是运动中心。' },
      { term: '腹', desc: '有气门，是呼吸和内脏所在。' },
    ],
    related: ['蜻蜓', '蜜蜂', '蜘蛛'],
  },
  {
    id: 'earthworm',
    no: '022-1',
    name: '蚯蚓',
    latin: 'Lumbricus terrestris',
    hall: 'beasts',
    rarity: 'N',
    glyph: '蚓',
    question: '从环带的位置怎样判断哪端是前端？',
    summary: '蚯蚓身体由许多相似的体节构成，属于环节动物。靠近环带的一端是前端，它靠肌肉和刚毛配合蠕动。',
    points: [
      { term: '环带', desc: '身体上一圈光滑肥厚的结构，靠近前端。' },
      { term: '体节', desc: '身体由许多相似的环状体节组成。' },
      { term: '刚毛', desc: '协助运动，使身体能固定在土壤中。' },
    ],
    related: ['沙蚕', '水蛭'],
  },
  {
    id: 'snail',
    no: '023-1',
    name: '蜗牛',
    latin: 'Helix',
    hall: 'beasts',
    rarity: 'R',
    glyph: '蜗',
    question: '蜗牛靠身体的哪一部分移动？',
    summary: '蜗牛属于软体动物，身体柔软，外面有壳。它靠大而平坦的腹足缓慢爬行，受惊时会把身体缩进壳里。',
    points: [
      { term: '腹足', desc: '身体腹面宽大的肌肉部分，用来爬行。' },
      { term: '壳', desc: '保护柔软的身体，受惊时可缩入。' },
      { term: '触角', desc: '前端两对，可感知光线和气味。' },
    ],
    related: ['河蚌', '乌贼', '章鱼'],
  },
  {
    id: 'hydra',
    no: '024-1',
    name: '水螅',
    latin: 'Hydra',
    hall: 'beasts',
    rarity: 'R',
    glyph: '螅',
    question: '触手围在什么结构周围？',
    summary: '水螅属于腔肠动物，身体呈辐射对称，触手围绕着口，用来捕食和防御。环境适宜时，它会长出芽体进行出芽生殖。',
    points: [
      { term: '触手', desc: '围绕在口周围，上有刺细胞，用来捕食。' },
      { term: '口', desc: '位于触手中央，有口无肛门。' },
      { term: '芽体', desc: '无性生殖时长出的小水螅。' },
    ],
    related: ['水母', '海葵', '珊瑚虫'],
  },
  {
    id: 'crucian',
    no: '025-1',
    name: '鲫鱼',
    latin: 'Carassius auratus',
    hall: 'beasts',
    rarity: 'R',
    glyph: '鱼',
    question: '鱼在水里前进时，身体的哪些部位在摆动？',
    summary: '鲫鱼靠躯干和尾部的摆动以及各鳍的协调作用游泳。鳃是它的呼吸器官，侧线能感知水流的方向和速度。',
    points: [
      { term: '尾鳍', desc: '决定前进的方向，提供前进的动力。' },
      { term: '背鳍', desc: '保持鱼体直立，防止侧翻。' },
      { term: '鳃', desc: '呼吸器官，吸收溶解在水中的氧。' },
      { term: '侧线', desc: '感知水流和测定方向。' },
    ],
    related: ['鲤鱼', '鲨鱼', '胸鳍'],
  },
  {
    id: 'frog',
    no: '026-1',
    name: '青蛙',
    latin: 'Rana',
    hall: 'beasts',
    rarity: 'SR',
    glyph: '蛙',
    question: '蝌蚪长成青蛙时，尾和四肢如何变化？',
    summary: '青蛙属于两栖动物。幼体蝌蚪生活在水中，用鳃呼吸；成体用肺呼吸、皮肤辅助，尾消失，长出前后肢。',
    points: [
      { term: '肺', desc: '成体主要呼吸器官，结构简单。' },
      { term: '皮肤', desc: '裸露湿润，能辅助呼吸。' },
      { term: '后肢', desc: '发达，适于跳跃和游泳。' },
      { term: '前肢', desc: '短小，支撑身体。' },
    ],
    related: ['蟾蜍', '大鲵', '蝌蚪'],
  },
];

const HALL_MAP = {};
HALLS.forEach((h) => { HALL_MAP[h.id] = h; });

// 卡面资产库：键为卡面资产 id（visualId）。
// 内容卡通过 visualId 引用一组正反面卡面，多个内容卡可共用同一组卡面，
// 从而把「卡面美术」与「知识内容」解耦，新增内容卡时不必每张都新画卡面。
const VISUALS = {};

function remoteRel(url) {
  if (typeof url !== 'string' || url.indexOf(assetConfig.base) !== 0) {
    return '';
  }
  return url.slice(assetConfig.base.length + 1).split('?')[0];
}

function decorateCard(c, visuals) {
  const out = Object.assign({}, c);
  out.visualId = out.visualId || out.no;
  out.rarityName = RARITY[out.rarity] ? RARITY[out.rarity].name : '';
  const v = visuals && visuals[out.visualId];
  if (v && v.front && v.back) {
    out.art = assetConfig.url(v.front);
    out.backArt = assetConfig.url(v.back);
  }
  return out;
}

CARDS.forEach((c) => {
  c.visualId = c.visualId || c.no;
  c.rarityName = RARITY[c.rarity] ? RARITY[c.rarity].name : '';
  if (c.art && c.backArt) {
    const front = remoteRel(c.art);
    if (front) {
      VISUALS[c.visualId] = {
        front: front,
        back: remoteRel(c.backArt),
      };
    }
  }
});

const CARD_MAP = {};
CARDS.forEach((c) => { CARD_MAP[c.id] = c; });

const OPEN_CARDS = CARDS.filter((c) => HALL_MAP[c.hall] && HALL_MAP[c.hall].open);

// 从远程内容包热更新：原地替换模块导出的数组与字典，所有已 require 的页面立即读到新内容
function reload(data) {
  if (!data || typeof data !== 'object' || !Array.isArray(data.cards)) {
    return false;
  }
  if (data.rarity && typeof data.rarity === 'object') {
    Object.keys(RARITY).forEach((k) => { delete RARITY[k]; });
    Object.assign(RARITY, data.rarity);
  }
  if (Array.isArray(data.rarityOrder)) {
    RARITY_ORDER.splice(0, RARITY_ORDER.length, ...data.rarityOrder);
  }
  if (Array.isArray(data.halls)) {
    HALLS.splice(0, HALLS.length, ...data.halls);
  }
  const visuals = data.visuals && typeof data.visuals === 'object' ? data.visuals : VISUALS;
  const nextCards = data.cards.map((c) => decorateCard(c, visuals));
  CARDS.splice(0, CARDS.length, ...nextCards);
  Object.keys(HALL_MAP).forEach((k) => { delete HALL_MAP[k]; });
  HALLS.forEach((h) => { HALL_MAP[h.id] = h; });
  Object.keys(CARD_MAP).forEach((k) => { delete CARD_MAP[k]; });
  CARDS.forEach((c) => { CARD_MAP[c.id] = c; });
  OPEN_CARDS.splice(0, OPEN_CARDS.length, ...CARDS.filter((c) => HALL_MAP[c.hall] && HALL_MAP[c.hall].open));
  return true;
}

function getHall(id) {
  return HALL_MAP[id] || null;
}

function getCard(id) {
  return CARD_MAP[id] || null;
}

function cardsOfHall(hallId) {
  return OPEN_CARDS.filter((c) => c.hall === hallId);
}

module.exports = {
  HALLS,
  RARITY,
  RARITY_ORDER,
  CARDS,
  OPEN_CARDS,
  VISUALS,
  getHall,
  getCard,
  cardsOfHall,
  reload,
};
