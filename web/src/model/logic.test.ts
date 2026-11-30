import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ASSEMBLIES, REGIONS, SOURCES, parseAssembliesYaml, parseRegionsYaml } from "./catalog";
import { DEMO_MS, DEMO_REGION, DEMO_STEPS } from "./demo";
import {
  COLOR_MODES,
  DEFAULT_LAYOUT,
  SHORTCUTS,
  buildCommands,
  filterCommands,
  fitLayout,
  formatWindow,
  hydrateState,
  initialState,
  pickPersistable,
  reduce,
  sanitizeLayout,
  sessionDocument,
  toSearch,
  viewModel,
} from "./logic";
import { dictionaries } from "./messages";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");

describe("catalog matches the frozen config", () => {
  it("keeps the five public windows", () => {
    const parsed = parseRegionsYaml(readFileSync(join(root, "config/regions.yaml"), "utf8"));
    expect(parsed).toEqual(REGIONS);
    expect(REGIONS.map((region) => region.id)).toEqual(["c4", "mhc-ii", "amy1", "lpa", "kir"]);
    for (const region of REGIONS) expect(region.end).toBeGreaterThan(region.start);
  });

  it("keeps the five E. coli accessions", () => {
    const parsed = parseAssembliesYaml(readFileSync(join(root, "config/ecoli.yaml"), "utf8"));
    expect(parsed).toEqual(ASSEMBLIES);
    expect(parsed.length).toBeGreaterThanOrEqual(5);
    expect(ASSEMBLIES.every((item) => item.status === "downloaded")).toBe(true);
  });

  it("matches the C4 cut on disk", () => {
    const manifest = JSON.parse(readFileSync(join(root, "results/c4/manifest.json"), "utf8")) as {
      node_count: number;
      edge_count: number;
      backbone_count: number;
      path_count: number;
    };
    const view = JSON.parse(readFileSync(join(root, "web/public/regions/c4.json"), "utf8")) as {
      node_count: number;
      edge_count: number;
      backbone_count: number;
      path_count: number;
      nodes: { id: string; backbone: boolean; so: number | null; length: number }[];
      edges: { from: string; to: string }[];
    };
    const full = JSON.parse(readFileSync(join(root, "results/c4/graph.json"), "utf8")) as {
      paths: unknown[];
      nodes: { backbone: boolean; so: number; length: number; sequence: string }[];
    };
    expect(manifest.path_count).toBe(0);
    expect(view.path_count).toBe(0);
    expect(full.paths).toEqual([]);
    expect(view.node_count).toBe(manifest.node_count);
    expect(view.edge_count).toBe(manifest.edge_count);
    expect(view.nodes).toHaveLength(manifest.node_count);
    expect(view.backbone_count).toBe(manifest.backbone_count);
    const ids = new Set(view.nodes.map((node) => node.id));
    for (const edge of view.edges) {
      expect(ids.has(edge.from)).toBe(true);
      expect(ids.has(edge.to)).toBe(true);
    }
    const backbone = full.nodes.filter((node) => node.backbone).sort((a, b) => a.so - b.so);
    expect(backbone).toHaveLength(manifest.backbone_count);
    for (let index = 1; index < backbone.length; index += 1) {
      expect(backbone[index - 1].so + backbone[index - 1].length).toBe(backbone[index].so);
    }
    for (const node of full.nodes) expect(node.sequence.length).toBe(node.length);
    expect(JSON.stringify(view).includes("sequence")).toBe(false);
  });

  it("keeps a matching cut for every extracted window", () => {
    for (const region of REGIONS.filter((item) => item.status === "extracted")) {
      const manifest = JSON.parse(readFileSync(join(root, "results", region.id, "manifest.json"), "utf8")) as {
        node_count: number;
        edge_count: number;
        path_count: number;
        start: number;
        end: number;
      };
      const view = JSON.parse(readFileSync(join(root, "web/public/regions", `${region.id}.json`), "utf8")) as {
        node_count: number;
        nodes: unknown[];
        path_count: number;
      };
      expect(manifest.start).toBe(region.start);
      expect(manifest.end).toBe(region.end);
      expect(manifest.path_count).toBe(0);
      expect(view.path_count).toBe(0);
      expect(view.node_count).toBe(manifest.node_count);
      expect(view.nodes).toHaveLength(manifest.node_count);
      expect(JSON.stringify(view).includes("sequence")).toBe(false);
    }
  });

  it("prints the published C4 window and no derived length", () => {
    expect(formatWindow(REGIONS[0])).toBe("chr6:31,980,000-32,050,000");
    expect(formatWindow(REGIONS[2])).toBe("chr1:103,690,000-103,780,000");
  });
});

