import type { PanelId } from "../app/prefs";
import type { BottomKind } from "./types";
import type { InspectorTab, RailSection } from "./ui/benchUi";

/** Bump when tour content changes so returning visitors see it once. */
export const GUIDE_ID = "live-1";

export type GuideAction =
  | { type: "click"; sel: string; optional?: boolean; after?: number }
  | { type: "type"; sel: string; text: string; after?: number }
  | { type: "wait"; ms: number };

export type GuideStep = {
  id: string;
  target: string;
  title: { zh: string; en: string };
  body: { zh: string; en: string };
  rail?: RailSection;
  panel?: PanelId;
  bottom?: BottomKind;
  inspectTab?: InspectorTab;
  actions?: GuideAction[];
};

const G = {
  zoom: (key: string) => `[data-surface=graph-tools] [data-key="${key}"]`,
  color: (key: string) => `[data-color="${key}"]`,
  toggle: (key: string) => `[data-toggle="${key}"]`,
  tab: (scope: string, key: string) => `[data-guide=${scope}] [data-tab="${key}"]`,
  filter: (key: string) => `[data-surface=decision-filter][data-filter="${key}"]`,
};

export const GUIDE_STEPS: GuideStep[] = [
  {
    id: "start",
    target: "",
    title: { zh: "工作台导览", en: "Workbench guide" },
    body: {
      zh: "接下来会真的点一遍会改画面的按钮，你先看图和底栏怎么动，再读说明。外壳类（标志、折叠、中英）合并讲。随时「跳过」。数字只来自已加载 JSON，不是临床结论。",
      en: "The tour will actually click controls that change the view — watch the graph and dock first, then read. Chrome (logo, fold, language) is grouped. Skip anytime. Numbers come from loaded JSON, not clinical claims.",
    },
  },
  {
    id: "chrome",
    target: "[data-guide=prefs]",
    panel: "look",
    rail: "layers",
    title: { zh: "顶栏外壳", en: "Top-bar chrome" },
    body: {
      zh: "刚才主题闪过另一套配色，已切回。地球仪切中/英（这次没切，避免字跟着跑）。P 回封面；最左按钮只收左栏；右侧面板按钮开关详情。问号出快捷键，可重看本导览。",
      en: "Theme just flashed the other palette and came back. Globe switches zh/en (not toggled, so the copy stays put). P goes to the cover; the left button only folds the rail; the right-panel button folds the inspector. ? opens shortcuts and can replay this guide.",
    },
    actions: [
      { type: "click", sel: ".bench__theme-btn", after: 700 },
      { type: "click", sel: ".bench__theme-btn", after: 280 },
    ],
  },
  {
    id: "region",
    target: ".wb-menu",
    panel: "look",
    rail: "data",
    title: { zh: "区段菜单", en: "Region menu" },
    body: {
      zh: "菜单已打开：C4、MHC-II、AMY1、LPA、KIR、CFH、大肠杆菌。每个窗口有自己的图和矩阵。导览不换区段（换了要重新加载）。人类窗口没有 SAMPLE→单倍型对照表，也没有拷贝数。",
      en: "The menu is open: C4, MHC-II, AMY1, LPA, KIR, CFH, E. coli. Each window has its own graph and matrix. The tour does not switch regions (that reloads). Human windows have no SAMPLE map and no copy numbers.",
    },
    actions: [{ type: "click", sel: "[data-guide=region] .wb-menu-btn", after: 200 }],
  },
  {
    id: "search",
    target: "[data-guide=search]",
    panel: "look",
    inspectTab: "genes",
    title: { zh: "搜索跳转", en: "Search jump" },
    body: {
      zh: "已输入 C4A 并点了第一条。右侧应落到基因，图上基因轨也会亮。可搜节点、单倍型、坐标（HG002#1、chr6:31980000）。没有匹配会明说，不会假装跳转。/ 聚焦，Ctrl+K 命令面板。",
      en: "Typed C4A and picked the first hit. The inspector should land on the gene; the gene track lights up. You can also search a node, haplotype, or coordinate (HG002#1, chr6:31980000). No match means no jump. / focuses search; Ctrl+K is the command palette.",
    },
    actions: [
      { type: "click", sel: "[data-surface=search]", after: 80 },
      { type: "type", sel: "[data-surface=search]", text: "C4A", after: 400 },
      { type: "click", sel: "[data-surface=search-list] button", optional: true, after: 400 },
    ],
  },
  {
    id: "workflow",
    target: "[data-guide=workflow]",
    panel: "look",
    title: { zh: "四个工作流", en: "Four workflows" },
    body: {
      zh: "刚按 补全→审计→结果→看图 走了一圈，每次左栏和底栏会跟着切，底栏会闪「刚才」。补全看模型；审计看图 vs 矩阵；结果看决策计数；看图回到图层+矩阵。",
      en: "Just cycled Impute → Audit → Results → Look. Each switch moves the rail and dock, with a Just-now toast. Impute → models; Audit → graph vs matrix; Results → decision counts; Look → layers + matrix.",
    },
    actions: [
      { type: "click", sel: G.tab("workflow", "impute"), after: 520 },
      { type: "click", sel: G.tab("workflow", "audit"), after: 520 },
      { type: "click", sel: G.tab("workflow", "results"), after: 520 },
      { type: "click", sel: G.tab("workflow", "look"), after: 280 },
    ],
  },
  {
    id: "demo",
    target: "[data-guide=demo]",
    panel: "look",
    title: { zh: "演示 与 重置", en: "Demo and Reset" },
    body: {
      zh: "「演示」已轮播了一下现有选中（快捷键 D），并已暂停。它不会发明新节点。「重置」（R）清选中、对照和缩放，不改区段、不改 JSON。",
      en: "Demo (D) just walked existing selections and was paused. It does not invent nodes. Reset (R) clears selection, compare, and zoom — not the region or JSON.",
    },
    actions: [
      { type: "click", sel: ".bench__play-btn", after: 1100 },
      { type: "click", sel: ".bench__play-btn", after: 280 },
    ],
  },
  {
    id: "share",
    target: ".wb-menu",
    title: { zh: "分享 与 导出", en: "Share and export" },
    body: {
      zh: "分享已把当前 URL 会话拷进剪贴板（刷新不丢选中）。导出菜单已打开：PNG / SVG / CSV / 会话包 / eval-m2，只打已加载文件，缺的不会假装生成。",
      en: "Share copied the URL session (refresh keeps selection). The export menu is open: PNG / SVG / CSV / session pack / eval-m2 from loaded files only — missing files are not invented.",
    },
    actions: [
      { type: "click", sel: "[data-surface=copy-view]", after: 350 },
      { type: "click", sel: ".bench__export .wb-menu-btn", after: 200 },
    ],
  },
  {
    id: "data",
    target: "[data-surface=layout-ref]",
    panel: "look",
    rail: "data",
    title: { zh: "数据：参考与构图", en: "Data: reference and graph" },
    body: {
      zh: "图已切到 CHM13 坐标轴（下一步会切回 GRCh38）。GBZ 是真实走法窗口；SV 是气泡示意，不是 walk。没有第二条参考时只显示当前名。大肠杆菌没有人类参考单选。",
      en: "The graph is now on the CHM13 axis (the next step restores GRCh38). GBZ is a real walk window; SV is a bubble schematic, not a walk. If there is no second reference, only the current name shows. E. coli has no human-reference radios.",
    },
    actions: [{ type: "click", sel: G.zoom("CHM13"), optional: true, after: 450 }],
  },
  {
    id: "color",
    target: "[data-guide=side]",
    panel: "look",
    rail: "layers",
    title: { zh: "图层着色", en: "Layer colour" },
    body: {
      zh: "已点「基因」：图按重叠基因上色。再点「占用」走法占用（低→高），不是拷贝数。灰掉的模式点了会说明缺哪份 JSON。左侧开关还控制基因轨、气泡轨、小地图。",
      en: "Clicked Gene: the graph is coloured by overlapping genes. Occupancy is walk occupancy (low→high), not copy number. Disabled modes say which JSON is missing. Toggles also drive the gene / bubble tracks and minimap.",
    },
    actions: [
      { type: "click", sel: G.zoom("GRCh38"), optional: true, after: 200 },
      { type: "click", sel: G.color("gene"), after: 700 },
      { type: "click", sel: G.color("occupancy"), after: 400 },
    ],
  },
  {
    id: "zoom",
    target: "[data-guide=tools]",
    panel: "look",
    rail: "layers",
    title: { zh: "窗口 与 布局", en: "Window and layout" },
    body: {
      zh: "已切到「气泡」再切「管道」：1–4 改可见窗口，不是改数据；管道把路径画成管子，色块是默认。加号/减号/适应是画布缩放。分叉、对照、对账在右侧快捷条。",
      en: "Switched to Bubble, then Tubes. Keys 1–4 change the visible window, not the data. Tubes draw paths as pipes; Blocks is the default. + / − / Fit zoom the canvas. Fork / Compare / Audit sit on the quick bar.",
    },
    actions: [
      { type: "click", sel: G.zoom("bubble"), after: 550 },
      { type: "click", sel: G.zoom("tubes"), after: 450 },
    ],
  },
  {
    id: "fork",
    target: "[data-guide=quick]",
    panel: "look",
    inspectTab: "detail",
    title: { zh: "分叉", en: "Fork" },
    body: {
      zh: "已点「分叉」：选中当前图最长的非主干节点，右侧详情填节点，底栏矩阵会跟上。这是图上真实节点，不是写死 SAMPLE。",
      en: "Clicked Fork: the longest off-backbone node on this graph is selected. The inspector fills with that node; the matrix follows. It is a real node, not a hardcoded SAMPLE.",
    },
    actions: [
      { type: "click", sel: G.zoom("chain"), after: 160 },
      { type: "click", sel: G.zoom("blocks"), after: 160 },
      { type: "click", sel: "[data-guide-btn=fork]", after: 450 },
    ],
  },
  {
    id: "compare",
    target: "[data-guide=quick]",
    panel: "look",
    inspectTab: "compare",
    title: { zh: "对照", en: "Compare" },
    body: {
      zh: "已打开对照：两条有观测等位的单倍型并排，不一致位点可跳。对照用矩阵等位，不是把 thread 名当成样本 ID。",
      en: "Compare is open: two haplotypes with observed alleles, side by side, with jumps to mismatch sites. Compare uses matrix alleles — a thread name is not a sample ID.",
    },
    actions: [{ type: "click", sel: "[data-surface=open-compare]", after: 400 }],
  },
  {
    id: "reconcile",
    target: "[data-guide=quick]",
    panel: "audit",
    rail: "audit",
    bottom: "reconcile",
    title: { zh: "对账", en: "Audit" },
    body: {
      zh: "已打开对账：左栏五类计数来自 JSON（一致 / 仅图 / 仅线性 / 等位不符 / 不可比）。点一类会筛底栏位点。失败、气泡另有页签。",
      en: "Audit is open. The five counts come from JSON (match / graph-only / linear-only / allele mismatch / incomparable). Click a class to filter dock sites. Failures and bubbles have their own tabs.",
    },
    actions: [
      { type: "click", sel: "[data-guide-btn=reconcile]", after: 400 },
      { type: "click", sel: "[data-surface=reconcile-cat]", optional: true, after: 350 },
    ],
  },
  {
    id: "overlays",
    target: "[data-guide=side]",
    panel: "look",
    rail: "layers",
    title: { zh: "浅带、图例、放大", en: "Ghosts, legend, zoom" },
    body: {
      zh: "已关掉浅带（淡影路径消失）、收起图例，并放大了一次画布。再点同一按钮会恢复。没有选中路径时，「只看选中」会提示看不出变化。",
      en: "Ghost paths are off, the legend is collapsed, and the canvas zoomed in once. The same buttons restore them. Isolate-selected warns if nothing is selected.",
    },
    actions: [
      { type: "click", sel: G.toggle("ghosts"), after: 400 },
      { type: "click", sel: G.toggle("legend"), after: 350 },
      { type: "click", sel: "[data-guide-btn=zoom-in]", after: 350 },
    ],
  },
  {
    id: "matrix",
    target: "[data-guide=dock]",
    panel: "look",
    rail: "layers",
    bottom: "matrix",
    title: { zh: "矩阵强调", en: "Matrix emphasis" },
    body: {
      zh: "已点「难位」再点「k=100」：格子变淡，底层计数不变。全部 / 难位 / k=100 只改强调。点格子打开详情。有 HG002 行才出现芯片。J / K 跳上一处 / 下一处难位。",
      en: "Clicked Hard, then k=100: cells dim; packet counts do not change. All / hard / k=100 only restyle. Click a cell for detail. The HG002 chip appears only when that row exists. J / K step hard sites.",
    },
    actions: [
      { type: "click", sel: G.filter("hard"), optional: true, after: 550 },
      { type: "click", sel: G.filter("panel"), optional: true, after: 450 },
    ],
  },
  {
    id: "dock",
    target: "[data-guide=dock]",
    panel: "look",
    bottom: "haps",
    title: { zh: "底栏页签", en: "Dock tabs" },
    body: {
      zh: "已打开「单倍型」表，再切到「分数」（决策计数），然后回到矩阵。双击页签条可最大化底栏。节点 / 对账 / 失败 / 气泡是同一条底栏的不同表。",
      en: "Opened the haplotype table, then Scores (decision counts), then back to the matrix. Double-click the tab bar to maximize. Nodes / reconcile / failures / bubbles are the other tables on this dock.",
    },
    actions: [
      { type: "click", sel: G.tab("dock", "haps"), after: 400 },
      { type: "click", sel: "[data-surface=hap-row]", optional: true, after: 400 },
      { type: "click", sel: G.tab("dock", "scores"), after: 500 },
      { type: "click", sel: G.tab("dock", "matrix"), after: 280 },
    ],
  },
  {
    id: "inspect",
    target: "[data-guide=inspector]",
    panel: "look",
    inspectTab: "detail",
    title: { zh: "右侧详情", en: "Inspector" },
    body: {
      zh: "已切过「基因」和「对照」页签。详情写可补 / 稀有 / 缺，并标明不是临床结论。书签可钉当前节点或基因。顶栏右侧按钮可把整栏收起。",
      en: "Switched through Genes and Compare. Detail cells show imputable / rare / absent and say this is not clinical. Bookmarks pin the current node or gene. The top-right button folds the whole pane.",
    },
    actions: [
      { type: "click", sel: G.tab("inspector", "genes"), after: 400 },
      { type: "click", sel: G.tab("inspector", "compare"), after: 400 },
      { type: "click", sel: G.tab("inspector", "detail"), after: 200 },
    ],
  },
  {
    id: "reset",
    target: "[data-guide=demo]",
    panel: "look",
    rail: "layers",
    bottom: "matrix",
    title: { zh: "重置现场", en: "Reset the view" },
    body: {
      zh: "已点「重置」，并把参考、着色、窗口、浅带、图例、矩阵强调恢复到常用状态。重置不改区段、不重新下载。底栏「刚才」会记这句。",
      en: "Clicked Reset and restored reference, colour, window, ghosts, legend, and matrix emphasis. Reset does not change the region or reload files. Just now on the status bar records this.",
    },
    actions: [
      { type: "click", sel: ".bench__reset-btn", after: 280 },
      { type: "click", sel: G.zoom("GRCh38"), optional: true, after: 160 },
      { type: "click", sel: G.color("occupancy"), optional: true, after: 160 },
      { type: "click", sel: G.zoom("chain"), optional: true, after: 160 },
      { type: "click", sel: G.zoom("blocks"), optional: true, after: 160 },
      { type: "click", sel: G.filter("all"), optional: true, after: 200 },
    ],
  },
  {
    id: "done",
    target: "",
    panel: "look",
    rail: "layers",
    bottom: "matrix",
    title: { zh: "可以开始了", en: "You can start" },
    body: {
      zh: "快捷键 ? 随时打开说明，帮助里可重新看本导览。跳过或完成后不会再自动弹出，除非清站点数据。先点一个分叉或搜 C4A 即可。",
      en: "? opens shortcuts anytime. Help can replay this guide. After skip or finish it will not auto-open unless site data is cleared. Start with Fork or search C4A.",
    },
  },
];
