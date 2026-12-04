import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlleleGrid } from "../charts/AlleleGrid";
import type { MatrixView } from "../charts/AlleleGrid";
import { CompareBars } from "../charts/CompareBars";
import type { BarItem } from "../charts/CompareBars";
import { GraphCanvas } from "../charts/GraphCanvas";
import type { GraphHandle, GraphPath, ViewGraph } from "../charts/GraphCanvas";
import { MaskCurve } from "../charts/MaskCurve";
import { BENCH, CASE } from "../content/copy";
import { acc, count } from "../data/format";
import { copyText, downloadBlob, toCsv } from "../data/export";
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
import { AppLink } from "./AppLink";
import { Field, Pills } from "./Explorer";
import { PATHS } from "./paths";
import { graphAsset, MASKS, METHODS, REGIONS, maskKeyOf } from "./prefs";
import type { MaskPct, MethodKey, PanelId, RegionId, ZoomLevel } from "./prefs";
import { useTrial } from "./trial";

type ColorMode = "backbone" | "length" | "occupancy" | "gene" | "reconcile" | "blind" | "confidence";
type BottomKind = "matrix" | "bars" | "sites";

const RECONCILE_CATS: { key: string; zh: string; en: string }[] = [
  { key: "match", zh: "一致", en: "match" },
  { key: "graph_only", zh: "仅图", en: "graph only" },
  { key: "linear_only", zh: "仅线性", en: "linear only" },
];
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

