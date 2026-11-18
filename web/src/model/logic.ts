import { ECOLI_ID, REGIONS, type Region } from "./catalog";
import { DEMO_STEPS } from "./demo";
import { dictionaries, t, type Locale, type MessageKey } from "./messages";

export type Theme = "light" | "dark";
export type Level = "overview" | "chain" | "node" | "base";
export type ColorMode = "frequency" | "bubble" | "gene" | "repeat" | "reconcile" | "blind" | "impute";
export type ViewMode = "empty" | "loading" | "error";
export type PaneId = "graph" | "matrix" | "track";
export type RightTab = "detail" | "bubbles" | "genes" | "reconcile" | "stats";
export type BottomTab = "compare" | "timeline" | "export" | "log";
export type FocusFrom = "catalog" | "graph" | "matrix" | "track" | "bubbles";

export const LEVELS: readonly Level[] = ["overview", "chain", "node", "base"];
export const COLOR_MODES: readonly ColorMode[] = ["frequency", "bubble", "gene", "repeat", "reconcile", "blind", "impute"];
export const PANES: readonly PaneId[] = ["graph", "matrix", "track"];
export const RIGHT_TABS: readonly RightTab[] = ["detail", "bubbles", "genes", "reconcile", "stats"];
export const BOTTOM_TABS: readonly BottomTab[] = ["compare", "timeline", "export", "log"];
export const STORAGE_KEY = "panloom.workspace.v1";

export interface Layout {
  version: 1;
  leftWidth: number;
  rightWidth: number;
  bottomHeight: number;
  bandHeight: number;
  bandRatio: number;
  leftOpen: boolean;
  rightOpen: boolean;
  bottomOpen: boolean;
  panes: [PaneId, PaneId, PaneId];
}

export const DEFAULT_LAYOUT: Layout = {
  version: 1,
  leftWidth: 248,
  rightWidth: 320,
  bottomHeight: 148,
  bandHeight: 188,
  bandRatio: 0.56,
  leftOpen: true,
  rightOpen: true,
  bottomOpen: true,
  panes: ["graph", "matrix", "track"],
};

export interface LogEntry {
  id: number;
  at: string;
  key: MessageKey;
  vars?: Record<string, string>;
}

export interface State {
  theme: Theme;
  locale: Locale;
  motion: boolean;
  layout: Layout;
  selectedRegionId: string | null;
  favorites: string[];
  query: string;
  colorMode: ColorMode;
  level: Level;
  rightTab: RightTab;
  bottomTab: BottomTab;
  viewMode: ViewMode;
  errorKey: MessageKey | null;
  notes: string;
  log: LogEntry[];
  nextLogId: number;
  focusFrom: FocusFrom | null;
  paletteOpen: boolean;
  aboutOpen: boolean;
  helpOpen: boolean;
  sessionMenuOpen: boolean;
  importError: MessageKey | null;
  savedPulse: boolean;
  guideDismissed: boolean;
  demoOn: boolean;
  demoIndex: number;
}

export type Action =
  | { type: "toggleTheme"; at?: string }
  | { type: "setLocale"; locale: Locale; at?: string }
  | { type: "toggleLocale"; at?: string }
  | { type: "toggleMotion" }
  | { type: "setQuery"; query: string }
  | { type: "selectRegion"; id: string; at?: string }
  | { type: "clearRegion"; at?: string }
  | { type: "toggleFavorite"; id: string; at?: string }
  | { type: "setColorMode"; mode: ColorMode; at?: string }
  | { type: "setLevel"; level: Level; at?: string }
  | { type: "setRightTab"; tab: RightTab }
  | { type: "setBottomTab"; tab: BottomTab }
  | { type: "setViewMode"; mode: ViewMode; at?: string }
  | { type: "requestExtract"; at?: string }
  | { type: "setLayout"; patch: Partial<Layout> }
  | { type: "toggleLeft" }
  | { type: "toggleRight" }
  | { type: "toggleBottom" }
  | { type: "resetLayout"; at?: string }
  | { type: "graphToMain"; at?: string }
  | { type: "swapPanes"; a: PaneId; b: PaneId; at?: string }
  | { type: "focusFrom"; source: FocusFrom; at?: string }
  | { type: "setNotes"; notes: string }
  | { type: "togglePalette" }
  | { type: "closePalette" }
  | { type: "openAbout" }
  | { type: "openHelp" }
  | { type: "closeMenus" }
  | { type: "toggleSessionMenu" }
  | { type: "markSaved"; at?: string }
  | { type: "applySearch"; search: string }
  | { type: "fit"; width: number; height: number }
  | { type: "importSession"; raw: unknown; at?: string }
  | { type: "dismissGuide" }
  | { type: "showGuide" }
  | { type: "startDemo"; at?: string }
  | { type: "stopDemo" }
  | { type: "demoTick"; at?: string };

