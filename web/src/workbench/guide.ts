import type { PanelId } from "../app/prefs";
import type { BottomKind } from "./types";
import type { InspectorTab, RailSection } from "./ui/benchUi";

/** Bump when tour content changes so returning visitors see it once. */
export const GUIDE_ID = "coach-2";

export type GuideSide = "top" | "bottom" | "left" | "right";

export type GuideStep = {
  id: string;
  target: string;
  /** Area that changes after the click — dashed ring, no dimming. */
  lookAt?: string;
  title: { zh: string; en: string };
  body: { zh: string; en: string };
  rail?: RailSection;
  panel?: PanelId;
  bottom?: BottomKind;
  inspectTab?: InspectorTab;
  side?: GuideSide;
  needClick?: boolean;
  autoNext?: boolean;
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
      zh: "实线圈是要点的按钮。虚线圈是变化会出现的地方。没有灰罩，页面还能看。随时可跳过。",
      en: "Solid ring = click this. Dashed ring = watch the change there. No dim overlay. Skip anytime.",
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
      zh: "地球仪中/英，太阳/月亮配色，右侧开关详情。不用点，直接下一步。",
      en: "Globe = language, sun/moon = theme, right button = inspector. No click — Next.",
    },
  },
  {
    id: "region",
    target: "[data-guide=region] .wb-menu-btn",
    lookAt: "[data-guide=side]",
    panel: "look",
    rail: "data",
    side: "right",
    autoNext: false,
    title: { zh: "点区段名", en: "Click the region" },
    body: {
      zh: "打开六个窗口。左栏虚线圈是当前区段的数据。先别换。",
      en: "Opens the six windows. Dashed ring = this region’s data. Don’t switch yet.",
    },
  },
  {
    id: "search",
    target: "[data-surface=search]",
    lookAt: "[data-guide=inspector]",
    panel: "look",
    side: "bottom",
    autoNext: false,
    title: { zh: "点搜索框", en: "Click search" },
    body: {
      zh: "输入 C4A，再点第一条。右侧虚线圈会跳到基因。",
      en: "Type C4A, then the first hit. Inspector (dashed) jumps to the gene.",
    },
  },
  {
    id: "workflow",
    target: G.tab("workflow", "impute"),
    lookAt: "[data-guide=side]",
    panel: "look",
    side: "bottom",
    title: { zh: "点「补全」", en: "Click Impute" },
    body: {
      zh: "左栏虚线圈切到模型。M2 冻结，不能现场重训。",
      en: "The rail (dashed) switches to models. M2 is frozen.",
    },
  },
  {
    id: "look",
    target: G.tab("workflow", "look"),
    lookAt: "[data-guide=side]",
    panel: "impute",
    side: "bottom",
    title: { zh: "点「看图」", en: "Click Look" },
    body: {
      zh: "左栏回到图层。",
      en: "The rail returns to layers.",
    },
  },
  {
    id: "demo",
    target: ".bench__play-btn",
    lookAt: "[data-guide=canvas]",
    panel: "look",
    rail: "layers",
    side: "bottom",
    title: { zh: "点「演示」", en: "Click Demo" },
    body: {
      zh: "中间图画已有选中，不会发明节点。再点即暂停。",
      en: "The graph walks existing selections only. Click again to pause.",
    },
  },
  {
    id: "color",
    target: G.color("gene"),
    lookAt: "[data-guide=canvas]",
    panel: "look",
    rail: "layers",
    side: "right",
    title: { zh: "点「基因」", en: "Click Gene" },
    body: {
      zh: "中间图按重叠基因上色。占用不是拷贝数。",
      en: "The graph colours overlapping genes. Occupancy is not copy number.",
    },
  },
  {
    id: "zoom",
    target: G.zoom("bubble"),
    lookAt: "[data-guide=canvas]",
    panel: "look",
    rail: "layers",
    side: "bottom",
    title: { zh: "点「气泡」", en: "Click Bubble" },
    body: {
      zh: "中间图窗口收窄。只改可见范围，不改数据。",
      en: "The graph window narrows. Visible range only — not the data.",
    },
  },
  {
    id: "tubes",
    target: G.zoom("tubes"),
    lookAt: "[data-guide=canvas]",
    panel: "look",
    rail: "layers",
    side: "bottom",
    title: { zh: "点「管道」", en: "Click Tubes" },
    body: {
      zh: "路径画成管子。中间图会换画法。",
      en: "Paths become tubes. The graph redraws.",
    },
  },
  {
    id: "ghosts",
    target: G.toggle("ghosts"),
    lookAt: "[data-guide=canvas]",
    panel: "look",
    rail: "layers",
    side: "right",
    title: { zh: "点「浅带」", en: "Click Ghosts" },
    body: {
      zh: "浅色路径开或关。看中间图。",
      en: "Faint extra paths on/off. Watch the graph.",
    },
  },
  {
    id: "fork",
    target: "[data-guide-btn=fork]",
    lookAt: "[data-guide=inspector]",
    panel: "look",
    inspectTab: "detail",
    side: "bottom",
    title: { zh: "点「分叉」", en: "Click Fork" },
    body: {
      zh: "选中真实旁路节点。右侧虚线圈填详情。",
      en: "Selects a real off-backbone node. Inspector (dashed) fills.",
    },
  },
  {
    id: "compare",
    target: "[data-surface=open-compare]",
    lookAt: "[data-guide=canvas]",
    panel: "look",
    inspectTab: "compare",
    bottom: "matrix",
    side: "bottom",
    title: { zh: "点「对照」", en: "Click Compare" },
    body: {
      zh: "图上两条路径、矩阵两行、右侧差异。thread 名不是样本 ID。",
      en: "Two graph paths, two matrix rows, diffs on the right. A thread name is not a sample ID.",
    },
  },
  {
    id: "reconcile",
    target: "[data-guide-btn=reconcile]",
    lookAt: "[data-guide=side]",
    panel: "look",
    rail: "audit",
    side: "bottom",
    title: { zh: "点「对账」", en: "Click Audit" },
    body: {
      zh: "左栏虚线圈出现图 vs 矩阵五类计数。",
      en: "Five graph-vs-matrix counts open in the rail (dashed).",
    },
  },
  {
    id: "matrix",
    target: G.filter("hard"),
    lookAt: "[data-guide=dock]",
    panel: "look",
    rail: "layers",
    bottom: "matrix",
    side: "top",
    title: { zh: "点「难位」", en: "Click Hard" },
    body: {
      zh: "底栏矩阵其余格子变淡，计数不变。",
      en: "Other matrix cells dim. Packet counts stay the same.",
    },
  },
  {
    id: "dock",
    target: G.tab("dock", "scores"),
    lookAt: "[data-guide=dock]",
    panel: "look",
    bottom: "scores",
    side: "top",
    title: { zh: "点「分数」", en: "Click Scores" },
    body: {
      zh: "底栏换成决策计数，和结果页同一份 JSON。",
      en: "The dock shows decision counts — same JSON as Results.",
    },
  },
  {
    id: "inspect",
    target: G.tab("inspector", "genes"),
    lookAt: "[data-guide=inspector]",
    panel: "look",
    side: "left",
    title: { zh: "点右侧「基因」", en: "Click Genes" },
    body: {
      zh: "右侧列出本窗口基因。不是临床结论。",
      en: "The inspector lists genes in this window. Not clinical.",
    },
  },
  {
    id: "reset",
    target: ".bench__reset-btn",
    lookAt: "[data-guide=canvas]",
    panel: "look",
    rail: "layers",
    bottom: "matrix",
    side: "bottom",
    title: { zh: "点「重置」", en: "Click Reset" },
    body: {
      zh: "清选中和缩放。中间图回到默认，区段不变。",
      en: "Clears selection and zoom. Graph resets. Region stays.",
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
      zh: "问号可重看导览。先点「分叉」或搜 C4A。",
      en: "? replays this guide. Start with Fork or search C4A.",
    },
  },
];
