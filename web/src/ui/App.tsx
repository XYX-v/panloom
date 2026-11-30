import { useEffect, type ChangeEvent } from "react";
import { DEMO_MS } from "../model/demo";
import { toSearch } from "../model/logic";
import { Figure } from "./Figure";
import { Overlays } from "./Overlays";
import { TopBar } from "./TopBar";
import { useUi } from "./useUi";

export function App() {
  const { state, vm, tr, dispatch } = useUi();
  const search = toSearch(state);

  useEffect(() => {
    document.documentElement.dataset.theme = state.theme;
    document.documentElement.dataset.motion = state.motion ? "on" : "off";
    document.documentElement.lang = state.locale === "en" ? "en" : "zh-CN";
    document.title = vm.breadcrumbSymbol ? `PanLoom — ${vm.breadcrumbSymbol}` : "PanLoom";
  }, [state.theme, state.motion, state.locale, vm.breadcrumbSymbol]);

  useEffect(() => {
    const current = window.location.search.replace(/^\?/, "");
    if (current === search) return;
    const path = window.location.pathname;
    window.history.replaceState(null, "", search ? `${path}?${search}` : path);
  }, [search]);

  useEffect(() => {
    const onPop = () => dispatch({ type: "applySearch", search: window.location.search });
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [dispatch]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target instanceof HTMLElement ? event.target : null;
      const typing = !!target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable);
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        dispatch({ type: "togglePalette" });
        return;
      }
      if (event.key === "Escape") {
        dispatch({ type: "closeMenus" });
        return;
      }
      if (typing) return;
      const key = event.key.toLowerCase();
      if (event.key === "?") dispatch({ type: "openHelp" });
      else if (event.key === "1") dispatch({ type: "setLevel", level: "overview" });
      else if (event.key === "2") dispatch({ type: "setLevel", level: "chain" });
      else if (event.key === "3") dispatch({ type: "setLevel", level: "node" });
      else if (event.key === "4") dispatch({ type: "setLevel", level: "base" });
      else if (key === "d") {
        event.preventDefault();
        dispatch({ type: state.demoOn ? "stopDemo" : "startDemo" });
      } else if (key === "g") {
        event.preventDefault();
        dispatch({ type: "showGuide" });
      } else if (key === "m") {
        event.preventDefault();
        dispatch({ type: "toggleMotion" });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dispatch, state.demoOn]);

  useEffect(() => {
    if (!state.demoOn) return;
    const timer = window.setTimeout(() => dispatch({ type: "demoTick" }), DEMO_MS);
    return () => window.clearTimeout(timer);
  }, [state.demoOn, state.demoIndex, dispatch]);

  useEffect(() => {
    if (!state.sessionMenuOpen) return;
    const onDown = (event: MouseEvent) => {
      const wrap = document.getElementById("session-wrap");
      if (wrap && event.target instanceof Node && wrap.contains(event.target)) return;
      dispatch({ type: "closeMenus" });
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [state.sessionMenuOpen, dispatch]);

  function onFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        dispatch({ type: "importSession", raw: JSON.parse(String(reader.result)) as unknown });
      } catch {
        dispatch({ type: "importSession", raw: null });
      }
    };
    reader.readAsText(file);
  }

  return (
    <div className="app">
      <a className="skip" href="#graph-pane">{tr("skip")}</a>
      <TopBar />
      <main>
        <Figure />
      </main>
      <footer className="status">
        <span>{tr("disclaimer")}</span>
        <span>{vm.ecoli || vm.region?.status === "extracted" ? tr("statusCut") : tr("statusUnloaded")}</span>
        <span>{state.savedPulse ? tr("savedFlash") : tr("statusLocal")}</span>
        <b>{tr("milestone")}</b>
      </footer>
      <input id="session-file" type="file" accept="application/json,.json" hidden onChange={onFile} />
      <p className="live" aria-live="polite">
        {state.demoOn
          ? tr("demoPlaying")
          : vm.ecoli
            ? tr("ecoliTitle")
            : vm.region && vm.windowText
              ? tr(
                  vm.region.status === "extracted" ? "liveRegionCut" : "liveRegion",
                  { symbol: vm.region.symbol, window: vm.windowText },
                )
              : tr("liveNone")}
      </p>
      <Overlays />
    </div>
  );
}