export interface Command {
  id: string;
  labelKey: MessageKey;
  vars?: Record<string, string>;
  keywords: string;
  action: Action;
  kind?: "download" | "import" | "focus-search";
}

export interface Surface {
  regionId: string | null;
  symbol: string | null;
  windowText: string | null;
  level: Level;
  colorMode: ColorMode;
  viewMode: ViewMode;
  focusFrom: FocusFrom | null;
}

export interface ViewModel {
  region: Region | null;
  ecoli: boolean;
  windowText: string | null;
  filtered: Region[];
  favoriteRegions: Region[];
  graph: Surface;
  matrix: Surface;
  track: Surface;
  inspector: Surface;
  bubbles: Surface;
  breadcrumbSymbol: string | null;
  showsAlleles: false;
  showsNodes: false;
  showsFeatures: false;
  score: null;
  bubbleRowCount: 0;
}

const FALLBACK_TIME = "1970-01-01T00:00:00.000Z";
const FORBIDDEN_KEYS = new Set(["nodes", "edges", "alleles", "scores", "vcfRecords", "sequence"]);

export function initialState(): State {
  return {
    theme: "light",
    locale: "zh",
    motion: true,
    layout: DEFAULT_LAYOUT,
    selectedRegionId: null,
    favorites: [],
    query: "",
    colorMode: "frequency",
    level: "overview",
    rightTab: "detail",
    bottomTab: "compare",
    viewMode: "empty",
    errorKey: null,
    notes: "",
    log: [],
    nextLogId: 1,
    focusFrom: null,
    paletteOpen: false,
    aboutOpen: false,
    helpOpen: false,
    sessionMenuOpen: false,
    importError: null,
    savedPulse: false,
    guideDismissed: false,
    demoOn: false,
    demoIndex: 0,
  };
}

export function formatWindow(region: Region): string {
  return `${region.chrom}:${group(region.start)}-${group(region.end)}`;
}

export function viewModel(state: State): ViewModel {
  const region = REGIONS.find((item) => item.id === state.selectedRegionId) ?? null;
  const surface = makeSurface(state, region);
  const needle = state.query.trim().toLowerCase();
  const filtered = REGIONS.filter((item) => {
    if (!needle) return true;
    return `${item.symbol} ${item.chrom} ${item.id}`.toLowerCase().includes(needle);
  });
  const ecoli = state.selectedRegionId === ECOLI_ID;
  return {
    region,
    ecoli,
    windowText: region ? formatWindow(region) : null,
    filtered,
    favoriteRegions: REGIONS.filter((item) => state.favorites.includes(item.id)),
    graph: surface,
    matrix: surface,
    track: surface,
    inspector: surface,
    bubbles: surface,
    breadcrumbSymbol: region?.symbol ?? (ecoli ? "E. coli" : null),
    showsAlleles: false,
    showsNodes: false,
    showsFeatures: false,
    score: null,
    bubbleRowCount: 0,
  };
}

