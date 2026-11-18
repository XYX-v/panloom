import { BOTTOM_TABS, localizeVars, type BottomTab } from "../model/logic";
import type { MessageKey } from "../model/messages";
import { downloadSession } from "./sessionFile";
import { useUi } from "./useUi";

const tabKey: Record<BottomTab, MessageKey> = {
  compare: "tab.compare",
  timeline: "tab.timeline",
  export: "tab.export",
  log: "tab.log",
};

export function BottomDrawer() {
  const { state, tr, dispatch } = useUi();
  return (
    <section className="drawer" aria-label={tr("bottomDrawer")}>
      <div className="drawer-h">
        <div className="tabs" role="tablist" aria-label={tr("bottomDrawer")}>
          {BOTTOM_TABS.map((tab) => (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={state.bottomTab === tab}
              tabIndex={state.bottomTab === tab ? 0 : -1}
              onClick={() => {
                dispatch({ type: "setBottomTab", tab });
                if (!state.layout.bottomOpen) dispatch({ type: "toggleBottom" });
              }}
            >
              {tr(tabKey[tab])}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="btn-quiet"
          aria-expanded={state.layout.bottomOpen}
          onClick={() => dispatch({ type: "toggleBottom" })}
        >
          {state.layout.bottomOpen ? tr("collapse") : tr("expand")}
        </button>
      </div>
      {state.layout.bottomOpen ? (
        <div className="pane-b">
          {state.bottomTab === "compare" ? <Compare /> : null}
          {state.bottomTab === "timeline" ? <Timeline /> : null}
          {state.bottomTab === "export" ? <ExportPane /> : null}
          {state.bottomTab === "log" ? <LogPane /> : null}
        </div>
      ) : null}
    </section>
  );
}

function Compare() {
  const { tr } = useUi();
  return (
    <div className="copy">
      <p>{tr("compareEmpty")}</p>
      <div className="compare">
        <div className="well"><strong>{tr("hapA")}</strong><p>{tr("noneChosen")}</p></div>
        <div className="well"><strong>{tr("hapB")}</strong><p>{tr("noneChosen")}</p></div>
      </div>
      <button type="button" className="btn" disabled>{tr("addCompare")}</button>
    </div>
  );
}

function Timeline() {
  const { state, tr } = useUi();
  if (state.log.length === 0) return <p className="copy">{tr("timelineEmpty")}</p>;
  return (
    <ol className="timeline">
      {[...state.log].reverse().map((entry) => (
        <li key={entry.id}>
          <time dateTime={entry.at}>{entry.at.slice(11, 19)}</time>
          <span>{tr(entry.key, localizeVars(state.locale, entry.vars))}</span>
        </li>
      ))}
    </ol>
  );
}

function ExportPane() {
  const { state, tr, dispatch } = useUi();
  return (
    <div className="copy stack">
      <p>{tr("exportBody")}</p>
      <div style={{ display: "flex", gap: 8 }}>
        <button type="button" className="btn-weft" onClick={() => downloadSession(state)}>{tr("exportButton")}</button>
        <button type="button" className="btn" onClick={() => document.getElementById("session-file")?.click()}>{tr("importButton")}</button>
      </div>
      {state.importError ? <p role="alert">{tr(state.importError)}</p> : null}
      <p className="hint">{tr("disclaimer")}</p>
      <button type="button" className="btn-quiet" onClick={() => dispatch({ type: "markSaved" })}>{tr("menuSave")}</button>
    </div>
  );
}

function LogPane() {
  const { state, tr } = useUi();
  if (state.log.length === 0) return <p className="copy">{tr("logEmpty")}</p>;
  return (
    <ol className="loglist">
      {[...state.log].reverse().map((entry) => (
        <li key={entry.id}>
          <time dateTime={entry.at}>{entry.at}</time>
          <code>{entry.key}</code>
        </li>
      ))}
    </ol>
  );
}
