import type { Lang } from "../content/copy";

export type Theme = "light" | "dark";
export type RegionId = "c4" | "mhc-ii" | "amy1" | "lpa" | "kir" | "cfh" | "ecoli";
export type MethodKey = "majority" | "nn" | "attention_v2";
export type MaskPct = "5" | "20" | "50";
export type TrialStep = "graph" | "impute" | "audit";
export type PanelId = "look" | "impute" | "audit" | "results";
export type ZoomLevel = "overview" | "chain" | "bubble" | "node";

export function isZoomLevel(value: string | null): value is ZoomLevel {
  return value === "overview" || value === "chain" || value === "bubble" || value === "node";
}
export type LayoutMode = "blocks" | "tubes";
export type InspectKind = "node" | "hap" | "gene";
export type ColorMode = "backbone" | "length" | "occupancy" | "gene" | "reconcile" | "blind" | "confidence";
export type GraphKind = "sv" | "gbz";
export type LayoutRef = "GRCh38" | "CHM13";

export const REGIONS: { id: RegionId; zh: string; en: string }[] = [
  { id: "c4", zh: "C4", en: "C4" },
  { id: "mhc-ii", zh: "MHC class II", en: "MHC class II" },
  { id: "amy1", zh: "AMY1", en: "AMY1" },
  { id: "lpa", zh: "LPA", en: "LPA" },
  { id: "kir", zh: "KIR", en: "KIR" },
  { id: "cfh", zh: "CFH/CFHR", en: "CFH/CFHR" },
  { id: "ecoli", zh: "E. coli", en: "E. coli" },
];

export const METHODS: { key: MethodKey; zh: string; en: string }[] = [
  { key: "majority", zh: "众数", en: "Majority" },
  { key: "nn", zh: "最近邻", en: "Nearest neighbour" },
  { key: "attention_v2", zh: "注意力 v2", en: "Attention v2" },
];

export const MASKS: { pct: MaskPct; key: string }[] = [
  { pct: "5", key: "random:0.05" },
  { pct: "20", key: "random:0.20" },
  { pct: "50", key: "random:0.50" },
];

export interface QueryState {
  region: RegionId;
  method: MethodKey;
  mask: MaskPct;
  lang: Lang;
  theme: Theme;
  panel: PanelId;
}

export interface ViewQuery {
  color?: ColorMode;
  hap?: string;
  hap2?: string;
  node?: string;
  bubble?: string;
  layout?: LayoutMode;
  q?: string;
  inspect?: InspectKind;
  graph?: GraphKind;
  thread?: string;
  ref?: LayoutRef;
}

const PREF_KEY = "panloom.prefs.v2";
const REGION_IDS = new Set(REGIONS.map((item) => item.id));
const METHOD_KEYS = new Set(METHODS.map((item) => item.key));
const MASKS_SET = new Set(MASKS.map((item) => item.pct));
const PANELS = new Set<PanelId>(["look", "impute", "audit", "results"]);
const COLORS = new Set<ColorMode>(["backbone", "length", "occupancy", "gene", "reconcile", "blind", "confidence"]);
const LAYOUTS = new Set<LayoutMode>(["blocks", "tubes"]);
const INSPECTS = new Set<InspectKind>(["node", "hap", "gene"]);
const WALKS_IDS = new Set<RegionId>(["c4", "mhc-ii", "amy1", "lpa", "kir", "cfh"]);

function isRegion(value: string | null): value is RegionId {
  return Boolean(value && REGION_IDS.has(value as RegionId));
}

function isMethod(value: string | null): value is MethodKey {
  return Boolean(value && METHOD_KEYS.has(value as MethodKey));
}

function isMask(value: string | null): value is MaskPct {
  return Boolean(value && MASKS_SET.has(value as MaskPct));
}

export function isPanel(value: string | null): value is PanelId {
  return Boolean(value && PANELS.has(value as PanelId));
}

export function isColorMode(value: string | null): value is ColorMode {
  return Boolean(value && COLORS.has(value as ColorMode));
}

export function isLayout(value: string | null): value is LayoutMode {
  return Boolean(value && LAYOUTS.has(value as LayoutMode));
}

export function isInspect(value: string | null): value is InspectKind {
  return Boolean(value && INSPECTS.has(value as InspectKind));
}