export function localizeVars(locale: Locale, vars?: Record<string, string>): Record<string, string> | undefined {
  if (!vars) return undefined;
  const next = { ...vars };
  if (next.color && isColorMode(next.color)) next.color = t(locale, `color.${next.color}`);
  if (next.level && isLevel(next.level)) next.level = t(locale, `level.${next.level}`);
  if (next.view && isViewMode(next.view)) next.view = t(locale, `view.${next.view}`);
  if (next.source && isFocus(next.source)) next.source = t(locale, `source.${next.source}`);
  if (next.a && isPane(next.a)) next.a = t(locale, `pane.${next.a}`);
  if (next.b && isPane(next.b)) next.b = t(locale, `pane.${next.b}`);
  return next;
}

export function sanitizeLayout(input: unknown): Layout {
  const source = input && typeof input === "object" ? (input as Partial<Layout>) : {};
  return {
    version: 1,
    leftWidth: clamp(num(source.leftWidth, DEFAULT_LAYOUT.leftWidth), 200, 360),
    rightWidth: clamp(num(source.rightWidth, DEFAULT_LAYOUT.rightWidth), 240, 440),
    bottomHeight: clamp(num(source.bottomHeight, DEFAULT_LAYOUT.bottomHeight), 88, 320),
    bandHeight: clamp(num(source.bandHeight, DEFAULT_LAYOUT.bandHeight), 120, 420),
    bandRatio: clamp(num(source.bandRatio, DEFAULT_LAYOUT.bandRatio), 0.28, 0.72),
    leftOpen: bool(source.leftOpen, true),
    rightOpen: bool(source.rightOpen, true),
    bottomOpen: bool(source.bottomOpen, true),
    panes: sanitizePanes(source.panes),
  };
}

export function fitLayout(layout: Layout, width: number, height: number): Layout {
  const tightW = width < 1440;
  const tightH = height < 820;
  return sanitizeLayout({
    ...layout,
    leftWidth: tightW ? 216 : 256,
    rightWidth: tightW ? 272 : 336,
    bandHeight: tightH ? 146 : 208,
    bottomHeight: tightH ? 112 : 164,
  });
}

