import { createContext, useContext } from "react";
import type { Lang } from "../content/copy";
import type { MaskPct, MethodKey, PanelId, QueryState, RegionId, Theme, TrialStep } from "./prefs";

export interface TrialValue {
  lang: Lang;
  theme: Theme;
  region: RegionId;
  method: MethodKey;
  mask: MaskPct;
  panel: PanelId;
  setLang: (lang: Lang) => void;
  setTheme: (theme: Theme) => void;
  setRegion: (region: RegionId) => void;
  setMethod: (method: MethodKey) => void;
  setMask: (mask: MaskPct) => void;
  setPanel: (panel: PanelId) => void;
  done: Record<TrialStep, boolean>;
  skipped: boolean;
  finished: boolean;
  startTrial: () => void;
  skipTrial: () => void;
  markDone: (step: TrialStep) => void;
  t: (text: Record<Lang, string>) => string;
}

export const TrialContext = createContext<TrialValue | null>(null);

export function useTrial(): TrialValue {
  const value = useContext(TrialContext);
  if (!value) throw new Error("useTrial outside provider");
  return value;
}

export function queryFromTrial(value: TrialValue): QueryState {
  return {
    region: value.region,
    method: value.method,
    mask: value.mask,
    lang: value.lang,
    theme: value.theme,
    panel: value.panel,
  };
}
