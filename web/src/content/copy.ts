export type Lang = "zh" | "en";
export type Bilingual = Record<Lang, string>;

export const SITE_TITLE = {
  zh: "PanLoom · C4 泛基因组图工作台",
  en: "PanLoom · C4 pangenome graph workbench",
} satisfies Bilingual;

export const HERO = {
  kicker: { zh: "泛基因组图工作台", en: "Pangenome graph workbench" },
  title: { zh: "C4 泛基因组图工作台", en: "C4 pangenome graph workbench" },
  lead: {
    zh: "在一个窗口上看图、对照单倍型、补全缺失等位、核对接对账。数字只来自 JSON。",
    en: "One window: graph, haplotype compare, imputation, and reconcile. Numbers come only from JSON.",
  },
  start: { zh: "打开工作台", en: "Open workbench" },
  skip: { zh: "看发表数字", en: "Published numbers" },
} satisfies Record<string, Bilingual>;

export const TRIAL = {
  progress: { zh: "任务 {n} / 3", en: "Challenge {n} of 3" },
  undo: { zh: "这一步不能撤销。", en: "This step cannot be undone." },
} satisfies Record<string, Bilingual>;

export const NAV = {
  graph: { zh: "工作台", en: "Workbench" },
  impute: { zh: "做补全", en: "Impute" },
  audit: { zh: "看审计", en: "Audit" },
  results: { zh: "结果", en: "Results" },
  data: { zh: "数据", en: "Data" },
} satisfies Record<string, Bilingual>;

export const BENCH = {
  play: { zh: "演示", en: "Demo" },
  pause: { zh: "暂停", en: "Pause" },
  reset: { zh: "重置", en: "Reset" },
  playing: { zh: "正在演示缩放：总览 → 链 → 气泡 → 节点。再点暂停或重置可停。", en: "Demo zoom: overview → chain → bubble → node. Pause or Reset to stop." },
  cluster: { zh: "聚类", en: "Cluster" },
  exportSession: { zh: "导出会话 zip", en: "Export session zip" },
  zoomSelected: { zh: "缩放到选中", en: "Zoom to selected" },
  resetZoom: { zh: "复位缩放", en: "Reset zoom" },
  collapse: { zh: "收起左栏", en: "Collapse sidebar" },
  expand: { zh: "展开左栏", en: "Expand sidebar" },
  hideBottom: { zh: "收起底栏", en: "Hide bottom" },
  showBottom: { zh: "底栏", en: "Bottom" },
  hideDetail: { zh: "收起详情", en: "Hide detail" },
  showDetail: { zh: "详情", en: "Detail" },
  matrix: { zh: "矩阵", en: "Matrix" },
  haps: { zh: "单倍型表", en: "Haplotypes" },
  nodes: { zh: "节点表", en: "Nodes" },
  sites: { zh: "对账", en: "Reconcile" },
  failures: { zh: "失败", en: "Failures" },
  bubbles: { zh: "气泡", en: "Bubbles" },
  bars: { zh: "分数", en: "Scores" },
  layoutRef: { zh: "主干参考", en: "Layout ref" },
  observedOnly: { zh: "仅观测", en: "Observed only" },
  withImpute: { zh: "含补全", en: "With imputation" },
  none: { zh: "点图上的节点、底栏一行，或搜索 C4A", en: "Click a graph node, a matrix row, or search C4A" },
  selection: { zh: "选中详情", en: "Selection" },
  canvasHint: { zh: "拖动画布平移 · 滚轮缩放 · 单击选节点", en: "Drag to pan · wheel to zoom · click a node" },
  done: { zh: "已经走完 C4 案例。可再点演示或换区段。", en: "C4 case finished. Run Demo again or switch region." },
  search: { zh: "C4A、HG002#1 或 chr:pos", en: "C4A, HG002#1, or chr:pos" },
  copyView: { zh: "复制视图链接", en: "Copy view link" },
  copiedView: { zh: "已复制视图", en: "View copied" },
  isolate: { zh: "只看选中路径", en: "Isolate path" },
  ghosts: { zh: "8 浅带", en: "8 faint tubes" },
  blocks: { zh: "色块", en: "Blocks" },
  tubes: { zh: "管道", en: "Tubes" },
  help: { zh: "快捷键", en: "Keys" },
  caseHide: { zh: "收起案例", en: "Hide case" },
  caseShow: { zh: "案例", en: "Case" },
  shownOf: { zh: "显示 {n} / {total}", en: "Showing {n} / {total}" },
  pathNote: { zh: "路径=气泡成员，非 GBZ walk", en: "path = bubble members, not a GBZ walk" },
  pathNoteGbz: { zh: "threads≠haplotypes · join=GRCh38 pos · SAMPLE not mapped · thread_i 不是样本 ID · 分叉 so 是插值不是 rGFA SO", en: "threads≠haplotypes · join=GRCh38 pos · SAMPLE not mapped · thread_i is not a sample ID · fork so is interpolated, not rGFA SO" },
  pathNoteEcoli: { zh: "大肠杆菌走法是构图 GAF 有序节点", en: "E. coli walks are ordered construction GAF nodes" },
  threads: { zh: "GBWT thread", en: "GBWT thread" },
  graphSv: { zh: "SV 示意", en: "SV schematic" },
  graphGbz: { zh: "GBZ 窗口", en: "GBZ window" },
  loading: { zh: "加载中…", en: "Loading…" },
  fetchFailed: { zh: "加载失败", en: "Fetch failed" },
  notClinical: { zh: "不能用于临床", en: "not for clinical use" },
  noM1: { zh: "本节点无预计算分数", en: "no precomputed score for this node" },
  palette: { zh: "命令面板", en: "Command palette" },
  limit: {
    zh: "数字只从 JSON 读出。稀有位点注意力 v2 仍输给最近邻。M1 是 HG002 自召回，不是群体覆盖。",
    en: "Numbers come only from JSON. Rare-site attention v2 still loses to NN. M1 is HG002 self-recall, not coverage.",
  },
} satisfies Record<string, Bilingual>;