export function reduce(state: State, action: Action): State {
  switch (action.type) {
    case "toggleTheme":
      return withLog({ ...state, theme: state.theme === "light" ? "dark" : "light", savedPulse: false }, "log.theme", undefined, action.at);
    case "setLocale":
      if (action.locale !== "zh" && action.locale !== "en") return state;
      return withLog({ ...state, locale: action.locale, savedPulse: false }, "log.locale", undefined, action.at);
    case "toggleLocale":
      return withLog(
        { ...state, locale: state.locale === "zh" ? "en" : "zh", savedPulse: false },
        "log.locale",
        undefined,
        action.at,
      );
    case "toggleMotion":
      return { ...state, motion: !state.motion, savedPulse: false };
    case "dismissGuide":
      return { ...state, guideDismissed: true };
    case "showGuide":
      return { ...state, guideDismissed: false, demoOn: false, aboutOpen: false, helpOpen: false, paletteOpen: false, sessionMenuOpen: false };
    case "startDemo":
      return applyDemoStep(
        {
          ...closeTransient(state),
          demoOn: true,
          demoIndex: 0,
          viewMode: "empty",
          guideDismissed: true,
        },
        0,
        action.at,
      );
    case "stopDemo":
      return { ...state, demoOn: false };
    case "demoTick": {
      if (!state.demoOn) return state;
      const next = state.demoIndex + 1;
      if (next >= DEMO_STEPS.length) return { ...state, demoOn: false };
      return applyDemoStep({ ...state, demoIndex: next }, next, action.at);
    }
    case "setQuery":
      return { ...state, query: action.query.slice(0, 80) };
    case "selectRegion": {
      if (action.id === ECOLI_ID) {
        return withLog(
          {
            ...closeTransient(state),
            selectedRegionId: ECOLI_ID,
            focusFrom: "catalog",
            rightTab: "detail",
            importError: null,
            savedPulse: false,
            demoOn: false,
          },
          "log.select",
          { symbol: "E. coli" },
          action.at,
        );
      }
      const region = REGIONS.find((item) => item.id === action.id);
      if (!region) return state;
      return withLog(
        {
          ...closeTransient(state),
          selectedRegionId: region.id,
          focusFrom: "catalog",
          rightTab: "detail",
          importError: null,
          savedPulse: false,
          demoOn: false,
        },
        "log.select",
        { symbol: region.symbol },
        action.at,
      );
    }
    case "clearRegion":
      return withLog(
        { ...state, selectedRegionId: null, focusFrom: null, savedPulse: false, demoOn: false },
        "log.clear",
        undefined,
        action.at,
      );
    case "toggleFavorite": {
      const region = REGIONS.find((item) => item.id === action.id);
      if (!region) return state;
      const on = state.favorites.includes(region.id);
      const favorites = on ? state.favorites.filter((id) => id !== region.id) : [...state.favorites, region.id];
      return withLog(
        { ...state, favorites, savedPulse: false },
        on ? "log.favoriteOff" : "log.favoriteOn",
        { symbol: region.symbol },
        action.at,
      );
    }
    case "setColorMode":
      if (!isColorMode(action.mode)) return state;
      return withLog({ ...state, colorMode: action.mode, savedPulse: false }, "log.color", { color: action.mode }, action.at);
    case "setLevel":
      if (!isLevel(action.level)) return state;
      return withLog({ ...state, level: action.level, savedPulse: false, demoOn: false }, "log.level", { level: action.level }, action.at);
    case "setRightTab":
      return isRightTab(action.tab) ? { ...state, rightTab: action.tab } : state;
    case "setBottomTab":
      return isBottomTab(action.tab) ? { ...state, bottomTab: action.tab } : state;
    case "setViewMode":
      return withLog(applyView(state, action.mode), "log.view", { view: action.mode }, action.at);
    case "requestExtract": {
      const region = REGIONS.find((item) => item.id === state.selectedRegionId);
      if (!region) {
        return withLog({ ...state, bottomTab: "log", savedPulse: false }, "log.extractNeed", undefined, action.at);
      }
      return withLog(
        { ...applyView(state, "error"), bottomTab: "log", savedPulse: false },
        "log.extract",
        { symbol: region.symbol },
        action.at,
      );
    }
    case "setLayout":
      return { ...state, layout: sanitizeLayout({ ...state.layout, ...action.patch }), savedPulse: false };
    case "toggleLeft":
      return { ...state, layout: { ...state.layout, leftOpen: !state.layout.leftOpen }, savedPulse: false };
    case "toggleRight":
      return { ...state, layout: { ...state.layout, rightOpen: !state.layout.rightOpen }, savedPulse: false };
    case "toggleBottom":
      return { ...state, layout: { ...state.layout, bottomOpen: !state.layout.bottomOpen }, savedPulse: false };
    case "resetLayout":
      return withLog({ ...state, layout: DEFAULT_LAYOUT, savedPulse: false }, "log.reset", undefined, action.at);
    case "graphToMain": {
      const rest = state.layout.panes.filter((pane) => pane !== "graph");
      const first = rest[0];
      const second = rest[1];
      if (!first || !second) return state;
      return withLog(
        { ...state, layout: { ...state.layout, panes: ["graph", first, second] }, savedPulse: false },
        "log.graphMain",
        undefined,
        action.at,
      );
    }
    case "swapPanes": {
      if (action.a === action.b || !isPane(action.a) || !isPane(action.b)) return state;
      const panes = [...state.layout.panes] as [PaneId, PaneId, PaneId];
      const i = panes.indexOf(action.a);
      const j = panes.indexOf(action.b);
      if (i < 0 || j < 0) return state;
      const left = panes[i];
      const right = panes[j];
      panes[i] = right;
      panes[j] = left;
      return withLog(
        { ...state, layout: { ...state.layout, panes }, savedPulse: false },
        "log.swap",
        { a: action.a, b: action.b },
        action.at,
      );
    }
    case "focusFrom":
      if (!isFocus(action.source)) return state;
      return withLog({ ...state, focusFrom: action.source, savedPulse: false }, "log.focus", { source: action.source }, action.at);
    case "setNotes":
      return { ...state, notes: action.notes.slice(0, 4000), savedPulse: false };
    case "togglePalette":
      return {
        ...closeTransient(state),
        paletteOpen: !state.paletteOpen,
      };
    case "closePalette":
      return { ...state, paletteOpen: false };
    case "openAbout":
      return { ...closeTransient(state), aboutOpen: true };
    case "openHelp":
      return { ...closeTransient(state), helpOpen: true };
    case "closeMenus": {
      if (state.paletteOpen || state.aboutOpen || state.helpOpen || state.sessionMenuOpen) {
        return closeTransient(state);
      }
      if (state.demoOn) return { ...state, demoOn: false };
      if (!state.guideDismissed) return { ...state, guideDismissed: true };
      return closeTransient(state);
    }
    case "toggleSessionMenu":
      return { ...closeTransient(state), sessionMenuOpen: !state.sessionMenuOpen };
    case "markSaved":
      return withLog({ ...state, savedPulse: true, sessionMenuOpen: false }, "log.saved", undefined, action.at);
    case "applySearch":
      return applySearch(state, action.search);
    case "fit":
      return { ...state, layout: fitLayout(state.layout, action.width, action.height) };
    case "importSession":
      return importSession(state, action.raw, action.at);
    default:
      return state;
  }
}

