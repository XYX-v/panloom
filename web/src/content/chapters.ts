export type Lang = "zh" | "en";
export type Bilingual = Record<Lang, string>;

export interface ChapterCopy {
  id: string;
  numeral: string;
  kicker: Bilingual;
  title: Bilingual;
  lead: Bilingual;
  /** What the figure slot will hold once chapter 3 of the work lands. */
  slot: Bilingual;
  wide?: boolean;
  audit?: boolean;
  nav?: boolean;
}

export const HERO = {
  title: {
    zh: "把泛基因组图，\n织成可读的东西",
    en: "Weaving pangenome\ngraphs into something legible",
  },
  lead: {
    zh: "同一套线条语言讲三件事：图怎么建起来、哪里还是盲区、断掉的等位怎么补回去。",
    en: "One line language for three questions: how the graph is built, where it stays blind, and how a broken allele is mended.",
  },
  meta: {
    zh: "PanLoom · 静态展示站",
    en: "PanLoom · a static exhibit",
  },
} satisfies Record<string, Bilingual>;

export const CHAPTERS: readonly ChapterCopy[] = [
  {
    id: "method",
    numeral: "02",
    kicker: { zh: "方法", en: "Method" },
    title: { zh: "三条线：建图、找盲区、补断口", en: "Three threads: build, find the gap, mend it" },
    lead: {
      zh: "M0 把组装体织进一张图，M1 指出图覆盖不到的位置，M2 用图上的邻近等位把缺口补齐。三件事共用同一份坐标和同一套线。",
      en: "M0 weaves assemblies into one graph, M1 points at the places the graph cannot reach, M2 refills the hole from neighbouring alleles. All three share one coordinate space and one set of lines.",
    },
    slot: {
      zh: "数据流图：M0 → M1 → M2，贯穿全章的横向骨架",
      en: "Data-flow spine: M0 → M1 → M2 across the section",
    },
    wide: true,
    nav: true,
  },
  {
    id: "graph",
    numeral: "03",
    kicker: { zh: "图", en: "Graph" },
    title: { zh: "一张图里的十八个基因组", en: "Eighteen genomes in one drawing" },
    lead: {
      zh: "E. coli 的十八株组装体与人类 C4 区域都能缩放到单个节点。点一个结，它告诉你自己属于哪条路径、承不承载某个等位。",
      en: "Eighteen E. coli assemblies and the human C4 region both zoom to a single node. Click a knot and it says which path it belongs to and which allele it carries.",
    },
    slot: {
      zh: "主图：可缩放图视图 + 着色模式切换（真实区域数据）",
      en: "Main figure: zoomable graph plus colour-mode switch on real region data",
    },
    wide: true,
    nav: true,
  },
  {
    id: "m2",
    numeral: "04",
    kicker: { zh: "M2 · 等位补全", en: "M2 · allele imputation" },
    title: { zh: "把断掉的纬线接回去", en: "Mending the broken weft" },
    lead: {
      zh: "留一个体、留一段位点，看模型能把多少可见位点补对。横轴是图上一眼能看到的位点比例，纵轴是补全准确度；稀有位点仍然输给最近邻，这一点不藏。",
      en: "Hold out one individual and a block of sites, then ask how many visible sites come back correct. The horizontal axis is the share of sites the graph shows; the vertical axis is accuracy. On rare sites the nearest neighbour still wins, and that stays on the page.",
    },
    slot: {
      zh: "主图：可见位点比例 vs 准确度曲线，按稀有/中频/常见分层",
      en: "Main figure: visible-site share versus accuracy, stratified by allele frequency",
    },
    nav: true,
  },
  {
    id: "m1",
    numeral: "05",
    kicker: { zh: "M1 · 盲区", en: "M1 · blind spots" },
    title: { zh: "先证明盲区不是假象", en: "First prove the blind spot is real" },
    lead: {
      zh: "用 HG002 的 GIAB 真值检验盲区预测，再把队列规模、事件类型、邻域召回逐个排除。剩下的数字才写进结论。",
      en: "Blind-spot prediction is tested against the GIAB truth set for HG002, then cohort size, event type, and neighbourhood recall are ruled out one at a time. Only what survives is written down.",
    },
    slot: {
      zh: "主图：审计四步的小图组 + 三个终值（indel / SNV / 合计）",
      en: "Main figure: four audit steps plus the three final numbers",
    },
    nav: true,
  },
  {
    id: "ecoli",
    numeral: "06",
    kicker: { zh: "E. coli", en: "E. coli" },
    title: { zh: "同一个问题，换一个物种再问一次", en: "The same question, asked in another species" },
    lead: {
      zh: "区间覆盖用 GBDT，基因块用 MLP，再和众数、重复序列、Mash 距离逐一对照。换物种不是换故事，是把同一把尺子挪到别处量。",
      en: "Interval coverage with GBDT, gene blocks with an MLP, each checked against majority, repeat content, and Mash distance. Changing species does not change the story; it moves the same ruler somewhere else.",
    },
    slot: {
      zh: "三块并置：覆盖 AUROC、基因块准确度、Mash 对照",
      en: "Three panels: coverage AUROC, gene-block accuracy, Mash comparison",
    },
    nav: true,
  },
  {
    id: "honest",
    numeral: "07",
    kicker: { zh: "审计", en: "Audit" },
    title: { zh: "输了的地方也留在这里", en: "The places we lose stay on the page" },
    lead: {
      zh: "没有部署的模型、没有通过的配对检验、泄漏检查清单、以及这些结论的边界。删掉它们会让前面的数字变得不可信。",
      en: "Models that were never deployed, paired tests that did not clear zero, the leakage checklist, and the limits of every claim above. Removing them would make the numbers above less believable, not more.",
    },
    slot: {
      zh: "失败模型表 + 部署规则 + 局限清单",
      en: "Failed models table, deployment rules, limits",
    },
    audit: true,
    nav: true,
  },
  {
    id: "reproduce",
    numeral: "08",
    kicker: { zh: "复现", en: "Reproduce" },
    title: { zh: "从命令到你屏幕上的这张图", en: "From the command to the figure on your screen" },
    lead: {
      zh: "数据字典、环境、命令、Actions 记录与版本。GBZ 实体只在 Actions 里生成，不在仓库里；这一点写在最前面。",
      en: "Data dictionary, environment, commands, Actions records, and versions. GBZ artifacts are produced in Actions only and are never committed — stated up front.",
    },
    slot: {
      zh: "命令块 + 数据字典表 + 版本与 CHANGELOG",
      en: "Command blocks, data dictionary, versions and changelog",
    },
    nav: true,
  },
];

export const COLOPHON = {
  title: { zh: "这页本身", en: "About this page" },
  body: {
    zh: "所有数字在构建时从 results/ 与 web/public/ 的 JSON 读出，页面里没有一处手写。图用 Canvas 与 SVG 直接绘制，不引图表库。",
    en: "Every number is read from the JSON under results/ and web/public/ at build time; none is typed by hand. Figures are drawn with Canvas and SVG, without a charting library.",
  },
  links: [
    { label: { zh: "代码仓库", en: "Repository" }, href: "https://github.com/XYX-v/panloom" },
    { label: { zh: "版本记录", en: "Changelog" }, href: "https://github.com/XYX-v/panloom/blob/master/CHANGELOG.md" },
  ],
} as const;
