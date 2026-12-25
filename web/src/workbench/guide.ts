import type { PanelId } from "../app/prefs";
import type { BottomKind } from "./types";
import type { InspectorTab, RailSection } from "./ui/benchUi";

/** Bump when tour content changes so returning visitors see it once. */
export const GUIDE_ID = "click-1";

export type GuideStep = {
  id: string;
  target: string;
  title: { zh: string; en: string };
  body: { zh: string; en: string };
  after?: { zh: string; en: string };
  rail?: RailSection;
  panel?: PanelId;
  bottom?: BottomKind;
  inspectTab?: InspectorTab;
  /** If false, Next works without clicking the target. */
  needClick?: boolean;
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
      zh: "我会圈出一个按钮。请点圈里的那个，看图和底栏怎么变，再读说明。随时「跳过」。数字只来自已加载 JSON，不是临床结论。",
      en: "I will circle one control. Click inside the circle, watch the graph and dock, then read. Skip anytime. Numbers come from loaded JSON — not clinical.",
    },
  },
  {
    id: "chrome",
    target: "[data-guide=prefs]",
    panel: "look",
    rail: "layers",
    needClick: false,
    title: { zh: "顶栏外壳", en: "Top-bar chrome" },
    body: {
      zh: "这一排只改外壳：地球仪中/英，太阳/月亮白天夜间，右侧按钮开关详情。P 回封面，最左按钮收左栏。问号打开快捷键，可重看本导览。不用点，下一步。",
      en: "This row is chrome only: globe zh/en, sun/moon theme, right-panel toggle. P goes to the cover; the far-left button folds the rail. ? opens shortcuts and can replay this guide. No click needed — Next.",
    },
  },
  {
    id: "region",
    target: "[data-guide=region] .wb-menu-btn",
    panel: "look",
    rail: "data",
    title: { zh: "区段", en: "Region" },
    body: {
      zh: "点圈里的区段名，打开菜单。六个窗口加大肠杆菌，每个有自己的图和矩阵。看一眼即可，先不要换区段。",
      en: "Click the circled region name to open the menu. Six windows plus E. coli, each with its own graph and matrix. Glance only — do not switch regions yet.",
    },
    after: {
      zh: "人类窗口没有 SAMPLE→单倍型对照表，也没有拷贝数。换区段会重新加载。点下一步继续。",
      en: "Human windows have no SAMPLE map and no copy numbers. Switching reloads. Next to continue.",
    },
  },
  {
    id: "search",
    target: "[data-surface=search]",
    panel: "look",
    title: { zh: "搜索", en: "Search" },
    body: {
      zh: "点搜索框，输入 C4A，再点第一条。右侧会跳到基因。也可搜 HG002#1 或 chr6:31980000。没有匹配会明说。",
      en: "Click the search box, type C4A, then the first hit. The inspector jumps to the gene. You can also search HG002#1 or chr6:31980000. No match means no jump.",
    },
    after: {
      zh: "Ctrl+K 是命令面板，/ 聚焦搜索。点下一步。",
      en: "Ctrl+K is the command palette; / focuses search. Next.",
    },
  },
  {
    id: "workflow",
    target: G.tab("workflow", "impute"),
    panel: "look",
    title: { zh: "补全", en: "Impute" },
    body: {
      zh: "点「补全」。左栏会切到模型，底栏闪「刚才」。人类 M2 是冻结的 attention_v2，这里不能重训。",
      en: "Click Impute. The rail switches to models; Just now flashes. Human M2 is frozen attention_v2 — nothing is retrained here.",
    },
    after: {
      zh: "四个页签会带动左栏：看图→图层，补全→模型，审计→对账，结果→决策计数。下一步去点「看图」回来。",
      en: "The four tabs drive the rail: Look → layers, Impute → models, Audit → reconcile, Results → counts. Next, click Look to return.",
    },
  },
  {
    id: "look",
    target: G.tab("workflow", "look"),
    panel: "impute",
    title: { zh: "看图", en: "Look" },
    body: {
      zh: "点「看图」，回到图层和矩阵。",
      en: "Click Look to return to layers and the matrix.",
    },
    after: {
      zh: "左栏应回到图层。点下一步。",
      en: "The rail should be Layers again. Next.",
    },
  },
  {
    id: "demo",
    target: ".bench__play-btn",
    panel: "look",
    rail: "layers",
    title: { zh: "演示", en: "Demo" },
    body: {
      zh: "点「演示」。它只轮播图上已有选中（快捷键 D），不会发明节点。再点一次变成暂停。旁边「重置」清选中，不改区段。",
      en: "Click Demo. It only walks existing selections (D) — it does not invent nodes. Click again to pause. Reset beside it clears selection, not the region.",
    },
    after: {
      zh: "再点一次可暂停。点下一步。",
      en: "Click again to pause. Next.",
    },
  },
  {
    id: "color",
    target: G.color("gene"),
    panel: "look",
    rail: "layers",
    title: { zh: "基因着色", en: "Gene colour" },
    body: {
      zh: "在左栏点「基因」。图按重叠基因上色。占用是走法占用，不是拷贝数。灰掉的模式点了会说明缺哪份 JSON。",
      en: "In the left rail, click Gene. The graph colours by overlapping genes. Occupancy is walk occupancy, not copy number. Disabled modes say which JSON is missing.",
    },
    after: {
      zh: "图上的色应已换。点「占用」可改回去。点下一步。",
      en: "The graph colour should have changed. Occupancy puts it back. Next.",
    },
  },
  {
    id: "zoom",
    target: G.zoom("bubble"),
    panel: "look",
    rail: "layers",
    title: { zh: "气泡窗口", en: "Bubble window" },
    body: {
      zh: "在图工具条点「气泡」（快捷键 3）。只改可见窗口，不改数据。1 总览、2 链、4 节点。旁边「管道」把路径画成管子。",
      en: "On the graph toolbar, click Bubble (key 3). It changes the visible window, not the data. 1 Overview, 2 Chain, 4 Node. Tubes beside it draw paths as pipes.",
    },
    after: {
      zh: "中间图的窗口应收窄。点「链」可回去。点下一步。",
      en: "The graph window should have narrowed. Chain puts it back. Next.",
    },
  },
  {
    id: "fork",
    target: "[data-guide-btn=fork]",
    panel: "look",
    inspectTab: "detail",
    title: { zh: "分叉", en: "Fork" },
    body: {
      zh: "点「分叉」。选中当前图最长的非主干节点，右侧填详情，矩阵跟上。这是图上真实节点，不是写死 SAMPLE。",
      en: "Click Fork. It selects the longest off-backbone node on this graph. The inspector fills; the matrix follows. A real node, not a hardcoded SAMPLE.",
    },
    after: {
      zh: "右侧应出现节点号。点下一步。",
      en: "A node id should appear on the right. Next.",
    },
  },
  {
    id: "compare",
    target: "[data-surface=open-compare]",
    panel: "look",
    title: { zh: "对照", en: "Compare" },
    body: {
      zh: "点「对照」。两条有观测等位的单倍型并排，不一致位点可跳。对照用矩阵等位，不要把 thread 名当成样本 ID。",
      en: "Click Compare. Two haplotypes with observed alleles, side by side, with jumps to mismatches. Compare uses matrix alleles — a thread name is not a sample ID.",
    },
    after: {
      zh: "右侧应切到对照页。点下一步。",
      en: "The inspector should be on Compare. Next.",
    },
  },
  {
    id: "reconcile",
    target: "[data-guide-btn=reconcile]",
    panel: "look",
    title: { zh: "对账", en: "Audit" },
    body: {
      zh: "点「对账」。左栏五类计数来自 JSON。点一类会筛底栏位点。",
      en: "Click Audit. The five counts in the rail come from JSON. Click a class to filter dock sites.",
    },
    after: {
      zh: "左栏应是对账。失败、气泡在底栏另有页签。点下一步。",
      en: "The rail should be Audit. Failures and bubbles have their own dock tabs. Next.",
    },
  },
  {
    id: "matrix",
    target: G.filter("hard"),
    panel: "look",
    rail: "layers",
    bottom: "matrix",
    title: { zh: "难位", en: "Hard sites" },
    body: {
      zh: "在矩阵工具条点「难位」。其余格子变淡，底层计数不变。k=100 只留建议位点。J / K 跳上一处 / 下一处。",
      en: "On the matrix toolbar, click Hard. Other cells dim; packet counts do not change. k=100 keeps recommended sites. J / K step sites.",
    },
    after: {
      zh: "矩阵里应有一大部分变淡。点「全部」可恢复。点下一步。",
      en: "Most of the matrix should have dimmed. All restores it. Next.",
    },
  },
  {
    id: "dock",
    target: G.tab("dock", "scores"),
    panel: "look",
    bottom: "matrix",
    title: { zh: "分数页签", en: "Scores tab" },
    body: {
      zh: "点底栏「分数」。决策计数在这里，和结果页同一份 JSON。双击页签条可最大化底栏。",
      en: "Click the dock tab Scores. Decision counts live here, same JSON as Results. Double-click the tab bar to maximize.",
    },
    after: {
      zh: "底栏应换成计数图。点「矩阵」回去。点下一步。",
      en: "The dock should show count charts. Matrix puts it back. Next.",
    },
  },
  {
    id: "inspect",
    target: G.tab("inspector", "genes"),
    panel: "look",
    title: { zh: "基因页签", en: "Genes tab" },
    body: {
      zh: "点右侧「基因」。详情 / 对照 / 基因 / 书签。决策格会写可补 / 稀有 / 缺，并标明不是临床结论。",
      en: "Click Genes on the right. Detail / Compare / Genes / Bookmarks. Decision cells show imputable / rare / absent — not clinical.",
    },
    after: {
      zh: "右侧应列出本窗口基因。点下一步。",
      en: "The inspector should list genes in this window. Next.",
    },
  },
  {
    id: "reset",
    target: ".bench__reset-btn",
    panel: "look",
    rail: "layers",
    bottom: "matrix",
    title: { zh: "重置", en: "Reset" },
    body: {
      zh: "点「重置」。清选中、对照和缩放，不改区段、不重新下载。",
      en: "Click Reset. It clears selection, compare, and zoom — not the region, and it does not reload files.",
    },
    after: {
      zh: "底栏「刚才」会记一句。点下一步结束。",
      en: "Just now on the status bar records this. Next to finish.",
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
      zh: "快捷键 ? 随时打开说明，帮助里可重新看本导览。跳过或完成后不会再自动弹出。先点「分叉」或搜 C4A 即可。",
      en: "? opens shortcuts anytime. Help can replay this guide. After skip or finish it will not auto-open. Start with Fork or search C4A.",
    },
  },
];
