import type { PanelId } from "../app/prefs";
import type { BottomKind } from "./types";
import type { InspectorTab, RailSection } from "./ui/benchUi";

/** Bump when tour content changes so returning visitors see it once. */
export const GUIDE_ID = "use-3";

export type GuideSide = "top" | "bottom" | "left" | "right";

export type GuideCopy = { zh: string; en: string };

export type GuideStep = {
  id: string;
  target: string;
  /** After the click, spotlight this instead of the button. Wait for Next. */
  lookAt?: string | string[];
  title: GuideCopy;
  body: GuideCopy;
  after?: { title: GuideCopy; body: GuideCopy };
  rail?: RailSection;
  panel?: PanelId;
  bottom?: BottomKind;
  inspectTab?: InspectorTab;
  side?: GuideSide;
  lookSide?: GuideSide;
  needClick?: boolean;
};

const G = {
  zoom: (key: string) => `[data-surface=graph-tools] [data-key="${key}"]`,
  color: (key: string) => `[data-color="${key}"]`,
  tab: (scope: string, key: string) => `[data-guide=${scope}] [data-tab="${key}"]`,
  filter: (key: string) => `[data-surface=decision-filter][data-filter="${key}"]`,
  toggle: (key: string) => `[data-toggle="${key}"]`,
};

