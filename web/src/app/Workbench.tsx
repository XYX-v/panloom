import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { AlleleGrid } from "../charts/AlleleGrid";
import type { MatrixView } from "../charts/AlleleGrid";
import { CompareBars } from "../charts/CompareBars";
import type { BarItem } from "../charts/CompareBars";
import { GraphCanvas } from "../charts/GraphCanvas";
import type { GraphHandle, GraphPath, ViewGraph } from "../charts/GraphCanvas";
import { MaskCurve } from "../charts/MaskCurve";
import { BENCH, CASE } from "../content/copy";
import { acc, count } from "../data/format";
import {
  APP_LICENSE,
  APP_VERSION,
  RECONCILE_CATS,
  completionCsv,
  copyText,
  downloadBlob,
  reproduceSh,
  sessionHtml,
  sessionJson,
  toBed,
  toGfa,
  toReconcileVcf,
} from "../data/export";
import { useJson } from "../data/useJson";
import {
  bubbleForNode,
  bubbleMembers,
  cellKey,
  currentCaseStep,
  DEMO_MS,
  DEMO_REGION,
  DEMO_STEPS,
  demoFocusId,
  EMPTY_CASE,
  hapBubbleNodes,
  HAP_COLORS,
  maskPattern,
  predictRow,
  type CaseDone,
  type CaseStep,
} from "../model/demo";
import { clusterHapRows, columnsCoveredByNode, geneOverlappingNode, genesOverlappingNode, geneTintsByCoord, nodeCoveringPos, posFromColumnId } from "../model/join";
import { columnEntropy, columnMissingness, fewestMissing, missingCount, mismatchCells, nDiff, sortHapRows, type HapSort } from "../model/hapStats";
import { searchHits, type SearchHit } from "../model/search";
import { packedRefNames, threadNames, walkByName, walksToViewGraph, type PackedPathFile, type PackedWalks } from "../model/walks";
import { AppLink } from "./AppLink";
import { CommandPalette, type PaletteCommand } from "./CommandPalette";
import { Field, Pills } from "./Explorer";
import { Inspector } from "./Inspector";
import { PATHS } from "./paths";
import { defaultGraphKind, graphAsset, hasWalks, isColorMode, isGraphKind, isLayoutRef, MASKS, METHODS, readViewQuery, REGIONS, maskKeyOf } from "./prefs";
import type { ColorMode, GraphKind, InspectKind, LayoutMode, LayoutRef, MaskPct, MethodKey, PanelId, RegionId, ZoomLevel } from "./prefs";
import { useTrial } from "./trial";

type BottomKind = "matrix" | "haps" | "nodes" | "reconcile" | "failures" | "bubbles" | "scores";
type NodeSort = "id" | "bp" | "backbone" | "gene" | "occupancy";
type Axis = "freq" | "type";
type FigKey = "m2" | "m1" | "coverage" | "gene" | "mash" | "undeployed";

const COLORS: { key: ColorMode; zh: string; en: string }[] = [
  { key: "backbone", zh: "主干", en: "Backbone" },
  { key: "length", zh: "长度", en: "Length" },
  { key: "occupancy", zh: "占用", en: "Occupancy" },
  { key: "gene", zh: "基因", en: "Gene" },
  { key: "reconcile", zh: "对账", en: "Reconcile" },
  { key: "blind", zh: "盲区", en: "Blind" },
  { key: "confidence", zh: "补全置信", en: "Impute conf." },
];

const GENE_PALETTE = ["#1d3f66", "#3e6d8a", "#e5a50a", "#b13507", "#5c6573", "#6b8f71", "#8a5a3e"];
const GHOST_COLORS = ["#1d3f66", "#3e6d8a", "#5c6573", "#6b8f71", "#8a5a3e", "#b13507", "#e5a50a", "#1d2433"];
const RECONCILE_COLOR: Record<string, string> = {
  match: "#1d3f66",
  graph_only: "#e5a50a",
  linear_only: "#b13507",
  allele_mismatch: "#b13507",
  incomparable: "#5c6573",
};

const FIGURES: { key: FigKey; zh: string; en: string; src: string }[] = [
  { key: "m2", zh: "M2 合池与分层", en: "M2 pool and bins", src: "api/models/m2.json" },
  { key: "m1", zh: "M1 HG002 自召回", en: "M1 HG002 self-recall", src: "api/models/m1.json" },
  { key: "coverage", zh: "E. coli 覆盖（占用）", en: "E. coli coverage (occupancy)", src: "ecoli_coverage.json" },
  { key: "gene", zh: "E. coli 基因块", en: "E. coli gene-block", src: "models.json" },
  { key: "mash", zh: "E. coli Mash", en: "E. coli Mash", src: "ecoli_mash.json" },
  { key: "undeployed", zh: "未部署 GRU / GNN / hybrid / Mash", en: "Undeployed GRU / GNN / hybrid / Mash", src: "models.json" },
];

const HELP: { key: string; zh: string; en: string }[] = [
  { key: "/", zh: "聚焦搜索", en: "Focus search" },
  { key: "Ctrl/Cmd+K", zh: "命令面板", en: "Command palette" },
  { key: "?", zh: "打开快捷键", en: "Open this help" },
  { key: "1 / 2 / 3", zh: "总览 / 链 / 节点", en: "Overview / chain / node" },
  { key: "4", zh: "气泡（嵌套气泡或 GBZ 邻域）", en: "Bubble (nested members, or GBZ pad)" },
  { key: "d / r", zh: "PLAY / RESET", en: "PLAY / RESET" },
  { key: "f", zh: "只保留选中路径", en: "Isolate selected path" },
  { key: "j / k", zh: "下一条 / 上一条不一致格或对账位点", en: "Next / previous mismatch or reconcile site" },
  { key: "Esc", zh: "关帮助、关搜索、清悬停", en: "Close help, search, hover" },
];

interface GenesFile {
  chrom?: string;
  reference?: string;
  genes?: { symbol: string; backbone?: string[]; start?: number; end?: number }[];
}
interface ReconcileFile {
  records?: { category: string; pos?: number; ref?: string; alt?: string; reason?: string }[];
  totals?: Record<string, number>;
}
interface FailureRecord {
  pos?: number;
  category?: string;
  ref?: string;
  alt?: string;
  reason?: string;
  strain?: string;
  error?: string;
}
interface FailuresFile {
  regions?: Record<string, { records?: FailureRecord[]; m1?: FailureRecord[] }>;
}
interface RegionM1 {
  nodes?: Record<string, number>;
}
interface RegionM2 {
  bubble_ids?: string[];
  bubble_confidence?: number[][];
  haplotypes?: string[];
  bubble_observed?: string[];
  bubble_predicted?: string[];
  masked_bubble?: string[];
  note?: string;
  examples?: { name: string; observed: number[]; predicted: number[] }[];
}
interface CompletionFile {
  bubble_ids: string[];
  individuals: { id: string; observed: string; predicted: string; masked: string }[];
  pooled: Record<string, number>;
  bins: Record<string, Record<string, number>>;
  masks: Record<string, Record<string, number>>;
  note: string;
}
interface AllelesFile {
  haplotypes?: string[];
  bubble_ids?: string[];
  bubble_calls?: string[];
  note?: string;
}
interface SitesFile {
  haplotypes?: string[];
  calls?: string[];
  site_count?: number;
  sites?: { pos: number; mapping?: string; bubble_ids?: string[] }[];
}
interface M1Api {
  hg002_v2: {
    ad: number;
    indel_gbdt: number;
    snv_gbdt: number;
    deployed: string | null;
    deployed_indel: string | null;
    deployed_snv: string | null;
  };
  cohort_frequency: {
    with_freq_gbdt: number;
    minus_freq_gbdt: number;
    minus_freq_type_snp: number;
  };
}
interface M2Api {
  deployed_on_figure: string;
  pooled: Record<string, number>;
  bins: Record<string, Record<string, number>>;
}
interface Coverage {
  pooled: { gbdt: { auroc: number }; majority: { auroc: number }; repeat: { auroc: number } };
  n_neg: number;
  ecoli_coverage_train: boolean;
}
interface Mash {
  mash_non_core: number;
  mlp_non_core: number;
  majority_non_core: number;
  deployed_on_figure: string;
}
interface ScoreMean {
  accuracy_mean?: number;
}
interface ModelsCard {
  metrics?: {
    m2_gene_block?: { mlp?: ScoreMean; majority?: ScoreMean };
    m1_ablation_auroc?: { gnn?: number | null };
    human_m2?: { site_block?: Record<string, ScoreMean> };
  };
}
interface Hybrid {
  hybrid: number;
  bins: { rare: { hybrid: number; nn: number } };
}

function typingTarget(target: EventTarget | null): boolean {
  const el = target instanceof HTMLElement ? target : null;
  if (!el) return false;
  return el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable;
}

function fill(template: { zh: string; en: string }, lang: "zh" | "en", vars: Record<string, string | number>) {
  return Object.entries(vars).reduce((text, [key, value]) => text.replaceAll(`{${key}}`, String(value)), lang === "zh" ? template.zh : template.en);
}