export const CASE = {
  fork: { zh: "看分叉", en: "Fork", prompt: { zh: "现在请：点图上的一个分叉", en: "Now: click a fork on the graph" } },
  matrix: { zh: "联动矩阵", en: "Link matrix", prompt: { zh: "现在请：看底栏矩阵该列高亮，或再点一列", en: "Now: see that matrix column light up, or click a column" } },
  compare: { zh: "对照两条单倍型", en: "Compare two", prompt: { zh: "现在请：点矩阵两行，对照两条路径", en: "Now: click two matrix rows to compare haplotypes" } },
  impute: { zh: "点格补全", en: "Impute a cell", prompt: { zh: "现在请：点一个斜线格补全未知等位", en: "Now: click a hatched cell to impute" } },
  reconcile: { zh: "对账", en: "Reconcile", prompt: { zh: "现在请：着色选对账，点一类看位点", en: "Now: colour by Reconcile and click a category" } },
  export: { zh: "导出", en: "Export", prompt: { zh: "现在请：导出 PNG、CSV 或复制复现命令", en: "Now: export PNG, CSV, or copy the command" } },
} as const;

export const TASKS = {
  graph: {
    id: "task-graph",
    title: { zh: "点一条分叉，看它从哪里来、往哪里去", en: "Click a fork and see where it joins again" },
    lead: {
      zh: "主画布是真实窗口，不是示意。换区段、换着色、滚轮缩放。点节点看长度、邻接和基因。",
      en: "The canvas is a real window, not a schematic. Switch region and colour, scroll to zoom, click a node for length and neighbours.",
    },
    idle: { zh: "还没有选中节点。点一个色块。", en: "No node selected. Click a block." },
    result: {
      zh: "这个窗口有 {nodes} 个节点、{edges} 条边。选中 {id}，{length} bp，入 {ins} / 出 {outs}。分叉是图结构，不是着色装饰。",
      en: "This window has {nodes} nodes and {edges} edges. Selected {id}, {length} bp, in {ins} / out {outs}. Forks are graph structure, not decoration.",
    },
    next: { zh: "下一步：做补全", en: "Next: impute" },
  },
  impute: {
    id: "task-impute",
    title: { zh: "挡住一部分位点，看三种方法怎么补", en: "Mask some sites and watch three methods fill them" },
    lead: {
      zh: "选区段和个体，切换遮蔽 5 / 20 / 50%，在众数、最近邻、注意力 v2 之间切换。实心是观测，斜线是预测。",
      en: "Pick a region and a haplotype, switch 5 / 20 / 50% masking, and majority / nearest neighbour / attention v2. Solid cells were observed; hatched cells were predicted.",
    },
    result: {
      zh: "结果：{mask} 随机遮蔽下，{method} 合池准确率 {pooled}。稀有位点注意力 v2 为 {rareV2}，仍低于最近邻 {rareNn}（n={rareN}）。",
      en: "Result: at {mask} random masking, {method} pooled accuracy is {pooled}. On rare sites attention v2 is {rareV2}, still below nearest neighbour {rareNn} (n={rareN}).",
    },
    next: { zh: "下一步：看审计", en: "Next: audit" },
  },
  audit: {
    id: "task-audit",
    title: { zh: "把队列频率拿掉，或只看 indel / SNV", en: "Drop cohort frequency, or split indel from SNV" },
    lead: {
      zh: "M1 的高分有时来自队列能看见的频率，而不是线性盲区。切换轴，条形和数字一起动。这是 HG002 自召回。",
      en: "A high M1 score can come from cohort frequency rather than a linear blind spot. Switch the axis; bars and numbers move together. This is HG002 self-recall.",
    },
    resultFreq: {
      zh: "结果：含队列频率时 GBDT AUROC {withFreq}，去掉频率特征后 {minusFreq}，低于类型基线 {typeSnp}。图侧模型因此未按覆盖度部署。",
      en: "Result: GBDT AUROC is {withFreq} with cohort frequency and {minusFreq} without it, below the type baseline {typeSnp}. The graph-side model is not deployed as coverage.",
    },
    resultType: {
      zh: "结果：indel GBDT {indel}（已部署），SNV {snv}（配对区间含 0，未部署），合池 A+D {ad}。这是 HG002 单样本自召回，不是群体覆盖度。",
      en: "Result: indel GBDT {indel} (deployed), SNV {snv} (paired interval includes 0, not deployed), pooled A+D {ad}. This is HG002 self-recall, not population coverage.",
    },
    next: { zh: "下一步：看结果", en: "Next: results" },
  },
} as const;

export const RESULTS = {
  title: { zh: "发表分数", en: "Published scores" },
  lead: {
    zh: "合池、分层、自召回与未部署模型。数字只从 JSON 读出。",
    en: "Pooled scores, bins, self-recall, and undeployed models. Numbers come only from JSON.",
  },
} satisfies Record<string, Bilingual>;

export const DATA = {
  title: { zh: "发表用 JSON", en: "Published JSON" },
  lead: {
    zh: "只读静态文件，与工作台同一份数字。点端点预览，复制 Pages 上的 curl。没有上传，没有服务端训练。",
    en: "Read-only static files, the same numbers as the workbench. Preview an endpoint and copy the Pages curl. No upload, no server-side training.",
  },
} satisfies Record<string, Bilingual>;

export const COLOPHON = {
  title: { zh: "关于", en: "About" },
  body: {
    zh: "数字来自 results/ 与 web/public JSON。研究与教学用途，不能用于临床决策。",
    en: "Numbers come from results/ and web/public JSON. Research and teaching only; not for clinical decisions.",
  },
};

export const REPRO_CMD = `python -m panloom eval-m2
python -m panloom export-demo`;

export const PAGES_ORIGIN = "https://xyx-v.github.io/panloom";