export function sessionDocument(state: State, exportedAt: string) {
  return {
    format: "panloom.session",
    format_version: 1,
    milestone: "M0",
    contains_graph_data: false as const,
    exported_at: exportedAt,
    theme: state.theme,
    locale: state.locale,
    motion: state.motion,
    layout: state.layout,
    selected_region_id: state.selectedRegionId,
    favorites: state.favorites,
    query: state.query,
    color_mode: state.colorMode,
    level: state.level,
    notes: state.notes,
    right_tab: state.rightTab,
    bottom_tab: state.bottomTab,
    view_mode: state.viewMode,
  };
}

export function pickPersistable(state: State) {
  return {
    v: 1,
    theme: state.theme,
    locale: state.locale,
    motion: state.motion,
    layout: state.layout,
    selectedRegionId: state.selectedRegionId,
    favorites: state.favorites,
    query: state.query,
    colorMode: state.colorMode,
    level: state.level,
    rightTab: state.rightTab,
    bottomTab: state.bottomTab,
    viewMode: state.viewMode,
    errorKey: state.errorKey,
    notes: state.notes,
    log: state.log,
    nextLogId: state.nextLogId,
    focusFrom: state.focusFrom,
    guideDismissed: state.guideDismissed,
  };
}

export function hydrateState(base: State, raw: unknown): State {
  if (!raw || typeof raw !== "object" || forbiddenKey(raw)) return base;
  const record = raw as Record<string, unknown>;
  const viewMode = isViewMode(record.viewMode) ? record.viewMode : base.viewMode;
  return {
    ...base,
    theme: record.theme === "dark" ? "dark" : record.theme === "light" ? "light" : base.theme,
    locale: record.locale === "en" ? "en" : record.locale === "zh" ? "zh" : base.locale,
    motion: bool(record.motion, base.motion),
    layout: sanitizeLayout(record.layout ?? base.layout),
    selectedRegionId: knownRegion(record.selectedRegionId),
    favorites: Array.isArray(record.favorites) ? record.favorites.map(String).filter((id) => knownRegion(id)) : [],
    query: typeof record.query === "string" ? record.query.slice(0, 80) : "",
    colorMode: isColorMode(record.colorMode) ? record.colorMode : base.colorMode,
    level: isLevel(record.level) ? record.level : base.level,
    rightTab: isRightTab(record.rightTab) ? record.rightTab : base.rightTab,
    bottomTab: isBottomTab(record.bottomTab) ? record.bottomTab : base.bottomTab,
    viewMode,
    errorKey: viewMode === "error" ? "err.extract" : null,
    notes: typeof record.notes === "string" ? record.notes.slice(0, 4000) : "",
    log: sanitizeLog(record.log),
    nextLogId: num(record.nextLogId, base.nextLogId),
    focusFrom: isFocus(record.focusFrom) ? record.focusFrom : null,
    paletteOpen: false,
    aboutOpen: false,
    helpOpen: false,
    sessionMenuOpen: false,
    importError: null,
    savedPulse: false,
    guideDismissed: bool(record.guideDismissed, base.guideDismissed),
    demoOn: false,
    demoIndex: 0,
  };
}

