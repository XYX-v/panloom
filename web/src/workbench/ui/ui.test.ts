import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { toast, useToasts } from "./toast";
import { useLayerStore } from "./layerStore";
import { clampPanelSize, PANEL_SIZE_KEY, readPanelSize } from "./usePanelSize";

describe("clampPanelSize", () => {
  it("clamps below min and above max", () => {
    expect(clampPanelSize(10, 40, 400)).toBe(40);
    expect(clampPanelSize(500, 40, 400)).toBe(400);
    expect(clampPanelSize(120, 40, 400)).toBe(120);
  });

  it("treats non-finite values as min", () => {
    expect(clampPanelSize(Number.NaN, 80, 360)).toBe(80);
    expect(clampPanelSize(Number.POSITIVE_INFINITY, 80, 360)).toBe(360);
    expect(clampPanelSize(Number.NEGATIVE_INFINITY, 80, 360)).toBe(80);
  });

  it("swaps inverted min/max", () => {
    expect(clampPanelSize(10, 400, 40)).toBe(40);
  });
});

describe("readPanelSize", () => {
  const memory = new Map<string, string>();

  beforeEach(() => {
    memory.clear();
    const storage: Storage = {
      getItem: (key) => memory.get(key) ?? null,
      setItem: (key, value) => {
        memory.set(key, String(value));
      },
      removeItem: (key) => {
        memory.delete(key);
      },
      clear: () => memory.clear(),
      key: (index) => [...memory.keys()][index] ?? null,
      get length() {
        return memory.size;
      },
    };
    Object.defineProperty(globalThis, "localStorage", { configurable: true, value: storage });
  });

  it("clamps a stored size to the requested range", () => {
    localStorage.setItem(PANEL_SIZE_KEY, JSON.stringify({ side: 9999 }));
    expect(readPanelSize("side", 280, 200, 480)).toBe(480);
    expect(readPanelSize("missing", 280, 200, 480)).toBe(280);
  });
});

describe("toast store", () => {
  afterEach(() => {
    useToasts.setState({ items: [], last: null });
  });

  it("toast() pushes outside React with default kind info", () => {
    toast("copied", "ok");
    toast("hello");
    const items = useToasts.getState().items;
    expect(items).toHaveLength(2);
    expect(items[0]?.msg).toBe("copied");
    expect(items[0]?.kind).toBe("ok");
    expect(items[1]?.kind).toBe("info");
    expect(useToasts.getState().last).toBe("hello");
  });

  it("keeps at most 3 toasts", () => {
    toast("1");
    toast("2");
    toast("3");
    toast("4");
    expect(useToasts.getState().items.map((item) => item.msg)).toEqual(["2", "3", "4"]);
  });

  it("dismisses by id", () => {
    toast("a");
    const id = useToasts.getState().items[0]?.id;
    expect(id).toBeTypeOf("number");
    useToasts.getState().dismiss(id as number);
    expect(useToasts.getState().items).toHaveLength(0);
  });
});

describe("layerStore", () => {
  afterEach(() => {
    useLayerStore.setState({
      ghosts: true,
      isolate: false,
      showGenes: true,
      showBubbles: true,
      showDiversity: true,
      showLegend: true,
      showMinimap: true,
    });
  });

  it("toggles isolate with an updater", () => {
    expect(useLayerStore.getState().isolate).toBe(false);
    useLayerStore.getState().setIsolate((value) => !value);
    expect(useLayerStore.getState().isolate).toBe(true);
    useLayerStore.getState().setGhosts(false);
    expect(useLayerStore.getState().ghosts).toBe(false);
  });
});
