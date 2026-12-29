import { naturalOrder } from "../model/naturalOrder";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { CommandPalette, type PaletteCommand } from "../app/CommandPalette";
import { Inspector } from "../app/Inspector";
import { defaultGraphKind, graphAsset, hasWalks, REGIONS, maskKeyOf } from "../app/prefs";
import type { ColorMode, InspectKind, LayoutMode, PanelId, RegionId, ZoomLevel } from "../app/prefs";
import { useTrial } from "../app/trial";
import { useSession } from "../session/store";
import type { MatrixView } from "../charts/AlleleGrid";
import type { BarItem } from "../charts/CompareBars";
import { GraphCanvas } from "../charts/GraphCanvas";
import type { GraphHandle, GraphPath, ViewGraph } from "../charts/GraphCanvas";
import { BENCH, CASE } from "../content/copy";
import { acc, count } from "../data/format";
import {
  completionCsv,
  decisionCsv,
  copyText,
  downloadBlob,
  reproduceSh,
  sessionHtml,
  sessionJson,
  toBed,
  toGfa,
  toReconcileVcf,
  zipStore,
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
  focusNode,
  EMPTY_CASE,
  hapBubbleNodes,
  HAP_COLORS,
  lazyRows,
  type CaseDone,
  type CaseStep,
} from "../model/demo";
import { attentionRows } from "../model/siteRows";
import { clusterHapRows, columnsCoveredByNode, geneNodeIds, geneOverlappingNode, genesOverlappingNode, geneTintsByCoord, nodeCoveringPos, posFromColumnId } from "../model/join";
import { alleleDistribution, isMissingAllele } from "../model/compare";
import { columnEntropy, columnMissingness, decisionCells, fewestMissing, missingCount, mismatchCells, sortHapRows, type HapSort } from "../model/hapStats";
import { hitAvailable, searchHits, type SearchCatalog, type SearchHit } from "../model/search";
import { packedRefNames, threadNames, walkByName, walksToViewGraph, type PackedPathFile, type PackedWalks } from "../model/walks";
import { REGIONS as REGION_WINDOWS } from "../model/catalog";
import { BottomPane } from "./BottomPane";
import { COLORS, GENE_PALETTE, GHOST_COLORS, RECONCILE_COLOR } from "./constants";
import { GraphTools } from "./GraphTools";
import { HelpDialog } from "./HelpDialog";
import { ActivityRail } from "./rail/ActivityRail";
import { SidePanel } from "./SidePanel";
import { StatusBar } from "./StatusBar";
import { TopBar, type RegionOption } from "./TopBar";
import { TaskBar, type TaskAction } from "./TaskBar";
import { ShareDialog, StartDialog, type StartCard } from "./StartDialog";
import { echoSelected, flash, useFlash } from "./useFlash";
import { GuideTour } from "./GuideTour";
import { GUIDE_ID, type GuideStep } from "./guide";
import { DecisionPanel } from "./DecisionPanel";
import { Splitter, ToastHost, announce, toast, useBenchUi, useLayerStore, usePanelSize, type RailSection } from "./ui";
import { isDecisionRegion } from "./types";
import type {
  AllelesFile,
  Axis,
  BottomKind,
  CompletionFile,
  Coverage,
  DecisionFilter,
  DecisionGenes,
  DecisionCells,
  DecisionCompare,
  DecisionInspect,
  DecisionLoo,
  DecisionPanelFile,
  DecisionSamples,
  DecisionSummary,
  FailureRecord,
  FailuresFile,
  FigKey,
  GenesFile,
  Hybrid,
  M1Api,
  M2Api,
  Mash,
  ModelsCard,
  NodeSort,
  ReconcileFile,
  RegionM1,
  RegionM2,
  SitesFile,
} from "./types";

const NO_PATHS: GraphPath[] = [];

const WorkDesk = lazy(() => import("./desk/WorkDesk"));

const ZOOMS: readonly ZoomLevel[] = ["overview", "chain", "bubble", "node"];
const DOCKS: readonly BottomKind[] = ["matrix", "haps", "nodes", "reconcile", "failures", "bubbles", "scores"];
const CELL_FILTERS: readonly DecisionFilter[] = ["all", "hard", "panel"];

/** Genes that can be searched for from any region window. */
const REGION_GENES: Partial<Record<RegionId, readonly string[]>> = {
  c4: ["C4A", "C4B", "CYP21A2", "TNXB", "STK19"],
  "mhc-ii": ["HLA-DRB1", "HLA-DRB5", "HLA-DRB6"],
  amy1: ["AMY1B", "AMY1C"],
  lpa: ["LPA"],
  kir: ["KIR2DL1", "KIR2DL3", "KIR2DL4", "KIR2DS4", "KIR3DL1"],
  cfh: ["CFH", "CFHR1", "CFHR3"],
};

/** View state that lives in the URL but is owned by this component. */
function urlChoice<T extends string>(key: string, allowed: readonly T[]): T | null {
  if (typeof window === "undefined") return null;
  const value = new URLSearchParams(window.location.search).get(key) as T | null;
  return value != null && allowed.includes(value) ? value : null;
}

function writeUrl(values: Record<string, string | null>): void {
  const url = new URL(window.location.href);
  let changed = false;
  for (const [key, value] of Object.entries(values)) {
    if (value ? url.searchParams.get(key) === value : !url.searchParams.has(key)) continue;
    if (value) url.searchParams.set(key, value);
    else url.searchParams.delete(key);
    changed = true;
  }
  if (changed) window.history.replaceState(window.history.state, "", url);
}

function typingTarget(target: EventTarget | null): boolean {
  const el = target instanceof HTMLElement ? target : null;
  if (!el) return false;
  return el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable;
}

function formatMb(chrom: string, start?: number, end?: number): string {
  if (start == null || end == null) return chrom;
  return `${chrom}:${(start / 1e6).toFixed(2)}–${(end / 1e6).toFixed(2)} Mb`;
}

function scheduleCsv(
  rows: readonly { id: string; observed: string; predicted: string; masked: string }[],
  bubbles: readonly string[],
  filename: string,
  after?: () => void,
) {
  const parts: BlobPart[] = [];
  let index = 0;
  const step = () => {
    const slice = rows.slice(index, index + 20);
    if (!slice.length) {
      downloadBlob(filename, new Blob(parts, { type: "text/csv" }));
      after?.();
      return;
    }
    index += slice.length;
    const csv = completionCsv(slice, bubbles);
    if (!parts.length) parts.push(csv);
    else {
      const nl = csv.indexOf("\n");
      parts.push(nl >= 0 ? csv.slice(nl + 1) : "");
    }
    window.setTimeout(step, 0);
  };
  window.setTimeout(step, 0);
}

function chromOf(reference?: string, fallback?: string): string {
  if (fallback) return fallback;
  const hit = reference?.match(/chr[\w]+/i);
  return hit?.[0] ?? "";
}

const WORKFLOW_RAIL: Record<PanelId, RailSection> = {
  look: "layers",
  impute: "models",
  audit: "audit",
  results: "models",
};

const RAIL_FOR_PANEL: Record<PanelId, readonly RailSection[]> = {
  look: ["data", "layers", "haps"],
  impute: ["models", "haps", "layers"],
  audit: ["audit", "data"],
  results: ["models", "export", "audit"],
};

function preferredCanvasH(layout: LayoutMode, zoom: ZoomLevel, vpH: number, panel: PanelId): number {
  if (panel === "results" || panel === "audit") return Math.round(Math.min(Math.max(vpH * 0.28, 220), vpH * 0.4));
  const ratio = layout === "tubes" ? 0.46 : zoom === "node" || zoom === "bubble" ? 0.43 : 0.4;
  return Math.round(Math.min(Math.max(vpH * ratio, 230), vpH * 0.52));
}

/** Point the left column at a section. On phones it is a full-screen drawer, so it stays closed. */
function showRail(section: RailSection): void {
  const ui = useBenchUi.getState();
  ui.openRail(section);
  if (window.matchMedia("(max-width: 899px)").matches) ui.setSideOpen(false);
}