describe("linked empty workspace", () => {
  it("starts with the graph in the main cell and no alleles", () => {
    const vm = viewModel(initialState());
    expect(initialState().layout.panes[0]).toBe("graph");
    expect(vm.showsNodes).toBe(false);
    expect(vm.showsAlleles).toBe(false);
    expect(vm.ecoli).toBe(false);
    expect(vm.showsFeatures).toBe(false);
    expect(vm.score).toBeNull();
    expect(vm.bubbleRowCount).toBe(0);
    expect(vm.graph.symbol).toBeNull();
  });

  it("echoes one selected window across every surface", () => {
    const state = reduce(initialState(), { type: "selectRegion", id: "c4", at: "2026-11-18T00:00:00.000Z" });
    const vm = viewModel(state);
    expect(vm.windowText).toBe("chr6:31,980,000-32,050,000");
    expect(vm.graph).toEqual(vm.matrix);
    expect(vm.graph).toEqual(vm.track);
    expect(vm.graph).toEqual(vm.inspector);
    expect(vm.graph).toEqual(vm.bubbles);
    expect(vm.breadcrumbSymbol).toBe("C4");
    expect(state.rightTab).toBe("detail");
    expect(state.focusFrom).toBe("catalog");
    expect(vm.showsAlleles).toBe(false);
    expect(vm.score).toBeNull();
  });

  it("keeps color, level, and focus on the same surfaces", () => {
    let state = reduce(initialState(), { type: "selectRegion", id: "amy1" });
    state = reduce(state, { type: "setColorMode", mode: "blind" });
    state = reduce(state, { type: "setLevel", level: "chain" });
    state = reduce(state, { type: "focusFrom", source: "track" });
    const vm = viewModel(state);
    expect(vm.graph.colorMode).toBe("blind");
    expect(vm.inspector.colorMode).toBe("blind");
    expect(vm.matrix.level).toBe("chain");
    expect(vm.track.focusFrom).toBe("track");
    expect(vm.score).toBeNull();
  });

  it("filters the catalog and pins without inventing rows", () => {
    const byChrom = viewModel(reduce(initialState(), { type: "setQuery", query: "chr19" }));
    expect(byChrom.filtered.map((region) => region.id)).toEqual(["kir"]);
    let state = reduce(initialState(), { type: "toggleFavorite", id: "lpa" });
    expect(viewModel(state).favoriteRegions.map((region) => region.id)).toEqual(["lpa"]);
    state = reduce(state, { type: "toggleFavorite", id: "lpa" });
    expect(state.favorites).toEqual([]);
  });
});

describe("layout", () => {
  it("swaps panes, restores the graph to the main cell, and clamps sizes", () => {
    const swapped = reduce(initialState(), { type: "swapPanes", a: "graph", b: "matrix" });
    expect(swapped.layout.panes).toEqual(["matrix", "graph", "track"]);
    const restored = reduce(swapped, { type: "graphToMain" });
    expect(restored.layout.panes[0]).toBe("graph");
    expect(sanitizeLayout({ ...DEFAULT_LAYOUT, leftWidth: 10, panes: ["graph", "graph", "track"] })).toMatchObject({
      leftWidth: 200,
      panes: ["graph", "matrix", "track"],
    });
    expect(sanitizeLayout({ ...DEFAULT_LAYOUT, rightWidth: 900 }).rightWidth).toBe(440);
  });

  it("fits a short window without dropping the graph out of the layout", () => {
    const fitted = fitLayout(DEFAULT_LAYOUT, 1366, 768);
    expect(fitted.panes).toEqual(DEFAULT_LAYOUT.panes);
    expect(fitted.bandHeight).toBeLessThan(DEFAULT_LAYOUT.bandHeight);
    expect(fitted.leftOpen).toBe(true);
  });
});

