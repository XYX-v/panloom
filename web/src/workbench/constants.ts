import type { ColorMode } from "../app/prefs";
import { RECONCILE_CATS } from "../data/export";
import type { FigKey } from "./types";

export { RECONCILE_CATS };

export const COLORS: { key: ColorMode; zh: string; en: string }[] = [
  { key: "backbone", zh: "主干", en: "Backbone" },
  { key: "length", zh: "长度", en: "Length" },
  { key: "occupancy", zh: "占用", en: "Occupancy" },
  { key: "gene", zh: "基因", en: "Gene" },
  { key: "reconcile", zh: "对账", en: "Reconcile" },
  { key: "blind", zh: "盲区", en: "Blind" },
  { key: "confidence", zh: "补全置信", en: "Impute conf." },
];

/** Gene fills only: the occupancy blues in the screenshot. No rose. */
export const GENE_PALETTE = ["#e8eef6", "#c5d4e6", "#8aabc6", "#5a7aad", "#2a4a84"];
export const GHOST_COLORS = ["#1d3f66", "#3e6d8a", "#5c6573", "#6b8f71", "#8a5a3e", "#b13507", "#e5a50a", "#1d2433"];
export const RECONCILE_COLOR: Record<string, string> = {
  match: "#1d3f66",
  graph_only: "#e5a50a",
  linear_only: "#b13507",
  allele_mismatch: "#b13507",
  incomparable: "#5c6573",
};

export const FIGURES: { key: FigKey; zh: string; en: string; src: string }[] = [
  { key: "decision", zh: "决策", en: "Decision", src: "decision/c4/c4.summary.json" },
  { key: "m2", zh: "M2 合池与分层", en: "M2 pool and bins", src: "api/models/m2.json" },
  { key: "m1", zh: "M1 HG002 自召回", en: "M1 HG002 self-recall", src: "api/models/m1.json" },
  { key: "coverage", zh: "E. coli 覆盖（占用）", en: "E. coli coverage (occupancy)", src: "ecoli_coverage.json" },
  { key: "gene", zh: "E. coli 基因块", en: "E. coli gene-block", src: "models.json" },
  { key: "mash", zh: "E. coli Mash", en: "E. coli Mash", src: "ecoli_mash.json" },
  { key: "undeployed", zh: "未部署 GRU / GNN / hybrid / Mash", en: "Undeployed GRU / GNN / hybrid / Mash", src: "models.json" },
];

export const HELP: { key: string; zh: string; en: string }[] = [
  { key: "/", zh: "聚焦搜索", en: "Focus search" },
  { key: "Ctrl/Cmd+K", zh: "命令面板", en: "Command palette" },
  { key: "?", zh: "打开快捷键", en: "Open this help" },
  { key: "1 / 2 / 3 / 4", zh: "总览 / 链 / 气泡 / 节点", en: "Overview / chain / bubble / node" },
  { key: "d / r", zh: "演示 / 重置", en: "Demo / Reset" },
  { key: "f", zh: "只保留选中路径", en: "Isolate selected path" },
  { key: "j / k", zh: "下一处 / 上一处难位或对账位点", en: "Next / previous hard or reconcile site" },
  { key: "Esc", zh: "关帮助、关搜索、清悬停", en: "Close help, search, hover" },
  { key: "拖动 / 滚轮", zh: "平移画布 / 缩放", en: "Pan canvas / zoom" },
  { key: "点两行", zh: "第一行主单倍型，第二行对照", en: "First row is hap, second is compare" },
];
