import type { PanelId } from "../app/prefs";
import type { BottomKind } from "./types";
import type { RailSection } from "./ui/benchUi";

/** Bump this when the tour content changes so returning visitors see it once. */
export const GUIDE_ID = "full-1";

export type GuideStep = {
  id: string;
  target: string;
  title: { zh: string; en: string };
  body: { zh: string; en: string };
  rail?: RailSection;
  panel?: PanelId;
  bottom?: BottomKind;
};

export const GUIDE_STEPS: GuideStep[] = [
  {
    id: "start",
    target: "",
    title: { zh: "工作台导览", en: "Workbench guide" },
    body: {
      zh: "这是泛基因组图工作台。顶栏、左栏、图、底栏、右侧详情是连在一起的。数字只来自已加载 JSON，不是临床结论。随时点「跳过」。",
      en: "This is the pangenome graph workbench. Top bar, rail, graph, dock, and inspector stay linked. Numbers come from loaded JSON — not clinical. Skip anytime.",
    },
  },
  {
    id: "home",
    target: ".wordmark",
    title: { zh: "PanLoom 标志", en: "PanLoom mark" },
    body: {
      zh: "点 P / PanLoom 回到封面页。工作台本身是单页；区段、选中、对照都写在 URL 里，刷新不会丢。",
      en: "The mark goes back to the cover. The workbench is one page; region and selection live in the URL, so refresh keeps them.",
    },
  },
  {
    id: "side-toggle",
    target: ".bench__side-toggle",
    title: { zh: "收起 / 展开左栏", en: "Collapse / expand the rail" },
    body: {
      zh: "最左侧这个按钮只开关左栏，不改区段。窄屏时左栏默认收起，可再点开。",
      en: "This button only folds the left column. It does not change the region. On a narrow window the rail starts closed.",
    },
  },
  {
    id: "region",
    target: "[data-guide=region]",
    panel: "look",
    rail: "data",
    title: { zh: "区段菜单", en: "Region menu" },
    body: {
      zh: "切换 C4、MHC-II、AMY1、LPA、KIR、CFH 或大肠杆菌示例。每个窗口有自己的图和矩阵。人类窗口没有 SAMPLE→单倍型对照表，也没有拷贝数。",
      en: "Switch C4, MHC-II, AMY1, LPA, KIR, CFH, or the E. coli example. Each window has its own graph and matrix. Human windows have no SAMPLE map and no copy numbers.",
    },
  },
  {
    id: "search",
    target: "[data-guide=search]",
    title: { zh: "搜索", en: "Search" },
    body: {
      zh: "搜基因、节点、单倍型或坐标。人类可试 C4A、HG002#1、chr6:31980000；大肠杆菌用 eae、lacZ。没有匹配会提示，不会假装跳转。Ctrl+K 打开命令面板，/ 聚焦搜索。",
      en: "Search a gene, node, haplotype, or coordinate. Human examples: C4A, HG002#1, chr6:31980000. E. coli: eae, lacZ. No match means no jump. Ctrl+K is the command palette; / focuses search.",
    },
  },
  {
    id: "workflow",
    target: "[data-guide=workflow]",
    panel: "look",
    title: { zh: "看图 / 补全 / 审计 / 结果", en: "Look / Impute / Audit / Results" },
    body: {
      zh: "四个工作流会带动左栏和底栏：看图→图层+矩阵；补全→模型；审计→对账；结果→决策计数。点了会有「刚才」提示，不是空白切换。",
      en: "Four workflows drive the rail and dock: Look → layers + matrix; Impute → models; Audit → reconcile; Results → decision counts. A toast confirms the switch.",
    },
  },
  {
    id: "demo",
    target: "[data-guide=demo]",
    panel: "look",
    title: { zh: "演示 与 重置", en: "Demo and Reset" },
    body: {
      zh: "「演示」按固定步骤轮播已有选中（快捷键 D），再点变成「暂停」。「重置」（R）清选中、对照和缩放，不改区段、不改数据。",
      en: "Demo (D) walks fixed existing selections; it becomes Pause. Reset (R) clears selection, compare, and zoom. It does not change the region or reload data.",
    },
  },
  {
    id: "share",
    target: "[data-guide=share]",
    title: { zh: "分享、导出、快捷键", en: "Share, export, shortcuts" },
    body: {
      zh: "分享复制当前 URL 会话。导出可选 PNG / SVG / CSV / 会话包 / eval-m2，只打包已加载内容。问号打开快捷键表，可从那里再看一遍本导览。",
      en: "Share copies the URL session. Export writes PNG, SVG, CSV, a session pack, or eval-m2 from loaded files only. ? opens shortcuts; you can replay this guide from there.",
    },
  },
  {
    id: "prefs",
    target: "[data-guide=prefs]",
    title: { zh: "语言、主题、详情、更多", en: "Language, theme, inspector, more" },
    body: {
      zh: "地球仪切中/英。太阳/月亮切白天/夜间。右侧面板按钮开关详情栏。窄屏时这些收进「更多」菜单，功能一样。",
      en: "Globe switches zh/en. Sun/moon switches light/dark. The right-panel button folds the inspector. On a narrow window these live under More.",
    },
  },
  {
    id: "rail",
    target: "[data-guide=rail]",
    panel: "look",
    rail: "tasks",
    title: { zh: "七条轨", en: "Seven rails" },
    body: {
      zh: "任务、数据、图层、路径、模型、对账、导出。再点当前轨会收起左栏。Alt+1…7 也可切换。下面几步会逐个打开。",
      en: "Tasks, Data, Layers, Paths, Models, Audit, Export. Clicking the current rail collapses the column. Alt+1…7 also switches. The next steps open each one.",
    },
  },
  {
    id: "tasks",
    target: "[data-guide=side]",
    panel: "look",
    rail: "tasks",
    title: { zh: "任务", en: "Tasks" },
    body: {
      zh: "「选一个分叉节点」选当前图里最长的非主干节点，不是写死的 SAMPLE。「打开对照」挑两条有观测等位的单倍型，不会用 thread_0 冒充矩阵行。",
      en: "Pick a fork selects the longest non-backbone node on this graph — not a hardcoded SAMPLE. Open compare picks two haplotypes with observed alleles, never thread_0 as a matrix row.",
    },
  },
  {
    id: "data",
    target: "[data-guide=side]",
    panel: "look",
    rail: "data",
    title: { zh: "数据", en: "Data" },
    body: {
      zh: "GBZ / SV 切换构图来源。有第二参考时才出现 GRCh38 / CHM13；没有就只显示当前参考名。大肠杆菌没有人类参考单选。",
      en: "GBZ / SV switches the graph source. GRCh38 / CHM13 radios appear only when a second reference exists; otherwise the current name is shown. E. coli has no human-reference radios.",
    },
  },
  {
    id: "layers",
    target: "[data-guide=side]",
    panel: "look",
    rail: "layers",
    title: { zh: "图层", en: "Layers" },
    body: {
      zh: "着色：默认 / 占用 / 盲区。没有占用或盲区分数的按钮是灰的，点了会说明原因。幽灵路径、隔离选中路径也在这里。",
      en: "Colour: default, occupancy, or blind-spot. Disabled modes say why. Ghost paths and isolate-selected also live here.",
    },
  },
  {
    id: "haps",
    target: "[data-guide=side]",
    panel: "look",
    rail: "haps",
    title: { zh: "路径", en: "Paths" },
    body: {
      zh: "列出当前图上的走法/单倍型。点一行会同步图和矩阵。thread 名不是矩阵单倍型；SAMPLE 未映射，不要把路径名当成样本 ID。",
      en: "Lists walks or haplotypes on this graph. A click links graph and matrix. Thread names are not matrix haplotypes; SAMPLE is unmapped — a path name is not a sample ID.",
    },
  },
  {
    id: "models",
    target: "[data-guide=side]",
    panel: "impute",
    rail: "models",
    title: { zh: "模型", en: "Models" },
    body: {
      zh: "人类 M2 是冻结的 attention_v2，稀有位点 0.495 低于最近邻，没有现场重训。大肠杆菌页不显示人类 M2。数字与结果页、底栏分数一致。",
      en: "Human M2 is frozen attention_v2. Rare-site 0.495 still loses to nearest neighbour; nothing is retrained here. The E. coli page hides human M2. Numbers match Results and the score dock.",
    },
  },
  {
    id: "audit",
    target: "[data-guide=side]",
    panel: "audit",
    rail: "audit",
    bottom: "reconcile",
    title: { zh: "对账", en: "Audit" },
    body: {
      zh: "图 vs 矩阵的五类计数来自 JSON。可筛「仅图」等类别。失败列表、气泡表在底栏对应页签。",
      en: "Five graph-vs-matrix counts come from JSON. Filter graph-only and other classes. Failures and bubbles have their own dock tabs.",
    },
  },
  {
    id: "export-rail",
    target: "[data-guide=side]",
    panel: "results",
    rail: "export",
    title: { zh: "导出（左栏）", en: "Export (rail)" },
    body: {
      zh: "和顶栏导出同一套动作：图 PNG/SVG、矩阵 CSV、对账、会话包。没有的文件不会假装生成。",
      en: "Same actions as the top Export menu: graph PNG/SVG, matrix CSV, reconcile, session pack. Missing files are not invented.",
    },
  },
  {
    id: "tools",
    target: "[data-guide=tools]",
    panel: "look",
    rail: "layers",
    title: { zh: "图工具条", en: "Graph toolbar" },
    body: {
      zh: "总览 / 链 / 气泡 / 节点改窗口（快捷键 1–4）。布局、参考、幽灵、隔离、放大缩小、适配、对准选中都在这一条。坐标只读，来自当前切片。",
      en: "Overview / chain / bubble / node change the window (keys 1–4). Layout, reference, ghosts, isolate, zoom, fit, and zoom-to-selection sit here. Coordinates are read-only from the current slice.",
    },
  },
  {
    id: "canvas",
    target: "[data-guide=canvas]",
    panel: "look",
    title: { zh: "图", en: "Graph" },
    body: {
      zh: "拖动画布，滚轮缩放。点节点会写到 URL、矩阵和详情。占用色来自 GBZ 走法或大肠构图节点；没有就不要当成拷贝数。",
      en: "Drag to pan, wheel to zoom. Clicking a node writes the URL, matrix, and inspector. Occupancy comes from GBZ walks or E. coli construction nodes — it is not copy number.",
    },
  },
  {
    id: "dock",
    target: "[data-guide=dock]",
    panel: "look",
    bottom: "matrix",
    title: { zh: "底栏", en: "Dock" },
    body: {
      zh: "矩阵、单倍型、节点、对账位点、失败、气泡、分数。矩阵上全部 / 难位 / k=100 只改强调，不改底层计数。点格子打开详情。没有 HG002 行时不会出现空芯片。双击页签条可最大化。",
      en: "Matrix, haplotypes, nodes, reconcile sites, failures, bubbles, scores. All / hard / k=100 only restyle cells; they do not change packet counts. Click a cell for detail. The HG002 chip hides when that row is absent. Double-click the tab bar to maximize.",
    },
  },
  {
    id: "inspector",
    target: "[data-guide=inspector]",
    panel: "look",
    title: { zh: "详情", en: "Inspector" },
    body: {
      zh: "详情 / 对照 / 基因 / 书签。决策格会写可补/稀有/缺，并标明不是临床结论。对照是两条有观测等位的单倍型。",
      en: "Detail / compare / genes / bookmarks. Decision cells show imputable / rare / absent and say this is not clinical. Compare uses two haplotypes with observed alleles.",
    },
  },
  {
    id: "status",
    target: "[data-guide=status]",
    title: { zh: "状态栏", en: "Status bar" },
    body: {
      zh: "构图来源、节点/单倍型/位点数、以及「刚才」最后一条提示。决策窗口会显示协议计数。点状态栏也可开关详情。",
      en: "Graph source, node / haplotype / site counts, and the last toast under Just now. Decision windows show protocol counts. The bar can also toggle the inspector.",
    },
  },
  {
    id: "done",
    target: "",
    panel: "look",
    rail: "tasks",
    bottom: "matrix",
    title: { zh: "可以开始了", en: "You can start" },
    body: {
      zh: "快捷键 ? 随时再打开说明。帮助里可以重新看本导览。跳过或完成后不会再自动弹出，除非清站点数据。",
      en: "? opens shortcuts anytime. Help can replay this guide. After skip or finish it will not auto-open again unless site data is cleared.",
    },
  },
];
