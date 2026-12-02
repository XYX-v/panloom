import { COLOR_MODES, LEVELS, type ColorMode, type Level } from "../model/logic";
import { REGIONS } from "../model/catalog";
import type { MessageKey } from "../model/messages";
import { IconMark, IconMoon, IconSun } from "./icons";
import { downloadSession, downloadSessionHtml } from "./sessionFile";
import { useUi } from "./useUi";

const levelKey: Record<Level, MessageKey> = {
  overview: "level.overview",
  chain: "level.chain",
  node: "level.node",
  base: "level.base",
};

const colorKey: Record<ColorMode, MessageKey> = {
  frequency: "color.frequency",
  bubble: "color.bubble",
  gene: "color.gene",
  repeat: "color.repeat",
  reconcile: "color.reconcile",
  blind: "color.blind",
  impute: "color.impute",
};

export function TopBar() {
  const { state, vm, tr, dispatch } = useUi();
  return (
    <header className="top">
      <h1 className="brand">
        <IconMark />
        {tr("product")}
      </h1>
      <label className="seg">
        <span>{tr("segmentLabel")}</span>
        <select
          id="region-search"
          value={state.selectedRegionId ?? ""}
          onChange={(event) => {
            const id = event.target.value;
            if (!id) dispatch({ type: "clearRegion" });
            else dispatch({ type: "selectRegion", id });
          }}
        >
          <option value="">{tr("windowNone")}</option>
          <optgroup label={tr("segmentLabel")}>
          {REGIONS.map((region) => (
            <option key={region.id} value={region.id}>{region.symbol}</option>
          ))}
          </optgroup>
          <optgroup label={tr("ecoliTitle")}>
            <option value="ecoli">{tr("ecoliTitle")}</option>
          </optgroup>
        </select>
      </label>
      <span className="win">{vm.windowText ?? ""}</span>
      <div className="levels" role="group" aria-label={tr("levelLabel")}>
        {LEVELS.map((level) => (
          <button
            key={level}
            type="button"
            aria-pressed={state.level === level}
            onClick={() => dispatch({ type: "setLevel", level })}
          >
            {tr(levelKey[level])}
          </button>
        ))}
      </div>
      <label className="seg">
        <span>{tr("colorLabel")}</span>
        <select
          id="color-mode"
          value={state.colorMode}
          onChange={(event) => dispatch({ type: "setColorMode", mode: event.target.value as ColorMode })}
        >
          {COLOR_MODES.map((mode) => (
            <option key={mode} value={mode}>{tr(colorKey[mode])}</option>
          ))}
        </select>
      </label>
      <span className="top-gap" />
      <button
        type="button"
        className="btn-quiet"
        aria-pressed={state.demoOn}
        onClick={() => dispatch({ type: state.demoOn ? "stopDemo" : "startDemo" })}
      >
        {state.demoOn ? tr("demoStop") : tr("topDemo")}
      </button>
      <button type="button" className="btn-quiet" onClick={() => dispatch({ type: "showGuide" })}>
        {tr("topGuide")}
      </button>
      <button
        type="button"
        className="btn-quiet"
        aria-pressed={state.motion}
        aria-label={tr("cmd.motion")}
        onClick={() => dispatch({ type: "toggleMotion" })}
      >
        {tr("topMotion")}
      </button>
      <button type="button" className="btn-quiet" aria-label={`${tr("langToggle")} · ${tr("cmd.locale")}`} onClick={() => dispatch({ type: "toggleLocale" })}>
        {tr("langToggle")}
      </button>
      <button
        type="button"
        className="icon-btn"
        aria-label={state.theme === "light" ? tr("themeToDark") : tr("themeToLight")}
        onClick={() => dispatch({ type: "toggleTheme" })}
      >
        {state.theme === "light" ? <IconMoon /> : <IconSun />}
      </button>
      <button type="button" id="open-palette" className="btn-quiet" onClick={() => dispatch({ type: "togglePalette" })}>
        {tr("openPalette")}
      </button>
      <div className="session-wrap" id="session-wrap">
        <button
          type="button"
          className="btn-quiet"
          aria-haspopup="menu"
          aria-expanded={state.sessionMenuOpen}
          onClick={() => dispatch({ type: "toggleSessionMenu" })}
        >
          {tr("session")}
        </button>
        {state.sessionMenuOpen ? (
          <div role="menu" className="menu">
            <button type="button" role="menuitem" onClick={() => dispatch({ type: "markSaved" })}>{tr("menuSave")}</button>
            <button type="button" role="menuitem" onClick={() => downloadSession(state)}>{tr("menuExport")}</button>
            <button type="button" role="menuitem" onClick={() => downloadSessionHtml(state)}>{tr("exportHtml")}</button>
            <button type="button" role="menuitem" onClick={() => document.getElementById("session-file")?.click()}>{tr("importButton")}</button>
            <button type="button" role="menuitem" onClick={() => dispatch({ type: "openHelp" })}>{tr("menuHelp")}</button>
            <button type="button" role="menuitem" onClick={() => dispatch({ type: "openAbout" })}>{tr("menuAbout")}</button>
          </div>
        ) : null}
      </div>
    </header>
  );
}
