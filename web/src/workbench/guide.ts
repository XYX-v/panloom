import type { PanelId } from "../app/prefs";
import type { BottomKind } from "./types";
import type { InspectorTab, RailSection } from "./ui/benchUi";

/** Bump when tour content changes so returning visitors see it once. */
export const GUIDE_ID = "use-5";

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
  tab: (scope: string, key: string) => `[data-guide=${scope}] [data-tab="${key}"]`,
};

export const GUIDE_STEPS: GuideStep[] = [
  {
    id: "start",
    target: "",
    title: { zh: "工作台导览", en: "Workbench guide" },
    body: {
      zh: "这里能做四件事：看图找差异、补全没测的位点、审计参考、查结果。约 1 分钟，随时可跳过。",
      en: "Four jobs here: find differences on the graph, impute untyped sites, audit references, read results. About a minute; skip anytime.",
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
      zh: "语言、明暗和右侧详情开关在右上角。",
      en: "Language, theme and the inspector toggle are top right.",
    },
  },
  {
    id: "region",
    target: "[data-guide=region] .wb-menu-btn",
    lookAt: "[data-surface=float-menu]",
    panel: "look",
    side: "right",
    lookSide: "right",
    title: { zh: "第 1 步：选区段", en: "Step 1: pick a region" },
    body: { zh: "所有内容都跟着区段走。点开看看。", en: "Everything follows the region. Open it." },
    after: {
      title: { zh: "看这个菜单", en: "Look at the menu" },
      body: { zh: "六个人类基因区段和一个大肠杆菌示例。先不用换。", en: "Six human gene windows and an E. coli sketch. No need to switch." },
    },
  },
  {
    id: "search",
    target: "[data-surface=search]",
    lookAt: "[data-surface=search-list]",
    panel: "look",
    side: "bottom",
    lookSide: "bottom",
    title: { zh: "第 2 步：搜东西", en: "Step 2: search" },
    body: { zh: "基因、节点、单倍型、坐标都能搜。", en: "Genes, nodes, haplotypes, coordinates." },
    after: {
      title: { zh: "看下拉列表", en: "Look at the list" },
      body: { zh: "点一条就跳到图上对应位置。↑↓ 选，回车确认。", en: "A hit jumps the graph. Arrows to move, Enter to go." },
    },
  },
  {
    id: "task",
    target: "[data-surface=task-bar]",
    panel: "look",
    side: "bottom",
    needClick: false,
    title: { zh: "这一行是你能做的事", en: "This row is what you can do" },
    body: { zh: "切换顶部的看图 / 补全 / 审计 / 结果，这里的按钮跟着换。", en: "Switch Look / Impute / Audit / Results on top and these buttons change." },
  },
  {
    id: "compare",
    target: "[data-surface=open-compare]",
    lookAt: ["[data-guide=canvas]", "[data-guide=inspector]"],
    panel: "look",
    inspectTab: "compare",
    bottom: "matrix",
    side: "bottom",
    lookSide: "top",
    title: { zh: "试一下：对照两条", en: "Try it: compare two" },
    body: { zh: "两条单倍型会画到图上。", en: "Two haplotypes get drawn on the graph." },
    after: {
      title: { zh: "两条彩线就是两个人的走法", en: "Two coloured paths, two people" },
      body: { zh: "分开的地方就是差异，右侧逐条列出。看完点下一步，画面会还原。", en: "Where they split they differ; the right panel lists each. The screen is restored after the tour." },
    },
  },
  {
    id: "matrix",
    target: "[data-guide=dock]",
    panel: "look",
    bottom: "matrix",
    side: "top",
    needClick: false,
    title: { zh: "下面是位点矩阵", en: "The site matrix" },
    body: {
      zh: "一行一条单倍型，一列一个位点。点格子看这个位点能不能靠推测。",
      en: "One row per haplotype, one column per site. Click a cell to see whether that site can be inferred.",
    },
  },
  {
    id: "impute",
    target: G.tab("workflow", "impute"),
    lookAt: "[data-surface=task-bar]",
    panel: "look",
    side: "bottom",
    lookSide: "bottom",
    title: { zh: "处理自己的数据", en: "Work with your own data" },
    body: { zh: "切到「补全」。", en: "Switch to Impute." },
    after: {
      title: { zh: "「补全我的样本」", en: "Impute my sample" },
      body: { zh: "粘贴你测到的位点，推测其余位点并下载。仅研究用，不能用于临床。", en: "Paste typed sites, get the rest inferred, download. Research only, not clinical." },
    },
  },
  {
    id: "export",
    target: ".bench__export .wb-menu-btn",
    lookAt: "[data-surface=float-menu]",
    panel: "look",
    side: "bottom",
    lookSide: "left",
    title: { zh: "带走结果", en: "Take results with you" },
    body: { zh: "图、表、整包都在导出里。", en: "Figure, table, or the whole pack." },
    after: {
      title: { zh: "看导出菜单", en: "Look at export" },
      body: { zh: "右边的分享按钮复制当前画面的链接。", en: "Share copies a link to this exact view." },
    },
  },
  {
    id: "home",
    target: "[data-surface=home]",
    lookAt: "[data-surface=start] .wb-start",
    panel: "look",
    side: "bottom",
    lookSide: "bottom",
    title: { zh: "不知道做什么时", en: "When you are not sure" },
    body: { zh: "点左上角的 PanLoom，打开任务列表。", en: "Press PanLoom at the top left to open the task list." },
    after: {
      title: { zh: "从这里选一件事", en: "Pick a task here" },
      body: { zh: "补全样本、查位点、找基因、对照、审计都在这一页。看完点下一步，先不用选。", en: "Imputation, site lists, genes, comparison and audit all start here. Look, then press Next. No need to pick yet." },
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
      zh: "以后不知道从哪下手，再点左上角的 PanLoom。右上角问号可以重看导览。",
      en: "Later, press PanLoom at the top left when you are not sure where to start. The ? replays this tour.",
    },
  },
];
