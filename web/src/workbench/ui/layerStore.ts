import { create } from "zustand";

type BoolUp = boolean | ((prev: boolean) => boolean);

function apply(prev: boolean, value: BoolUp): boolean {
  return typeof value === "function" ? value(prev) : value;
}

export type LayerState = {
  ghosts: boolean;
  isolate: boolean;
  showGenes: boolean;
  showBubbles: boolean;
  showDiversity: boolean;
  showLegend: boolean;
  showMinimap: boolean;
  setGhosts: (value: BoolUp) => void;
  setIsolate: (value: BoolUp) => void;
  setShowGenes: (value: BoolUp) => void;
  setShowBubbles: (value: BoolUp) => void;
  setShowDiversity: (value: BoolUp) => void;
  setShowLegend: (value: BoolUp) => void;
  setShowMinimap: (value: BoolUp) => void;
};

export const useLayerStore = create<LayerState>((set) => ({
  ghosts: true,
  isolate: false,
  showGenes: true,
  showBubbles: true,
  showDiversity: true,
  showLegend: true,
  showMinimap: true,
  setGhosts: (value) => set((s) => ({ ghosts: apply(s.ghosts, value) })),
  setIsolate: (value) => set((s) => ({ isolate: apply(s.isolate, value) })),
  setShowGenes: (value) => set((s) => ({ showGenes: apply(s.showGenes, value) })),
  setShowBubbles: (value) => set((s) => ({ showBubbles: apply(s.showBubbles, value) })),
  setShowDiversity: (value) => set((s) => ({ showDiversity: apply(s.showDiversity, value) })),
  setShowLegend: (value) => set((s) => ({ showLegend: apply(s.showLegend, value) })),
  setShowMinimap: (value) => set((s) => ({ showMinimap: apply(s.showMinimap, value) })),
}));
