import { create } from "zustand";
import { defaultGraphKind } from "../app/prefs";
import type { ColorMode, GraphKind, InspectKind, LayoutMode, LayoutRef, MaskPct, MethodKey, PanelId, RegionId, Theme, TrialStep } from "../app/prefs";
import type { Lang } from "../content/copy";
import { loadSessionFromWindow, sessionDefaults, type SessionFields } from "./url";

export interface SessionActions {
  setLang: (lang: Lang) => void;
  setTheme: (theme: Theme) => void;
  setRegion: (region: RegionId) => void;
  setMethod: (method: MethodKey) => void;
  setMask: (mask: MaskPct) => void;
  setPanel: (panel: PanelId) => void;
  setColor: (color: ColorMode) => void;
  setHap: (hap: string | null) => void;
  setHap2: (hap2: string | null) => void;
  setNode: (node: string | null) => void;
  setBubble: (bubble: string | null) => void;
  setLayout: (layout: LayoutMode) => void;
  setQ: (q: string) => void;
  setInspect: (inspect: InspectKind) => void;
  setGraph: (graph: GraphKind) => void;
  setThread: (thread: string | null) => void;
  setRef: (ref: LayoutRef) => void;
  changeRegion: (region: RegionId) => void;
  resetView: () => void;
  startTrial: () => void;
  skipTrial: () => void;
  markDone: (step: TrialStep) => void;
  hydrate: (fields?: SessionFields) => void;
}

export type SessionStore = SessionFields & SessionActions;

export const useSession = create<SessionStore>((set) => ({
  ...loadSessionFromWindow(),
  setLang: (lang) => set({ lang }),
  setTheme: (theme) => set({ theme }),
  setRegion: (region) => set({ region }),
  setMethod: (method) => set({ method }),
  setMask: (mask) => set({ mask }),
  setPanel: (panel) => set({ panel }),
  setColor: (color) => set({ color }),
  setHap: (hap) => set({ hap }),
  setHap2: (hap2) => set({ hap2 }),
  setNode: (node) => set({ node }),
  setBubble: (bubble) => set({ bubble }),
  setLayout: (layout) => set({ layout }),
  setQ: (q) => set({ q }),
  setInspect: (inspect) => set({ inspect }),
  setGraph: (graph) => set({ graph }),
  setThread: (thread) => set({ thread }),
  setRef: (ref) => set({ ref }),
  changeRegion: (region) =>
    set({
      region,
      node: null,
      bubble: null,
      hap: null,
      hap2: null,
      q: "",
      thread: null,
      graph: defaultGraphKind(region),
      ref: "GRCh38",
    }),
  resetView: () =>
    set({
      node: null,
      bubble: null,
      hap: null,
      hap2: null,
      q: "",
      thread: null,
    }),
  startTrial: () => set({ skipped: false }),
  skipTrial: () => set({ skipped: true }),
  markDone: (step) => set((state) => ({ done: { ...state.done, [step]: true } })),
  hydrate: (fields) => set(fields ?? loadSessionFromWindow()),
}));

export function resetSessionForTests(fields?: Partial<SessionFields>): void {
  useSession.setState({ ...sessionDefaults(), ...fields } as SessionStore, false);
}