export function toSearch(state: State): string {
  const params = new URLSearchParams();
  if (state.theme !== "light") params.set("theme", state.theme);
  if (state.locale !== "zh") params.set("lang", state.locale);
  if (state.level !== "overview") params.set("level", state.level);
  if (state.colorMode !== "frequency") params.set("color", state.colorMode);
  if (state.viewMode !== "empty") params.set("view", state.viewMode);
  if (!state.motion) params.set("motion", "0");
  if (state.rightTab !== "detail") params.set("right", state.rightTab);
  if (state.bottomTab !== "compare") params.set("bottom", state.bottomTab);
  if (state.selectedRegionId) params.set("region", state.selectedRegionId);
  return params.toString();
}

export function buildCommands(): Command[] {
  const commands: Command[] = [
    { id: "theme", labelKey: "cmd.theme", keywords: "dark light theme 主题 亮 暗", action: { type: "toggleTheme" } },
    { id: "locale", labelKey: "cmd.locale", keywords: "english chinese 中文 英文 language", action: { type: "toggleLocale" } },
    { id: "motion", labelKey: "cmd.motion", keywords: "animation motion 动效", action: { type: "toggleMotion" } },
    { id: "loading", labelKey: "cmd.loading", keywords: "loading skeleton 加载 骨架", action: { type: "setViewMode", mode: "loading" } },
    { id: "empty", labelKey: "cmd.empty", keywords: "empty 空", action: { type: "setViewMode", mode: "empty" } },
    { id: "about", labelKey: "cmd.about", keywords: "about 关于", action: { type: "openAbout" } },
    { id: "help", labelKey: "cmd.help", keywords: "help shortcut 快捷键", action: { type: "openHelp" } },
    { id: "demo", labelKey: "cmd.demo", keywords: "demo play 演示", action: { type: "startDemo" } },
    { id: "guide", labelKey: "cmd.guide", keywords: "guide tour 引导", action: { type: "showGuide" } },
    { id: "export", labelKey: "cmd.export", keywords: "export session 导出", action: { type: "closePalette" }, kind: "download" },
    { id: "import", labelKey: "cmd.import", keywords: "import session 导入", action: { type: "closePalette" }, kind: "import" },
    { id: "search", labelKey: "cmd.search", keywords: "search focus 搜索", action: { type: "closePalette" }, kind: "focus-search" },
    { id: "clear", labelKey: "cmd.clearRegion", keywords: "clear 清除", action: { type: "clearRegion" } },
  ];
  for (const region of REGIONS) {
    commands.push({
      id: `region-${region.id}`,
      labelKey: "cmd.region",
      vars: { symbol: region.symbol, chrom: region.chrom },
      keywords: `${region.symbol} ${region.chrom} ${region.id}`,
      action: { type: "selectRegion", id: region.id },
    });
  }
  commands.push({
    id: "region-ecoli",
    labelKey: "ecoliTitle",
    keywords: "ecoli e. coli 大肠杆菌",
    action: { type: "selectRegion", id: ECOLI_ID },
  });
  const levelKeys = {
    overview: "cmd.level.overview",
    chain: "cmd.level.chain",
    node: "cmd.level.node",
    base: "cmd.level.base",
  } as const;
  for (const level of LEVELS) {
    commands.push({
      id: `level-${level}`,
      labelKey: levelKeys[level],
      keywords: level,
      action: { type: "setLevel", level },
    });
  }
  const colorKeys = {
    frequency: "cmd.color.frequency",
    bubble: "cmd.color.bubble",
    gene: "cmd.color.gene",
    repeat: "cmd.color.repeat",
    reconcile: "cmd.color.reconcile",
    blind: "cmd.color.blind",
    impute: "cmd.color.impute",
  } as const;
  for (const mode of COLOR_MODES) {
    commands.push({
      id: `color-${mode}`,
      labelKey: colorKeys[mode],
      keywords: mode,
      action: { type: "setColorMode", mode },
    });
  }
  return commands;
}

