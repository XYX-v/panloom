import { useCallback, useMemo } from "react";
import type { Lang } from "../content/copy";
import { useSession } from "../session/store";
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

/** Session-backed. Kept so Data.tsx and the workbench keep the same hook. */
export function useTrial(): TrialValue {
  const lang = useSession((s) => s.lang);
  const theme = useSession((s) => s.theme);
  const region = useSession((s) => s.region);
  const method = useSession((s) => s.method);
  const mask = useSession((s) => s.mask);
  const panel = useSession((s) => s.panel);
  const setLang = useSession((s) => s.setLang);
  const setTheme = useSession((s) => s.setTheme);
  const setRegion = useSession((s) => s.setRegion);
  const setMethod = useSession((s) => s.setMethod);
  const setMask = useSession((s) => s.setMask);
  const setPanel = useSession((s) => s.setPanel);
  const done = useSession((s) => s.done);
  const skipped = useSession((s) => s.skipped);
  const startTrial = useSession((s) => s.startTrial);
  const skipTrial = useSession((s) => s.skipTrial);
  const markDone = useSession((s) => s.markDone);
  const finished = skipped || (done.graph && done.impute && done.audit);
  const t = useCallback((text: Record<Lang, string>) => text[lang], [lang]);
  return useMemo(
    () => ({
      lang,
      theme,
      region,
      method,
      mask,
      panel,
      setLang,
      setTheme,
      setRegion,
      setMethod,
      setMask,
      setPanel,
      done,
      skipped,
      finished,
      startTrial,
      skipTrial,
      markDone,
      t,
    }),
    [
      lang,
      theme,
      region,
      method,
      mask,
      panel,
      setLang,
      setTheme,
      setRegion,
      setMethod,
      setMask,
      setPanel,
      done,
      skipped,
      finished,
      startTrial,
      skipTrial,
      markDone,
      t,
    ],
  );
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
