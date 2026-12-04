import type { Lang } from "../content/copy";

export type Theme = "light" | "dark";
export type RegionId = "c4" | "mhc-ii" | "amy1" | "lpa" | "kir" | "ecoli";
export type MethodKey = "majority" | "nn" | "attention_v2";
export type MaskPct = "5" | "20" | "50";
export type TrialStep = "graph" | "impute" | "audit";

export const REGIONS: { id: RegionId; zh: string; en: string }[] = [
  { id: "c4", zh: "C4", en: "C4" },
  { id: "mhc-ii", zh: "MHC class II", en: "MHC class II" },
  { id: "amy1", zh: "AMY1", en: "AMY1" },
  { id: "lpa", zh: "LPA", en: "LPA" },
  { id: "kir", zh: "KIR", en: "KIR" },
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
}

const PREF_KEY = "panloom.prefs.v2";
const REGION_IDS = new Set(REGIONS.map((item) => item.id));
const METHOD_KEYS = new Set(METHODS.map((item) => item.key));
const MASKS_SET = new Set(MASKS.map((item) => item.pct));

function isRegion(value: string | null): value is RegionId {
  return Boolean(value && REGION_IDS.has(value as RegionId));
}

function isMethod(value: string | null): value is MethodKey {
  return Boolean(value && METHOD_KEYS.has(value as MethodKey));
}

function isMask(value: string | null): value is MaskPct {
  return Boolean(value && MASKS_SET.has(value as MaskPct));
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
    return { region: "c4", method: "attention_v2", mask: "20", ...stored };
  }
  const query = new URLSearchParams(window.location.search);
  const theme = query.get("theme");
  const lang = query.get("lang");
  return {
    region: isRegion(query.get("region")) ? (query.get("region") as RegionId) : "c4",
    method: isMethod(query.get("method")) ? (query.get("method") as MethodKey) : "attention_v2",
    mask: isMask(query.get("mask")) ? (query.get("mask") as MaskPct) : "20",
    theme: theme === "dark" || theme === "light" ? theme : stored.theme,
    lang: lang === "en" || lang === "zh" ? lang : stored.lang,
  };
}

export function writeQuery(state: QueryState): void {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  url.searchParams.set("region", state.region);
  url.searchParams.set("method", state.method);
  url.searchParams.set("mask", state.mask);
  url.searchParams.set("lang", state.lang);
  url.searchParams.set("theme", state.theme);
  window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  try {
    window.localStorage.setItem(PREF_KEY, JSON.stringify({ lang: state.lang, theme: state.theme }));
  } catch {
    /* private mode */
  }
}

export function graphAsset(region: RegionId): string {
  return region === "ecoli" ? "regions/ecoli.graph.json" : `regions/${region}.json`;
}

export function maskKeyOf(pct: MaskPct): string {
  return MASKS.find((item) => item.pct === pct)?.key ?? "random:0.20";
}
