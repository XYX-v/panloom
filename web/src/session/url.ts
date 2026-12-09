import { defaultGraphKind, hasWalks, isPanel, readQuery, readStoredPrefs, readTrial, readViewQuery } from "../app/prefs";
import type {
  ColorMode,
  GraphKind,
  InspectKind,
  LayoutMode,
  LayoutRef,
  MaskPct,
  MethodKey,
  PanelId,
  RegionId,
  Theme,
  TrialStep,
} from "../app/prefs";
import { PANEL_BY_PATH, routePath } from "../app/paths";
import type { Lang } from "../content/copy";

export interface SessionFields {
  lang: Lang;
  theme: Theme;
  region: RegionId;
  method: MethodKey;
  mask: MaskPct;
  panel: PanelId;
  color: ColorMode;
  hap: string | null;
  hap2: string | null;
  node: string | null;
  bubble: string | null;
  layout: LayoutMode;
  q: string;
  inspect: InspectKind;
  graph: GraphKind;
  thread: string | null;
  ref: LayoutRef;
  skipped: boolean;
  done: Record<TrialStep, boolean>;
}

export const CORE_QUERY_KEYS = ["region", "method", "mask", "lang", "theme", "panel"] as const;

export function sessionDefaults(): SessionFields {
  return {
    lang: "zh",
    theme: "light",
    region: "c4",
    method: "attention_v2",
    mask: "20",
    panel: "look",
    color: "occupancy",
    hap: null,
    hap2: null,
    node: null,
    bubble: null,
    layout: "blocks",
    q: "",
    inspect: "node",
    graph: "gbz",
    thread: null,
    ref: "GRCh38",
    skipped: false,
    done: { graph: false, impute: false, audit: false },
  };
}

export function usingGbzOf(region: RegionId, graph: GraphKind): boolean {
  return region !== "ecoli" && graph === "gbz" && hasWalks(region);
}

function panelFromLocation(): PanelId {
  if (typeof window === "undefined") return "look";
  const path = routePath(window.location.pathname);
  if (PANEL_BY_PATH[path]) return PANEL_BY_PATH[path];
  const fromQuery = new URLSearchParams(window.location.search).get("panel");
  return isPanel(fromQuery) ? fromQuery : "look";
}

export function loadSessionFromWindow(): SessionFields {
  const base = sessionDefaults();
  if (typeof window === "undefined") return { ...base, ...readStoredPrefs() };
  const query = readQuery();
  const view = readViewQuery();
  const trial = readTrial();
  return {
    ...base,
    ...query,
    panel: panelFromLocation(),
    color: view.color ?? "occupancy",
    hap: view.hap ?? null,
    hap2: view.hap2 ?? null,
    node: view.node ?? null,
    bubble: view.bubble ?? null,
    layout: view.layout ?? "blocks",
    q: view.q ?? "",
    inspect: view.inspect ?? "node",
    graph: view.graph ?? defaultGraphKind(query.region),
    thread: view.thread ?? null,
    ref: view.ref === "CHM13" ? "CHM13" : "GRCh38",
    skipped: trial.skipped,
    done: trial.done,
  };
}

export function applySessionToSearch(state: SessionFields, current: URLSearchParams): { next: URLSearchParams; changed: boolean } {
  const next = new URLSearchParams(current);
  const usingGbz = usingGbzOf(state.region, state.graph);
  const core: Record<(typeof CORE_QUERY_KEYS)[number], string> = {
    region: state.region,
    method: state.method,
    mask: state.mask,
    lang: state.lang,
    theme: state.theme,
    panel: state.panel,
  };
  const view: Record<string, string> = {
    color: state.color === "occupancy" && usingGbz ? "" : state.color === "backbone" ? "" : state.color,
    hap: state.hap ?? "",
    hap2: state.hap2 ?? "",
    node: state.node ?? "",
    bubble: state.bubble ?? "",
    layout: state.layout === "blocks" ? "" : state.layout,
    q: state.q,
    inspect: state.inspect,
    graph: usingGbz ? "" : state.region === "ecoli" ? "" : state.graph,
    thread: state.thread ?? "",
    ref: usingGbz && state.ref === "CHM13" ? "CHM13" : "",
  };
  let changed = false;
  for (const key of CORE_QUERY_KEYS) {
    if (next.get(key) !== core[key]) {
      next.set(key, core[key]);
      changed = true;
    }
  }
  for (const [key, value] of Object.entries(view)) {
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
  return { next, changed };
}