export function isGraphKind(value: string | null): value is GraphKind {
  return value === "sv" || value === "gbz";
}

export function isLayoutRef(value: string | null): value is LayoutRef {
  return value === "GRCh38" || value === "CHM13";
}

export function hasWalks(region: RegionId): boolean {
  return WALKS_IDS.has(region);
}

export function defaultGraphKind(region: RegionId): GraphKind {
  return hasWalks(region) ? "gbz" : "sv";
}

export function readViewQuery(query = typeof window === "undefined" ? new URLSearchParams() : new URLSearchParams(window.location.search)): ViewQuery {
  const hap = query.get("hap");
  const hap2 = query.get("hap2");
  const node = query.get("node");
  const bubble = query.get("bubble");
  const q = query.get("q");
  const thread = query.get("thread");
  const ref = query.get("ref");
  return {
    color: isColorMode(query.get("color")) ? (query.get("color") as ColorMode) : undefined,
    hap: hap || undefined,
    hap2: hap2 || undefined,
    node: node || undefined,
    bubble: bubble || undefined,
    layout: isLayout(query.get("layout")) ? (query.get("layout") as LayoutMode) : undefined,
    q: q || undefined,
    inspect: isInspect(query.get("inspect")) ? (query.get("inspect") as InspectKind) : undefined,
    graph: isGraphKind(query.get("graph")) ? (query.get("graph") as GraphKind) : undefined,
    thread: thread || undefined,
    ref: isLayoutRef(ref) ? ref : undefined,
  };
}

export function readStoredPrefs(): Pick<QueryState, "lang" | "theme"> {
  const fallback: Pick<QueryState, "lang" | "theme"> = { lang: "zh", theme: "light" };
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(PREF_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<QueryState>;
    return {
      lang: parsed.lang === "en" ? "en" : "zh",
      theme: parsed.theme === "dark" ? "dark" : "light",
    };
  } catch {
    return fallback;
  }
}

export function readQuery(): QueryState {
  const stored = readStoredPrefs();
  if (typeof window === "undefined") {
    return { region: "c4", method: "attention_v2", mask: "20", panel: "look", ...stored };
  }
  const query = new URLSearchParams(window.location.search);
  const theme = query.get("theme");
  const lang = query.get("lang");
  return {
    region: isRegion(query.get("region")) ? (query.get("region") as RegionId) : "c4",
    method: isMethod(query.get("method")) ? (query.get("method") as MethodKey) : "attention_v2",
    mask: isMask(query.get("mask")) ? (query.get("mask") as MaskPct) : "20",
    panel: isPanel(query.get("panel")) ? (query.get("panel") as PanelId) : "look",
    theme: theme === "dark" || theme === "light" ? theme : stored.theme,
    lang: lang === "en" || lang === "zh" ? lang : stored.lang,
  };
}

export function persistPrefs(state: Pick<QueryState, "lang" | "theme">): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PREF_KEY, JSON.stringify({ lang: state.lang, theme: state.theme }));
  } catch {
    /* private mode */
  }
}

const TRIAL_KEY = "panloom.trial.v1";

export interface TrialPersist {
  skipped: boolean;
  done: Record<TrialStep, boolean>;
}

export function readTrial(): TrialPersist {
  const fallback: TrialPersist = { skipped: false, done: { graph: false, impute: false, audit: false } };
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(TRIAL_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<TrialPersist>;
    return {
      skipped: Boolean(parsed.skipped),
      done: {
        graph: Boolean(parsed.done?.graph),
        impute: Boolean(parsed.done?.impute),
        audit: Boolean(parsed.done?.audit),
      },
    };
  } catch {
    return fallback;
  }
}

export function writeTrial(state: TrialPersist): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(TRIAL_KEY, JSON.stringify(state));
  } catch {
    /* private mode */
  }
}

export function graphAsset(region: RegionId, graph: GraphKind = defaultGraphKind(region)): string {
  if (region === "ecoli") return "regions/ecoli.graph.json";
  if (graph === "gbz" && hasWalks(region)) return `regions/${region}.walks.json`;
  return `regions/${region}.json`;
}

export function maskKeyOf(pct: MaskPct): string {
  return MASKS.find((item) => item.pct === pct)?.key ?? "random:0.20";
}