export const GUIDE_STEPS: GuideStep[] = [
  {
    id: "start",
    target: "",
    title: { zh: "工作台导览", en: "Workbench guide" },
    body: {
      zh: "按平时用法：选区段 → 看图 → 搜基因 → 上色 → 分叉/对照 → 矩阵 → 分数。圈住的可自己点，或点下一步。随时可跳过。",
      en: "Usual path: region → graph → search → colour → fork/compare → matrix → scores. Click the circle, or Next. Skip anytime.",
    },
  },
  {
    id: "chrome",
    target: "[data-guide=prefs]",
    panel: "look",
    rail: "layers",
    side: "bottom",
    needClick: false,
    title: { zh: "顶栏外壳", en: "Top-bar chrome" },
    body: {
      zh: "地球仪中/英，太阳/月亮配色，右侧开关详情。",
      en: "Globe = language, sun/moon = theme, right button = inspector.",
    },
  },
  {
    id: "region",
    target: "[data-guide=region] .wb-menu-btn",
    lookAt: "[data-surface=float-menu]",
    panel: "look",
    rail: "data",
    side: "right",
    lookSide: "right",
    title: { zh: "选区段", en: "Pick a region" },
    body: { zh: "打开六个窗口。先别换，看完下一步。", en: "Opens the six windows. Don’t switch yet." },
    after: {
      title: { zh: "看这个菜单", en: "Look at the menu" },
      body: { zh: "每个窗口有自己的图和矩阵。大肠杆菌是示意。", en: "Each window has its own graph and matrix. E. coli is a sketch." },
    },
  },
  {
    id: "graph",
    target: "[data-guide=canvas]",
    lookAt: "canvas.graph-canvas",
    panel: "look",
    rail: "layers",
    side: "right",
    lookSide: "right",
    needClick: false,
    title: { zh: "中间是图", en: "The graph" },
    body: {
      zh: "选完区段先看这里。节点按坐标从左到右。先别点缩放。",
      en: "After picking a region, look here. Nodes run left to right. Don’t zoom yet.",
    },
  },
  {
    id: "search",
    target: "[data-surface=search]",
    lookAt: ["[data-surface=search-list]", "[data-guide=search]"],
    panel: "look",
    side: "bottom",
    lookSide: "bottom",
    title: { zh: "搜索", en: "Search" },
    body: { zh: "跳到基因、节点或单倍型。可试 C4A。", en: "Jump to a gene, node, or haplotype. Try C4A." },
    after: {
      title: { zh: "看下拉列表", en: "Look at the list" },
      body: { zh: "点一条会跳图。Ctrl+K 随时打开。", en: "A hit jumps the graph. Ctrl+K opens this anytime." },
    },
  },
  {
    id: "color",
    target: G.color("gene"),
    lookAt: "canvas.graph-canvas",
    panel: "look",
    rail: "layers",
    side: "right",
    lookSide: "right",
    title: { zh: "按基因上色", en: "Colour by gene" },
    body: { zh: "中间图按重叠基因着色。", en: "The graph colours by overlapping genes." },
    after: {
      title: { zh: "看图上的颜色", en: "Look at the colours" },
      body: { zh: "左栏还能换主干、占用。占用不是拷贝数。", en: "The rail also has backbone and occupancy. Occupancy is not copy number." },
    },
  },
  {
    id: "gene-track",
    target: "[data-surface=gene-block]",
    lookAt: "canvas.graph-canvas",
    panel: "look",
    rail: "layers",
    side: "bottom",
    lookSide: "bottom",
    title: { zh: "点图下的基因", en: "Click a gene on the track" },
    body: { zh: "图下方那条是基因轨道。点一个会跳到它。", en: "The bar under the graph is the gene track. A click jumps to it." },
    after: {
      title: { zh: "看跳过去的图", en: "Look at the jump" },
      body: { zh: "窗口对准这个基因。再点轨道可换一个。", en: "The window centres on that gene. Click another to switch." },
    },
  },
  {
    id: "zoom",
    target: G.zoom("bubble"),
    lookAt: "canvas.graph-canvas",
    panel: "look",
    rail: "layers",
    side: "bottom",
    lookSide: "bottom",
    title: { zh: "缩到气泡", en: "Zoom to bubbles" },
    body: { zh: "只改可见窗口，数据不变。", en: "Changes the window, not the data." },
    after: {
      title: { zh: "看收窄后的图", en: "Look at the window" },
      body: { zh: "1 总览、2 链、4 节点。工具栏分叉/对照在缩放右侧，不要点串。", en: "1 overview, 2 chain, 4 nodes. Fork / Compare sit to the right of zoom." },
    },
  },
  {
    id: "tubes",
    target: G.zoom("tubes"),
    lookAt: "canvas.graph-canvas",
    panel: "look",
    rail: "layers",
    side: "bottom",
    lookSide: "bottom",
    title: { zh: "改成管道", en: "Switch to tubes" },
    body: { zh: "路径改画成管子，分叉更好认。", en: "Paths redraw as tubes, forks read more clearly." },
    after: {
      title: { zh: "看管道布局", en: "Look at tubes" },
      body: { zh: "有选中时更明显。色块可改回去。", en: "Clearer with a selection. Blocks puts it back." },
    },
  },
  {
    id: "fork",
    target: "[data-guide-btn=fork]",
    lookAt: "[data-guide=inspector]",
    panel: "look",
    inspectTab: "detail",
    side: "bottom",
    lookSide: "left",
    title: { zh: "选一个分叉", en: "Pick a fork" },
    body: { zh: "选中图上真实的最长旁路节点。", en: "Selects a real off-backbone node." },
    after: {
      title: { zh: "看右侧详情", en: "Look at the inspector" },
      body: { zh: "节点号和序列在这里。不是写死 SAMPLE。", en: "Node id and sequence. Not a hardcoded SAMPLE." },
    },
  },
  {
    id: "inspect-genes",
    target: G.tab("inspector", "genes"),
    lookAt: "[data-guide=inspector]",
    panel: "look",
    inspectTab: "detail",
    side: "left",
    lookSide: "left",
    title: { zh: "看本窗基因", en: "Genes in this window" },
    body: { zh: "右侧列出重叠基因。", en: "The inspector lists overlapping genes." },
    after: {
      title: { zh: "看基因列表", en: "Look at the gene list" },
      body: { zh: "点一个会跳图。不是临床结论。", en: "Click a gene to jump. Not clinical." },
    },
  },
  {
    id: "compare",
    target: "[data-surface=open-compare]",
    lookAt: ["[data-guide=inspector]", "canvas.graph-canvas"],
    panel: "look",
    inspectTab: "compare",
    bottom: "matrix",
    side: "bottom",
    lookSide: "left",
    title: { zh: "对照两条路径", en: "Compare two paths" },
    body: { zh: "挑两条有观测等位的单倍型。", en: "Picks two haplotypes with observed alleles." },
    after: {
      title: { zh: "看对照", en: "Look at compare" },
      body: { zh: "图上两条彩带，矩阵两行，右侧列差异。对照按钮会亮。thread 名不是样本 ID。", en: "Two coloured paths, two matrix rows, diffs on the right. Compare lights up. A thread name is not a sample ID." },
    },
  },
  {
    id: "isolate",
    target: G.toggle("isolate"),
    lookAt: "canvas.graph-canvas",
    panel: "look",
    rail: "layers",
    side: "right",
    lookSide: "right",
    title: { zh: "只看这两条", en: "Isolate the pair" },
    body: { zh: "其余路径变淡，对照还在。", en: "Other paths dim. Compare stays." },
    after: {
      title: { zh: "看变淡后的图", en: "Look at isolate" },
      body: { zh: "只剩对照那两条清楚。再点开关可恢复全图。", en: "Only the compared paths stay bright. Toggle again to restore." },
    },
  },
  {
    id: "reconcile",
    target: "[data-guide-btn=reconcile]",
    lookAt: "[data-guide=side]",
    panel: "look",
    rail: "audit",
    side: "bottom",
    lookSide: "right",
    title: { zh: "图 vs 矩阵", en: "Graph vs matrix" },
    body: { zh: "打开五类对账计数。", en: "Opens the five reconcile counts." },
    after: {
      title: { zh: "看左栏对账", en: "Look at reconcile" },
      body: { zh: "每一类来自 JSON。点一类会筛底栏。", en: "Each class is from JSON. Click a class to filter the dock." },
    },
  },
  {
    id: "matrix",
    target: G.filter("hard"),
    lookAt: ".gridwrap",
    panel: "look",
    rail: "layers",
    bottom: "matrix",
    side: "top",
    lookSide: "top",
    title: { zh: "看难位点", en: "Hard sites" },
    body: { zh: "矩阵其余格子变淡。", en: "Other matrix cells dim." },
    after: {
      title: { zh: "看矩阵", en: "Look at the matrix" },
      body: { zh: "计数不变。点「全部」恢复。这是决策标签，不是临床结论。", en: "Counts stay. All restores it. Decision labels, not clinical." },
    },
  },
  {
    id: "panel",
    target: G.filter("panel"),
    lookAt: ".gridwrap",
    panel: "look",
    bottom: "matrix",
    side: "top",
    lookSide: "top",
    title: { zh: "只留 k=100", en: "Keep k=100" },
    body: { zh: "建议位点留下，其余变淡。", en: "Recommended sites stay, others dim." },
    after: {
      title: { zh: "看面板位点", en: "Look at panel sites" },
      body: { zh: "J / K 跳上一处 / 下一处。", en: "J / K step sites." },
    },
  },
  {
    id: "haps",
    target: G.tab("dock", "haps"),
    lookAt: "[data-guide=dock]",
    panel: "look",
    bottom: "matrix",
    side: "top",
    lookSide: "top",
    title: { zh: "看单倍型表", en: "Haplotype table" },
    body: { zh: "底栏换成每条单倍型的缺失计数。", en: "The dock lists haplotypes and missing counts." },
    after: {
      title: { zh: "看这张表", en: "Look at the table" },
      body: { zh: "点一行会选中那条路径。thread 名不是样本 ID。", en: "A row selects that path. A thread name is not a sample ID." },
    },
  },
  {
    id: "scores",
    target: G.tab("dock", "scores"),
    lookAt: "[data-guide=dock]",
    panel: "look",
    bottom: "scores",
    side: "top",
    lookSide: "top",
    title: { zh: "看决策计数", en: "Decision counts" },
    body: { zh: "底栏换成六个窗口的分数。", en: "The dock shows six-window counts." },
    after: {
      title: { zh: "看分数页", en: "Look at scores" },
      body: { zh: "点一行可换区段。和顶栏「结果」是同一份 JSON。", en: "Click a row to switch region. Same JSON as Results." },
    },
  },
  {
    id: "impute",
    target: G.tab("workflow", "impute"),
    lookAt: "[data-guide=side]",
    panel: "look",
    rail: "models",
    side: "bottom",
    lookSide: "right",
    title: { zh: "看补全模型", en: "Imputation models" },
    body: { zh: "顶栏切到补全。数字来自冻结的 JSON。", en: "Switch the top bar to Impute. Numbers come from frozen JSON." },
    after: {
      title: { zh: "看左栏模型", en: "Look at the models" },
      body: { zh: "M2 是 attention_v2，没有现场重训。不是临床结论。", en: "M2 is attention_v2, not retrained here. Not clinical." },
    },
  },
  {
    id: "export",
    target: ".bench__export .wb-menu-btn",
    lookAt: "[data-surface=float-menu]",
    panel: "look",
    side: "bottom",
    lookSide: "left",
    title: { zh: "导出", en: "Export" },
    body: { zh: "图、矩阵、决策 JSON。", en: "Graph, matrix, and decision JSON." },
    after: {
      title: { zh: "看导出菜单", en: "Look at export" },
      body: { zh: "先别下。问号可重看导览。", en: "Don’t download yet. ? replays this guide." },
    },
  },
  {
    id: "done",
    target: "",
    panel: "look",
    rail: "layers",
    bottom: "matrix",
    title: { zh: "可以开始了", en: "You can start" },
    body: {
      zh: "常见顺序：选区段 → 搜 C4A → 按基因上色 → 分叉再对照。问号可重看。",
      en: "Typical next: pick a region, search C4A, colour by gene, then Fork and Compare. ? replays this.",
    },
  },
];
