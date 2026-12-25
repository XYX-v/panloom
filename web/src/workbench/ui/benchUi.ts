import { create } from "zustand";

export type RailSection = "data" | "layers" | "haps" | "models" | "audit" | "export";

const RAILS: readonly RailSection[] = ["data", "layers", "haps", "models", "audit", "export"];

function asRail(value: unknown): RailSection {
  return RAILS.includes(value as RailSection) ? (value as RailSection) : "layers";
}

export type InspectorTab = "detail" | "compare" | "genes" | "marks";

export type Bookmark = { kind: "node" | "hap" | "gene" | "col"; id: string; label: string };

const KEY = "panloom.bench.ui";

type Persisted = { rail: RailSection; sideOpen: boolean; marks: Bookmark[]; welcomed: boolean; guide: string };

function load(): Persisted {
  const fallback: Persisted = { rail: "layers", sideOpen: true, marks: [], welcomed: false, guide: "" };
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<Persisted>;
    return { ...fallback, ...parsed, rail: asRail(parsed.rail) };
  } catch {
    return fallback;
  }
}

function save(s: Persisted): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* storage blocked */
  }
}

type BenchUi = Persisted & {
  inspectorTab: InspectorTab;
  inspectorOpen: boolean;
  dockOpen: boolean;
  dockMax: boolean;
  setRail: (rail: RailSection) => void;
  openRail: (rail: RailSection) => void;
  setSideOpen: (open: boolean) => void;
  setInspectorTab: (tab: InspectorTab) => void;
  setInspectorOpen: (open: boolean) => void;
  setDockOpen: (open: boolean) => void;
  setDockMax: (max: boolean) => void;
  addMark: (mark: Bookmark) => void;
  removeMark: (kind: Bookmark["kind"], id: string) => void;
  isMarked: (kind: Bookmark["kind"], id: string) => boolean;
  setWelcomed: (value: boolean) => void;
  setGuide: (value: string) => void;
};

const initial = load();
const persist = (s: BenchUi) =>
  save({ rail: s.rail, sideOpen: s.sideOpen, marks: s.marks, welcomed: s.welcomed, guide: s.guide });

export const useBenchUi = create<BenchUi>((set, get) => ({
  ...initial,
  inspectorTab: "detail",
  inspectorOpen: true,
  dockOpen: true,
  dockMax: false,
  // Same section toggles the side panel; another section opens it.
  setRail: (rail) => {
    set((s) => (s.rail === rail && s.sideOpen ? { sideOpen: false } : { rail, sideOpen: true }));
    persist(get());
  },
  openRail: (rail) => {
    set({ rail, sideOpen: true });
    persist(get());
  },
  setSideOpen: (sideOpen) => {
    set({ sideOpen });
    persist(get());
  },
  setInspectorTab: (inspectorTab) => set({ inspectorTab, inspectorOpen: true }),
  setInspectorOpen: (inspectorOpen) => set({ inspectorOpen }),
  setDockOpen: (dockOpen) => set({ dockOpen, dockMax: dockOpen ? get().dockMax : false }),
  setDockMax: (dockMax) => set({ dockMax, dockOpen: true }),
  addMark: (mark) => {
    set((s) =>
      s.marks.some((m) => m.kind === mark.kind && m.id === mark.id) ? s : { marks: [...s.marks, mark].slice(-12) },
    );
    persist(get());
  },
  removeMark: (kind, id) => {
    set((s) => ({ marks: s.marks.filter((m) => !(m.kind === kind && m.id === id)) }));
    persist(get());
  },
  isMarked: (kind, id) => get().marks.some((m) => m.kind === kind && m.id === id),
  setWelcomed: (welcomed) => {
    set({ welcomed });
    persist(get());
  },
  setGuide: (guide) => {
    set({ guide });
    persist(get());
  },
}));
