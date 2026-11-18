import { LEVELS, type Level } from "../model/logic";
import type { MessageKey } from "../model/messages";
import { IconMark, IconMoon, IconSearch, IconSun } from "./icons";
import { useUi } from "./useUi";

const levelKey: Record<Level, MessageKey> = {
  overview: "level.overview",
  chain: "level.chain",
  node: "level.node",
  base: "level.base",
};

export function TopBar() {
  const { state, vm, tr, dispatch } = useUi();
  return (
    <header className="top">
      <button className="brand" onClick={() => dispatch({ type: "graphToMain" })}>
        <IconMark />
        {tr("product")}
      </button>
      <label className="search">
        <IconSearch />
        <span className="sr-only">{tr("searchPlaceholder")}</span>
        <input
          id="region-search"
          value={state.query}
          placeholder={tr("searchPlaceholder")}
          onChange={(event) => dispatch({ type: "setQuery", query: event.target.value })}
        />
      </label>
      <label className="path">
        <span>{tr("pathLabel")}</span>
        <select disabled value="" aria-describedby="path-hint" title={tr("pathHint")}>
          <option value="">{tr("pathEmpty")}</option>
        </select>
      </label>
      <p id="path-hint" className="sr-only">{tr("pathHint")}</p>
      <nav className="crumb" aria-label={tr("crumbRoot")}>
        <span>{tr("crumbRoot")}</span>
        <span aria-hidden="true">/</span>
        <b>{vm.breadcrumbSymbol ?? tr("crumbNone")}</b>
        <span aria-hidden="true">/</span>
        <span>{tr(levelKey[state.level])}</span>
      </nav>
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
      <div className="window-chip" title={tr("fromConfig")}>
        <span>{tr("windowLabel")}</span>
        <strong>{vm.windowText ?? tr("windowNone")}</strong>
      </div>
      <button type="button" id="open-palette" className="btn-quiet" onClick={() => dispatch({ type: "togglePalette" })}>
        {tr("openPalette")}
      </button>
      <button type="button" className="badge" onClick={() => dispatch({ type: "openAbout" })}>
        {tr("badgeUnloaded")}
      </button>
      <button type="button" className="btn-quiet" aria-label={tr("cmd.locale")} onClick={() => dispatch({ type: "toggleLocale" })}>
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
            <button type="button" role="menuitem" onClick={() => dispatch({ type: "resetLayout" })}>{tr("menuReset")}</button>
            <button type="button" role="menuitem" onClick={() => dispatch({ type: "openHelp" })}>{tr("menuHelp")}</button>
            <button type="button" role="menuitem" onClick={() => dispatch({ type: "openAbout" })}>{tr("menuAbout")}</button>
          </div>
        ) : null}
      </div>
    </header>
  );
}
