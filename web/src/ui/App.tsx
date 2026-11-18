import { useEffect, type ChangeEvent, type CSSProperties } from "react";
import { toSearch } from "../model/logic";
import { BottomDrawer } from "./BottomDrawer";
import { LeftRail } from "./LeftRail";
import { Overlays } from "./Overlays";
import { RightRail } from "./RightRail";
import { Splitter } from "./Splitter";
import { Stage } from "./Stage";
import { TopBar } from "./TopBar";
import { useUi } from "./useUi";

export function App() {
  const { state, vm, tr, dispatch } = useUi();
  const layout = state.layout;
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
      if ((event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === "b") {
        event.preventDefault();
        dispatch({ type: "toggleLeft" });
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "j") {
        event.preventDefault();
        dispatch({ type: "toggleBottom" });
      } else if ((event.ctrlKey || event.metaKey) && event.key === "\\") {
        event.preventDefault();
        dispatch({ type: "toggleRight" });
      } else if (event.key === "?") {
        dispatch({ type: "openHelp" });
      } else if (event.key === "1") dispatch({ type: "setLevel", level: "overview" });
      else if (event.key === "2") dispatch({ type: "setLevel", level: "chain" });
      else if (event.key === "3") dispatch({ type: "setLevel", level: "node" });
      else if (event.key === "4") dispatch({ type: "setLevel", level: "base" });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dispatch]);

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

  const style = {
    "--left": layout.leftOpen ? `${layout.leftWidth}px` : "40px",
    "--right": layout.rightOpen ? `${layout.rightWidth}px` : "40px",
    "--split-left": layout.leftOpen ? "6px" : "0px",
    "--split-right": layout.rightOpen ? "6px" : "0px",
    "--band": `${layout.bandHeight}px`,
    "--band-left": `${layout.bandRatio}fr`,
    "--band-right": `${1 - layout.bandRatio}fr`,
    "--drawer": layout.bottomOpen ? `${layout.bottomHeight + 34}px` : "34px",
  } as CSSProperties;

  return (
    <div className="app" style={style}>
      <a className="skip" href="#graph-pane">{tr("skip")}</a>
      <TopBar />
      <div className="main">
        <LeftRail />
        <Splitter
          axis="x"
          label={tr("splitLeft")}
          hidden={!layout.leftOpen}
          onDelta={(dx) => dispatch({ type: "setLayout", patch: { leftWidth: layout.leftWidth + dx } })}
          onStep={(direction) => dispatch({ type: "setLayout", patch: { leftWidth: layout.leftWidth + direction * 12 } })}
          onReset={() => dispatch({ type: "setLayout", patch: { leftWidth: 248 } })}
        />
        <Stage />
        <Splitter
          axis="x"
          label={tr("splitRight")}
          hidden={!layout.rightOpen}
          onDelta={(dx) => dispatch({ type: "setLayout", patch: { rightWidth: layout.rightWidth - dx } })}
          onStep={(direction) => dispatch({ type: "setLayout", patch: { rightWidth: layout.rightWidth - direction * 12 } })}
          onReset={() => dispatch({ type: "setLayout", patch: { rightWidth: 320 } })}
        />
        <RightRail />
      </div>
      <BottomDrawer />
      <footer className="status">
        <span>{tr("disclaimer")}</span>
        <span>{tr("statusUnloaded")}</span>
        <span>{state.savedPulse ? tr("savedFlash") : tr("statusLocal")}</span>
        <b>{tr("milestone")}</b>
      </footer>
      <input id="session-file" type="file" accept="application/json,.json" hidden onChange={onFile} />
      <p className="live" aria-live="polite">
        {vm.region && vm.windowText ? tr("liveRegion", { symbol: vm.region.symbol, window: vm.windowText }) : tr("liveNone")}
      </p>
      <Overlays />
    </div>
  );
}