describe("extraction and sessions", () => {
  it("refuses extraction and does not invent a graph", () => {
    const missing = reduce(initialState(), { type: "requestExtract" });
    expect(missing.viewMode).toBe("empty");
    expect(missing.log.at(-1)?.key).toBe("log.extractNeed");
    let state = reduce(initialState(), { type: "selectRegion", id: "kir" });
    state = reduce(state, { type: "requestExtract" });
    const vm = viewModel(state);
    expect(state.viewMode).toBe("error");
    expect(state.errorKey).toBe("err.extract");
    expect(state.selectedRegionId).toBe("kir");
    expect(vm.showsNodes).toBe(false);
    expect(vm.bubbleRowCount).toBe(0);
  });

  it("round-trips a UI session and rejects graph payloads", () => {
    let state = reduce(initialState(), { type: "selectRegion", id: "c4" });
    state = reduce(state, { type: "setNotes", notes: "look at the window only" });
    const doc = sessionDocument(state, "2026-11-18T00:00:00.000Z");
    expect(doc.contains_graph_data).toBe(false);
    expect(doc).not.toHaveProperty("nodes");
    expect(doc).not.toHaveProperty("scores");
    const imported = reduce(initialState(), { type: "importSession", raw: doc });
    expect(imported.selectedRegionId).toBe("c4");
    expect(imported.notes).toBe("look at the window only");
    expect(imported.importError).toBeNull();

    const withNodes = reduce(initialState(), { type: "importSession", raw: { ...doc, nodes: [] } });
    expect(withNodes.importError).toBe("importGraph");
    expect(withNodes.selectedRegionId).toBeNull();

    const claimed = reduce(initialState(), {
      type: "importSession",
      raw: { ...doc, contains_graph_data: true },
    });
    expect(claimed.importError).toBe("importGraph");
    expect(hydrateState(initialState(), { theme: "dark", nodes: [1] }).theme).toBe("light");
  });

  it("restores selection from the URL without clearing unrelated fields", () => {
    let state = reduce(initialState(), { type: "selectRegion", id: "lpa" });
    state = reduce(state, { type: "toggleTheme" });
    state = reduce(state, { type: "toggleLocale" });
    state = reduce(state, { type: "setLevel", level: "node" });
    const restored = reduce(initialState(), { type: "applySearch", search: toSearch(state) });
    expect(restored.selectedRegionId).toBe("lpa");
    expect(restored.theme).toBe("dark");
    expect(restored.locale).toBe("en");
    expect(restored.level).toBe("node");

    const partial = reduce(state, { type: "applySearch", search: "?theme=light" });
    expect(partial.selectedRegionId).toBe("lpa");
    expect(partial.theme).toBe("light");

    const ecoli = reduce(initialState(), { type: "selectRegion", id: "ecoli" });
    expect(viewModel(ecoli).ecoli).toBe(true);
    expect(viewModel(ecoli).region).toBeNull();
    expect(reduce(initialState(), { type: "applySearch", search: "?region=ecoli" }).selectedRegionId).toBe("ecoli");
  });
});