export function filterCommands(commands: readonly Command[], locale: Locale, query: string): Command[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [...commands];
  return commands.filter((command) => {
    const label = t(locale, command.labelKey, command.vars).toLowerCase();
    return label.includes(needle) || command.keywords.toLowerCase().includes(needle) || command.id.includes(needle);
  });
}

export const SHORTCUTS: readonly { keys: string; labelKey: MessageKey }[] = [
  { keys: "Ctrl+K", labelKey: "cmd.palette" },
  { keys: "1 2 3 4", labelKey: "levelLabel" },
  { keys: "D", labelKey: "cmd.demo" },
  { keys: "G", labelKey: "cmd.guide" },
  { keys: "M", labelKey: "cmd.motion" },
  { keys: "?", labelKey: "cmd.help" },
  { keys: "Esc", labelKey: "close" },
];

function applySearch(state: State, search: string): State {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  let next = { ...state, savedPulse: false };
  const theme = params.get("theme");
  if (theme === "light" || theme === "dark") next = { ...next, theme };
  const lang = params.get("lang");
  if (lang === "zh" || lang === "en") next = { ...next, locale: lang };
  const level = params.get("level");
  if (isLevel(level)) next = { ...next, level };
  const color = params.get("color");
  if (isColorMode(color)) next = { ...next, colorMode: color };
  const view = params.get("view");
  if (isViewMode(view)) next = applyView(next, view);
  const motion = params.get("motion");
  if (motion === "0") next = { ...next, motion: false };
  if (motion === "1") next = { ...next, motion: true };
  const right = params.get("right");
  if (isRightTab(right)) next = { ...next, rightTab: right };
  const bottom = params.get("bottom");
  if (isBottomTab(bottom)) next = { ...next, bottomTab: bottom };
  if (params.has("region")) {
    const region = knownRegion(params.get("region"));
    if (region) next = { ...next, selectedRegionId: region, focusFrom: "catalog" };
  }
  return next;
}

function importSession(state: State, raw: unknown, at?: string): State {
  if (!raw || typeof raw !== "object") {
    return withLog({ ...state, importError: "importBad", bottomTab: "export" }, "log.importFail", undefined, at);
  }
  const record = raw as Record<string, unknown>;
  if (record.format !== "panloom.session" || record.format_version !== 1) {
    return withLog({ ...state, importError: "importBad", bottomTab: "export" }, "log.importFail", undefined, at);
  }
  if (record.contains_graph_data !== false || forbiddenKey(record)) {
    return withLog({ ...state, importError: "importGraph", bottomTab: "export" }, "log.importFail", undefined, at);
  }
  const hydrated = hydrateState(state, {
    theme: record.theme,
    locale: record.locale,
    motion: record.motion,
    layout: record.layout,
    selectedRegionId: record.selected_region_id,
    favorites: record.favorites,
    query: record.query,
    colorMode: record.color_mode,
    level: record.level,
    notes: record.notes,
    rightTab: record.right_tab,
    bottomTab: record.bottom_tab,
    viewMode: record.view_mode,
  });
  return withLog(
    { ...hydrated, importError: null, bottomTab: "export", sessionMenuOpen: false },
    "log.import",
    undefined,
    at,
  );
}

function applyView(state: State, mode: ViewMode): State {
  if (mode === "error") return { ...state, viewMode: "error", errorKey: "err.extract" };
  return { ...state, viewMode: mode, errorKey: null };
}

function makeSurface(state: State, region: Region | null): Surface {
  return {
    regionId: region?.id ?? null,
    symbol: region?.symbol ?? null,
    windowText: region ? formatWindow(region) : null,
    level: state.level,
    colorMode: state.colorMode,
    viewMode: state.viewMode,
    focusFrom: state.focusFrom,
  };
}