export function Workbench() {
  const { t, lang, theme, setLang, setTheme, region, setRegion, method, setMethod, mask, setMask, panel, setPanel } = useTrial();
  const color = useSession((s) => s.color);
  const setColor = useSession((s) => s.setColor);
  const selected = useSession((s) => s.node);
  const setSelected = useSession((s) => s.setNode);
  const hap = useSession((s) => s.hap);
  const setHap = useSession((s) => s.setHap);
  const hap2 = useSession((s) => s.hap2);
  const setHap2 = useSession((s) => s.setHap2);
  const graphKind = useSession((s) => s.graph);
  const setGraphKind = useSession((s) => s.setGraph);
  const layoutRef = useSession((s) => s.ref);
  const setLayoutRef = useSession((s) => s.setRef);
  const thread = useSession((s) => s.thread);
  const setThread = useSession((s) => s.setThread);
  const bubble = useSession((s) => s.bubble);
  const setBubble = useSession((s) => s.setBubble);
  const query = useSession((s) => s.q);
  const setQuery = useSession((s) => s.setQ);
  const layout = useSession((s) => s.layout);
  const setLayout = useSession((s) => s.setLayout);
  const inspect = useSession((s) => s.inspect);
  const setInspect = useSession((s) => s.setInspect);
  const sessionChangeRegion = useSession((s) => s.changeRegion);
  const resetView = useSession((s) => s.resetView);
  const graphRef = useRef<GraphHandle>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [zoom, setZoom] = useState<ZoomLevel>(() => urlChoice("z", ZOOMS) ?? "chain");
  const [startOpen, setStartOpen] = useState(false);
  const [taskOpen, setTaskOpen] = useState(true);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [desk, setDesk] = useState<"sites" | "sample" | null>(null);
  const [pendingFork, setPendingFork] = useState(false);
  const [pendingGene, setPendingGene] = useState<string | null>(null);
  const [thread2, setThread2] = useState<string | null>(null);
  const [threadFilter, setThreadFilter] = useState("");
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState("");
  const [viewMode, setViewMode] = useState<MatrixView>("observed");
  const [filled, setFilled] = useState<Set<string>>(() => new Set());
  const [reconcileCat, setReconcileCat] = useState<string | null>(null);
  const [caseDone, setCaseDone] = useState<CaseDone>({ ...EMPTY_CASE });
  const [hapFilter, setHapFilter] = useState("");
  const [hapSort, setHapSort] = useState<HapSort>("id");
  const [cluster, setCluster] = useState(false);
  const [joinColumn, setJoinColumn] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [selectedGene, setSelectedGene] = useState<string | null>(null);
  const [hoverRow, setHoverRow] = useState<string | null>(null);
  const [hoverBubble, setHoverBubble] = useState<string | null>(null);
  const isolate = useLayerStore((s) => s.isolate);
  const setIsolate = useLayerStore((s) => s.setIsolate);
  const ghosts = useLayerStore((s) => s.ghosts);
  const setGhosts = useLayerStore((s) => s.setGhosts);
  const [help, setHelp] = useState(false);
  const [copied, setCopied] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [demoIndex, setDemoIndex] = useState(0);
  const sideOpen = useBenchUi((s) => s.sideOpen);
  const inspectorOpen = useBenchUi((s) => s.inspectorOpen);
  const dockOpen = useBenchUi((s) => s.dockOpen);
  const dockMax = useBenchUi((s) => s.dockMax);
  const setSideOpen = useBenchUi((s) => s.setSideOpen);
  const setInspectorOpen = useBenchUi((s) => s.setInspectorOpen);
  const setInspectorTab = useBenchUi((s) => s.setInspectorTab);
  const setDockOpen = useBenchUi((s) => s.setDockOpen);
  const openRail = useBenchUi((s) => s.openRail);
  const setWelcomed = useBenchUi((s) => s.setWelcomed);
  const setGuide = useBenchUi((s) => s.setGuide);
  const [sideW, setSideW] = usePanelSize("side", 288, 220, 420);
  const [inspectW, setInspectW] = usePanelSize("inspect", 360, 280, 520);
  const [dockH, setDockH] = usePanelSize("dockv", -1, -1, 900);
  const [narrow, setNarrow] = useState(() => typeof window !== "undefined" && window.matchMedia("(max-width: 899px)").matches);
  const [vpH, setVpH] = useState(() => (typeof window !== "undefined" ? window.innerHeight : 800));
  const [bottom, setBottom] = useState<BottomKind>(
    () => urlChoice("dock", DOCKS) ?? (panel === "audit" ? "reconcile" : panel === "results" ? "scores" : "matrix"),
  );
  const [axis, setAxis] = useState<Axis>("freq");
  const [fig, setFig] = useState<FigKey>(isDecisionRegion(region) ? "decision" : "m2");
  const [decisionCol, setDecisionCol] = useState<number | null>(null);
  const [decisionFilter, setDecisionFilter] = useState<DecisionFilter>(() => urlChoice("cells", CELL_FILTERS) ?? "all");
  const [nodeSort, setNodeSort] = useState<NodeSort>("id");
  const [guideOpen, setGuideOpen] = useState(() => {
    if (typeof window === "undefined") return false;
    const force = new URLSearchParams(window.location.search).has("guide");
    if (force) return true;
    if (navigator.webdriver) return false;
    return useBenchUi.getState().guide !== GUIDE_ID;
  });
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
  const m1nodes = useJson<RegionM1>(region === "ecoli" ? "regions/ecoli.m1.json" : "", true);
  const regionM2 = useJson<RegionM2>(`regions/${region}.m2.json`, true);
  const ecoliGenes = useJson<{ examples?: { name: string; nodes?: string[] }[] }>(region === "ecoli" ? "regions/ecoli.json" : "", true);
  const demo = useJson<CompletionFile>("api/demo/completion.json");
  const alleles = useJson<AllelesFile>(region === "ecoli" ? "" : `regions/${region}.alleles.json`, true);
  const sites = useJson<SitesFile>(region === "ecoli" ? "" : `regions/${region}.sites.json`, true);
  const v2 = useJson<{
    bins: Record<string, Record<string, number>>;
    masks: Record<string, Record<string, number>>;
    paired_vs_nn?: { mean: number; ci: [number, number] };
  }>("human_m2_attention_v2.json");
  const m1api = useJson<M1Api>("api/models/m1.json", true);
  const m2api = useJson<M2Api>("api/models/m2.json");
  const coverage = useJson<Coverage>("ecoli_coverage.json");
  const mash = useJson<Mash>("ecoli_mash.json");
  const models = useJson<ModelsCard>("models.json");
  const hybrid = useJson<Hybrid>("human_m2_hybrid.json");
  const decisionOn = isDecisionRegion(region);
  const decisionBase = `decision/${region}/${region}`;
  const dSummary = useJson<DecisionSummary>(decisionOn ? `${decisionBase}.summary.json` : "", true);
  const dPanel = useJson<DecisionPanelFile>(decisionOn ? `${decisionBase}.typing_panel.json` : "", true);
  const dLoo = useJson<DecisionLoo>(decisionOn ? `${decisionBase}.loo.json` : "", true);
  const dSamples = useJson<DecisionSamples>(decisionOn ? `${decisionBase}.samples.json` : "", true);
  const dGenes = useJson<DecisionGenes>(decisionOn ? `${decisionBase}.genes.json` : "", true);
  const dCells = useJson<DecisionCells>(decisionOn ? `${decisionBase}.cells.json` : "", true);
  const dCompare = useJson<DecisionCompare>(decisionOn ? "decision/compare.json" : "", true);
  const decisionMaps = useMemo(() => {
    const labels = new Map<string, string>();
    const reasons = new Map<string, string>();
    if (!dCells.data) return { labels, reasons };
    dCells.data.haplotypes.forEach((id, i) => {
      labels.set(id, dCells.data!.labels[i] ?? "");
      reasons.set(id, dCells.data!.reasons[i] ?? "");
    });
    return { labels, reasons };
  }, [dCells.data]);
  const regionCatalog = useJson<{
    regions?: { id: string; reference?: string; start?: number; end?: number; node_count?: number; path_count?: number }[];
  }>("api/regions.json", true);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 899px)");
    const onMq = () => setNarrow(mq.matches);
    const onResize = () => setVpH(window.innerHeight);
    mq.addEventListener("change", onMq);
    window.addEventListener("resize", onResize);
    return () => {
      mq.removeEventListener("change", onMq);
      window.removeEventListener("resize", onResize);
    };
  }, []);

  useEffect(() => {
    if (!narrow) return;
    setSideOpen(false);
    setInspectorOpen(false);
  }, [narrow, setSideOpen, setInspectorOpen]);

  // Small laptop windows: open with the inspector folded so the graph keeps room.
  useEffect(() => {
    if (window.innerWidth >= 900 && window.innerWidth < 1180) setInspectorOpen(false);
  }, [setInspectorOpen]);

  useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.webdriver) return;
    if (new URLSearchParams(window.location.search).has("guide")) return;
    if (useBenchUi.getState().guide !== GUIDE_ID) setGuide(GUIDE_ID);
  }, [setGuide]);

  const applyGuideStep = useCallback(
    (step: GuideStep) => {
      setSideOpen(true);
      if (!narrow) setInspectorOpen(true);
      setDockOpen(true);
      if (step.panel) setPanel(step.panel);
      if (step.rail) openRail(step.rail);
      if (step.bottom) setBottom(step.bottom);
      if (step.inspectTab) setInspectorTab(step.inspectTab);
      setStartOpen(false);
      setTaskOpen(true);
    },
    [narrow, openRail, setDockOpen, setInspectorOpen, setInspectorTab, setPanel, setSideOpen, setStartOpen],
  );

  const guideSnap = useRef<ReturnType<typeof useSession.getState> | null>(null);
  const guideZoom = useRef<ZoomLevel>("chain");
  useEffect(() => {
    if (!guideOpen) return;
    guideSnap.current = useSession.getState();
    guideZoom.current = zoom;
    setStartOpen(false);
    setDesk(null);
    // Snapshot once per opening; later zoom changes belong to the tour.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [guideOpen]);

  const closeGuide = useCallback(() => {
    setGuideOpen(false);
    setGuide(GUIDE_ID);
    setWelcomed(true);
    writeUrl({ guide: null });
    const was = guideSnap.current;
    if (was) {
      useSession.setState({
        region: was.region,
        color: was.color,
        layout: was.layout,
        graph: was.graph,
        hap: was.hap,
        hap2: was.hap2,
        node: was.node,
        bubble: was.bubble,
        thread: was.thread,
        q: was.q,
        inspect: was.inspect,
      });
      setZoom(guideZoom.current);
    }
    setSelectedGene(null);
    setDecisionFilter("all");
    setJoinColumn(null);
    setFilled(new Set());
    setPanel("look");
    openRail("layers");
    setBottom("matrix");
    setStartOpen(false);
    useLayerStore.getState().setGhosts(true);
    useLayerStore.getState().setShowLegend(true);
    useLayerStore.getState().setShowGenes(true);
    useLayerStore.getState().setShowBubbles(true);
    useLayerStore.getState().setShowDiversity(true);
    useLayerStore.getState().setShowMinimap(true);
    useLayerStore.getState().setIsolate(false);
  }, [openRail, setBottom, setGuide, setPanel, setStartOpen, setWelcomed]);

  useEffect(() => {
    const rail = useBenchUi.getState().rail;
    if (!RAIL_FOR_PANEL[panel].includes(rail)) showRail(WORKFLOW_RAIL[panel]);
  }, [panel, region, openRail]);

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
        const fillColor = GENE_PALETTE[index % GENE_PALETTE.length] ?? "#8aabc6";
        for (const id of gene.backbone ?? []) map[id] = fillColor;
      });
      if (region === "ecoli") {
        ecoliGenes.data?.examples?.forEach((gene, index) => {
          const fillColor = GENE_PALETTE[index % GENE_PALETTE.length] ?? "#8aabc6";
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

  // Site matrices carry no stored predictions, so attention_v2 runs here on the rows that are read.
  const displayRows = useMemo(
    () => (matrix.siteCount && method === "attention_v2" ? attentionRows(matrix.rows, mask) : lazyRows(matrix.rows, method, mask)),
    [matrix.rows, matrix.siteCount, method, mask],
  );
  const paintImputed = viewMode === "imputed" || filled.size > 0;
  const gridRows = paintImputed ? displayRows : matrix.rows;

  const filteredRows = useMemo(() => {
    const q = hapFilter.trim().toLowerCase();
    const base = q ? gridRows.filter((row) => row.id.toLowerCase().includes(q)) : gridRows;
    const ref = hap ? gridRows.find((row) => row.id === hap)?.observed : undefined;
    if (cluster && ref != null) return clusterHapRows(base, ref, 64);
    return sortHapRows(base, hapSort, ref);
  }, [gridRows, hapFilter, hapSort, hap, cluster]);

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
  const linkedMembers = useMemo(() => (linkedBubble ? new Set(bubbleMembers(linkedBubble)) : null), [linkedBubble]);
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
    const next = new Set<string>();
    if (joinColumn) next.add(joinColumn);
    if (usingGbz && node) {
      for (const i of columnsCoveredByNode(sites.data?.sites ?? [], node)) {
        const key = matrix.bubbles[i];
        if (key) next.add(key);
        const linked = matrix.columnBubbles[i];
        if (linked) next.add(linked);
      }
    }
    if (selectedGene && dSummary.data) {
      for (const site of dSummary.data.sites) {
        if (!site.gene_overlap.includes(selectedGene)) continue;
        const key = matrix.bubbles[site.site_index];
        if (key) next.add(key);
        const linked = matrix.columnBubbles[site.site_index];
        if (linked) next.add(linked);
      }
    }
    return next.size ? next : null;
  }, [usingGbz, node, sites.data, matrix.bubbles, matrix.columnBubbles, joinColumn, selectedGene, dSummary.data]);

  const displayRef = useRef(displayRows);
  displayRef.current = displayRows;
  const hapAlleles = useCallback(
    (id: string | null) => {
      if (!id) return "";
      const idx = alleles.data?.haplotypes?.indexOf(id) ?? -1;
      if (idx >= 0 && alleles.data?.bubble_calls?.[idx]) return alleles.data.bubble_calls[idx] ?? "";
      const row = (paintImputed ? displayRef.current : matrix.rows).find((item) => item.id === id);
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
    [alleles.data, matrix.rows, paintImputed, filled, viewMode],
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
      return out.length ? out.slice(0, 2) : NO_PATHS;
    }
    if (hap) out.push(pathOf(hap, HAP_COLORS[0]));
    if (hap2) out.push(pathOf(hap2, HAP_COLORS[1]));
    return out.length ? out : NO_PATHS;
  }, [hap, hap2, pathOf, usingGbz, thread, thread2]);

  const hoverPaths = useMemo<GraphPath[]>(() => {
    if (usingGbz) return NO_PATHS;
    if (!hoverRow || hoverRow === hap || hoverRow === hap2) return NO_PATHS;
    return [pathOf(hoverRow, "#3a5a96", true)];
  }, [hoverRow, hap, hap2, pathOf, usingGbz]);

  const ghostPaths = useMemo<GraphPath[]>(() => {
    if (layout !== "tubes" || !ghosts || isolate) return NO_PATHS;
    if (usingGbz) {
      if (thread || thread2) return NO_PATHS;
      return threadNames(packed.data)
        .slice(0, 8)
        .map((name, index) => pathOf(name, GHOST_COLORS[index % GHOST_COLORS.length] ?? "#1d3f66", true));
    }
    if (hap || hap2) return NO_PATHS;
    return fewestMissing(matrix.rows, 8).map((row, index) => pathOf(row.id, GHOST_COLORS[index % GHOST_COLORS.length] ?? "#1d3f66", true));
  }, [layout, ghosts, isolate, hap, hap2, matrix.rows, pathOf, usingGbz, thread, thread2, packed.data]);

  const highlight = useMemo(() => {
    if (graphPaths.length) {
      const next = new Set<string>();
      for (const path of graphPaths) for (const id of path.nodes) next.add(id);
      return next;
    }
    if (linkedMembers && linkedMembers.size) return linkedMembers;
    if (selected) return new Set([selected]);
    return null;
  }, [graphPaths, linkedMembers, selected]);

  const columnStats = useMemo(() => {
    if (matrix.siteCount > 0 && matrix.rows.length && matrix.bubbles.length) {
      const rowsObserved = matrix.rows.map((row) => row.observed);
      return matrix.bubbles.map((id, col) => ({
        id,
        entropy: columnEntropy(rowsObserved, col),
        missing: columnMissingness(rowsObserved, col),
      }));
    }
    const observed = alleles.data?.bubble_calls ?? [];
    if (bubbleIds.length && observed.length) {
      return bubbleIds.map((id, col) => ({
        id,
        entropy: columnEntropy(observed, col),
        missing: columnMissingness(observed, col),
      }));
    }
    const rowsObserved = matrix.rows.map((row) => row.observed);
    return matrix.bubbles.map((id, col) => ({
      id,
      entropy: columnEntropy(rowsObserved, col),
      missing: columnMissingness(rowsObserved, col),
    }));
  }, [bubbleIds, alleles.data, matrix.siteCount, matrix.bubbles, matrix.rows]);

  const geneCatalog = useMemo((): SearchCatalog["genes"] => {
    if (genes.data?.genes?.length) return genes.data.genes;
    return (ecoliGenes.data?.examples ?? []).map((item) => ({
      symbol: item.name,
      backbone: item.nodes ?? [],
    }));
  }, [genes.data, ecoliGenes.data]);

  const tryGene = geneCatalog.find((gene) => gene.symbol === "C4A")?.symbol ?? geneCatalog[0]?.symbol ?? null;
  const tryHap = displayRows.find((row) => row.id.startsWith("HG002"))?.id ?? displayRows[0]?.id ?? null;
  const searchExamples = useMemo(() => {
    const out: SearchHit[] = [];
    if (tryGene) out.push({ kind: "gene", id: tryGene, label: tryGene });
    if (tryHap) out.push({ kind: "hap", id: tryHap, label: tryHap });
    if (region !== "ecoli") {
      const win = REGION_WINDOWS.find((entry) => entry.id === region);
      if (win) {
        const pos = `${win.chrom}:${win.start}`;
        out.push({ kind: "pos", id: pos, label: pos });
      }
    }
    return out;
  }, [tryGene, tryHap, region]);

  const searchCatalog = useMemo(
    (): SearchCatalog => ({
      nodes: graph.data?.nodes ?? [],
      haplotypes: displayRows.map((row) => row.id),
      genes: geneCatalog,
    }),
    [graph.data, displayRows, geneCatalog],
  );

  const hits = useMemo(() => searchHits(query, searchCatalog), [query, searchCatalog]);

  const keepRecent = useCallback(
    (hit: SearchHit) =>
      hitAvailable(hit, searchCatalog, graph.data ? { start: graph.data.start, end: graph.data.end } : undefined),
    [searchCatalog, graph.data],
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
    const span = Math.max(g.end - g.start, 1);
    const fallbackId = node ? null : focusNode(g.nodes);
    const focus = node ?? (fallbackId ? g.nodes.find((item) => item.id === fallbackId) : undefined);
    const origin = focus ? (focus.so ?? focus.x) : g.start + span / 2;
    const length = focus?.length ?? 1;
    const frac = zoom === "node" ? 0.03 : zoom === "bubble" ? 0.12 : 0.35;
    const pad = Math.max(zoom === "node" ? Math.max(length * 8, 800) : 400, Math.round(span * frac));
    return {
      start: Math.max(g.start, Math.floor(origin - pad)),
      end: Math.min(g.end, Math.ceil(origin + length + pad)),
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
  const stopPlay = useCallback(
    (silent = false) => {
      setPlaying((was) => {
        if (was && !silent) toast(lang === "zh" ? "演示已停" : "Demo stopped", "ok");
        return false;
      });
      setDemoIndex(0);
    },
    [lang],
  );

  const markCase = useCallback((step: CaseStep) => {
    setCaseDone((prev) => (prev[step] ? prev : { ...prev, [step]: true }));
  }, []);

  const applyLevel = useCallback(
    (level: ZoomLevel, fromPlay = false) => {
      if (!fromPlay) stopPlay(true);
      if (level !== "overview" && !selected && graph.data) {
        const focus = focusNode(graph.data.nodes);
        if (focus) setSelected(focus);
      }
      setZoom(level);
      const names = { overview: lang === "zh" ? "总览" : "Overview", chain: lang === "zh" ? "链" : "Chain", bubble: lang === "zh" ? "气泡" : "Bubble", node: lang === "zh" ? "节点" : "Node" };
      announce(lang === "zh" ? `缩放已切到「${names[level]}」` : `Zoom is now ${names[level]}`);
    },
    [graph.data, selected, stopPlay, lang],
  );

  const startPlay = useCallback(() => {
    setPanel("look");
    setRegion(DEMO_REGION as RegionId);
    setDemoIndex(0);
    setZoom("overview");
    setPlaying(true);
    setDockOpen(true);
    toast(t(BENCH.playing));
  }, [setPanel, setRegion, setDockOpen, t]);

  const resetAll = useCallback(() => {
    stopPlay();
    setZoom("chain");
    resetView();
    setFilled(new Set());
    setReconcileCat(null);
    setSelectedGene(null);
    setHoverRow(null);
    setHoverBubble(null);
    setIsolate(false);
    setThread2(null);
    setCluster(false);
    setJoinColumn(null);
    setColor("occupancy");
    setLayout("blocks");
    setGraphKind(defaultGraphKind(region));
    setDecisionFilter("all");
    setDecisionCol(null);
    setViewMode("observed");
    setHapFilter("");
    setHapSort("id");
    setThreadFilter("");
    setPendingFork(false);
    setBottom(panel === "audit" ? "reconcile" : panel === "results" ? "scores" : "matrix");
    const layers = useLayerStore.getState();
    layers.setGhosts(true);
    layers.setShowLegend(true);
    layers.setShowGenes(true);
    layers.setShowBubbles(true);
    layers.setShowDiversity(true);
    layers.setShowMinimap(true);
    window.setTimeout(() => graphRef.current?.fit(), 0);
    toast(lang === "zh" ? "已回到刚打开的样子" : "Back to how it first opened", "ok");
  }, [stopPlay, resetView, lang, region, panel, setColor, setLayout, setGraphKind, setIsolate]);

  useEffect(() => {
    if (!playing || !graph.data || region !== DEMO_REGION) return;
    const focus = focusNode(graph.data.nodes);
    if (focus && selected !== focus) setSelected(focus);
  }, [playing, graph.data, region, selected]);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => {
      const next = demoIndex + 1;
      if (next >= DEMO_STEPS.length) {
        setPlaying(false);
        toast(lang === "zh" ? "演示走完了。点图或矩阵继续。" : "Demo finished. Click the graph or matrix next.", "ok");
        return;
      }
      setDemoIndex(next);
      setZoom(DEMO_STEPS[next].level);
    }, DEMO_MS * 2);
    return () => window.clearTimeout(timer);
  }, [playing, demoIndex, lang]);

  /** reveal: open the phone drawer for the node. Off when the user asked to see the graph itself. */
  function onSelectNode(id: string | null, reveal = true) {
    stopPlay();
    setSelected(id);
    if (id && narrow && reveal) setInspectorOpen(true);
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
        setInspect("node");
        markCase("matrix");
        markCase("fork");
      } else {
        setSelected(null);
        if (id) markCase("matrix");
      }
      return;
    }
    const site = id?.startsWith("s:") ? matrix.bubbles.indexOf(id) : -1;
    const bubbleId = site >= 0 ? matrix.columnBubbles[site] || null : id;
    setBubble(bubbleId);
    const members = bubbleId ? bubbleMembers(bubbleId) : [];
    const hit = members.find((member) => graph.data?.nodes.some((item) => item.id === member));
    if (hit) {
      setSelected(hit);
      setInspect("node");
    }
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
    if (!hitAvailable(hit, searchCatalog, graph.data ? { start: graph.data.start, end: graph.data.end } : undefined)) {
      toast(lang === "zh" ? `当前图上没有「${hit.label}」` : `“${hit.label}” is not on this graph`, "warn");
      return;
    }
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
      const item = geneCatalog.find((g) => g.symbol === hit.id);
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
    const key = cellKey(id, index);
    const undo = filled.has(key);
    setFilled((prev) => {
      const next = new Set(prev);
      if (undo) next.delete(key);
      else next.add(key);
      return next;
    });
    markCase("impute");
    const zh = lang === "zh";
    const label = decisionMaps.labels.get(id)?.[index];
    const col = index + 1;
    if (undo) toast(zh ? `第 ${col} 列已撤销推测` : `Guess removed from column ${col}`);
    else if (label === "A") toast(zh ? `第 ${col} 列：参考面板里没有这种等位，推测不可信` : `Column ${col}: this allele is absent from the panel; do not trust the guess`, "warn");
    else if (label === "R") toast(zh ? `第 ${col} 列已填推测值。稀有或低可靠，建议直接测` : `Column ${col} filled. Rare or low confidence: type it directly`, "warn");
    else if ((displayRows.find((row) => row.id === id)?.predicted[index] ?? ".") === ".") toast(zh ? `第 ${col} 列：相近的参考单倍型在这里也没有观测值，推不出来` : `Column ${col}: no close reference was observed here, so nothing can be inferred`, "warn");
    else toast(zh ? `第 ${col} 列已用参考单倍型推测填上，再点一次撤销` : `Column ${col} filled from reference haplotypes. Click again to undo`, "ok");
  }

  function changeRegion(next: RegionId) {
    stopPlay();
    sessionChangeRegion(next);
    setZoom("chain");
    setFilled(new Set());
    setReconcileCat(null);
    setSelectedGene(null);
    setHapFilter("");
    setThread2(null);
    setCluster(false);
    setJoinColumn(null);
    setDecisionCol(null);
    setDecisionFilter("all");
    setPendingFork(false);
    const rail = useBenchUi.getState().rail;
    const allowed = RAIL_FOR_PANEL[panel];
    if (!allowed.includes(rail)) showRail(WORKFLOW_RAIL[panel]);
    const label = REGIONS.find((item) => item.id === next)?.[lang] ?? next.toUpperCase();
    toast(lang === "zh" ? `已切换到 ${label}` : `Switched to ${label}`, "ok");
  }

  function jumpToPos(pos: number) {
    const hit = nodeCoveringPos(graph.data?.nodes ?? [], pos);
    if (hit) {
      onSelectNode(hit.id, false);
      setZoom("node");
      if (narrow) flash(".bench__canvas");
    }
  }

  function pickReconcile(cat: string) {
    setColor("reconcile");
    setReconcileCat(cat);
    setBottom("reconcile");
    setDockOpen(true);
    markCase("reconcile");
  }

  async function exportFigure(kind: "png" | "svg") {
    const canvas = graphRef.current;
    const label = kind.toUpperCase();
    if (!canvas) {
      toast(lang === "zh" ? `当前视图没有图可导出，先切回图视图再导出 ${label}` : `No graph in this view. Switch to the graph first to export ${label}`, "warn");
      return;
    }
    try {
      await (kind === "png" ? canvas.exportPng() : canvas.exportSvg());
      markCase("export");
      toast(lang === "zh" ? `已导出 ${label}（含标题、基因、图例）` : `Exported ${label} with title, genes and legend`, "ok");
    } catch {
      toast(lang === "zh" ? `${label} 导出失败` : `${label} export failed`, "warn");
    }
  }

  function exportPng() {
    void exportFigure("png");
  }

  function exportSvg() {
    void exportFigure("svg");
  }

  function exportCsv() {
    if (!displayRows.length) {
      toast(lang === "zh" ? "没有矩阵可导出" : "No matrix to export", "warn");
      return;
    }
    toast(lang === "zh" ? "正在导出 CSV…" : "Writing CSV…");
    scheduleCsv(displayRows, matrix.bubbles, `panloom-${region}-completion.csv`, () => {
      markCase("export");
      toast(lang === "zh" ? "已导出 CSV" : "Exported CSV", "ok");
    });
  }

  async function exportCmd() {
    const ok = await copyText("python -m panloom eval-m2");
    setCopied(ok);
    if (ok) {
      markCase("export");
      toast(lang === "zh" ? "已复制 eval-m2 命令" : "Copied eval-m2 command", "ok");
    } else {
      toast(lang === "zh" ? "浏览器不让复制。命令是：python -m panloom eval-m2" : "Copy blocked. The command is: python -m panloom eval-m2", "warn");
    }
  }

  async function copyView() {
    const ok = await copyText(window.location.href);
    if (ok) toast(lang === "zh" ? "链接已复制，打开就是现在这个画面" : "Link copied. It opens this exact view", "ok");
    else setShareUrl(window.location.href);
  }

  async function exportSession() {
    toast(lang === "zh" ? "正在打包，大区段要几秒…" : "Packing; large regions take a few seconds…");
    for (let i = 0; i < displayRows.length; i += 8) {
      for (const row of displayRows.slice(i, i + 8)) void row.predicted;
      await new Promise((resolve) => window.setTimeout(resolve, 0));
    }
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
      decision: dSummary.data
        ? {
            protocol: dSummary.data.protocol_version ?? (region === "c4" ? "c4-decision-1.0" : "m2-decision-1.0"),
            I: dSummary.data.counts.I,
            R: dSummary.data.counts.R,
            A: dSummary.data.counts.A,
            unevaluable: dSummary.data.counts["?"],
            match_rate: dSamples.data?.match_rate,
            not_clinical: true as const,
          }
        : null,
    };
    const files: { name: string; body: string }[] = [
      { name: `panloom-${region}-session.json`, body: sessionJson(snapshot) },
      { name: `panloom-${region}-session.html`, body: sessionHtml(snapshot, lang === "zh" ? BENCH.limit.zh : BENCH.limit.en) },
    ];
    if (displayRows.length) files.push({ name: `panloom-${region}.csv`, body: completionCsv(displayRows, matrix.bubbles) });
    if (dCells.data && decisionOn) {
      files.push({
        name: `panloom-${region}-decision.csv`,
        body: decisionCsv({
          haplotypes: dCells.data.haplotypes,
          labels: dCells.data.labels,
          reasons: dCells.data.reasons,
          observed: displayRows,
          sites: dSummary.data?.sites ?? [],
          hap,
          region,
        }),
      });
    }
    const chrom = genes.data?.chrom ?? graph.data?.reference ?? region;
    const bedRows = (genes.data?.genes ?? [])
      .filter((gene) => gene.start != null && gene.end != null)
      .map((gene) => ({ chrom, start: gene.start! - 1, end: gene.end, name: gene.symbol }));
    files.push({ name: `panloom-${region}.bed`, body: toBed(bedRows) });
    if (graph.data) {
      const selectedWalk = graphPaths[0];
      const walk =
        selectedWalk && selectedWalk.nodes.length && (graph.data.path_count ?? 0) > 0
          ? { name: selectedWalk.id, nodes: selectedWalk.nodes }
          : null;
      files.push({
        name: `panloom-${region}.gfa`,
        body: toGfa(
          {
            region_id: graph.data.region_id,
            reference: graph.data.reference,
            path_count: graph.data.path_count,
            nodes: graph.data.nodes,
            edges: graph.data.edges,
            paths: graph.data.paths,
          },
          walk,
        ),
      });
    }
    files.push({ name: `panloom-${region}.vcf`, body: toReconcileVcf(chrom, reconcile.data?.records ?? [], { region, nRecords: reconcile.data?.n_records }) });
    files.push({ name: "reproduce.sh", body: reproduceSh(region) });
    downloadBlob(`panloom-${region}-session.zip`, zipStore(files));
    markCase("export");
    toast(lang === "zh" ? "已导出会话 zip" : "Exported session zip", "ok");
  }

  function stepMismatch(dir: 1 | -1) {
    if (bottom === "reconcile") {
      const sites = (reconcile.data?.records ?? []).filter((rec) => rec.category === reconcileCat && rec.pos != null);
    if (!sites.length) {
      toast(lang === "zh" ? "这一类对账没有可跳的位点" : "No reconcile site in this category", "warn");
      return;
    }
    jumpIndex.current = (jumpIndex.current + dir + sites.length) % sites.length;
    const pos = sites[jumpIndex.current]?.pos;
    if (pos != null) {
      jumpToPos(pos);
      announce(lang === "zh" ? `对账位点 ${pos}` : `Reconcile site ${pos}`);
    }
    return;
  }
    const panelSites = dPanel.data?.recommendations["rare-aware"]?.k100?.sites;
    const cells =
      decisionFilter === "panel" && hap && panelSites?.length
        ? panelSites.map((col) => ({ hap, col }))
        : decisionMaps.labels.size
          ? decisionCells(hap ? filteredRows.filter((row) => row.id === hap) : filteredRows, decisionMaps.labels)
          : mismatchCells(filteredRows);
    if (!cells.length) {
      toast(lang === "zh" ? "没有可跳的难位。先选一条单倍型或改筛选。" : "No hard site to jump. Pick a haplotype or change the filter.", "warn");
      return;
    }
    jumpIndex.current = (jumpIndex.current + dir + cells.length) % cells.length;
    const cell = cells[jumpIndex.current];
    if (!cell) return;
    pickHaplotype(cell.hap);
    const bid = matrix.bubbles[cell.col];
    if (bid) onSelectColumn(bid);
    announce(lang === "zh" ? `难位 ${cell.hap} · 列 ${cell.col + 1}` : `Hard site ${cell.hap} · col ${cell.col + 1}`);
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
      if (document.querySelector("[aria-modal=true]")) return;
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
      else if (event.key === "3") applyLevel("bubble");
      else if (event.key === "4") applyLevel("node");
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

  const lastPanel = useRef(panel);
  useEffect(() => {
    if (panel === "audit") setReconcileCat((prev) => prev ?? "graph_only");
    if (lastPanel.current === panel) return;
    lastPanel.current = panel;
    if (panel === "look" || panel === "impute") setBottom("matrix");
    else setBottom(panel === "audit" ? "reconcile" : "scores");
  }, [panel]);

  useEffect(() => {
    const dockDefault = panel === "audit" ? "reconcile" : panel === "results" ? "scores" : "matrix";
    writeUrl({
      z: zoom === "chain" || playing ? null : zoom,
      dock: bottom === dockDefault ? null : bottom,
      cells: decisionFilter === "all" ? null : decisionFilter,
    });
  }, [zoom, bottom, decisionFilter, panel, playing]);

  useEffect(() => {
    const name = region === "ecoli" ? "E. coli" : region.toUpperCase();
    document.title = lang === "zh" ? `PanLoom · ${name} 泛基因组图工作台` : `PanLoom · ${name} pangenome graph workbench`;
  }, [lang, region]);

  const coords = graph.data
    ? `${graph.data.reference} ${count(graph.data.start)}–${count(graph.data.end)}`
    : region.toUpperCase();
  const titles: Record<PanelId, string> = {
    look: lang === "zh" ? "看图" : "Look",
    impute: lang === "zh" ? "补全" : "Impute",
    audit: lang === "zh" ? "审计" : "Audit",
    results: lang === "zh" ? "结果" : "Results",
  };

  function onWorkflow(next: PanelId) {
    setPanel(next);
    setTaskOpen(true);
    const want = WORKFLOW_RAIL[next];
    const ui = useBenchUi.getState();
    showRail(want);
    if (next === "look" || next === "impute") setBottom("matrix");
    else if (next === "audit") {
      setBottom("reconcile");
      setReconcileCat((prev) => prev ?? "graph_only");
    } else setBottom("scores");
    if (next === "results" && decisionOn) setFig("decision");
    ui.setDockOpen(true);
  }

  function onWorkflowTab(next: PanelId) {
    if (next === panel) {
      setTaskOpen((open) => !open);
      return;
    }
    onWorkflow(next);
  }

  function jumpQuery(q: string) {
    setQuery(q);
    const next = searchHits(q, {
      nodes: graph.data?.nodes ?? [],
      haplotypes: displayRows.map((row) => row.id),
      genes: geneCatalog,
    });
    if (next[0]) jumpHit(next[0]);
    else if (q.trim()) toast(lang === "zh" ? `没有匹配「${q}」` : `No matches for “${q}”`, "warn");
  }

  const regionItems: RegionOption[] = REGIONS.map((item) => {
    const row = regionCatalog.data?.regions?.find((entry) => entry.id === item.id);
    const win = REGION_WINDOWS.find((entry) => entry.id === item.id);
    const chrom = chromOf(row?.reference, win?.chrom);
    const start = row?.start ?? win?.start;
    const end = row?.end ?? win?.end;
    const coordsHint = formatMb(chrom, start, end) || row?.reference || item[lang];
    const nodes = item.id === region ? (graph.data?.node_count ?? row?.node_count) : row?.node_count;
    const haps = item.id === region && displayRows.length ? displayRows.length : undefined;
    const parts = [
      nodes != null ? (lang === "zh" ? `${count(nodes)} 节点` : `${count(nodes)} nodes`) : "",
      haps != null
        ? lang === "zh"
          ? `${count(haps)} 单倍型`
          : `${count(haps)} haplotypes`
        : row?.path_count
          ? lang === "zh"
            ? `${count(row.path_count)} 路径`
            : `${count(row.path_count)} paths`
          : "",
    ].filter(Boolean);
    return { id: item.id, label: item[lang], coords: coordsHint, stats: parts.join(" · ") || undefined };
  });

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
  const reconcileSites = (reconcile.data?.records ?? []).filter((rec) => rec.category === reconcileCat);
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
            if (isMissingAllele(a) || isMissingAllele(b) || a === b) continue;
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
    // Only the open table needs an order; the tab badge just counts.
    if (bottom !== "nodes") return list;
    const copy = [...list];
    copy.sort((a, b) => {
      if (nodeSort === "bp") return b.bp - a.bp;
      if (nodeSort === "backbone") return Number(b.backbone) - Number(a.backbone) || a.id.localeCompare(b.id);
      if (nodeSort === "gene") return a.gene.localeCompare(b.gene) || a.id.localeCompare(b.id);
      if (nodeSort === "occupancy") return (b.occupancy ?? -1) - (a.occupancy ?? -1);
      return naturalOrder(a.id, b.id);
    });
    return copy;
  }, [graph.data, geneOf, nodeSort, bottom]);

  const inspectKind: InspectKind | null = inspect === "hap" && hap ? "hap" : inspect === "gene" && gene ? "gene" : node ? "node" : null;
  const graphSource = region === "ecoli" ? "gaf" : usingGbz ? "gbz" : "sv";
  const pathSource = region === "ecoli" ? "gaf" : usingGbz ? "walks" : "bubble-members";
  const joinMode = usingGbz || matrix.siteCount ? "pos" : "bubble";
  const threads = threadNames(packed.data);
  const inspectOptions = displayRows.map((row) => row.id);
  const inspectA = hap;
  const inspectB = hap2;
  const inspectObservedA = displayRows.find((row) => row.id === inspectA)?.observed ?? "";
  const inspectObservedB = displayRows.find((row) => row.id === inspectB)?.observed ?? "";
  const siteIndexOf = (id: string | null) => {
    if (!id) return null;
    const byId = matrix.bubbles.indexOf(id);
    if (byId >= 0) return byId;
    const byBubble = matrix.columnBubbles.indexOf(id);
    return byBubble >= 0 ? byBubble : null;
  };
  const inspectColumn = (() => {
    const colId = joinColumn ?? linkedBubble;
    const idx = siteIndexOf(colId);
    if (idx == null) return null;
    const alleles = alleleDistribution(displayRows.map((row) => row.observed), idx);
    return alleles.length ? { id: colId ?? matrix.bubbles[idx] ?? "", alleles } : null;
  })();
  const inspectDecision: DecisionInspect | null = (() => {
    if (!hap) return null;
    const idx = decisionCol ?? siteIndexOf(joinColumn ?? linkedBubble);
    if (idx == null) return null;
    const labels = decisionMaps.labels.get(hap);
    const reasons = decisionMaps.reasons.get(hap);
    if (!labels) return null;
    const site = dSummary.data?.sites[idx];
    const row = displayRows.find((item) => item.id === hap);
    const allele = row?.observed[idx] ?? ".";
    return {
      hap,
      allele,
      label: labels[idx] ?? "?",
      reason: reasons?.[idx] ?? ".",
      pos: site?.pos ?? 0,
      genes: site?.gene_overlap ?? [],
      siteCounts: site?.counts ?? { I: 0, R: 0, A: 0, "?": 0 },
      alleleStats: site?.alleles?.find((item) => item.allele === allele),
    };
  })();
  const decisionRows = decisionMaps.labels.size ? filteredRows.map((row) => decisionMaps.labels.get(row.id)) : undefined;
  const decisionSiteMarks = dSummary.data
    ? dSummary.data.sites.map((site) => (site.counts.A > 0 ? "A" : site.counts.R > 0 ? "R" : site.counts["?"] > 0 ? "?" : "I")).join("")
    : undefined;
  const decisionKeep = (() => {
    const sites = dPanel.data?.recommendations["rare-aware"]?.k100?.sites;
    if (!sites?.length || !matrix.bubbles.length) return undefined;
    const keep = Array(matrix.bubbles.length).fill("0");
    for (const index of sites) if (index >= 0 && index < keep.length) keep[index] = "1";
    return keep.join("");
  })();
  const inspectGeneNodes = gene ? geneNodeIds(graph.data?.nodes ?? [], gene) : [];
  const geneOverlapCount = inspectGeneNodes.length || ((gene as { backbone?: string[] } | undefined)?.backbone?.length ?? 0);
  const refNames = packedRefNames(packed.data?.path_names ?? []);
  const canSwitchRef = usingGbz && refNames.both;
  const failureRows: FailureRecord[] = (() => {
    if (region === "ecoli") {
      const block = failuresDoc.data?.regions?.ecoli;
      return [...(block?.records ?? []), ...(block?.m1 ?? [])];
    }
    const regions = failuresDoc.data?.regions ?? {};
    const own: FailureRecord[] = regions[region]?.records ?? [];
    const audit: FailureRecord[] = (reconcile.data?.records ?? []).filter((rec) => rec.category !== "match");
    const seen = new Set<string>();
    return [...own, ...audit]
      .filter((rec) => {
        const key = `${rec.pos ?? JSON.stringify(rec)}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .slice(0, 200);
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
  function runTrySearch(q: string): boolean {
    if (!graph.data) return false;
    setQuery(q);
    const next = searchHits(q, {
      nodes: graph.data.nodes,
      haplotypes: displayRows.map((row) => row.id),
      genes: geneCatalog,
    });
    if (next[0]) {
      jumpHit(next[0]);
    } else {
      toast(lang === "zh" ? `没有匹配「${q}」` : `No matches for “${q}”`, "warn");
    }
    return true;
  }
  const [pendingTry, setPendingTry] = useState<string | null>(null);
  function trySearch(q: string) {
    if (!runTrySearch(q)) {
      setQuery(q);
      setPendingTry(q);
    }
  }
  useEffect(() => {
    if (pendingTry && graph.data && displayRows.length) {
      setPendingTry(null);
      runTrySearch(pendingTry);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingTry, graph.data, displayRows.length]);
  const paletteCommands: PaletteCommand[] = (() => {
    const cmds: PaletteCommand[] = [];
    const needle = paletteQuery.trim().toLowerCase();
    const genesHit = geneCatalog.filter((item) => !needle || item.symbol.toLowerCase().includes(needle)).slice(0, needle ? 8 : 3);
    for (const item of genesHit) {
      cmds.push({ id: `gene:${item.symbol}`, group: "gene", label: item.symbol, hint: lang === "zh" ? "基因" : "Gene", run: () => jumpHit({ kind: "gene", id: item.symbol, label: item.symbol }) });
    }
    if (needle) {
      for (const row of displayRows.filter((item) => item.id.toLowerCase().includes(needle)).slice(0, 8)) {
        cmds.push({ id: `hap:${row.id}`, group: "hap", label: row.id, hint: lang === "zh" ? "单倍型" : "Haplotype", run: () => jumpHit({ kind: "hap", id: row.id, label: row.id }) });
      }
    }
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

  const hapRows = useMemo(
    () => displayRows.map((row) => ({ id: row.id, missing: missingCount(row.observed) })),
    [displayRows],
  );
  const graphStats = {
    nodes: graph.data?.node_count,
    edges: graph.data?.edge_count,
    paths: graph.data?.path_count,
    reference: graph.data?.reference,
    start: graph.data?.start,
    end: graph.data?.end,
  };
  const figDeployed: Partial<Record<FigKey, boolean>> = {
    decision: true,
    m2: true,
    m1: false,
    coverage: Boolean(coverage.data?.ecoli_coverage_train),
    gene: true,
    mash: false,
    undeployed: false,
  };

  /** Walk graph draws anonymous threads only; sample haplotypes and forks need the bubble graph. */
  function showForkGraph() {
    if (!usingGbz) return;
    setGraphKind("sv");
    setSelected(null);
    setBubble(null);
    setThread(null);
    setThread2(null);
    setZoom("overview");
  }

  function changeGraphKind(next: "gbz" | "sv") {
    stopPlay();
    if (next === "sv") showForkGraph();
    else {
      setGraphKind("gbz");
      setSelected(null);
      setBubble(null);
    }
    toast(
      next === "sv"
        ? lang === "zh" ? "分叉图：每个分叉是一处变异，可以画样本单倍型" : "Fork graph: each fork is a variant; sample haplotypes can be drawn"
        : lang === "zh" ? "走法图：1000+ 节点的细节，路径是匿名 thread" : "Walk graph: 1000+ nodes; paths are anonymous threads",
    );
  }

  useEffect(() => {
    if (!pendingFork || usingGbz || !graph.data) return;
    setPendingFork(false);
    const g = graph.data;
    const id = focusNode(g.nodes.filter((item) => item.so == null || (item.so >= g.start && item.so <= g.end)));
    if (!id) return;
    onSelectNode(id);
    if (narrow) setInspectorOpen(false);
    setZoom("node");
    setInspect("node");
    toast(lang === "zh" ? `已圈出分叉节点 ${id}，右侧看长度和序列` : `Fork node ${id} circled. Details on the right`, "ok");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingFork, usingGbz, graph.data]);

  useEffect(() => {
    if (!pendingGene || !graph.data || !displayRows.length) return;
    if (!geneCatalog.some((item) => item.symbol === pendingGene)) return;
    setPendingGene(null);
    jumpHit({ kind: "gene", id: pendingGene, label: pendingGene });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingGene, graph.data, geneCatalog, displayRows.length]);

  function startForkTask() {
    if (usingGbz) {
      stopPlay();
      showForkGraph();
      setPendingFork(true);
      setPanel("look");
      setInspectorOpen(!narrow);
      markCase("fork");
      return;
    }
    const id = focusNode(graph.data?.nodes ?? []);
    if (!id) {
      toast(lang === "zh" ? "当前图没有可选的分叉节点" : "This graph has no fork node to select", "warn");
      return;
    }
    onSelectNode(id, false);
    setZoom("node");
    setInspect("node");
    setPanel("look");
    setInspectorOpen(!narrow);
    markCase("fork");
  }

  function startCompareTask() {
    const usable = displayRows.filter((row) => row.observed.length > 0 && missingCount(row.observed) < row.observed.length);
    const ranked = [...usable].sort(
      (a, b) => missingCount(a.observed) - missingCount(b.observed) || naturalOrder(a.id, b.id),
    );
    const named = (id: string) => ranked.find((row) => row.id === id);
    const a = named("HG002#1") ?? ranked[0];
    const b = named("CHM13#1") ?? named("HG002#2") ?? ranked.find((row) => row.id !== a?.id);
    if (!a || !b) {
      toast(lang === "zh" ? "没有两条带观测等位的单倍型" : "No two haplotypes with observed alleles", "warn");
      return;
    }
    stopPlay();
    showForkGraph();
    setZoom("overview");
    setHap(a.id);
    setHap2(b.id);
    setInspect("hap");
    setBottom("matrix");
    setInspectorTab("compare");
    setInspectorOpen(!narrow);
    markCase("compare");
    toast(
      lang === "zh"
        ? `正在对照 ${a.id} 和 ${b.id}：图上两条彩线，右侧是差异`
        : `Comparing ${a.id} and ${b.id}: two coloured paths, differences on the right`,
      "ok",
    );
  }

  function startReconcileTask() {
    pickReconcile("graph_only");
  }

  const dockMaxPx = Math.max(160, Math.floor(vpH * 0.7));
  const graphH = preferredCanvasH(layout, zoom, vpH, panel);
  const dockPinned = dockH >= 160;
  const dockPx = dockPinned ? Math.min(dockH, dockMaxPx) : Math.max(160, vpH - 155 - graphH);
  const benchStyle = {
    "--side-w": narrow ? "0px" : sideOpen ? `${sideW}px` : "0px",
    "--detail-w": narrow ? "0px" : inspectorOpen ? `${inspectW}px` : "0px",
    ...(dockOpen && !dockMax && dockPinned ? { "--dock-h": `${dockPx}px` } : {}),
    ...(dockOpen && !dockMax && !dockPinned ? { "--graph-h": `${graphH}px` } : {}),
  } as CSSProperties;

  useEffect(() => {
    if (isDecisionRegion(region)) setFig("decision");
    else if (region === "ecoli") setFig("coverage");
    else setFig((prev) => (prev === "decision" ? "m2" : prev));
  }, [region]);

  const pooledAll = region === "ecoli" ? null : (m2api.data?.pooled?.[method] ?? null);
  const paired = method === "attention_v2" ? v2.data?.paired_vs_nn : undefined;
  const rareBit =
    rareV2 != null && rareNn != null
      ? lang === "zh"
        ? `稀有 ${acc(rareV2)}（n=${rareN != null ? count(rareN) : "—"}）${rareV2 < rareNn ? "低于" : "对照"}最近邻 ${acc(rareNn)}。`
        : `Rare ${acc(rareV2)} (n=${rareN != null ? count(rareN) : "—"})${rareV2 < rareNn ? " loses to" : " vs"} NN ${acc(rareNn)}. `
      : "";
  const pairedBit = paired
    ? lang === "zh"
      ? `注意力 v2 相对最近邻的配对差 ${acc(paired.mean)}，95% CI ${acc(paired.ci[0])}–${acc(paired.ci[1])}。`
      : `Attention v2 paired delta vs NN ${acc(paired.mean)}, 95% CI ${acc(paired.ci[0])}–${acc(paired.ci[1])}. `
    : "";
  const evidence =
    panel === "results" && decisionOn && dSummary.data
      ? lang === "zh"
        ? `${region.toUpperCase()} 单点留出 attention_v2：可补 ${count(dSummary.data.counts.I)}，稀有/低可靠 ${count(dSummary.data.counts.R)}，面板里没有 ${count(dSummary.data.counts.A)}，不可评估 ${count(dSummary.data.counts["?"])}。不是临床结论。合池稀有 0.495 不是这组数。`
        : `${region.toUpperCase()} single-site attention_v2: imputable ${count(dSummary.data.counts.I)}, rare/low-confidence ${count(dSummary.data.counts.R)}, absent ${count(dSummary.data.counts.A)}, not evaluable ${count(dSummary.data.counts["?"])}. Not clinical. Pooled rare 0.495 is not this set.`
      : panel === "results" && region !== "ecoli" && pooledAll != null
        ? lang === "zh"
          ? `合池 ${method} ${acc(pooledAll)}；遮蔽 ${mask}% ${pooled != null ? acc(pooled) : "—"}。${rareBit}${pairedBit}面板里没有的等位不能补。不是临床结论。`
          : `Pooled ${method} ${acc(pooledAll)}; mask ${mask}% ${pooled != null ? acc(pooled) : "—"}. ${rareBit}${pairedBit}Alleles absent from the panel cannot be imputed. Not clinical.`
        : null;

  const zh = lang === "zh";
  const rail = useBenchUi((s) => s.rail);
  useFlash(".bench__canvas", playing ? "play" : `${activeColor}|${layout}|${selected}|${hap}|${hap2}|${thread}|${selectedGene}`);
  useFlash(".bench__detail", `${inspect}|${selected}|${hap}|${hap2}|${selectedGene}`);
  useFlash(".bench__bottom", `${bottom}|${reconcileCat}|${decisionFilter}|${viewMode}`);
  useFlash(".bench__side", `${rail}|${method}|${mask}`);

  const lastModel = useRef(`${method}|${mask}`);
  useEffect(() => {
    const key = `${method}|${mask}`;
    if (lastModel.current === key) return;
    lastModel.current = key;
    const score = pooled != null ? acc(pooled) : "—";
    toast(
      lang === "zh"
        ? `方法 ${method}，遮蔽 ${mask}%：准确率 ${score}${viewMode === "imputed" ? "" : "。矩阵切到「补全」可看填了哪里"}`
        : `${method} at ${mask}% mask: accuracy ${score}${viewMode === "imputed" ? "" : ". Switch the matrix to Imputed to see the fills"}`,
    );
  }, [method, mask, pooled, viewMode, lang]);

  const human = region !== "ecoli";
  const comparing = Boolean((hap && hap2) || (thread && thread2));
  const clearCompare = () => {
    setHap(null);
    setHap2(null);
    setThread(null);
    setThread2(null);
    toast(zh ? "已取消对照" : "Comparison cleared");
  };
  const forkAction: TaskAction = { key: "fork", label: zh ? "看一处分叉" : "Show a fork", title: zh ? "在分叉图上圈出最长的一处变异" : "Circle the longest variant on the fork graph", icon: "target", mark: "fork", onClick: startForkTask };
  const compareAction: TaskAction = {
    key: "compare",
    label: comparing ? (zh ? "取消对照" : "Stop comparing") : zh ? "对照两条" : "Compare two",
    title: zh ? "挑两条单倍型，画在图上找不同" : "Draw two haplotypes on the graph and find differences",
    icon: "swap",
    pressed: comparing,
    surface: "open-compare",
    onClick: comparing ? clearCompare : startCompareTask,
  };
  const taskActions: TaskAction[] =
    panel === "look"
      ? [
          ...(tryGene
            ? [{ key: "gene", label: zh ? `找 ${tryGene}` : `Find ${tryGene}`, title: zh ? "跳到这个基因并按基因上色" : "Jump to this gene and colour by gene", icon: "search" as const, onClick: () => jumpHit({ kind: "gene", id: tryGene, label: tryGene }) }]
            : []),
          forkAction,
          compareAction,
        ]
      : panel === "impute"
        ? [
            ...(human
              ? [
                  { key: "sample", label: zh ? "补全我的样本" : "Impute my sample", title: zh ? "粘贴或导入你测到的位点，推测其余位点" : "Paste or import your typed sites and infer the rest", icon: "download" as const, primary: true, onClick: () => setDesk("sample") },
                  { key: "sites", label: zh ? "位点与分型清单" : "Sites and typing list", title: zh ? "全部位点、建议必须分型的位点，可下载" : "All sites and the recommended typing list, downloadable", icon: "list" as const, onClick: () => setDesk("sites") },
                ]
              : []),
            {
              key: "imputed",
              label: viewMode === "imputed" ? (zh ? "看观测值" : "Show observed") : zh ? "在矩阵里看补全" : "Show imputed matrix",
              title: zh ? "矩阵在观测值和补全结果之间切换" : "Switch the matrix between observed and imputed",
              icon: "grid" as const,
              pressed: viewMode === "imputed",
              onClick: () => {
                setViewMode(viewMode === "imputed" ? "observed" : "imputed");
                setBottom("matrix");
                setDockOpen(true);
              },
            },
          ]
        : panel === "audit"
          ? [
              { key: "reconcile", label: zh ? "图 vs 线性分歧" : "Graph vs linear", title: zh ? "按类别列出两边说法不同的位点" : "List disagreeing sites by category", icon: "shield" as const, primary: bottom !== "failures", mark: "reconcile", onClick: startReconcileTask },
              {
                key: "failures",
                label: zh ? "模型失败位点" : "Model failures",
                title: zh ? "当前区段里补错或查不清的位点" : "Sites in this region the model gets wrong",
                icon: "warn" as const,
                primary: bottom === "failures",
                onClick: () => {
                  setBottom("failures");
                  setDockOpen(true);
                },
              },
              { key: "pack", label: zh ? "导出审计包" : "Export audit pack", title: zh ? "下载会话、VCF、BED 和复现脚本" : "Download session, VCF, BED and reproduce script", icon: "download" as const, onClick: exportSession },
            ]
          : [
              ...(human ? [{ key: "sites", label: zh ? "必须分型清单" : "Typing list", title: zh ? "建议直接分型的位点，可下载" : "Sites to type directly, downloadable", icon: "list" as const, primary: true, onClick: () => setDesk("sites") }] : []),
              {
                key: "scores",
                label: zh ? "六窗口对比" : "Six windows",
                title: zh ? "打开底部分数页" : "Open the score tab below",
                icon: "model" as const,
                onClick: () => {
                  setBottom("scores");
                  if (decisionOn) setFig("decision");
                  setDockOpen(true);
                  window.setTimeout(() => flash(".bench__bottom"), 30);
                },
              },
              { key: "pack", label: zh ? "导出结果包" : "Export results pack", title: zh ? "下载会话、决策表和复现脚本" : "Download session, decision table and reproduce script", icon: "download" as const, onClick: exportSession },
            ];

  const leaveGuideForTask = () => {
    if (!guideOpen) return;
    guideSnap.current = null;
    setGuideOpen(false);
    setGuide(GUIDE_ID);
    setWelcomed(true);
    writeUrl({ guide: null });
  };

  const startCards: StartCard[] = [
    ...(human
      ? [
          { key: "sample", icon: "download" as const, title: zh ? "补全我的样本" : "Impute my sample", body: zh ? "我只测了一部分位点，想知道其余位点大概是什么。" : "I typed some sites and want the rest inferred.", onClick: () => { leaveGuideForTask(); onWorkflow("impute"); setDesk("sample"); } },
          { key: "sites", icon: "list" as const, title: zh ? "该测哪些位点" : "What should I type", body: zh ? "下载建议直接分型的位点清单。" : "Download the list of sites to type directly.", onClick: () => { leaveGuideForTask(); onWorkflow("results"); setDesk("sites"); } },
        ]
      : []),
    { key: "look", icon: "search", title: zh ? "找一个基因" : "Find a gene", body: zh ? "在图上定位基因，看它附近有哪些分叉。" : "Locate a gene and see the variation around it.", onClick: () => { leaveGuideForTask(); onWorkflow("look"); window.setTimeout(() => searchRef.current?.focus(), 60); } },
    { key: "compare", icon: "swap", title: zh ? "对照两条单倍型" : "Compare two haplotypes", body: zh ? "两条彩线画在图上，右侧列出不同处。" : "Two coloured paths with the differences listed.", onClick: () => { leaveGuideForTask(); onWorkflow("look"); startCompareTask(); } },
    { key: "audit", icon: "shield", title: zh ? "审计图和线性参考" : "Audit graph vs linear", body: zh ? "查两种参考说法不一致的位点。" : "Find where the two references disagree.", onClick: () => { leaveGuideForTask(); onWorkflow("audit"); startReconcileTask(); } },
    { key: "guide", icon: "help", title: zh ? "带我走一遍" : "Walk me through", body: zh ? "一分钟导览，随时可以跳过。" : "A one-minute tour. Skip anytime.", onClick: () => setGuideOpen(true) },
  ];

  const searchElsewhere = (() => {
    const needle = query.trim().toUpperCase();
    if (needle.length < 2 || hits.length) return [];
    return (Object.entries(REGION_GENES) as [RegionId, readonly string[]][])
      .filter(([id]) => id !== region)
      .flatMap(([id, list]) => {
        const symbol = list.find((item) => item.startsWith(needle));
        if (!symbol) return [];
        const name = REGIONS.find((item) => item.id === id)?.[lang] ?? id.toUpperCase();
        return [{
          label: zh ? `${symbol} 在「${name}」，切过去` : `${symbol} is in ${name}. Switch`,
          onClick: () => {
            setSearchOpen(false);
            setQuery(symbol);
            changeRegion(id);
            setPendingGene(symbol);
          },
        }];
      })
      .slice(0, 3);
  })();

  const locateSite = (index: number, id?: string) => {
    setDesk(null);
    if (id && displayRows.some((row) => row.id === id)) {
      setHap(id);
      setHap2(null);
      setInspect("hap");
    }
    setDecisionCol(index);
    setBottom("matrix");
    setDockOpen(true);
    const column = matrix.bubbles[index];
    if (column) onSelectColumn(column);
    window.setTimeout(() => {
      const grid = document.querySelector<HTMLElement>(".gridwrap");
      const head = grid?.querySelector<HTMLElement>("thead th[data-colkey]");
      if (grid && head) grid.scrollLeft = Math.max(0, index * head.offsetWidth - grid.clientWidth / 3);
      flash(".bench__bottom");
    }, 120);
    toast(zh ? `矩阵已滚到第 ${index + 1} 列` : `Matrix scrolled to column ${index + 1}`, "ok");
  };

  const diffButton = !inspectorOpen ? (
    <button type="button" className="wb-task__btn" onClick={() => setInspectorOpen(true)}>
      {zh ? "看差异列表" : "See differences"}
    </button>
  ) : null;
  const pathChips =
    usingGbz && (hap || hap2) && !thread ? (
      <div className="wb-task__chips" data-surface="path-banner">
        <span>{zh ? `走法图里画不出样本 ${hap ?? hap2}（只有匿名 thread）` : `${hap ?? hap2} is not drawn here: this graph has anonymous threads only`}</span>
        <button type="button" className="wb-task__btn is-primary" onClick={() => changeGraphKind("sv")}>
          {zh ? "在分叉图上画出来" : "Draw it on the fork graph"}
        </button>
      </div>
    ) : !usingGbz && graphPaths.length ? (
      <div className="wb-task__chips" data-surface="path-banner">
        <span>{zh ? "图上画着" : "Drawn"}</span>
        {graphPaths.map((path) => (
          <span key={path.id} className="wb-chip-path">
            <i aria-hidden="true" style={{ background: path.color }} />
            {path.id}
          </span>
        ))}
        {diffButton}
      </div>
    ) : null;

  const demoCaption = zh
    ? ["先看整段：中间是主干，旁支是不同人的差异", "沿着链看：节点按参考坐标从左到右排开", "气泡：同一位置出现了不同走法", "放大到节点：右侧能看长度和序列"]
    : ["The whole window: a backbone with side branches where people differ", "Along the chain: nodes follow reference coordinates", "A bubble: two or more ways through the same spot", "One node: length and sequence are on the right"];

  return (
    <main
      className="bench"
      data-bench="workbench"
      onClickCapture={(event) => echoSelected(event.target)}
      data-side={sideOpen ? "on" : "off"}
      data-detail={inspectorOpen ? "on" : "off"}
      data-bottom={dockOpen ? "on" : "off"}
      data-taskbar={taskOpen ? "on" : "off"}
      data-dock-max={dockMax ? "1" : "0"}
      data-dock-pin={dockPinned ? "1" : "0"}
      data-case="off"
      data-narrow={narrow ? "1" : "0"}
      style={benchStyle}
      data-panel={panel}
      data-level={zoom}
      data-window={viewWindow ? `${viewWindow.start}-${viewWindow.end}` : ""}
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
      <h1 className="sr-only">
        {lang === "zh"
          ? `PanLoom ${region === "ecoli" ? "E. coli" : region.toUpperCase()} 泛基因组图工作台`
          : `PanLoom ${region === "ecoli" ? "E. coli" : region.toUpperCase()} pangenome graph workbench`}
      </h1>
      <a className="skip-link" href="#graph-pane">
        {lang === "zh" ? "跳到主图" : "Skip to graph"}
      </a>
      <TopBar
        lang={lang}
        theme={theme}
        t={t}
        panel={panel}
        titles={titles}
        region={region}
        regionItems={regionItems}
        query={query}
        searchRef={searchRef}
        searchOpen={searchOpen}
        hits={hits}
        searchExamples={searchExamples}
        keepRecent={keepRecent}
        playing={playing}
        setQuery={setQuery}
        setSearchOpen={setSearchOpen}
        jumpHit={jumpHit}
        jumpQuery={jumpQuery}
        startPlay={startPlay}
        stopPlay={stopPlay}
        resetAll={resetAll}
        copyView={copyView}
        setLang={setLang}
        setTheme={setTheme}
        setHelp={setHelp}
        onWorkflow={onWorkflowTab}
        changeRegion={changeRegion}
        exportPng={exportPng}
        exportSvg={exportSvg}
        exportCsv={exportCsv}
        exportSession={exportSession}
        exportCmd={exportCmd}
        sideOpen={sideOpen}
        inspectorOpen={inspectorOpen}
        onToggleSide={() => setSideOpen(!sideOpen)}
        onToggleInspector={() => setInspectorOpen(!inspectorOpen)}
        onHome={() => setStartOpen(true)}
        emptyActions={searchElsewhere}
      />

      <ActivityRail lang={lang} />

      {narrow && (sideOpen || inspectorOpen) ? (
        <button
          type="button"
          className="bench__scrim"
          aria-label={lang === "zh" ? "关闭面板" : "Close panel"}
          onClick={() => {
            setSideOpen(false);
            setInspectorOpen(false);
          }}
        />
      ) : null}

      <SidePanel
        lang={lang}
        t={t}
        panel={panel}
        region={region}
        changeRegion={changeRegion}
        graphKind={graphKind}
        setGraphKind={setGraphKind}
        setSelected={setSelected}
        setThread={setThread}
        setThread2={setThread2}
        setZoom={setZoom}
        activeColor={activeColor}
        setColor={setColor}
        disableReason={disableReason}
        color={color}
        reconcileCat={reconcileCat}
        pickReconcile={pickReconcile}
        reconcileTotals={reconcileTotals}
        thread={thread}
        thread2={thread2}
        hap={hap}
        hap2={hap2}
        usingGbz={usingGbz}
        threads={threads}
        threadFilter={threadFilter}
        setThreadFilter={setThreadFilter}
        pickThread={pickThread}
        pickHaplotype={pickHaplotype}
        setHap={setHap}
        setHap2={setHap2}
        hapRows={hapRows}
        hapFilter={hapFilter}
        setHapFilter={setHapFilter}
        hapSort={hapSort}
        setHapSort={setHapSort}
        cluster={cluster}
        setCluster={setCluster}
        zoom={zoom}
        applyLevel={applyLevel}
        method={method}
        setMethod={setMethod}
        setPanel={setPanel}
        setBottom={setBottom}
        mask={mask}
        setMask={setMask}
        rareLoses={rareLoses}
        rareV2={rareV2}
        rareNn={rareNn}
        rareN={rareN}
        viewMode={viewMode}
        setViewMode={setViewMode}
        masks={masks}
        maskKey={maskKey}
        axis={axis}
        setAxis={setAxis}
        fig={fig}
        setFig={setFig}
        figDeployed={figDeployed}
        exportPng={exportPng}
        exportSvg={exportSvg}
        exportCsv={exportCsv}
        exportSession={exportSession}
        exportCmd={exportCmd}
        copyView={copyView}
        copied={copied}
        layoutRef={layoutRef}
        setLayoutRef={setLayoutRef}
        canSwitchRef={canSwitchRef}
        graphStats={graphStats}
        hapCount={displayRows.length}
        siteCount={matrix.siteCount}
        jumpToPos={jumpToPos}
        reconcileSites={reconcileSites}
      />

      {!narrow && sideOpen ? (
        <Splitter name="side" axis="x" value={sideW} onChange={setSideW} live={{ target: "bench", dir: "columns", index: 1 }} min={220} max={420} resetValue={288} />
      ) : null}

      <section className="bench__main" id="graph-pane">
        <div className="bench__head">
        <GraphTools
          graphKind={region !== "ecoli" && hasWalks(region) ? (usingGbz ? "gbz" : "sv") : null}
          onGraphKind={changeGraphKind}
          lang={lang}
          t={t}
          layout={layout}
          setLayout={setLayout}
          layoutRef={layoutRef}
          canSwitchRef={canSwitchRef}
          humanRef={region !== "ecoli"}
          setLayoutRef={setLayoutRef}
          ghosts={ghosts}
          setGhosts={setGhosts}
          isolate={isolate}
          setIsolate={setIsolate}
          selected={selected}
          comparing={Boolean((hap && hap2) || (thread && thread2))}
          applyLevel={applyLevel}
          coords={coords}
          viewWindow={viewWindow}
          zoom={zoom}
          onZoomIn={() => graphRef.current?.zoomIn()}
          onZoomOut={() => graphRef.current?.zoomOut()}
          onFit={() => graphRef.current?.fit()}
          onZoomSelected={() => graphRef.current?.zoomToSelected()}
          onReset={() => graphRef.current?.fit()}
          onFork={startForkTask}
          onCompare={startCompareTask}
          onReconcile={startReconcileTask}
          setLayoutForGhosts={() => setLayout("tubes")}
        />
        {taskOpen ? <TaskBar lang={lang} panel={panel} actions={taskActions} note={evidence} chips={pathChips} /> : null}
        </div>
        <div className="bench__canvas" data-guide="canvas">
          {playing ? (
            <div className="wb-demo" data-surface="demo-caption" role="status">
              <span key={demoIndex}>
                {demoIndex + 1} / {DEMO_STEPS.length} · {demoCaption[demoIndex] ?? ""}
              </span>
              <div className="wb-demo__bar">
                <i style={{ transform: `scaleX(${(demoIndex + 1) / DEMO_STEPS.length})` }} />
              </div>
            </div>
          ) : null}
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
              onPickA={(id) => {
                if (usingGbz) {
                  stopPlay();
                  setThread(id);
                } else {
                  setReference(id);
                }
              }}
              onPickB={(id) => {
                if (usingGbz) {
                  stopPlay();
                  setThread2(id);
                } else {
                  stopPlay();
                  setInspect("hap");
                  setBottom("matrix");
                  setHap2(id);
                  if (hap && hap !== id) markCase("compare");
                }
              }}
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
        <Splitter
          name="dock"
          axis="y"
          reverse
          value={dockPx}
          onChange={setDockH}
          live={{ target: "main", dir: "rows", index: -1 }}
          min={160}
          max={dockMaxPx}
          resetValue={-1}
        />
        <BottomPane
          lang={lang}
          t={t}
          bottom={bottom}
          setBottom={setBottom}
          matrixBusy={matrixBusy}
          matrixErr={matrixErr}
          displayRows={displayRows}
          filteredRows={filteredRows}
          hapFilter={hapFilter}
          setHapFilter={setHapFilter}
          hapSort={hapSort}
          setHapSort={setHapSort}
          cluster={cluster}
          setCluster={setCluster}
          hap={hap}
          hap2={hap2}
          pickHaplotype={pickHaplotype}
          setReference={setReference}
          usingGbz={usingGbz}
          joinColumn={joinColumn}
          linkedBubble={linkedBubble}
          highlightColumns={highlightColumns}
          onSelectColumn={onSelectColumn}
          onImputeCell={onImputeCell}
          onPickCell={(id, index) => {
            setHap(id);
            setHap2(null);
            setDecisionCol(index);
            setInspect("hap");
            setBottom("matrix");
            const col = matrix.bubbles[index];
            if (col) setJoinColumn(col);
          }}
          filled={filled}
          viewMode={viewMode}
          setViewMode={setViewMode}
          setHoverRow={setHoverRow}
          setHoverBubble={setHoverBubble}
          matrix={matrix}
          graphLoading={graph.loading}
          graphError={graph.error}
          nodeRows={nodeRows}
          selected={selected}
          onSelectNode={onSelectNode}
          setZoom={setZoom}
          setNodeSort={setNodeSort}
          reconcileLoading={reconcile.loading}
          reconcileError={reconcile.error}
          reconcileSites={reconcileSites}
          jumpToPos={jumpToPos}
          reconcileCat={reconcileCat}
          reconcileTotals={reconcileTotals}
          failuresLoading={failuresDoc.loading}
          failuresError={failuresDoc.error}
          failureRows={failureRows}
          bubbleRows={bubbleRows}
          barItems={barItems}
          panel={panel}
          axis={axis}
          fig={fig}
          stepMismatch={stepMismatch}
          decisionRows={decisionRows}
          decisionSiteMarks={decisionSiteMarks}
          decisionFilter={decisionFilter}
          setDecisionFilter={setDecisionFilter}
          decisionKeep={decisionKeep}
          decision={
            fig === "decision" && decisionOn ? (
              <DecisionPanel
                lang={lang}
                region={region}
                summary={dSummary.data}
                panel={dPanel.data}
                loo={dLoo.data}
                samples={dSamples.data}
                genes={dGenes.data}
                compare={dCompare.data}
                hap={hap}
                siteIndex={siteIndexOf(joinColumn)}
                cellLabel={inspectDecision?.label ?? null}
                onPickSite={(index) => {
                  const id = matrix.bubbles[index];
                  if (id) onSelectColumn(id);
                  setBottom("matrix");
                  setDockOpen(true);
                }}
                onPickHap={(id) => {
                  setHap(id);
                  setInspect("hap");
                  setBottom("matrix");
                  setDockOpen(true);
                }}
                onPickRegion={(id) => {
                  changeRegion(id as RegionId);
                  setPanel("results");
                  setFig("decision");
                }}
                loading={dSummary.loading || dPanel.loading || dLoo.loading || dSamples.loading}
                error={dSummary.error || dPanel.error || dLoo.error || dSamples.error}
              />
            ) : null
          }
        />
      </section>

      {!narrow && inspectorOpen ? (
        <Splitter name="inspect" axis="x" reverse value={inspectW} onChange={setInspectW} live={{ target: "bench", dir: "columns", index: -1 }} min={280} max={520} resetValue={360} />
      ) : null}

      <Inspector
        kind={inspectKind}
        node={node}
        hap={hapInspect}
        gene={gene}
        neighbours={neighbours}
        bubble={linkedBubble}
        compareId={hap2}
        thread={thread}
        geneSymbols={overlapGenes.map((item) => item.symbol)}
        m1Score={node && m1nodes.data?.nodes ? (m1nodes.data.nodes[node.id] ?? null) : undefined}
        loading={graph.loading}
        error={graph.error}
        lang={lang}
        usingGbz={usingGbz}
        options={inspectOptions}
        a={inspectA}
        b={inspectB}
        observedA={inspectObservedA}
        observedB={inspectObservedB}
        columnIds={matrix.bubbles}
        genes={genes.data?.genes ?? []}
        selectedGene={selectedGene}
        overlapCount={geneOverlapCount}
        geneNodes={inspectGeneNodes}
        column={inspectColumn}
        decision={inspectDecision}
        onJumpNode={(id) => {
          onSelectNode(id);
          setZoom("node");
        }}
        onJumpCol={onSelectColumn}
        onJumpGene={(symbol) => jumpHit({ kind: "gene", id: symbol, label: symbol })}
        onJumpHap={(id) => {
          if (usingGbz) setThread(id);
          else setReference(id);
        }}
        onTrySearch={trySearch}
        tryGene={tryGene}
        tryHap={tryHap}
        onZoomNode={() => {
          if (selected) setZoom("node");
        }}
        onLocateMatrix={() => {
          setBottom("matrix");
          setDockOpen(true);
        }}
        onSetA={(id) => {
          if (usingGbz) {
            setThread(id);
            if (thread2 === id) setThread2(null);
          } else {
            setReference(id);
          }
        }}
        onSetB={(id) => {
          if (usingGbz) {
            if (!thread) setThread(id);
            else if (thread !== id) setThread2(id);
          } else if (!hap) {
            setHap(id);
            setInspect("hap");
          } else if (hap !== id) {
            setHap2(id);
            setInspect("hap");
          }
        }}
        onChangeA={(id) => {
          setHap(id);
          setInspect("hap");
          if (id && hap2 === id) setHap2(null);
        }}
        onChangeB={(id) => {
          setHap2(id);
          setInspect("hap");
          if (id && hap === id) setHap(null);
        }}
        onSwap={() => {
          setHap(hap2);
          setHap2(hap);
        }}
        onClear={() => {
          setHap(null);
          setHap2(null);
        }}
        onPickFork={startForkTask}
      />
      <StatusBar
        lang={lang}
        usingGbz={usingGbz}
        region={region}
        graph={graph.data}
        packed={packed.data}
        layoutRef={layoutRef}
        hapCount={displayRows.length}
        siteCount={matrix.siteCount}
        thread={thread}
        node={node}
        gene={gene}
        hap={hap}
        decisionCounts={decisionOn ? dSummary.data?.counts ?? null : null}
        pooled={region === "ecoli" ? null : pooled}
        pooledAll={pooledAll}
        maskPct={region === "ecoli" ? null : mask}
        method={method}
        m2Deployed={m2api.data?.deployed_on_figure === method}
        inspectorOpen={inspectorOpen}
        onToggleInspector={() => setInspectorOpen(!inspectorOpen)}
        t={t}
      />
      <ToastHost lang={lang} />
      {startOpen ? <StartDialog lang={lang} cards={startCards} onClose={() => setStartOpen(false)} /> : null}
      {shareUrl ? <ShareDialog lang={lang} url={shareUrl} onClose={() => setShareUrl(null)} /> : null}
      {desk && human ? (
        <Suspense fallback={null}>
          <WorkDesk lang={lang} region={region} tab={desk} onTab={setDesk} onClose={() => setDesk(null)} onLocate={locateSite} />
        </Suspense>
      ) : null}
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
      {guideOpen ? <GuideTour lang={lang} onStep={applyGuideStep} onClose={closeGuide} /> : null}
      {help ? (
        <HelpDialog
          lang={lang}
          t={t}
          onClose={() => setHelp(false)}
          onReplayGuide={() => {
            setHelp(false);
            setGuideOpen(true);
          }}
        />
      ) : null}
    </main>
  );
}
