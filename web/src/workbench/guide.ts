import type { PanelId } from "../app/prefs";
import type { BottomKind } from "./types";
import type { InspectorTab, RailSection } from "./ui/benchUi";

/** Bump when tour content changes so returning visitors see it once. */
export const GUIDE_ID = "coach-1";

export type GuideSide = "top" | "bottom" | "left" | "right";

export type GuideStep = {
  id: string;
  target: string;
  title: { zh: string; en: string };
  body: { zh: string; en: string };
  rail?: RailSection;
  panel?: PanelId;
  bottom?: BottomKind;
  inspectTab?: InspectorTab;
  side?: GuideSide;
  /** If false, Next works without clicking the target. */
  needClick?: boolean;
  /** After a required click, move on without another Next. Default true. */
  autoNext?: boolean;
};

const G = {
  zoom: (key: string) => `[data-surface=graph-tools] [data-key="${key}"]`,
  color: (key: string) => `[data-color="${key}"]`,
  tab: (scope: string, key: string) => `[data-guide=${scope}] [data-tab="${key}"]`,
  filter: (key: string) => `[data-surface=decision-filter][data-filter="${key}"]`,
};

export const GUIDE_STEPS: GuideStep[] = [
  {
    id: "start",
    target: "",
    title: { zh: "工作台导览", en: "Workbench guide" },
    body: {
      zh: "接下来会圈住一个按钮。点它，看图怎么变。随时可跳过。数字来自已加载 JSON，不是临床结论。",
      en: "Each step circles one control. Click it and watch the view. Skip anytime. Numbers come from loaded JSON — not clinical.",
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
    panel: "look",
    rail: "data",
    side: "right",
    autoNext: false,
    title: { zh: "点区段名", en: "Click the region" },
    body: {
      zh: "打开菜单看六个窗口。先别换区段。",
      en: "Opens the six windows. Don’t switch yet.",
    },
  },
  {
    id: "search",
    target: "[data-surface=search]",
    panel: "look",
    side: "bottom",
    autoNext: false,
    title: { zh: "点搜索框", en: "Click search" },
    body: {
      zh: "输入 C4A，再点第一条。右侧会跳到基因。",
      en: "Type C4A, then the first hit. Inspector jumps to the gene.",
    },
  },
  {
    id: "workflow",
    target: G.tab("workflow", "impute"),
    panel: "look",
    side: "bottom",
    title: { zh: "点「补全」", en: "Click Impute" },
    body: {
      zh: "左栏会切到模型。M2 是冻结的，不能现场重训。",
      en: "The rail switches to models. M2 is frozen — not retrained here.",
    },
  },
  {
    id: "look",
    target: G.tab("workflow", "look"),
    panel: "impute",
    side: "bottom",
    title: { zh: "点「看图」", en: "Click Look" },
    body: {
      zh: "回到图层和矩阵。",
      en: "Back to layers and the matrix.",
    },
  },
  {
    id: "demo",
    target: ".bench__play-btn",
    panel: "look",
    rail: "layers",
    side: "bottom",
    title: { zh: "点「演示」", en: "Click Demo" },
    body: {
      zh: "只轮播已有选中，不会发明节点。再点即暂停。",
      en: "Walks existing selections only. Click again to pause.",
    },
  },
  {
    id: "color",
    target: G.color("gene"),
    panel: "look",
    rail: "layers",
    side: "right",
    title: { zh: "点「基因」", en: "Click Gene" },
    body: {
      zh: "图按重叠基因上色。占用不是拷贝数。",
      en: "Colours overlapping genes. Occupancy is not copy number.",
    },
  },
  {
    id: "zoom",
    target: G.zoom("bubble"),
    panel: "look",
    rail: "layers",
    side: "bottom",
    title: { zh: "点「气泡」", en: "Click Bubble" },
    body: {
      zh: "只改可见窗口，不改数据。1–4 切换级别。",
      en: "Changes the visible window, not the data. Keys 1–4.",
    },
  },
  {
    id: "fork",
    target: "[data-guide-btn=fork]",
    panel: "look",
    inspectTab: "detail",
    side: "bottom",
    title: { zh: "点「分叉」", en: "Click Fork" },
    body: {
      zh: "选中图上真实的最长旁路节点，右侧填详情。",
      en: "Selects a real off-backbone node. Inspector fills.",
    },
  },
  {
    id: "compare",
    target: "[data-surface=open-compare]",
    panel: "look",
    side: "bottom",
    title: { zh: "点「对照」", en: "Click Compare" },
    body: {
      zh: "两条有观测等位的单倍型并排。thread 名不是样本 ID。",
      en: "Two haplotypes with observed alleles. A thread name is not a sample ID.",
    },
  },
  {
    id: "reconcile",
    target: "[data-guide-btn=reconcile]",
    panel: "look",
    side: "bottom",
    title: { zh: "点「对账」", en: "Click Audit" },
    body: {
      zh: "左栏出现图 vs 矩阵的五类计数。",
      en: "Five graph-vs-matrix counts open in the rail.",
    },
  },
  {
    id: "matrix",
    target: G.filter("hard"),
    panel: "look",
    rail: "layers",
    bottom: "matrix",
    side: "top",
    title: { zh: "点「难位」", en: "Click Hard" },
    body: {
      zh: "其余格子变淡，计数不变。",
      en: "Other cells dim. Packet counts stay the same.",
    },
  },
  {
    id: "dock",
    target: G.tab("dock", "scores"),
    panel: "look",
    bottom: "matrix",
    side: "top",
    title: { zh: "点「分数」", en: "Click Scores" },
    body: {
      zh: "决策计数和结果页同一份 JSON。",
      en: "Decision counts — same JSON as Results.",
    },
  },
  {
    id: "inspect",
    target: G.tab("inspector", "genes"),
    panel: "look",
    side: "left",
    title: { zh: "点右侧「基因」", en: "Click Genes" },
    body: {
      zh: "列出本窗口基因。不是临床结论。",
      en: "Lists genes in this window. Not clinical.",
    },
  },
  {
    id: "reset",
    target: ".bench__reset-btn",
    panel: "look",
    rail: "layers",
    bottom: "matrix",
    side: "bottom",
    title: { zh: "点「重置」", en: "Click Reset" },
    body: {
      zh: "清选中和缩放，不改区段。",
      en: "Clears selection and zoom. Region stays.",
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