function withLog(state: State, key: MessageKey, vars: Record<string, string> | undefined, at?: string): State {
  const entry: LogEntry = { id: state.nextLogId, at: at ?? FALLBACK_TIME, key, ...(vars ? { vars } : {}) };
  return { ...state, nextLogId: state.nextLogId + 1, log: [...state.log, entry].slice(-80) };
}

function closeTransient(state: State): State {
  return { ...state, paletteOpen: false, aboutOpen: false, helpOpen: false, sessionMenuOpen: false };
}

function applyDemoStep(state: State, index: number, at?: string): State {
  const step = DEMO_STEPS[index];
  if (!step) return { ...state, demoOn: false };
  return withLog(
    {
      ...state,
      selectedRegionId: step.region,
      level: step.level,
      viewMode: "empty",
      focusFrom: "catalog",
    },
    "log.demo",
    { level: step.level },
    at,
  );
}

function sanitizePanes(input: unknown): [PaneId, PaneId, PaneId] {
  if (!Array.isArray(input) || input.length !== 3) return [...DEFAULT_LAYOUT.panes];
  const panes = input.filter(isPane);
  if (new Set(panes).size !== 3) return [...DEFAULT_LAYOUT.panes];
  return [panes[0], panes[1], panes[2]];
}

function sanitizeLog(input: unknown): LogEntry[] {
  if (!Array.isArray(input)) return [];
  const entries: LogEntry[] = [];
  for (const item of input) {
    if (!item || typeof item !== "object") continue;
    const record = item as Partial<LogEntry>;
    if (typeof record.key !== "string" || typeof record.at !== "string" || typeof record.id !== "number") continue;
    if (!Object.prototype.hasOwnProperty.call(dictionaries.zh, record.key)) continue;
    const vars = record.vars && typeof record.vars === "object" ? stringVars(record.vars) : undefined;
    entries.push({ id: record.id, at: record.at, key: record.key as MessageKey, ...(vars ? { vars } : {}) });
  }
  return entries.slice(-80);
}

function stringVars(value: unknown): Record<string, string> | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const out: Record<string, string> = {};
  for (const [key, item] of Object.entries(value)) {
    if (typeof item === "string") out[key] = item.slice(0, 80);
  }
  return Object.keys(out).length ? out : undefined;
}

function forbiddenKey(value: unknown, depth = 0): boolean {
  if (!value || typeof value !== "object" || depth > 6) return depth > 6;
  if (Array.isArray(value)) return value.some((item) => forbiddenKey(item, depth + 1));
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    if (FORBIDDEN_KEYS.has(key)) return true;
    if (key === "notes" || key === "vars" || key === "log") continue;
    if (forbiddenKey(child, depth + 1)) return true;
  }
  return false;
}

function knownRegion(value: unknown): string | null {
  if (typeof value !== "string") return null;
  if (value === ECOLI_ID) return value;
  return REGIONS.some((region) => region.id === value) ? value : null;
}

function group(value: number): string {
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

function clamp(value: number, min: number, max: number): number {
  if (Number.isNaN(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function num(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function isPane(value: unknown): value is PaneId {
  return value === "graph" || value === "matrix" || value === "track";
}

function isLevel(value: unknown): value is Level {
  return value === "overview" || value === "chain" || value === "node" || value === "base";
}

function isColorMode(value: unknown): value is ColorMode {
  return value === "frequency" || value === "bubble" || value === "gene" || value === "repeat" || value === "reconcile" || value === "blind" || value === "impute";
}

function isViewMode(value: unknown): value is ViewMode {
  return value === "empty" || value === "loading" || value === "error";
}

function isRightTab(value: unknown): value is RightTab {
  return value === "detail" || value === "bubbles" || value === "genes" || value === "reconcile" || value === "stats";
}

function isBottomTab(value: unknown): value is BottomTab {
  return value === "compare" || value === "timeline" || value === "export" || value === "log";
}

function isFocus(value: unknown): value is FocusFrom {
  return value === "catalog" || value === "graph" || value === "matrix" || value === "track" || value === "bubbles";
}