export function Workbench() {
  const { t, lang, theme, setLang, setTheme, region, setRegion, method, setMethod, mask, setMask, panel, setPanel } = useTrial();
  const [, setSearchParams] = useSearchParams();
  const view0 = useMemo(readViewQuery, []);
  const graphRef = useRef<GraphHandle>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [color, setColor] = useState<ColorMode>(view0.color ?? "occupancy");
  const [zoom, setZoom] = useState<ZoomLevel>("overview");
  const [selected, setSelected] = useState<string | null>(view0.node ?? null);
  const [hap, setHap] = useState<string | null>(view0.hap ?? null);
  const [hap2, setHap2] = useState<string | null>(view0.hap2 ?? null);
  const [graphKind, setGraphKind] = useState<GraphKind>(view0.graph ?? defaultGraphKind(region));
  const [layoutRef, setLayoutRef] = useState<LayoutRef>(view0.ref === "CHM13" ? "CHM13" : "GRCh38");
  const [thread, setThread] = useState<string | null>(view0.thread ?? null);
  const [thread2, setThread2] = useState<string | null>(null);
  const [threadFilter, setThreadFilter] = useState("");
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState("");
  const [viewMode, setViewMode] = useState<MatrixView>("observed");
  const [filled, setFilled] = useState<Set<string>>(() => new Set());
  const [reconcileCat, setReconcileCat] = useState<string | null>(null);
  const [caseDone, setCaseDone] = useState<CaseDone>({ ...EMPTY_CASE });
  const [bubble, setBubble] = useState<string | null>(view0.bubble ?? null);
  const [hapFilter, setHapFilter] = useState("");
  const [hapSort, setHapSort] = useState<HapSort>("id");
  const [cluster, setCluster] = useState(false);
  const [joinColumn, setJoinColumn] = useState<string | null>(null);
  const [query, setQuery] = useState(view0.q ?? "");
  const [searchOpen, setSearchOpen] = useState(false);
  const [layout, setLayout] = useState<LayoutMode>(view0.layout ?? "blocks");
  const [inspect, setInspect] = useState<InspectKind>(view0.inspect ?? "node");
  const [selectedGene, setSelectedGene] = useState<string | null>(null);
  const [hoverRow, setHoverRow] = useState<string | null>(null);
  const [hoverBubble, setHoverBubble] = useState<string | null>(null);
  const [isolate, setIsolate] = useState(false);
  const [ghosts, setGhosts] = useState(true);
  const [help, setHelp] = useState(false);
  const [caseOpen, setCaseOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copiedView, setCopiedView] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [demoIndex, setDemoIndex] = useState(0);
  const wide = typeof window === "undefined" || window.matchMedia("(min-width: 901px)").matches;
  const [sideOpen, setSideOpen] = useState(wide);
  const [detailOpen, setDetailOpen] = useState(wide);
  const [bottomOpen, setBottomOpen] = useState(true);
  const [bottom, setBottom] = useState<BottomKind>(panel === "audit" || panel === "results" ? "scores" : "matrix");
  const [axis, setAxis] = useState<Axis>("freq");
  const [fig, setFig] = useState<FigKey>("m2");
  const [nodeSort, setNodeSort] = useState<NodeSort>("id");
  const jumpIndex = useRef(0);

  const usingGbz = region !== "ecoli" && graphKind === "gbz" && hasWalks(region);
  const graphFile = graphAsset(region, usingGbz ? "gbz" : "sv");
  const packed = useJson<PackedWalks>(usingGbz ? graphFile : "", true);
  const pathFile = useJson<PackedPathFile>(usingGbz && packed.data?.paths_asset ? packed.data.paths_asset : "", true);
  const hierarchy = useJson<{ ids?: { nested?: string[]; root?: string[] } }>(region !== "ecoli" ? `regions/${region}.hierarchy.json` : "", true);
  const svGraph = useJson<ViewGraph>(usingGbz ? "" : graphFile);
  const graph = useMemo(() => {
    if (usingGbz && packed.data) return { data: walksToViewGraph(packed.data, pathFile.data, layoutRef), error: packed.error, loading: packed.loading };
    return svGraph;
  }, [usingGbz, packed.data, packed.error, packed.loading, pathFile.data, svGraph, layoutRef]);
  const genes = useJson<GenesFile>(region !== "ecoli" ? `regions/${region}.genes.json` : "", true);
  const reconcile = useJson<ReconcileFile>(`regions/${region}.reconcile.json`, true);
  const failuresDoc = useJson<FailuresFile>("api/failures.json", true);
  const m1nodes = useJson<RegionM1>(`regions/${region}.m1.json`, true);
  const regionM2 = useJson<RegionM2>(`regions/${region}.m2.json`, true);
  const ecoliGenes = useJson<{ examples?: { name: string; nodes?: string[] }[] }>(region === "ecoli" ? "regions/ecoli.json" : "", true);
  const demo = useJson<CompletionFile>("api/demo/completion.json");
  const alleles = useJson<AllelesFile>(`regions/${region}.alleles.json`, true);
  const sites = useJson<SitesFile>(region === "ecoli" ? "" : `regions/${region}.sites.json`, true);
  const v2 = useJson<{ bins: Record<string, Record<string, number>>; masks: Record<string, Record<string, number>> }>("human_m2_attention_v2.json");
  const m1api = useJson<M1Api>("api/models/m1.json");
  const m2api = useJson<M2Api>("api/models/m2.json");
  const coverage = useJson<Coverage>("ecoli_coverage.json");
  const mash = useJson<Mash>("ecoli_mash.json");
  const models = useJson<ModelsCard>("models.json");
  const hybrid = useJson<Hybrid>("human_m2_hybrid.json");

  const hasOccupancy = Boolean(graph.data?.nodes.some((node) => node.occupancy != null));
  const disableReason: Partial<Record<ColorMode, string>> = {
    occupancy: hasOccupancy ? undefined : lang === "zh" ? "占用只写在 GBZ 走法切片或大肠杆菌构图节点上" : "Occupancy exists on GBZ walk slices and E. coli construction nodes",
    blind: region === "ecoli" ? undefined : lang === "zh" ? "没有位点级盲区分数（人类 M1 不按节点着色）" : "No per-node blind-spot scores",
    confidence: region !== "ecoli" ? undefined : lang === "zh" ? "没有 bubble_confidence" : "No bubble_confidence",
  };
  const activeColor = disableReason[color] ? "backbone" : color;

  const tints = useMemo(() => {
    const g = graph.data;
    if (!g) return null;
    if (activeColor === "gene") {
      if (usingGbz) {
        const map = geneTintsByCoord(g.nodes, genes.data?.genes ?? [], GENE_PALETTE);
        return Object.keys(map).length ? map : null;
      }
      const map: Record<string, string> = {};
      genes.data?.genes?.forEach((gene, index) => {
        const fillColor = GENE_PALETTE[index % GENE_PALETTE.length] ?? "#1d3f66";
        for (const id of gene.backbone ?? []) map[id] = fillColor;
      });
      if (region === "ecoli") {
        ecoliGenes.data?.examples?.forEach((gene, index) => {
          const fillColor = GENE_PALETTE[index % GENE_PALETTE.length] ?? "#1d3f66";
          for (const id of gene.nodes ?? []) map[id] = fillColor;
        });
      }
      return Object.keys(map).length ? map : null;
    }
    if (activeColor === "reconcile" && reconcile.data?.records?.length) {
      const map: Record<string, string> = {};
      for (const rec of reconcile.data.records) {
        const pos = rec.pos;
        if (pos == null) continue;
        const node = g.nodes.find((item) => item.so != null && pos >= item.so && pos < item.so + item.length);
        if (node) map[node.id] = RECONCILE_COLOR[rec.category] ?? "#5c6573";
      }
      return map;
    }
    if (activeColor === "confidence" && regionM2.data?.bubble_ids && regionM2.data.bubble_confidence?.[0]) {
      const map: Record<string, string> = {};
      const row = regionM2.data.bubble_confidence[0];
      regionM2.data.bubble_ids.forEach((bid, i) => {
        const conf = row[i] ?? 0;
        const tval = Math.max(0, Math.min(1, conf));
        const fillColor = `rgb(${Math.round(177 + (29 - 177) * tval)}, ${Math.round(53 + (63 - 53) * tval)}, ${Math.round(7 + (102 - 7) * tval)})`;
        for (const id of bubbleMembers(bid)) map[id] = fillColor;
      });
      return Object.keys(map).length ? map : null;
    }
    return null;
  }, [activeColor, graph.data, genes.data, reconcile.data, regionM2.data, ecoliGenes.data, region, usingGbz]);

  const graphBubbles = alleles.data?.bubble_ids ?? regionM2.data?.bubble_ids ?? [];
  const matrix = useMemo(() => {
    const predById = new Map<string, string>();
    regionM2.data?.haplotypes?.forEach((id, index) => {
      const pred = regionM2.data?.bubble_predicted?.[index];
      if (pred) predById.set(id, pred);
    });
    if (region === "c4") {
      demo.data?.individuals?.forEach((row) => predById.set(row.id, row.predicted));
    }
    const siteRows = sites.data?.sites ?? [];
    const siteCalls = sites.data?.calls ?? [];
    const siteHaps = sites.data?.haplotypes ?? [];
    if (siteHaps.length && siteCalls.length && siteRows.length) {
      return {
        bubbles: siteRows.map((site) => `s:${site.pos}`),
        columnBubbles: siteRows.map((site) => site.bubble_ids?.[0] ?? ""),
        rows: siteHaps.map((id, index) => {
          const obs = siteCalls[index] ?? "";
          return { id, observed: obs, predicted: obs, masked: "1".repeat(obs.length || siteRows.length) };
        }),
        note: alleles.data?.note ?? regionM2.data?.note ?? "",
        siteCount: sites.data?.site_count ?? siteRows.length,
      };
    }
    const ids = graphBubbles;
    const haps = alleles.data?.haplotypes ?? regionM2.data?.haplotypes ?? [];
    const observed = alleles.data?.bubble_calls ?? regionM2.data?.bubble_observed ?? [];
    if (haps.length && ids.length) {
      return {
        bubbles: ids,
        columnBubbles: ids,
        rows: haps.map((id, index) => {
          const obs = observed[index] ?? "";
          return { id, observed: obs, predicted: predById.get(id) ?? obs, masked: "1".repeat(obs.length || ids.length) };
        }),
        note: alleles.data?.note ?? regionM2.data?.note ?? "",
        siteCount: 0,
      };
    }
    if (regionM2.data?.examples?.length) {
      const width = regionM2.data.examples[0]?.observed.length ?? 0;
      const cols = Array.from({ length: width }, (_, i) => String(i + 1));
      return {
        bubbles: cols,
        columnBubbles: cols,
        rows: regionM2.data.examples.map((row) => ({
          id: row.name,
          observed: row.observed.map(String).join(""),
          predicted: row.predicted.map(String).join(""),
          masked: "1".repeat(width),
        })),
        note: regionM2.data.note ?? "",
        siteCount: 0,
      };
    }
    return { bubbles: ids, columnBubbles: ids, rows: [] as { id: string; observed: string; predicted: string; masked: string }[], note: regionM2.data?.note ?? "", siteCount: 0 };
  }, [region, demo.data, regionM2.data, alleles.data, sites.data, graphBubbles]);

  const displayRows = useMemo(
    () =>
      matrix.rows.map((row, index) => ({
        ...row,
        predicted: predictRow(matrix.rows, index, method),
        masked: maskPattern(row.id, row.observed, mask),
      })),
    [matrix.rows, method, mask],
  );

  const filteredRows = useMemo(() => {
    const q = hapFilter.trim().toLowerCase();
    const base = q ? displayRows.filter((row) => row.id.toLowerCase().includes(q)) : displayRows;
    const ref = hap ? displayRows.find((row) => row.id === hap)?.observed : undefined;
    if (cluster && ref != null) return clusterHapRows(base, ref, 64);
    return sortHapRows(base, hapSort, ref);
  }, [displayRows, hapFilter, hapSort, hap, cluster]);

  const node = selected ? graph.data?.nodes.find((item) => item.id === selected) : undefined;
  const neighbours = useMemo(() => {
    if (!graph.data || !selected) return { ins: [] as string[], outs: [] as string[] };
    return {
      ins: graph.data.edges.filter((edge) => edge.to === selected).map((edge) => edge.from),
      outs: graph.data.edges.filter((edge) => edge.from === selected).map((edge) => edge.to),
    };
  }, [graph.data, selected]);

  const bubbleIds = graphBubbles;
  const linkedBubble = bubble ?? (selected ? bubbleForNode(bubbleIds, selected) : null);
  const linkedMembers = linkedBubble ? new Set(bubbleMembers(linkedBubble)) : null;
  const geneOf = useMemo(() => {
    const map: Record<string, string> = {};
    if (usingGbz && graph.data) {
      for (const item of graph.data.nodes) {
        const hit = geneOverlappingNode(genes.data?.genes ?? [], item);
        if (hit) map[item.id] = hit.symbol;
      }
      return map;
    }
    genes.data?.genes?.forEach((gene) => {
      for (const id of gene.backbone ?? []) if (!map[id]) map[id] = gene.symbol;
    });
    return map;
  }, [genes.data, usingGbz, graph.data]);
  const bubbleOf = useMemo(() => {
    const map: Record<string, string> = {};
    for (const id of bubbleIds) for (const member of bubbleMembers(id)) map[member] = id;
    return map;
  }, [bubbleIds]);
  const gene = selectedGene
    ? genes.data?.genes?.find((item) => item.symbol === selectedGene)
    : node
      ? usingGbz
        ? geneOverlappingNode(genes.data?.genes ?? [], node)
        : genes.data?.genes?.find((item) => item.backbone?.includes(node.id))
      : undefined;
  const overlapGenes = node
    ? usingGbz
      ? genesOverlappingNode(genes.data?.genes ?? [], node)
      : (genes.data?.genes ?? []).filter((item) => item.backbone?.includes(node.id))
    : [];

  const highlightColumns = useMemo(() => {
    if (!usingGbz || !node) return joinColumn ? new Set([joinColumn]) : null;
    const cols = columnsCoveredByNode(sites.data?.sites ?? [], node);
    if (!cols.length && !joinColumn) return null;
    const next = new Set<string>();
    if (joinColumn) next.add(joinColumn);
    for (const i of cols) {
      const key = matrix.bubbles[i];
      if (key) next.add(key);
      const linked = matrix.columnBubbles[i];
      if (linked) next.add(linked);
    }
    return next;
  }, [usingGbz, node, sites.data, matrix.bubbles, matrix.columnBubbles, joinColumn]);

  const hapAlleles = useCallback(
    (id: string | null) => {
      if (!id) return "";
      const idx = alleles.data?.haplotypes?.indexOf(id) ?? -1;
      if (idx >= 0 && alleles.data?.bubble_calls?.[idx]) return alleles.data.bubble_calls[idx] ?? "";
      const row = displayRows.find((item) => item.id === id);
      if (!row) return "";
      if (viewMode === "imputed") {
        return Array.from({ length: row.observed.length })
          .map((_, i) => (row.masked[i] === "1" || row.observed[i] === "." ? (row.predicted[i] ?? ".") : (row.observed[i] ?? ".")))
          .join("");
      }
      return Array.from({ length: row.observed.length })
        .map((_, i) => {
          if (filled.has(cellKey(id, i))) return row.predicted[i] ?? ".";
          return row.observed[i] ?? ".";
        })
        .join("");
    },
    [alleles.data, displayRows, filled, viewMode],
  );

  const pathOf = useCallback(
    (id: string, color: string, faint = false): GraphPath => {
      if (region === "ecoli") {
        const walk = graph.data?.paths?.find((path) => path.name === id || path.accession === id);
        if (walk?.nodes?.length) return { id, color, faint, nodes: [...walk.nodes] };
      }
      if (usingGbz) {
        const nodes = packed.data ? walkByName(packed.data, id, pathFile.data) : [];
        return { id, color, faint, nodes };
      }
      return {
        id,
        color,
        faint,
        nodes: hapBubbleNodes(bubbleIds, hapAlleles(id)),
      };
    },
    [region, graph.data, bubbleIds, hapAlleles, usingGbz, packed.data, pathFile.data],
  );

  const graphPaths = useMemo<GraphPath[]>(() => {
    const out: GraphPath[] = [];
    if (usingGbz) {
      if (thread) {
        const walk = pathOf(thread, HAP_COLORS[0]);
        if (walk.nodes.length) out.push(walk);
      }
      if (thread2) {
        const walk = pathOf(thread2, HAP_COLORS[1]);
        if (walk.nodes.length) out.push(walk);
      }
      return out.slice(0, 2);
    }
    if (hap) out.push(pathOf(hap, HAP_COLORS[0]));
    if (hap2) out.push(pathOf(hap2, HAP_COLORS[1]));
    return out.slice(0, 2);
  }, [hap, hap2, pathOf, usingGbz, thread, thread2]);

  const hoverPaths = useMemo<GraphPath[]>(() => {
    if (usingGbz) return [];
    if (!hoverRow || hoverRow === hap || hoverRow === hap2) return [];
    return [pathOf(hoverRow, "#3e6d8a", true)];
  }, [hoverRow, hap, hap2, pathOf, usingGbz]);

  const ghostPaths = useMemo<GraphPath[]>(() => {
    if (layout !== "tubes" || !ghosts || isolate) return [];
    if (usingGbz) {
      if (thread || thread2) return [];
      return threadNames(packed.data)
        .slice(0, 8)
        .map((name, index) => pathOf(name, GHOST_COLORS[index % GHOST_COLORS.length] ?? "#1d3f66", true));
    }
    if (hap || hap2) return [];
    return fewestMissing(displayRows, 8).map((row, index) => pathOf(row.id, GHOST_COLORS[index % GHOST_COLORS.length] ?? "#1d3f66", true));
  }, [layout, ghosts, isolate, hap, hap2, displayRows, pathOf, usingGbz, thread, thread2, packed.data]);

  const highlight = useMemo(() => {
    if (isolate && graphPaths.length) {
      const next = new Set<string>();
      for (const path of graphPaths) for (const id of path.nodes) next.add(id);
      return next;
    }
    if (graphPaths.length) {
      const next = new Set<string>();
      for (const path of graphPaths) for (const id of path.nodes) next.add(id);
      return next;
    }
    if (linkedMembers && linkedMembers.size) return linkedMembers;
    if (selected) return new Set([selected]);
    return null;
  }, [isolate, graphPaths, linkedMembers, selected]);

  const columnStats = useMemo(() => {
    const observed = alleles.data?.bubble_calls ?? [];
    if (bubbleIds.length && observed.length) {
      return bubbleIds.map((id, col) => ({
        id,
        entropy: columnEntropy(observed, col),
        missing: columnMissingness(observed, col),
      }));
    }
    return matrix.bubbles.map((id, col) => ({
      id,
      entropy: columnEntropy(displayRows.map((row) => row.observed), col),
      missing: columnMissingness(displayRows.map((row) => row.observed), col),
    }));
  }, [bubbleIds, alleles.data, matrix.bubbles, displayRows]);

  const hits = useMemo(
    () =>
      searchHits(query, {
        nodes: graph.data?.nodes ?? [],
        haplotypes: displayRows.map((row) => row.id),
        genes: genes.data?.genes ?? [],
      }),
    [query, graph.data, displayRows, genes.data],
  );

  const viewWindow = useMemo(() => {
    const g = graph.data;
    if (!g) return null;
    if (zoom === "overview") return { start: g.start, end: g.end };
    if (zoom === "bubble" && !usingGbz) {
      const nested = hierarchy.data?.ids?.nested ?? [];
      const focus = (linkedBubble && nested.includes(linkedBubble) ? linkedBubble : null) ?? nested[0] ?? linkedBubble;
      const members = focus ? bubbleMembers(focus) : [];
      const boxes = g.nodes.filter((item) => members.includes(item.id));
      if (boxes.length) {
        const start = Math.min(...boxes.map((item) => item.so ?? item.x));
        const end = Math.max(...boxes.map((item) => (item.so ?? item.x) + item.length));
        const pad = Math.max(200, Math.floor((end - start) * 0.2));
        return {
          start: Math.max(g.start, Math.floor(start - pad)),
          end: Math.min(g.end, Math.ceil(end + pad)),
        };
      }
    }
    if (!node) return { start: g.start, end: g.end };
    const origin = node.so ?? node.x;
    const pad = zoom === "node" ? Math.max(node.length * 4, g.region_id === "ecoli" ? 8000 : 4000) : g.region_id === "ecoli" ? 120000 : 40000;
    return {
      start: Math.max(g.start, Math.floor(origin - pad)),
      end: Math.min(g.end, Math.ceil(origin + node.length + pad)),
    };
  }, [graph.data, zoom, node, usingGbz, hierarchy.data, linkedBubble]);

  const maskKey = maskKeyOf(mask);
  const bins = v2.data?.bins ?? demo.data?.bins;
  const masks = v2.data?.masks ?? demo.data?.masks;
  const pooled = masks?.[maskKey]?.[method] ?? demo.data?.pooled[method];
  const rareV2 = bins?.rare?.attention_v2;
  const rareNn = bins?.rare?.nn;
  const rareN = bins?.rare?.n_scored;
  const rareLoses = rareV2 != null && rareNn != null && rareV2 < rareNn;
  const stopPlay = useCallback(() => {
    setPlaying(false);
    setDemoIndex(0);
  }, []);

  const markCase = useCallback((step: CaseStep) => {
    setCaseDone((prev) => (prev[step] ? prev : { ...prev, [step]: true }));
  }, []);

  const applyLevel = useCallback(
    (level: ZoomLevel, fromPlay = false) => {
      if (!fromPlay) stopPlay();
      if (level !== "overview" && !selected && graph.data) {
        const focus = demoFocusId(graph.data.nodes.filter((item) => !item.backbone).map((item) => item.id));
        if (focus) setSelected(focus);
      }
      setZoom(level);
    },
    [graph.data, selected, stopPlay],
  );

  const startPlay = useCallback(() => {
    setPanel("look");
    setRegion(DEMO_REGION as RegionId);
    setDemoIndex(0);
    setZoom("overview");
    setPlaying(true);
    setBottomOpen(true);
  }, [setPanel, setRegion]);

  const resetAll = useCallback(() => {
    stopPlay();
    setZoom("overview");
    setSelected(null);
    setBubble(null);
    setHap(null);
    setHap2(null);
    setFilled(new Set());
    setReconcileCat(null);
    setSelectedGene(null);
    setHoverRow(null);
    setHoverBubble(null);
    setIsolate(false);
    setQuery("");
    setThread(null);
    setThread2(null);
    setCluster(false);
    setJoinColumn(null);
  }, [stopPlay]);

  useEffect(() => {
    if (!playing || !graph.data || region !== DEMO_REGION) return;
    const focus = demoFocusId(graph.data.nodes.filter((item) => !item.backbone).map((item) => item.id));
    if (focus && selected !== focus) setSelected(focus);
  }, [playing, graph.data, region, selected]);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => {
      const next = demoIndex + 1;
      if (next >= DEMO_STEPS.length) {
        setPlaying(false);
        return;
      }
      setDemoIndex(next);
      setZoom(DEMO_STEPS[next].level);
    }, DEMO_MS);
    return () => window.clearTimeout(timer);
  }, [playing, demoIndex]);

  useEffect(() => {
    const next = new URLSearchParams(window.location.search);
    const values: Record<string, string> = {
      color: activeColor === "occupancy" && usingGbz ? "" : activeColor === "backbone" ? "" : activeColor,
      hap: hap ?? "",
      hap2: hap2 ?? "",
      node: selected ?? "",
      bubble: linkedBubble ?? "",
      layout: layout === "blocks" ? "" : layout,
      q: query,
      inspect: inspect,
      graph: usingGbz ? "" : region === "ecoli" ? "" : graphKind,
      thread: thread ?? "",
      ref: usingGbz && layoutRef === "CHM13" ? "CHM13" : "",
    };
    let changed = false;
    for (const [key, value] of Object.entries(values)) {
      if (value) {
        if (next.get(key) !== value) {
          next.set(key, value);
          changed = true;
        }
      } else if (next.has(key)) {
        next.delete(key);
        changed = true;
      }
    }
    if (changed) setSearchParams(next, { replace: true });
  }, [activeColor, hap, hap2, selected, linkedBubble, layout, query, inspect, graphKind, thread, usingGbz, region, layoutRef, setSearchParams]);

  function onSelectNode(id: string | null) {
    stopPlay();
    setSelected(id);
    if (usingGbz) {
      setBubble(null);
      const hit = id ? graph.data?.nodes.find((item) => item.id === id) : undefined;
      const cols = columnsCoveredByNode(sites.data?.sites ?? [], hit);
      const key = cols[0] != null ? (matrix.bubbles[cols[0]] ?? null) : null;
      setJoinColumn(key);
      setInspect("node");
      if (id) markCase("fork");
      if (cols.length) markCase("matrix");
      return;
    }
    const nextBubble = id && bubbleIds.length ? bubbleForNode(bubbleIds, id) : null;
    setBubble(nextBubble);
    setJoinColumn(null);
    setInspect("node");
    if (id) {
      markCase("fork");
      if (nextBubble) markCase("matrix");
    }
  }

  function onSelectColumn(id: string | null) {
    stopPlay();
    setJoinColumn(id);
    if (usingGbz) {
      setBubble(null);
      const pos = posFromColumnId(id, sites.data?.sites ?? []);
      const hit = pos != null ? nodeCoveringPos(graph.data?.nodes ?? [], pos) : null;
      if (hit) {
        setSelected(hit.id);
        setZoom("node");
        markCase("matrix");
        markCase("fork");
      } else {
        setSelected(null);
        if (id) markCase("matrix");
      }
      return;
    }
    setBubble(id);
    const members = id ? bubbleMembers(id) : [];
    const hit = members.find((member) => graph.data?.nodes.some((item) => item.id === member));
    if (hit) setSelected(hit);
    if (id) {
      markCase("matrix");
      if (hit) markCase("fork");
    }
  }

  function pickThread(id: string) {
    stopPlay();
    if (thread === id) {
      setThread(null);
      setThread2(null);
      return;
    }
    if (thread2 === id) {
      setThread2(null);
      return;
    }
    if (!thread) {
      setThread(id);
      return;
    }
    setThread2(id);
  }

  function pickHaplotype(id: string) {
    stopPlay();
    setInspect("hap");
    setBottom("matrix");
    if (hap === id) {
      setHap(null);
      setHap2(null);
      return;
    }
    if (hap2 === id) {
      setHap2(null);
      return;
    }
    if (!hap) {
      setHap(id);
      return;
    }
    setHap2(id);
    markCase("compare");
  }

  function setReference(id: string) {
    stopPlay();
    setInspect("hap");
    if (hap && hap !== id) {
      setHap2(hap);
      markCase("compare");
    }
    setHap(id);
  }

  function jumpHit(hit: SearchHit) {
    setSearchOpen(false);
    if (hit.kind === "hap") {
      stopPlay();
      setHap(hit.id);
      setInspect("hap");
      setHapFilter(hit.id.includes("#") ? (hit.id.split("#")[0] ?? hit.id) : hit.id);
      return;
    }
    if (hit.kind === "gene") {
      setSelectedGene(hit.id);
      setColor("gene");
      const item = genes.data?.genes?.find((g) => g.symbol === hit.id);
      if (usingGbz) {
        const pos = item?.start;
        const cover = pos != null ? nodeCoveringPos(graph.data?.nodes ?? [], pos) : null;
        if (cover) {
          onSelectNode(cover.id);
          setZoom("node");
        }
      } else {
        const first = item?.backbone?.[0];
        if (first) {
          onSelectNode(first);
          setZoom("node");
        }
      }
      setInspect("gene");
      return;
    }
    onSelectNode(hit.id);
    setZoom("node");
    setInspect("node");
  }

  function onImputeCell(id: string, index: number) {
    if (hap !== id && hap2 !== id) {
      if (!hap) setHap(id);
      else {
        setHap2(id);
        markCase("compare");
      }
    }
    setFilled((prev) => {
      const next = new Set(prev);
      next.add(cellKey(id, index));
      return next;
    });
    markCase("impute");
  }

  function changeRegion(next: RegionId) {
    stopPlay();
    setRegion(next);
    setSelected(null);
    setBubble(null);
    setZoom("overview");
    setHap(null);
    setHap2(null);
    setFilled(new Set());
    setReconcileCat(null);
    setSelectedGene(null);
    setHapFilter("");
    setQuery("");
    setThread(null);
    setThread2(null);
    setCluster(false);
    setJoinColumn(null);
    setGraphKind(defaultGraphKind(next));
    setLayoutRef("GRCh38");
  }

  function jumpToPos(pos: number) {
    const hit = nodeCoveringPos(graph.data?.nodes ?? [], pos);
    if (hit) {
      onSelectNode(hit.id);
      setZoom("node");
    }
  }

  function pickReconcile(cat: string) {
    setColor("reconcile");
    setReconcileCat(cat);
    setBottom("reconcile");
    setBottomOpen(true);
    markCase("reconcile");
  }

  function exportPng() {
    void graphRef.current?.exportPng();
    markCase("export");
  }

  function exportSvg() {
    graphRef.current?.exportSvg();
    markCase("export");
  }

  function exportCsv() {
    if (!displayRows.length) return;
    downloadBlob(`panloom-${region}-completion.csv`, new Blob([completionCsv(displayRows, matrix.bubbles)], { type: "text/csv" }));
    markCase("export");
  }

  async function exportCmd() {
    const ok = await copyText("python -m panloom eval-m2");
    setCopied(ok);
    if (ok) markCase("export");
  }

  async function copyView() {
    const ok = await copyText(window.location.href);
    setCopiedView(ok);
  }

  function exportSession() {
    const totals = reconcile.data?.totals;
    const snapshot = {
      region,
      graph: region === "ecoli" ? "gaf" : usingGbz ? "gbz" : "sv",
      thread,
      hap,
      hap2,
      node: selected,
      method,
      mask,
      url: window.location.href,
      reconcile_totals: totals ?? null,
    };
    downloadBlob(`panloom-${region}-session.json`, new Blob([sessionJson(snapshot)], { type: "application/json" }));
    downloadBlob(
      `panloom-${region}-session.html`,
      new Blob([sessionHtml(snapshot, lang === "zh" ? BENCH.limit.zh : BENCH.limit.en)], { type: "text/html" }),
    );
    if (displayRows.length) {
      downloadBlob(`panloom-${region}.csv`, new Blob([completionCsv(displayRows, matrix.bubbles)], { type: "text/csv" }));
    }
    const chrom = genes.data?.chrom ?? graph.data?.reference ?? region;
    const bedRows = (genes.data?.genes ?? [])
      .filter((gene) => gene.start != null && gene.end != null)
      .map((gene) => ({ chrom, start: gene.start, end: gene.end, name: gene.symbol }));
    downloadBlob(`panloom-${region}.bed`, new Blob([toBed(bedRows)], { type: "text/plain" }));
    if (graph.data) {
      const selectedWalk = graphPaths[0];
      const walk =
        selectedWalk && selectedWalk.nodes.length && (graph.data.path_count ?? 0) > 0
          ? { name: selectedWalk.id, nodes: selectedWalk.nodes }
          : null;
      downloadBlob(
        `panloom-${region}.gfa`,
        new Blob(
          [
            toGfa(
              {
                region_id: graph.data.region_id,
                reference: graph.data.reference,
                path_count: graph.data.path_count,
                nodes: graph.data.nodes,
                edges: graph.data.edges,
              },
              walk,
            ),
          ],
          { type: "text/plain" },
        ),
      );
    }
    downloadBlob(
      `panloom-${region}.vcf`,
      new Blob([toReconcileVcf(chrom, reconcile.data?.records ?? [])], { type: "text/plain" }),
    );
    downloadBlob("reproduce.sh", new Blob([reproduceSh(region)], { type: "text/plain" }));
    markCase("export");
  }

  function stepMismatch(dir: 1 | -1) {
    if (bottom === "reconcile") {
      const sites = (reconcile.data?.records ?? []).filter((rec) => rec.category === reconcileCat && rec.pos != null);
      if (!sites.length) return;
      jumpIndex.current = (jumpIndex.current + dir + sites.length) % sites.length;
      const pos = sites[jumpIndex.current]?.pos;
      if (pos != null) jumpToPos(pos);
      return;
    }
    const cells = mismatchCells(filteredRows);
    if (!cells.length) return;
    jumpIndex.current = (jumpIndex.current + dir + cells.length) % cells.length;
    const cell = cells[jumpIndex.current];
    if (!cell) return;
    pickHaplotype(cell.hap);
    const bid = matrix.bubbles[cell.col];
    if (bid) onSelectColumn(bid);
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setHelp(false);
        setSearchOpen(false);
        setPaletteOpen(false);
        setHoverRow(null);
        setHoverBubble(null);
        searchRef.current?.blur();
        return;
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen((open) => !open);
        setPaletteQuery("");
        return;
      }
      if (typingTarget(event.target)) return;
      const key = event.key.toLowerCase();
      if (event.key === "/") {
        event.preventDefault();
        searchRef.current?.focus();
        setSearchOpen(true);
      } else if (event.key === "?") {
        event.preventDefault();
        setHelp((open) => !open);
      } else if (event.key === "1") applyLevel("overview");
      else if (event.key === "2") applyLevel("chain");
      else if (event.key === "3") applyLevel("node");
      else if (event.key === "4") applyLevel("bubble");
      else if (key === "d") {
        event.preventDefault();
        if (playing) stopPlay();
        else startPlay();
      } else if (key === "r") {
        event.preventDefault();
        resetAll();
      } else if (key === "f") {
        event.preventDefault();
        setIsolate((value) => !value);
      } else if (key === "j") {
        event.preventDefault();
        stepMismatch(1);
      } else if (key === "k") {
        event.preventDefault();
        stepMismatch(-1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [applyLevel, playing, resetAll, startPlay, stopPlay, bottom, reconcileCat, reconcile.data, filteredRows, matrix.bubbles]);

  useEffect(() => {
    if (panel === "impute") setBottom("matrix");
    if (panel === "audit" || panel === "results") setBottom("scores");
  }, [panel]);

  const coords = graph.data
    ? `${graph.data.reference} ${count(graph.data.start)}–${count(graph.data.end)}`
    : region.toUpperCase();
  const titles: Record<PanelId, string> = {
    look: lang === "zh" ? "看图" : "Look",
    impute: lang === "zh" ? "做补全" : "Impute",
    audit: lang === "zh" ? "看审计" : "Audit",
    results: lang === "zh" ? "结果" : "Results",
  };
  const levelLabel =
    zoom === "overview"
      ? lang === "zh"
        ? "总览"
        : "Overview"
      : zoom === "chain"
        ? lang === "zh"
          ? "链"
          : "Chain"
        : zoom === "bubble"
          ? lang === "zh"
            ? "气泡"
            : "Bubble"
          : lang === "zh"
            ? "节点"
            : "Node";

  const freqItems: BarItem[] = m1api.data
    ? [
        { key: "with_freq", label: lang === "zh" ? "含频率 GBDT" : "GBDT with freq", value: m1api.data.cohort_frequency.with_freq_gbdt, deployed: false },
        { key: "minus_freq", label: lang === "zh" ? "去掉频率 GBDT" : "GBDT minus freq", value: m1api.data.cohort_frequency.minus_freq_gbdt, deployed: false, alert: true },
        { key: "type_snp", label: lang === "zh" ? "type_snp 基线" : "type_snp baseline", value: m1api.data.cohort_frequency.minus_freq_type_snp, deployed: true },
      ]
    : [];
  const typeItems: BarItem[] = m1api.data
    ? [
        { key: "indel", label: "indel GBDT", value: m1api.data.hg002_v2.indel_gbdt, deployed: Boolean(m1api.data.hg002_v2.deployed_indel) },
        { key: "snv", label: "SNV GBDT", value: m1api.data.hg002_v2.snv_gbdt, deployed: Boolean(m1api.data.hg002_v2.deployed_snv), alert: true },
        { key: "pooled", label: lang === "zh" ? "合池 A+D" : "pooled A+D", value: m1api.data.hg002_v2.ad, deployed: Boolean(m1api.data.hg002_v2.deployed) },
      ]
    : [];

  let resultItems: BarItem[] = [];
  if (fig === "m2" && m2api.data) {
    resultItems = [
      { key: "v2", label: "attention v2", value: m2api.data.pooled.attention_v2, deployed: m2api.data.deployed_on_figure === "attention_v2" },
      { key: "nn", label: "NN", value: m2api.data.pooled.nn },
      { key: "maj", label: "majority", value: m2api.data.pooled.majority },
      { key: "rare-v2", label: lang === "zh" ? "稀有 v2" : "rare v2", value: m2api.data.bins.rare?.attention_v2, alert: true },
      { key: "rare-nn", label: lang === "zh" ? "稀有 NN" : "rare NN", value: m2api.data.bins.rare?.nn },
    ];
  } else if (fig === "m1" && m1api.data) {
    resultItems = [
      { key: "ad", label: "A+D", value: m1api.data.hg002_v2.ad, deployed: Boolean(m1api.data.hg002_v2.deployed) },
      { key: "indel", label: "indel", value: m1api.data.hg002_v2.indel_gbdt, deployed: Boolean(m1api.data.hg002_v2.deployed_indel) },
      { key: "snv", label: "SNV", value: m1api.data.hg002_v2.snv_gbdt, deployed: Boolean(m1api.data.hg002_v2.deployed_snv), alert: true },
    ];
  } else if (fig === "coverage" && coverage.data) {
    resultItems = [
      { key: "gbdt", label: "coverage GBDT", value: coverage.data.pooled.gbdt.auroc, deployed: coverage.data.ecoli_coverage_train },
      { key: "repeat", label: "repeat", value: coverage.data.pooled.repeat.auroc },
      { key: "maj", label: "majority", value: coverage.data.pooled.majority.auroc },
    ];
  } else if (fig === "gene") {
    resultItems = [
      { key: "mlp", label: "gene-block MLP", value: models.data?.metrics?.m2_gene_block?.mlp?.accuracy_mean, deployed: true },
      { key: "maj", label: "majority", value: models.data?.metrics?.m2_gene_block?.majority?.accuracy_mean },
    ];
  } else if (fig === "mash" && mash.data) {
    resultItems = [
      { key: "mash", label: "Mash non-core", value: mash.data.mash_non_core, deployed: false, alert: true },
      { key: "mlp", label: "MLP non-core", value: mash.data.mlp_non_core, deployed: mash.data.deployed_on_figure === "mlp" },
      { key: "maj", label: "majority non-core", value: mash.data.majority_non_core },
    ];
  } else if (fig === "undeployed") {
    resultItems = [
      { key: "gru", label: "GRU", value: models.data?.metrics?.human_m2?.site_block?.gru?.accuracy_mean, deployed: false, alert: true },
      { key: "gnn", label: "GNN", value: models.data?.metrics?.m1_ablation_auroc?.gnn, deployed: false, alert: true },
      { key: "hybrid", label: "hybrid", value: hybrid.data?.hybrid, deployed: false, alert: true },
      { key: "mash", label: "Mash non-core", value: mash.data?.mash_non_core, deployed: false, alert: true },
    ];
  }

  const barItems = panel === "audit" ? (axis === "freq" ? freqItems : typeItems) : resultItems;
  const stepNow = currentCaseStep(caseDone);
  const caseCopy = CASE[stepNow];
  const allDone = Object.values(caseDone).every(Boolean);
  const status = playing ? t(BENCH.playing) : allDone ? t(BENCH.done) : lang === "zh" ? caseCopy.prompt.zh : caseCopy.prompt.en;
  const reconcileSites = (reconcile.data?.records ?? []).filter((rec) => rec.category === reconcileCat).slice(0, 80);
  const reconcileTotals =
    reconcile.data?.totals ??
    reconcile.data?.records?.reduce<Record<string, number>>((accu, rec) => {
      accu[rec.category] = (accu[rec.category] ?? 0) + 1;
      return accu;
    }, {});

  const hapInspect = hap
    ? {
        id: hap,
        observed: displayRows.find((row) => row.id === hap)?.observed ?? "",
        predicted: displayRows.find((row) => row.id === hap)?.predicted ?? "",
        missing: missingCount(displayRows.find((row) => row.id === hap)?.observed ?? ""),
        diffs: (() => {
          const row = displayRows.find((item) => item.id === hap);
          const other = hap2 ? displayRows.find((item) => item.id === hap2) : undefined;
          if (!row) return [];
          const against = other?.observed ?? row.predicted;
          const out: { col: number; bubble: string; observed: string; predicted: string }[] = [];
          const width = Math.max(row.observed.length, against.length);
          for (let col = 0; col < width; col += 1) {
            const a = row.observed[col] ?? ".";
            const b = against[col] ?? ".";
            if (a === "." || b === "." || a === b) continue;
            out.push({ col, bubble: matrix.bubbles[col] ?? String(col), observed: a, predicted: b });
          }
          return out;
        })(),
      }
    : null;

  const nodeRows = useMemo(() => {
    const list = (graph.data?.nodes ?? []).map((item) => ({
      id: item.id,
      bp: item.length,
      backbone: item.backbone,
      gene: geneOf[item.id] ?? "",
      occupancy: item.occupancy ?? null,
    }));
    const copy = [...list];
    copy.sort((a, b) => {
      if (nodeSort === "bp") return b.bp - a.bp;
      if (nodeSort === "backbone") return Number(b.backbone) - Number(a.backbone) || a.id.localeCompare(b.id);
      if (nodeSort === "gene") return a.gene.localeCompare(b.gene) || a.id.localeCompare(b.id);
      if (nodeSort === "occupancy") return (b.occupancy ?? -1) - (a.occupancy ?? -1);
      return a.id.localeCompare(b.id);
    });
    return copy;
  }, [graph.data, geneOf, nodeSort]);

  const inspectKind: InspectKind | null = inspect === "hap" && hap ? "hap" : inspect === "gene" && gene ? "gene" : node ? "node" : null;
  const graphSource = region === "ecoli" ? "gaf" : usingGbz ? "gbz" : "sv";
  const pathSource = region === "ecoli" ? "gaf" : usingGbz ? "walks" : "bubble-members";
  const joinMode = usingGbz || matrix.siteCount ? "pos" : "bubble";
  const threads = threadNames(packed.data);
  const refNames = packedRefNames(packed.data?.path_names ?? []);
  const canSwitchRef = usingGbz && refNames.both;
  const failureRows: FailureRecord[] = (() => {
    if (region === "ecoli") {
      const block = failuresDoc.data?.regions?.ecoli;
      return [...(block?.records ?? []), ...(block?.m1 ?? [])];
    }
    const regions = failuresDoc.data?.regions ?? {};
    const own = regions[region]?.records ?? [];
    const others = Object.entries(regions)
      .filter(([id]) => id !== region && id !== "ecoli")
      .flatMap(([id, block]) => (block?.records ?? []).map((rec) => ({ ...rec, strain: rec.strain ?? id })));
    const fromApi = [...own, ...others].slice(0, 80);
    if (fromApi.length) return fromApi;
    return (reconcile.data?.records ?? []).filter((rec) => rec.category !== "match").slice(0, 80);
  })();
  const matrixBusy = (region !== "ecoli" && sites.loading) || alleles.loading || regionM2.loading || (region === "c4" && demo.loading);
  const matrixErr = sites.error || alleles.error || regionM2.error;
  const bubbleRows = useMemo(() => {
    const root = new Set(hierarchy.data?.ids?.root ?? []);
    const nested = new Set(hierarchy.data?.ids?.nested ?? []);
    return graphBubbles.map((id) => ({
      id,
      kind: nested.has(id) ? "nested" : root.has(id) ? "root" : "other",
      members: bubbleMembers(id).length,
    }));
  }, [graphBubbles, hierarchy.data]);
  const shownThreads = useMemo(() => {
    const needle = threadFilter.trim().toLowerCase();
    const list = needle ? threads.filter((name) => name.toLowerCase().includes(needle)) : threads;
    return list.slice(0, 80);
  }, [threads, threadFilter]);
  const paletteCommands: PaletteCommand[] = (() => {
    const cmds: PaletteCommand[] = [];
    const needle = paletteQuery.trim().toLowerCase();
    const nodeHits = (graph.data?.nodes ?? []).filter((item) => !needle || item.id.toLowerCase().includes(needle)).slice(0, 12);
    for (const item of nodeHits) {
      cmds.push({
        id: `node:${item.id}`,
        group: "node",
        label: item.id,
        hint: `${item.length} bp`,
        run: () => {
          onSelectNode(item.id);
          setZoom("node");
        },
      });
    }
    for (const name of threads.filter((item) => !needle || item.toLowerCase().includes(needle)).slice(0, 12)) {
      cmds.push({ id: `thread:${name}`, group: "thread", label: name, hint: "GBWT", run: () => pickThread(name) });
    }
    for (const item of REGIONS) {
      cmds.push({ id: `region:${item.id}`, group: "region", label: item.id, run: () => changeRegion(item.id) });
    }
    for (const item of COLORS) {
      cmds.push({ id: `color:${item.key}`, group: "color", label: item.key, run: () => setColor(item.key) });
    }
    cmds.push({ id: "graph:gbz", group: "graph", label: "graph=gbz", run: () => setGraphKind("gbz") });
    cmds.push({ id: "graph:sv", group: "graph", label: "graph=sv", run: () => setGraphKind("sv") });
    if (canSwitchRef) {
      cmds.push({ id: "ref:GRCh38", group: "ref", label: "ref=GRCh38", run: () => setLayoutRef("GRCh38") });
      cmds.push({ id: "ref:CHM13", group: "ref", label: "ref=CHM13", run: () => setLayoutRef("CHM13") });
    }
    cmds.push({ id: "export:png", group: "export", label: "export PNG", run: exportPng });
    cmds.push({ id: "export:csv", group: "export", label: "export CSV", run: exportCsv });
    cmds.push({ id: "export:session", group: "export", label: "export session", run: exportSession });
    cmds.push({ id: "export:cmd", group: "export", label: "export eval-m2", run: () => void exportCmd() });
    return cmds;
  })();

  return (
    <div
      className="bench"
      data-bench="workbench"
      data-side={sideOpen ? "on" : "off"}
      data-detail={detailOpen ? "on" : "off"}
      data-bottom={bottomOpen ? "on" : "off"}
      data-case={caseOpen ? "on" : "off"}
      data-panel={panel}
      data-level={zoom}
      data-playing={playing ? "1" : "0"}
      data-selected={selected ?? ""}
      data-bubble={linkedBubble ?? ""}
      data-hap={hap ?? ""}
      data-hap2={hap2 ?? ""}
      data-paths={graphPaths.map((path) => path.id).join(",")}
      data-pathcount={String(graphPaths.reduce((n, path) => n + path.nodes.length, 0))}
      data-view={viewMode}
      data-task={stepNow}
      data-reconcile={reconcileCat ?? ""}
      data-filled={String(filled.size)}
      data-layout={layout}
      data-hap-total={String(displayRows.length)}
      data-site-total={String(matrix.siteCount || 0)}
      data-inspect={inspectKind ?? ""}
      data-graph-source={graphSource}
      data-node-count={String(graph.data?.node_count ?? 0)}
      data-path-source={pathSource}
      data-thread={thread ?? ""}
      data-join={joinMode}
      data-cluster={cluster ? "1" : "0"}
      data-ref={usingGbz ? layoutRef : ""}
    >
      <a className="skip-link" href="#graph-pane">
        {lang === "zh" ? "跳到主图" : "Skip to graph"}
      </a>
      <header className="bench__top">
        <a className="wordmark" href="#graph-pane">
          Pan<em>Loom</em>
        </a>
        <div className="search">
          <input
            ref={searchRef}
            data-surface="search"
            value={query}
            placeholder={t(BENCH.search)}
            aria-label={t(BENCH.search)}
            onChange={(event) => {
              setQuery(event.target.value);
              setSearchOpen(true);
            }}
            onFocus={() => setSearchOpen(true)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && hits[0]) {
                event.preventDefault();
                jumpHit(hits[0]);
              }
              if (event.key === "Escape") {
                setSearchOpen(false);
                searchRef.current?.blur();
              }
            }}
          />
          {searchOpen && query.trim() && hits.length ? (
            <ul className="search__list" data-surface="search-list">
              {hits.map((hit) => (
                <li key={`${hit.kind}-${hit.id}`}>
                  <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => jumpHit(hit)}>
                    <span className="mono">{hit.label}</span>
                    <span className="muted">{hit.kind}{hit.hint ? ` · ${hit.hint}` : ""}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
        <p className="bench__title">
          <strong>{titles[panel]}</strong>
          <span className="mono">
            {levelLabel} · {coords}
          </span>
        </p>
        <div className="bench__play">
          <button type="button" className={playing ? "btn is-on" : "btn"} aria-pressed={playing} onClick={() => (playing ? stopPlay() : startPlay())}>
            {t(BENCH.play)}
          </button>
          <button type="button" className="btn btn--quiet" onClick={resetAll}>
            {t(BENCH.reset)}
          </button>
          <button type="button" className="btn btn--quiet" data-surface="copy-view" onClick={() => void copyView()}>
            {copiedView ? t(BENCH.copiedView) : t(BENCH.copyView)}
          </button>
        </div>
        <div className="toggles">
          {!caseOpen ? (
            <button type="button" className="toggle" data-surface="case-toggle" onClick={() => setCaseOpen(true)}>
              {t(BENCH.caseShow)}
            </button>
          ) : null}
          <button type="button" className="toggle" onClick={() => setLang(lang === "zh" ? "en" : "zh")} aria-pressed={lang === "en"} aria-label={lang === "zh" ? "切换为英文" : "Switch to Chinese"}>
            {lang === "zh" ? "中 / EN" : "EN / 中"}
          </button>
          <button type="button" className="toggle" onClick={() => setTheme(theme === "light" ? "dark" : "light")} aria-pressed={theme === "dark"} aria-label={lang === "zh" ? "切换明暗主题" : "Toggle colour theme"}>
            {theme === "light" ? (lang === "zh" ? "亮" : "Light") : lang === "zh" ? "暗" : "Dark"}
          </button>
        </div>
      </header>

      {caseOpen ? (
      <nav className="bench__tasks" data-surface="task-bar" aria-label={lang === "zh" ? "C4 案例" : "C4 case"}>
        <ol>
          {(Object.keys(CASE) as CaseStep[]).map((key, index) => {
            const item = CASE[key];
            const done = caseDone[key];
            const current = !allDone && key === stepNow;
            return (
              <li key={key} data-step={key} className={done ? "is-done" : current ? "is-current" : undefined}>
                <span className="bench__task-n">{done ? "✓" : index + 1}</span>
                {lang === "zh" ? item.zh : item.en}
              </li>
            );
          })}
        </ol>
        <p className="bench__now" data-surface="task-now">
          {status}
        </p>
        <button type="button" className="btn btn--quiet" data-surface="case-toggle" onClick={() => setCaseOpen(false)}>
          {t(BENCH.caseHide)}
        </button>
      </nav>
      ) : null}

      <aside className="bench__side" aria-label={lang === "zh" ? "控件" : "Controls"}>
        <div className={panel === "look" ? "bench__block is-focus" : "bench__block"} data-block="region">
          <Field label={lang === "zh" ? "区段" : "Region"}>
            <select value={region} onChange={(event) => changeRegion(event.target.value as RegionId)}>
              {REGIONS.map((item) => (
                <option key={item.id} value={item.id}>
                  {lang === "zh" ? item.zh : item.en}
                </option>
              ))}
            </select>
          </Field>
          {region !== "ecoli" && hasWalks(region) ? (
            <Pills
              legend={lang === "zh" ? "图" : "Graph"}
              value={graphKind}
              onChange={(next) => {
                if (isGraphKind(next)) {
                  setGraphKind(next);
                  setSelected(null);
                  setThread(null);
                  setThread2(null);
                  setZoom("overview");
                }
              }}
              options={[
                { key: "gbz", label: t(BENCH.graphGbz) },
                { key: "sv", label: t(BENCH.graphSv) },
              ]}
            />
          ) : null}
          <Pills
            legend={lang === "zh" ? "着色" : "ColorBy"}
            value={activeColor}
            onChange={(next) => {
              if (isColorMode(next)) setColor(next);
            }}
            options={COLORS.map((item) => ({
              key: item.key,
              label: lang === "zh" ? item.zh : item.en,
              disabled: Boolean(disableReason[item.key]),
              title: disableReason[item.key],
            }))}
          />
          {disableReason[color] ? <p className="hint">{disableReason[color]}</p> : null}
          <div className="reconcile-cats" data-surface="reconcile-cats">
            {RECONCILE_CATS.map((item) => (
              <button
                key={item.key}
                type="button"
                className={reconcileCat === item.key ? "is-on" : undefined}
                data-surface="reconcile-cat"
                data-cat={item.key}
                onClick={() => pickReconcile(item.key)}
              >
                {lang === "zh" ? item.zh : item.en}
                {reconcileTotals?.[item.key] != null ? ` ${reconcileTotals[item.key]}` : ""}
              </button>
            ))}
          </div>
        </div>

        <div className="bench__block" data-block="filter">
          <p className="mono hint">{selected ?? thread ?? hap ?? (lang === "zh" ? "搜 C4A，或点图，或点矩阵一行" : "Search C4A, click graph, or a row")}</p>
          {usingGbz && threads.length ? (
            <div data-block="threads">
              <span className="field-label">{t(BENCH.threads)}</span>
              <input
                data-surface="thread-filter"
                value={threadFilter}
                onChange={(event) => setThreadFilter(event.target.value)}
                placeholder="thread_0"
                aria-label={t(BENCH.threads)}
              />
              <div className="thread-list" data-surface="thread-picker">
                {shownThreads.map((name) => (
                  <button
                    key={name}
                    type="button"
                    className={name === thread || name === thread2 ? "is-on" : undefined}
                    data-surface="thread-row"
                    data-thread={name}
                    onClick={() => pickThread(name)}
                  >
                    {name}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </div>

        <div className={panel === "look" ? "bench__block is-focus" : "bench__block"} data-block="zoom">
          <Pills
            legend={lang === "zh" ? "级别" : "Zoom"}
            value={zoom}
            onChange={(level) => applyLevel(level)}
            options={[
              { key: "overview", label: lang === "zh" ? "总览" : "Overview" },
              { key: "chain", label: lang === "zh" ? "链" : "Chain" },
              { key: "bubble", label: lang === "zh" ? "气泡" : "Bubble" },
              { key: "node", label: lang === "zh" ? "节点" : "Node" },
            ]}
          />
        </div>

        <div className={panel === "impute" ? "bench__block is-focus" : "bench__block"} data-block="impute">
          <Pills
            legend={lang === "zh" ? "M2 方法" : "M2 method"}
            value={method}
            onChange={(next: MethodKey) => {
              setMethod(next);
              setPanel("impute");
              setBottom("matrix");
            }}
            options={METHODS.map((item) => ({ key: item.key, label: lang === "zh" ? item.zh : item.en }))}
          />
          <Pills
            legend={lang === "zh" ? "遮蔽" : "Mask"}
            value={mask}
            onChange={(next: MaskPct) => {
              setMask(next);
              setPanel("impute");
            }}
            options={MASKS.map((item) => ({ key: item.pct, label: `${item.pct}%` }))}
          />
          {rareLoses ? (
            <p className="warn hint">
              {lang === "zh"
                ? `稀有位点注意力 v2 ${acc(rareV2)} 输给最近邻 ${acc(rareNn)}（n=${count(rareN)}）。`
                : `Rare sites: attention v2 ${acc(rareV2)} loses to NN ${acc(rareNn)} (n=${count(rareN)}).`}
            </p>
          ) : null}
          <Pills
            legend={lang === "zh" ? "矩阵" : "Matrix"}
            value={viewMode}
            onChange={(next: MatrixView) => {
              setViewMode(next);
              setPanel("impute");
              setBottom("matrix");
            }}
            options={[
              { key: "observed", label: t(BENCH.observedOnly) },
              { key: "imputed", label: t(BENCH.withImpute) },
            ]}
          />
          {masks ? <MaskCurve masks={masks} method={method} maskKey={maskKey} /> : null}
        </div>

        <div className={panel === "audit" ? "bench__block is-focus" : "bench__block"} data-block="audit">
          <Pills
            legend={lang === "zh" ? "M1 审计轴" : "M1 audit axis"}
            value={axis}
            onChange={(next: Axis) => {
              setAxis(next);
              setPanel("audit");
              setBottom("scores");
            }}
            options={[
              { key: "freq", label: lang === "zh" ? "队列频率" : "Cohort frequency" },
              { key: "type", label: "indel / SNV" },
            ]}
          />
        </div>

        <div className={panel === "results" ? "bench__block is-focus" : "bench__block"} data-block="results">
          <span className="field-label">{lang === "zh" ? "结果图" : "Result figure"}</span>
          <ul className="endpoints">
            {FIGURES.map((item) => (
              <li key={item.key}>
                <button
                  type="button"
                  className={item.key === fig ? "is-on" : undefined}
                  onClick={() => {
                    setFig(item.key);
                    setPanel("results");
                    setBottom("scores");
                  }}
                >
                  {lang === "zh" ? item.zh : item.en}
                </button>
              </li>
            ))}
          </ul>
        </div>

        <div className="bench__block" data-block="download">
          <span className="field-label">Download</span>
          <div className="explorer__downloads">
            <button type="button" className="btn btn--quiet" data-surface="export-png" onClick={exportPng}>
              PNG
            </button>
            <button type="button" className="btn btn--quiet" data-surface="export-svg" onClick={exportSvg}>
              SVG
            </button>
            <button type="button" className="btn btn--quiet" data-surface="export-csv" onClick={exportCsv}>
              CSV
            </button>
            <button type="button" className="btn btn--quiet" data-surface="export-session" onClick={exportSession}>
              {t(BENCH.exportSession)}
            </button>
            <button type="button" className="btn btn--quiet" data-surface="export-cmd" onClick={() => void exportCmd()}>
              {copied ? (lang === "zh" ? "已复制" : "Copied") : "eval-m2"}
            </button>
            <AppLink className="btn btn--quiet" to={PATHS.data}>
              API
            </AppLink>
          </div>
        </div>
      </aside>

      <section className="bench__main" id="graph-pane">
        <div className="bench__tools" data-surface="graph-tools">
          <Pills
            legend={lang === "zh" ? "布局" : "Layout"}
            value={layout}
            onChange={setLayout}
            options={[
              { key: "blocks", label: t(BENCH.blocks) },
              { key: "tubes", label: t(BENCH.tubes) },
            ]}
          />
          <span data-surface="layout-ref">
            <Pills
              legend={t(BENCH.layoutRef)}
              value={layoutRef}
              onChange={(next) => {
                if (isLayoutRef(next) && canSwitchRef) setLayoutRef(next);
              }}
              options={[
                {
                  key: "GRCh38",
                  label: "GRCh38",
                  disabled: !canSwitchRef,
                  title: canSwitchRef ? undefined : lang === "zh" ? "path_names 没有第二条参考" : "path_names has no second reference",
                },
                {
                  key: "CHM13",
                  label: "CHM13",
                  disabled: !canSwitchRef,
                  title: canSwitchRef ? undefined : lang === "zh" ? "path_names 没有第二条参考" : "path_names has no second reference",
                },
              ]}
            />
          </span>
          <button type="button" className={ghosts ? "btn btn--quiet is-on" : "btn btn--quiet"} aria-pressed={ghosts} onClick={() => setGhosts((value) => !value)}>
            {t(BENCH.ghosts)}
          </button>
          <button type="button" className={isolate ? "btn btn--quiet is-on" : "btn btn--quiet"} aria-pressed={isolate} onClick={() => setIsolate((value) => !value)}>
            {t(BENCH.isolate)}
          </button>
          <button type="button" className="btn btn--quiet" disabled={!selected} onClick={() => applyLevel("node")}>
            {t(BENCH.zoomSelected)}
          </button>
          <button type="button" className="btn btn--quiet" onClick={() => applyLevel("overview")}>
            {t(BENCH.resetZoom)}
          </button>
          <button type="button" className="btn btn--quiet" onClick={() => setSideOpen((open) => !open)} aria-pressed={!sideOpen} aria-label={sideOpen ? t(BENCH.collapse) : t(BENCH.expand)}>
            {sideOpen ? "⟨" : "⟩"}
          </button>
          <button type="button" className="btn btn--quiet" onClick={() => setBottomOpen((open) => !open)}>
            {bottomOpen ? t(BENCH.hideBottom) : t(BENCH.showBottom)}
          </button>
          <button type="button" className="btn btn--quiet" onClick={() => setDetailOpen((open) => !open)}>
            {detailOpen ? t(BENCH.hideDetail) : t(BENCH.showDetail)}
          </button>
        </div>
        <div className="bench__canvas">
          {graph.data ? (
            <GraphCanvas
              ref={graphRef}
              graph={graph.data}
              selected={selected}
              onSelect={onSelectNode}
              tints={tints}
              risk={activeColor === "blind" ? (m1nodes.data?.nodes ?? null) : null}
              highlight={highlight}
              viewWindow={viewWindow}
              colorMode={activeColor}
              paths={graphPaths}
              hoverPaths={isolate ? [] : hoverPaths}
              ghostPaths={isolate ? [] : ghostPaths}
              graphSource={graphSource}
              pathSource={pathSource}
              thinEdges={zoom === "overview" && (graph.data.edge_count ?? graph.data.edges.length) > 4000}
              onPathActivate={usingGbz ? pickThread : setReference}
              bubbles={bubbleIds}
              selectedBubble={linkedBubble}
              onSelectBubble={onSelectColumn}
              onHoverBubble={setHoverBubble}
              hoverBubble={hoverBubble}
              lang={lang}
              layout={layout}
              geneOf={geneOf}
              bubbleOf={bubbleOf}
              genes={genes.data?.genes ?? []}
              selectedGene={selectedGene}
              onSelectGene={(symbol) => jumpHit({ kind: "gene", id: symbol, label: symbol })}
              columnStats={columnStats}
            />
          ) : (
            <div className={graph.error ? "plate plate--empty mono" : "plate plate--empty skel mono"}>
              {graph.error ? (lang === "zh" ? `${t(BENCH.fetchFailed)}：${graph.error}` : `${t(BENCH.fetchFailed)}: ${graph.error}`) : t(BENCH.loading)}
            </div>
          )}
        </div>
      </section>

      <Inspector
        kind={inspectKind}
        node={node}
        hap={hapInspect}
        gene={gene}
        neighbours={neighbours}
        bubble={linkedBubble}
        compareId={hap2}
        geneSymbols={overlapGenes.map((item) => item.symbol)}
        m1Score={node && m1nodes.data?.nodes ? (m1nodes.data.nodes[node.id] ?? null) : null}
        loading={graph.loading}
        error={graph.error}
        lang={lang}
        onJumpNode={(id) => {
          onSelectNode(id);
          setZoom("node");
        }}
        onJumpCol={onSelectColumn}
      />

      <section className="bench__bottom" aria-label={lang === "zh" ? "第二视图" : "Second view"}>
        <div className="bench__bottom-bar">
          <Pills
            legend={lang === "zh" ? "底栏" : "Bottom"}
            value={bottom}
            onChange={setBottom}
            options={[
              { key: "matrix", label: t(BENCH.matrix) },
              { key: "haps", label: t(BENCH.haps) },
              { key: "nodes", label: t(BENCH.nodes) },
              { key: "reconcile", label: t(BENCH.sites) },
              { key: "failures", label: t(BENCH.failures) },
              { key: "bubbles", label: t(BENCH.bubbles) },
              { key: "scores", label: t(BENCH.bars) },
            ]}
          />
        </div>
        {bottom === "matrix" ? (
          matrixBusy ? (
            <div className="plate plate--empty skel mono">{t(BENCH.loading)}</div>
          ) : matrixErr ? (
            <div className="plate plate--empty mono">{lang === "zh" ? `${t(BENCH.fetchFailed)}：${matrixErr}` : `${t(BENCH.fetchFailed)}: ${matrixErr}`}</div>
          ) : displayRows.length ? (
            <div className="matrix-shell">
              <div className="matrix-tools">
                <input
                  data-surface="hap-filter"
                  value={hapFilter}
                  onChange={(event) => setHapFilter(event.target.value)}
                  placeholder={lang === "zh" ? "过滤单倍型" : "Filter haplotype"}
                  aria-label={lang === "zh" ? "过滤单倍型" : "Filter haplotype"}
                />
                <button type="button" className="chip" data-surface="hap-chip" data-chip="HG002" onClick={() => setHapFilter("HG002")}>
                  HG002
                </button>
                <select value={hapSort} onChange={(event) => setHapSort(event.target.value as HapSort)} aria-label={lang === "zh" ? "排序" : "Sort"} disabled={cluster}>
                  <option value="id">id</option>
                  <option value="missing">{lang === "zh" ? "缺失数" : "missing"}</option>
                  <option value="diff">{lang === "zh" ? "与当前 hap 差异" : "diff vs hap"}</option>
                </select>
                <button
                  type="button"
                  className={cluster ? "chip is-on" : "chip"}
                  data-surface="cluster"
                  aria-pressed={cluster}
                  disabled={!hap}
                  onClick={() => setCluster((value) => !value)}
                >
                  {t(BENCH.cluster)}
                </button>
                <span className="mono hint">{fill(BENCH.shownOf, lang, { n: filteredRows.length, total: displayRows.length })}</span>
              </div>
              <AlleleGrid
                bubbles={matrix.bubbles}
                columnBubbles={matrix.columnBubbles}
                rows={filteredRows}
                selected={hap ?? ""}
                compare={hap2}
                onSelect={pickHaplotype}
                onActivate={setReference}
                selectedColumn={usingGbz ? joinColumn : linkedBubble}
                highlightColumns={highlightColumns}
                onSelectColumn={onSelectColumn}
                onImputeCell={onImputeCell}
                filled={filled}
                viewMode={viewMode}
                lang={lang}
                onHoverRow={setHoverRow}
                onHoverColumn={setHoverBubble}
              />
            </div>
          ) : (
            <div className="plate plate--empty mono">{lang === "zh" ? "这个区段没有矩阵。" : "No matrix for this region."}</div>
          )
        ) : bottom === "haps" ? (
          matrixBusy ? (
            <div className="plate plate--empty skel mono">{t(BENCH.loading)}</div>
          ) : filteredRows.length ? (
          <div className="tablewrap" data-surface="hap-table">
            <table className="data-table">
              <thead>
                <tr>
                  <th>
                    <button type="button" onClick={() => setHapSort("id")}>
                      id
                    </button>
                  </th>
                  <th>
                    <button type="button" onClick={() => setHapSort("missing")}>
                      missing
                    </button>
                  </th>
                  <th>
                    <button type="button" onClick={() => setHapSort("diff")}>
                      n_diff
                    </button>
                  </th>
                </tr>
              </thead>
              <tbody>
                {filteredRows.slice(0, 80).map((row) => {
                  const ref = hap ? displayRows.find((item) => item.id === hap)?.observed ?? "" : "";
                  return (
                    <tr key={row.id} className={row.id === hap ? "is-on" : row.id === hap2 ? "is-compare" : undefined}>
                      <td>
                        <button type="button" className="mono" data-surface="hap-row" onClick={() => pickHaplotype(row.id)}>
                          {row.id}
                        </button>
                      </td>
                      <td className="mono">{missingCount(row.observed)}</td>
                      <td className="mono">{hap ? nDiff(row.observed, ref) : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          ) : (
            <div className="plate plate--empty mono">{t(BENCH.none)}</div>
          )
        ) : bottom === "nodes" ? (
          graph.loading ? (
            <div className="plate plate--empty skel mono">{t(BENCH.loading)}</div>
          ) : graph.error ? (
            <div className="plate plate--empty mono">{lang === "zh" ? `${t(BENCH.fetchFailed)}：${graph.error}` : `${t(BENCH.fetchFailed)}: ${graph.error}`}</div>
          ) : nodeRows.length ? (
          <div className="tablewrap" data-surface="node-table">
            <table className="data-table">
              <thead>
                <tr>
                  {(["id", "bp", "backbone", "gene", "occupancy"] as NodeSort[]).map((key) => (
                    <th key={key}>
                      <button type="button" onClick={() => setNodeSort(key)}>
                        {key}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {nodeRows.slice(0, 400).map((row) => (
                  <tr key={row.id} className={row.id === selected ? "is-on" : undefined}>
                    <td>
                      <button
                        type="button"
                        className="mono"
                        data-surface="node-row"
                        onClick={() => {
                          onSelectNode(row.id);
                          setZoom("node");
                          setBottomOpen(true);
                        }}
                      >
                        {row.id}
                      </button>
                    </td>
                    <td className="mono">{count(row.bp)}</td>
                    <td>{row.backbone ? "Y" : ""}</td>
                    <td>{row.gene}</td>
                    <td className="mono">{row.occupancy ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          ) : (
            <div className="plate plate--empty mono">{t(BENCH.none)}</div>
          )
        ) : bottom === "reconcile" ? (
          reconcile.loading ? (
            <div className="plate plate--empty skel mono">{t(BENCH.loading)}</div>
          ) : reconcile.error ? (
            <div className="plate plate--empty mono">{lang === "zh" ? `${t(BENCH.fetchFailed)}：${reconcile.error}` : `${t(BENCH.fetchFailed)}: ${reconcile.error}`}</div>
          ) : reconcileSites.length ? (
            <ul className="site-list" data-surface="reconcile-sites">
              {reconcileSites.map((rec) => (
                <li key={`${rec.category}-${rec.pos}`}>
                  <button type="button" data-surface="reconcile-site" data-pos={String(rec.pos ?? "")} onClick={() => rec.pos != null && jumpToPos(rec.pos)}>
                    {count(rec.pos)} · {rec.category}
                    {rec.reason ? ` · ${rec.reason}` : ""}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <div className="plate plate--empty mono" data-surface="reconcile-sites">
              {reconcileCat
                ? lang === "zh"
                  ? `此类 listed records 为 0${reconcileTotals?.[reconcileCat] != null ? `（totals=${reconcileTotals[reconcileCat]}）` : "（JSON 可能截断）"}。`
                  : `No listed records for this category${reconcileTotals?.[reconcileCat] != null ? ` (totals=${reconcileTotals[reconcileCat]})` : " (JSON may be clipped)"}.`
                : lang === "zh"
                  ? "点一类对账，底栏列出位点。"
                  : "Click a reconcile category to list sites."}
            </div>
          )
        ) : bottom === "failures" ? (
          failuresDoc.loading ? (
            <div className="plate plate--empty skel mono">{t(BENCH.loading)}</div>
          ) : failuresDoc.error ? (
            <div className="plate plate--empty mono">{lang === "zh" ? `${t(BENCH.fetchFailed)}：${failuresDoc.error}` : `${t(BENCH.fetchFailed)}: ${failuresDoc.error}`}</div>
          ) : failureRows.length ? (
            <div className="tablewrap" data-surface="failures" data-n={String(failureRows.length)}>
              <p className="mono hint">n={failureRows.length}</p>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>pos</th>
                    <th>category</th>
                    <th>ref</th>
                    <th>alt</th>
                    <th>reason</th>
                  </tr>
                </thead>
                <tbody>
                  {failureRows.map((rec, index) => (
                    <tr key={`${rec.category}-${rec.pos}-${index}`}>
                      <td>
                        <button
                          type="button"
                          className="mono"
                          data-surface="failure-row"
                          data-pos={String(rec.pos ?? "")}
                          onClick={() => rec.pos != null && jumpToPos(rec.pos)}
                        >
                          {rec.pos ?? "—"}
                        </button>
                      </td>
                      <td>{rec.category ?? ""}</td>
                      <td className="mono">{rec.ref ?? ""}</td>
                      <td className="mono">{rec.alt ?? ""}</td>
                      <td>{rec.reason ?? rec.strain ?? rec.error ?? ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="plate plate--empty mono" data-surface="failures" data-n="0">
              {lang === "zh" ? "没有非 match 的对账记录。" : "No non-match reconcile records."}
            </div>
          )
        ) : bottom === "bubbles" ? (
          bubbleRows.length ? (
            <div className="tablewrap" data-surface="bubbles">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>id</th>
                    <th>{lang === "zh" ? "层级" : "kind"}</th>
                    <th>members</th>
                  </tr>
                </thead>
                <tbody>
                  {bubbleRows.map((row) => (
                    <tr key={row.id} className={row.id === linkedBubble ? "is-on" : undefined}>
                      <td>
                        <button
                          type="button"
                          className="mono"
                          data-surface="bubble-row"
                          data-bubble={row.id}
                          onClick={() => onSelectColumn(row.id)}
                        >
                          {row.id}
                        </button>
                      </td>
                      <td>{row.kind}</td>
                      <td className="mono">{row.members}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="plate plate--empty mono">{lang === "zh" ? "这个区段没有气泡 id。" : "No bubble ids for this region."}</div>
          )
        ) : barItems.length ? (
          <CompareBars items={barItems} selected={panel === "audit" ? axis : fig} ariaLabel={panel === "audit" ? "M1" : fig} />
        ) : (
          <div className="plate plate--empty skel mono">loading bars …</div>
        )}
      </section>
      <p className="bench__status mono" data-surface="status">
        {`${APP_VERSION} · ${APP_LICENSE} · 不能用于临床 · not for clinical use · `}
        {usingGbz
          ? `GBZ · ${graph.data?.node_count ?? packed.data?.node_count ?? 0} nodes · ${graph.data?.path_count ?? packed.data?.path_count ?? 0} threads · ref=${layoutRef} · threads≠haplotypes · join=GRCh38 pos · SAMPLE not mapped${layoutRef === "CHM13" ? " · CHM13 layout so is not GRCh38" : ""}`
          : region === "ecoli"
            ? `E. coli · ${graph.data?.node_count ?? 0} nodes · ${graph.data?.path_count ?? 0} GAF walks`
            : `${region.toUpperCase()} · SV · ${graph.data?.node_count ?? 0} nodes · path_count ${graph.data?.path_count ?? 0}`}
        {graph.data ? ` · ${graph.data.reference} ${count(graph.data.start)}–${count(graph.data.end)}` : ""}
        {displayRows.length ? ` · ${displayRows.length} hap` : ""}
        {matrix.siteCount ? ` · ${matrix.siteCount} sites` : ""}
        {thread ? ` · ${thread}` : ""}
        {node ? ` · selected ${node.id} ${node.length} bp` : ""}
        {gene ? ` · ${gene.symbol}` : ""}
        {pooled != null ? ` · M2 ${method} ${acc(pooled)}` : ""}
        {` · ${usingGbz ? t(BENCH.pathNoteGbz) : region === "ecoli" ? t(BENCH.pathNoteEcoli) : t(BENCH.pathNote)}`}
      </p>
      <p className="live" aria-live="polite">
        {status}
      </p>
      <CommandPalette
        open={paletteOpen}
        query={paletteQuery}
        onQuery={setPaletteQuery}
        commands={paletteCommands}
        onClose={() => setPaletteOpen(false)}
        lang={lang}
      />
      {help ? (
        <div className="help" data-surface="help" role="dialog" aria-label={t(BENCH.help)}>
          <div className="help__panel">
            <h2>{t(BENCH.help)}</h2>
            <dl>
              {HELP.map((item) => (
                <div key={item.key}>
                  <dt className="mono">{item.key}</dt>
                  <dd>{lang === "zh" ? item.zh : item.en}</dd>
                </div>
              ))}
            </dl>
            <button type="button" className="btn" onClick={() => setHelp(false)}>
              Esc
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