describe("commands and copy", () => {
  it("finds a segment command in both languages", () => {
    const commands = buildCommands();
    expect(filterCommands(commands, "zh", "c4").some((command) => command.id === "region-c4")).toBe(true);
    expect(filterCommands(commands, "en", "amy1").some((command) => command.id === "region-amy1")).toBe(true);
    expect(filterCommands(commands, "zh", "大肠杆菌").some((command) => command.id === "region-ecoli")).toBe(true);
    expect(filterCommands(commands, "zh", "没有这个命令")).toEqual([]);
  });

  it("uses the same message keys and does not quote unpublished measurements", () => {
    expect(Object.keys(dictionaries.en).sort()).toEqual(Object.keys(dictionaries.zh).sort());
    const banned = ["464", "841185082", "2291014302", "58953903", "2212134", "gnomAD", "BRAF", "AlphaMissense", "ChEMBL", "Mol*"];
    const copy = Object.values(dictionaries.zh).join("\n") + Object.values(dictionaries.en).join("\n");
    for (const word of banned) expect(copy.includes(word)).toBe(false);
    const readme = readFileSync(join(root, "README.md"), "utf8");
    for (const word of banned) expect(readme.includes(word)).toBe(false);
    expect(readme.includes("M0")).toBe(true);
  });

  it("lists only checked source URLs in NOTICE", () => {
    const notice = readFileSync(join(root, "NOTICE.md"), "utf8");
    for (const source of SOURCES) expect(notice.includes(source.url)).toBe(true);
  });

  it("keeps text colors above the AA contrast floor", () => {
    const css = readFileSync(join(root, "web/src/styles/tokens.css"), "utf8");
    const pairs: [string, string][] = [
      ["#1a1713", "#f6f3eb"],
      ["#5c564c", "#f6f3eb"],
      ["#5c564c", "#e7e1d4"],
      ["#9a4e12", "#f6f3eb"],
      ["#ffffff", "#9a4e12"],
      ["#ffffff", "#1e3a5f"],
      ["#f4f0e6", "#1a1916"],
      ["#b7b0a4", "#1a1916"],
      ["#e39a56", "#1a1916"],
      ["#1a1713", "#e39a56"],
      ["#e8e4da", "#14181e"],
      ["#b7c0c8", "#14181e"],
      ["#9ebbd4", "#1a1916"],
      ["#1a1713", "#9ebbd4"],
    ];
    for (const [ink, paper] of pairs) {
      expect(css).toContain(ink);
      expect(css).toContain(paper);
      expect(contrast(ink, paper)).toBeGreaterThanOrEqual(4.5);
    }
    expect(COLOR_MODES).toContain("blind");
    expect(COLOR_MODES).toContain("impute");
    const appCss = readFileSync(join(root, "web/src/styles/app.css"), "utf8");
    expect(css).toContain("--motion: 180ms");
    expect(css).toContain("prefers-reduced-motion");
    expect(appCss).toContain("@media print");
  });

  it("plays the C4 demo through four levels then stops", () => {
    const at = "2026-11-19T00:00:00.000Z";
    expect(DEMO_MS).toBeGreaterThan(300);
    expect(DEMO_MS).toBeLessThanOrEqual(2000);
    expect(DEMO_STEPS.map((step) => `${step.region}:${step.level}`)).toEqual([
      "c4:overview",
      "c4:chain",
      "c4:node",
      "c4:base",
    ]);
    expect(SHORTCUTS.some((item) => item.keys === "D")).toBe(true);
    expect(SHORTCUTS.some((item) => item.keys === "G")).toBe(true);
    expect(SHORTCUTS.some((item) => item.keys === "M")).toBe(true);
    expect(filterCommands(buildCommands(), "zh", "演示").some((command) => command.id === "demo")).toBe(true);

    let state = reduce(initialState(), { type: "startDemo", at });
    expect(state.demoOn).toBe(true);
    expect(state.selectedRegionId).toBe(DEMO_REGION);
    expect(state.level).toBe("overview");
    expect(state.guideDismissed).toBe(true);
    expect(state.viewMode).toBe("empty");
    state = reduce(state, { type: "demoTick", at });
    expect(state.level).toBe("chain");
    state = reduce(state, { type: "demoTick", at });
    expect(state.level).toBe("node");
    state = reduce(state, { type: "demoTick", at });
    expect(state.level).toBe("base");
    expect(state.demoOn).toBe(true);
    state = reduce(state, { type: "demoTick", at });
    expect(state.demoOn).toBe(false);
    expect(state.level).toBe("base");

    const playing = reduce(initialState(), { type: "startDemo", at });
    expect(reduce(playing, { type: "setLevel", level: "node", at }).demoOn).toBe(false);
    expect(reduce(playing, { type: "stopDemo" }).demoOn).toBe(false);
  });

  it("remembers a dismissed guide and never hydrates a running demo", () => {
    const dismissed = reduce(initialState(), { type: "dismissGuide" });
    const saved = pickPersistable(dismissed);
    expect(saved.guideDismissed).toBe(true);
    expect(hydrateState(initialState(), saved).guideDismissed).toBe(true);
    expect(hydrateState(initialState(), { ...saved, demoOn: true, demoIndex: 3 }).demoOn).toBe(false);
    expect(hydrateState(initialState(), { ...saved, demoOn: true }).demoIndex).toBe(0);
  });

  it("records that classmate trials have not been run", () => {
    const usability = readFileSync(join(root, "docs/usability.md"), "utf8");
    expect(usability.includes("未做")).toBe(true);
    expect(usability.includes("M5")).toBe(true);
    expect(/\d+\s*(秒|分钟|min|s)\b/.test(usability)).toBe(false);
  });
});

function contrast(a: string, b: string): number {
  const lighter = Math.max(luminance(a), luminance(b));
  const darker = Math.min(luminance(a), luminance(b));
  return (lighter + 0.05) / (darker + 0.05);
}

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((index) => {
    const value = Number.parseInt(hex.slice(index, index + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}