interface GenesFile {
  genes?: { symbol: string; backbone?: string[]; start?: number; end?: number }[];
}
interface ReconcileFile {
  records?: { category: string; pos?: number }[];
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

export function Workbench() {
  const { t, lang, theme, setLang, setTheme, region, setRegion, method, setMethod, mask, setMask, panel, setPanel } = useTrial();
  const graphRef = useRef<GraphHandle>(null);
  const [color, setColor] = useState<ColorMode>("backbone");
  const [zoom, setZoom] = useState<ZoomLevel>("overview");
  const [selected, setSelected] = useState<string | null>(null);
  const [hap, setHap] = useState<string | null>(null);
  const [hap2, setHap2] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<MatrixView>("observed");
  const [filled, setFilled] = useState<Set<string>>(() => new Set());
  const [reconcileCat, setReconcileCat] = useState<string | null>(null);
  const [caseDone, setCaseDone] = useState<CaseDone>({ ...EMPTY_CASE });
  const [bubble, setBubble] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [playing, setPlaying] = useState(false);
  const [demoIndex, setDemoIndex] = useState(0);
  const wide = typeof window === "undefined" || window.matchMedia("(min-width: 901px)").matches;
  const [sideOpen, setSideOpen] = useState(wide);
  const [detailOpen, setDetailOpen] = useState(wide);
  const [bottomOpen, setBottomOpen] = useState(true);
  const [bottom, setBottom] = useState<BottomKind>(panel === "audit" || panel === "results" ? "bars" : "matrix");
  const [axis, setAxis] = useState<Axis>("freq");
  const [fig, setFig] = useState<FigKey>("m2");
  const [copied, setCopied] = useState(false);

  const graphFile = graphAsset(region);
  const graph = useJson<ViewGraph>(graphFile);
  const genes = useJson<GenesFile>(region !== "ecoli" ? `regions/${region}.genes.json` : "", true);
  const reconcile = useJson<ReconcileFile>(`regions/${region}.reconcile.json`, true);
  const m1nodes = useJson<RegionM1>(region === "ecoli" ? `regions/${region}.m1.json` : "", true);
  const regionM2 = useJson<RegionM2>(`regions/${region}.m2.json`, true);
  const ecoliGenes = useJson<{ examples?: { name: string; nodes?: string[] }[] }>(region === "ecoli" ? "regions/ecoli.json" : "", true);
  const demo = useJson<CompletionFile>("api/demo/completion.json");
  const alleles = useJson<AllelesFile>(region === "c4" ? "" : `regions/${region}.alleles.json`, true);
  const v2 = useJson<{ bins: Record<string, Record<string, number>>; masks: Record<string, Record<string, number>> }>("human_m2_attention_v2.json");
  const m1api = useJson<M1Api>("api/models/m1.json");
  const m2api = useJson<M2Api>("api/models/m2.json");
  const coverage = useJson<Coverage>("ecoli_coverage.json");
  const mash = useJson<Mash>("ecoli_mash.json");
  const models = useJson<ModelsCard>("models.json");
  const hybrid = useJson<Hybrid>("human_m2_hybrid.json");

  const hasOccupancy = Boolean(graph.data?.nodes.some((node) => node.occupancy != null));
  const disableReason: Partial<Record<ColorMode, string>> = {
    occupancy: hasOccupancy ? undefined : lang === "zh" ? "占用只写在大肠杆菌构图节点上" : "Occupancy exists only on E. coli construction nodes",
    blind: region === "ecoli" ? undefined : lang === "zh" ? "没有位点级盲区分数（人类 M1 不按节点着色）" : "No per-node blind-spot scores",
    confidence: region !== "ecoli" ? undefined : lang === "zh" ? "没有 bubble_confidence" : "No bubble_confidence",
  };
  const activeColor = disableReason[color] ? "backbone" : color;

  const tints = useMemo(() => {
    const g = graph.data;
    if (!g) return null;
    if (activeColor === "gene") {
      const map: Record<string, string> = {};
      genes.data?.genes?.forEach((gene, index) => {
        const fill = GENE_PALETTE[index % GENE_PALETTE.length] ?? "#1d3f66";
        for (const id of gene.backbone ?? []) map[id] = fill;
      });
      if (region === "ecoli") {
        ecoliGenes.data?.examples?.forEach((gene, index) => {
          const fill = GENE_PALETTE[index % GENE_PALETTE.length] ?? "#1d3f66";
          for (const id of gene.nodes ?? []) map[id] = fill;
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
        const fill = `rgb(${Math.round(177 + (29 - 177) * tval)}, ${Math.round(53 + (63 - 53) * tval)}, ${Math.round(7 + (102 - 7) * tval)})`;
        for (const id of bubbleMembers(bid)) map[id] = fill;
      });
      return Object.keys(map).length ? map : null;
    }
    return null;
  }, [activeColor, graph.data, genes.data, reconcile.data, regionM2.data, ecoliGenes.data, region]);

  const matrix = useMemo(() => {
    if (region === "c4" && demo.data) {
      return { bubbles: demo.data.bubble_ids, rows: demo.data.individuals, note: demo.data.note };
    }
    if (regionM2.data?.examples?.length) {
      const width = Math.min(40, regionM2.data.examples[0]?.observed.length ?? 0);
      return {
        bubbles: Array.from({ length: width }, (_, i) => String(i + 1)),
        rows: regionM2.data.examples.map((row) => ({
          id: row.name,
          observed: row.observed.slice(0, width).map(String).join(""),
          predicted: row.predicted.slice(0, width).map(String).join(""),
          masked: "1".repeat(width),
        })),
        note: regionM2.data.note ?? "",
      };
    }
    const ids = regionM2.data?.bubble_ids ?? alleles.data?.bubble_ids ?? [];
    const haps = (regionM2.data?.haplotypes ?? alleles.data?.haplotypes ?? []).slice(0, 16);
    const observed = regionM2.data?.bubble_observed ?? alleles.data?.bubble_calls ?? [];
    const predicted = regionM2.data?.bubble_predicted ?? observed;
    const masked = regionM2.data?.masked_bubble ?? [];
    return {
      bubbles: ids.slice(0, 40),
      rows: haps.map((id, index) => ({
        id,
        observed: observed[index] ?? "",
        predicted: predicted[index] ?? "",
        masked: masked[index] ?? "1".repeat(ids.length),
      })),
      note: regionM2.data?.note ?? "",
    };
  }, [region, demo.data, regionM2.data, alleles.data]);

  const displayRows = useMemo(
    () =>
      matrix.rows.map((row, index) => ({
        ...row,
        predicted: predictRow(matrix.rows, index, method),
        masked: maskPattern(row.id, row.observed, mask),
      })),
    [matrix.rows, method, mask],
  );

  const node = selected ? graph.data?.nodes.find((item) => item.id === selected) : undefined;
  const neighbours = useMemo(() => {
    if (!graph.data || !selected) return { ins: [] as string[], outs: [] as string[] };
    return {
      ins: graph.data.edges.filter((edge) => edge.to === selected).map((edge) => edge.from),
      outs: graph.data.edges.filter((edge) => edge.from === selected).map((edge) => edge.to),
    };
  }, [graph.data, selected]);

  const bubbleIds = matrix.bubbles;
  const linkedBubble = bubble ?? (selected ? bubbleForNode(bubbleIds, selected) : null);
  const linkedMembers = linkedBubble ? new Set(bubbleMembers(linkedBubble)) : null;

  const hapAlleles = useCallback(
    (id: string | null) => {
      if (!id) return "";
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
    [displayRows, filled, viewMode],
  );

  const graphPaths = useMemo<GraphPath[]>(() => {
    const out: GraphPath[] = [];
    if (hap) out.push({ id: hap, color: HAP_COLORS[0], nodes: hapBubbleNodes(bubbleIds, hapAlleles(hap)) });
    if (hap2) out.push({ id: hap2, color: HAP_COLORS[1], nodes: hapBubbleNodes(bubbleIds, hapAlleles(hap2)) });
    return out;
  }, [hap, hap2, bubbleIds, hapAlleles]);

  const highlight = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (q && graph.data) {
      return new Set(graph.data.nodes.filter((item) => item.id.toLowerCase().includes(q)).map((item) => item.id));
    }
    if (graphPaths.length) {
      const next = new Set<string>();
      for (const path of graphPaths) for (const id of path.nodes) next.add(id);
      return next;
    }
    if (linkedMembers && linkedMembers.size) return linkedMembers;
    if (selected) return new Set([selected]);
    return null;
  }, [filter, graph.data, graphPaths, linkedMembers, selected]);

  const viewWindow = useMemo(() => {
    const g = graph.data;
    if (!g) return null;
    if (zoom === "overview" || !node) return { start: g.start, end: g.end };
    const origin = node.so ?? node.x;
    const pad = zoom === "node" ? Math.max(node.length * 4, g.region_id === "ecoli" ? 8000 : 4000) : g.region_id === "ecoli" ? 120000 : 40000;
    return {
      start: Math.max(g.start, Math.floor(origin - pad)),
      end: Math.min(g.end, Math.ceil(origin + node.length + pad)),
    };
  }, [graph.data, zoom, node]);

  const maskKey = maskKeyOf(mask);
  const methodLabel = METHODS.find((item) => item.key === method);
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
    const onKey = (event: KeyboardEvent) => {
      if (typingTarget(event.target)) return;
      const key = event.key.toLowerCase();
      if (event.key === "1") applyLevel("overview");
      else if (event.key === "2") applyLevel("chain");
      else if (event.key === "3") applyLevel("node");
      else if (key === "d") {
        event.preventDefault();
        if (playing) stopPlay();
        else startPlay();
      } else if (key === "r") {
        event.preventDefault();
        resetAll();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [applyLevel, playing, resetAll, startPlay, stopPlay]);

  useEffect(() => {
    if (panel === "impute") setBottom("matrix");
    if (panel === "audit" || panel === "results") setBottom("bars");
  }, [panel]);

  function onSelectNode(id: string | null) {
    stopPlay();
    setSelected(id);
    const nextBubble = id && bubbleIds.length ? bubbleForNode(bubbleIds, id) : null;
    setBubble(nextBubble);
    if (id) {
      markCase("fork");
      if (nextBubble) markCase("matrix");
    }
  }

  function onSelectColumn(id: string | null) {
    stopPlay();
    setBubble(id);
    const members = id ? bubbleMembers(id) : [];
    const hit = members.find((member) => graph.data?.nodes.some((item) => item.id === member));
    if (hit) setSelected(hit);
    if (id) {
      markCase("matrix");
      if (hit) markCase("fork");
    }
  }

  function pickHaplotype(id: string) {
    stopPlay();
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
  }

  function jumpToPos(pos: number) {
    const hit = graph.data?.nodes.find((item) => item.so != null && pos >= item.so && pos < item.so + item.length);
    if (hit) {
      onSelectNode(hit.id);
      setZoom("node");
    }
  }

  function pickReconcile(cat: string) {
    setColor("reconcile");
    setReconcileCat(cat);
    setBottom("sites");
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
    const headers = ["haplotype", "bubble", "observed", "predicted", "masked", "match"];
    const rows: Array<Array<string | number>> = [];
    for (const row of displayRows) {
      for (let i = 0; i < matrix.bubbles.length; i += 1) {
        const observed = row.observed[i] ?? "";
        const predicted = row.predicted[i] ?? "";
        const masked = row.masked[i] === "1" ? 1 : 0;
        rows.push([row.id, matrix.bubbles[i] ?? String(i), observed, predicted, masked, observed === predicted ? 1 : 0]);
      }
    }
    downloadBlob(`panloom-${region}-completion.csv`, new Blob([toCsv(headers, rows)], { type: "text/csv" }));
    markCase("export");
  }

  async function exportCmd() {
    const ok = await copyText("python -m panloom eval-m2");
    setCopied(ok);
    if (ok) markCase("export");
  }

  const coords = graph.data
    ? `${graph.data.reference} ${count(graph.data.start)}–${count(graph.data.end)}`
    : region.toUpperCase();
  const titles: Record<PanelId, string> = {
    look: lang === "zh" ? "看图" : "Look",
    impute: lang === "zh" ? "做补全" : "Impute",
    audit: lang === "zh" ? "看审计" : "Audit",
    results: lang === "zh" ? "结果" : "Results",
  };
  const gene = node && genes.data?.genes?.find((item) => item.backbone?.includes(node.id));
  const levelLabel = zoom === "overview" ? (lang === "zh" ? "总览" : "Overview") : zoom === "chain" ? (lang === "zh" ? "链" : "Chain") : lang === "zh" ? "节点" : "Node";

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
  const reconcileTotals = reconcile.data?.records?.reduce<Record<string, number>>((accu, rec) => {
    accu[rec.category] = (accu[rec.category] ?? 0) + 1;
    return accu;
  }, {});

  return (
    <div
      className="bench"
      data-bench="workbench"
      data-side={sideOpen ? "on" : "off"}
      data-detail={detailOpen ? "on" : "off"}
      data-bottom={bottomOpen ? "on" : "off"}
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
    >
      <a className="skip-link" href="#graph-pane">
        {lang === "zh" ? "跳到主图" : "Skip to graph"}
      </a>
      <header className="bench__top">
        <a className="wordmark" href="#graph-pane">
          Pan<em>Loom</em>
        </a>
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
        </div>
        <div className="toggles">
          <button type="button" className="toggle" onClick={() => setLang(lang === "zh" ? "en" : "zh")} aria-pressed={lang === "en"} aria-label={lang === "zh" ? "切换为英文" : "Switch to Chinese"}>
            {lang === "zh" ? "中 / EN" : "EN / 中"}
          </button>
          <button type="button" className="toggle" onClick={() => setTheme(theme === "light" ? "dark" : "light")} aria-pressed={theme === "dark"} aria-label={lang === "zh" ? "切换明暗主题" : "Toggle colour theme"}>
            {theme === "light" ? (lang === "zh" ? "亮" : "Light") : lang === "zh" ? "暗" : "Dark"}
          </button>
        </div>
      </header>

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
      </nav>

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
          <Pills
            legend={lang === "zh" ? "着色" : "ColorBy"}
            value={activeColor}
            onChange={setColor}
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
          <Field label={lang === "zh" ? "Filter / 选中对象" : "Filter / selection"}>
            <input value={filter} onChange={(event) => setFilter(event.target.value)} placeholder={lang === "zh" ? "节点 id" : "node id"} />
          </Field>
          <p className="mono hint">{selected ?? (lang === "zh" ? "未选中" : "none")}</p>
        </div>

        <div className={panel === "look" ? "bench__block is-focus" : "bench__block"} data-block="zoom">
          <Pills
            legend={lang === "zh" ? "级别" : "Zoom"}
            value={zoom}
            onChange={(level) => applyLevel(level)}
            options={[
              { key: "overview", label: lang === "zh" ? "总览" : "Overview" },
              { key: "chain", label: lang === "zh" ? "链" : "Chain" },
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
              setBottom("bars");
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
                    setBottom("bars");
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
              bubbles={bubbleIds}
              selectedBubble={linkedBubble}
              onSelectBubble={onSelectColumn}
              lang={lang}
            />
          ) : (
            <div className="plate plate--empty skel mono">{graph.error ?? `loading ${graphFile} …`}</div>
          )}
        </div>
      </section>

      <aside className="bench__detail" aria-label={lang === "zh" ? "选中详情" : "Selection"}>
        <h2>{selected ?? (lang === "zh" ? "未选中" : "No selection")}</h2>
        {node ? (
          <ul className="facts">
            <li>
              {count(node.length)} bp{node.occupancy != null ? ` · occ=${node.occupancy}` : ""}
            </li>
            <li>
              in {neighbours.ins.length} / out {neighbours.outs.length}
            </li>
            {gene ? <li>{gene.symbol}</li> : null}
            {linkedBubble ? <li className="mono">{linkedBubble}</li> : null}
            {hap ? <li className="mono">{hap}{hap2 ? ` / ${hap2}` : ""}</li> : null}
            {pooled != null ? (
              <li>
                M2 {methodLabel ? (lang === "zh" ? methodLabel.zh : methodLabel.en) : method} {acc(pooled)}
              </li>
            ) : null}
          </ul>
        ) : (
          <p className="hint">{t(BENCH.none)}</p>
        )}
        <p className="hint">{t(BENCH.limit)}</p>
        <p className="hint mono">
          {graphFile}
          {graph.data ? ` · ${graph.data.node_count} / ${graph.data.edge_count}` : ""}
        </p>
      </aside>

      <section className="bench__bottom" aria-label={lang === "zh" ? "第二视图" : "Second view"}>
        <div className="bench__bottom-bar">
          <Pills
            legend={lang === "zh" ? "底栏" : "Bottom"}
            value={bottom}
            onChange={setBottom}
            options={[
              { key: "matrix", label: t(BENCH.matrix) },
              { key: "bars", label: t(BENCH.bars) },
              { key: "sites", label: t(BENCH.sites) },
            ]}
          />
        </div>
        {bottom === "matrix" ? (
          displayRows.length ? (
            <AlleleGrid
              bubbles={matrix.bubbles}
              rows={displayRows}
              selected={hap ?? ""}
              compare={hap2}
              onSelect={pickHaplotype}
              selectedColumn={linkedBubble}
              onSelectColumn={onSelectColumn}
              onImputeCell={onImputeCell}
              filled={filled}
              viewMode={viewMode}
              lang={lang}
            />
          ) : (
            <div className="plate plate--empty mono">{lang === "zh" ? "这个区段没有矩阵。" : "No matrix for this region."}</div>
          )
        ) : bottom === "sites" ? (
          reconcileSites.length ? (
            <ul className="site-list" data-surface="reconcile-sites">
              {reconcileSites.map((rec) => (
                <li key={`${rec.category}-${rec.pos}`}>
                  <button type="button" data-surface="reconcile-site" data-pos={String(rec.pos ?? "")} onClick={() => rec.pos != null && jumpToPos(rec.pos)}>
                    {count(rec.pos)} · {rec.category}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <div className="plate plate--empty mono">{lang === "zh" ? "点一类对账，底栏列出位点。" : "Click a reconcile category to list sites."}</div>
          )
        ) : barItems.length ? (
          <CompareBars items={barItems} selected={panel === "audit" ? axis : fig} ariaLabel={panel === "audit" ? "M1" : fig} />
        ) : (
          <div className="plate plate--empty skel mono">loading bars …</div>
        )}
      </section>
      <p className="live" aria-live="polite">
        {status}
      </p>
    </div>
  );
}
