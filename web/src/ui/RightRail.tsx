import { ASSEMBLIES } from "../model/catalog";
import { RIGHT_TABS, type ColorMode, type FocusFrom, type Level, type RightTab } from "../model/logic";
import type { MessageKey } from "../model/messages";
import { useUi } from "./useUi";

const tabKey: Record<RightTab, MessageKey> = {
  detail: "tab.detail",
  bubbles: "tab.bubbles",
  genes: "tab.genes",
  reconcile: "tab.reconcile",
  stats: "tab.stats",
};

const colorKey: Record<ColorMode, MessageKey> = {
  frequency: "color.frequency",
  bubble: "color.bubble",
  gene: "color.gene",
  repeat: "color.repeat",
  reconcile: "color.reconcile",
  blind: "color.blind",
};

const levelKey: Record<Level, MessageKey> = {
  overview: "level.overview",
  chain: "level.chain",
  node: "level.node",
  base: "level.base",
};

const focusKey: Record<FocusFrom, MessageKey> = {
  catalog: "focus.catalog",
  graph: "focus.graph",
  matrix: "focus.matrix",
  track: "focus.track",
  bubbles: "focus.bubbles",
};

export function RightRail() {
  const { state, vm, tr, dispatch } = useUi();
  if (!state.layout.rightOpen) {
    return (
      <div className="slim right">
        <button type="button" className="icon-btn" aria-label={`${tr("expand")} ${tr("rightRail")}`} onClick={() => dispatch({ type: "toggleRight" })}>
          ‹
        </button>
        <span>{tr("rightRail")}</span>
      </div>
    );
  }
  return (
    <aside className="rail right" aria-label={tr("rightRail")}>
      <div className="rail-h">
        <button type="button" className="icon-btn" aria-label={`${tr("collapse")} ${tr("rightRail")}`} onClick={() => dispatch({ type: "toggleRight" })}>
          ›
        </button>
        <strong>{tr(tabKey[state.rightTab])}</strong>
        {vm.region ? <span className="sync">{vm.region.symbol}</span> : null}
      </div>
      <div className="tabs" role="tablist" aria-label={tr("rightRail")}>
        {RIGHT_TABS.map((tab) => (
          <button
            key={tab}
            type="button"
            role="tab"
            id={`tab-${tab}`}
            aria-selected={state.rightTab === tab}
            aria-controls={`panel-${tab}`}
            tabIndex={state.rightTab === tab ? 0 : -1}
            onClick={() => dispatch({ type: "setRightTab", tab })}
          >
            {tr(tabKey[tab])}
          </button>
        ))}
      </div>
      <div className="pane-b" role="tabpanel" id={`panel-${state.rightTab}`} aria-labelledby={`tab-${state.rightTab}`}>
        {state.rightTab === "detail" ? <Detail /> : null}
        {state.rightTab === "bubbles" ? <Bubbles /> : null}
        {state.rightTab === "genes" ? <article className="copy"><h2>{tr("tab.genes")}</h2><p>{tr("genesEmpty")}</p></article> : null}
        {state.rightTab === "reconcile" ? <article className="copy"><h2>{tr("tab.reconcile")}</h2><p>{tr("reconcileEmpty")}</p></article> : null}
        {state.rightTab === "stats" ? <Stats /> : null}
      </div>
    </aside>
  );
}

function Detail() {
  const { state, vm, tr, dispatch } = useUi();
  if (!vm.region || !vm.windowText) {
    return <article className="copy"><h2>{tr("tab.detail")}</h2><p>{tr("detailEmpty")}</p></article>;
  }
  return (
    <article className="copy">
      <h2>{vm.region.symbol}</h2>
      <dl className="kv">
        <dt>{tr("field.symbol")}</dt><dd>{vm.region.symbol}</dd>
        <dt>{tr("field.window")}</dt><dd>{vm.windowText}</dd>
        <dt>{tr("field.status")}</dt><dd>{tr("notExtracted")}</dd>
        <dt>{tr("field.source")}</dt><dd><button type="button" className="btn-quiet" onClick={() => dispatch({ type: "openAbout" })}>{tr("sourceFile")}</button></dd>
        <dt>{tr("field.color")}</dt><dd>{tr(colorKey[state.colorMode])}</dd>
        <dt>{tr("field.level")}</dt><dd>{tr(levelKey[state.level])}</dd>
        <dt>{tr("field.focus")}</dt><dd>{state.focusFrom ? tr(focusKey[state.focusFrom]) : tr("windowNone")}</dd>
      </dl>
      <p>{tr("fromConfig")}</p>
      <button type="button" className="btn-weft" onClick={() => dispatch({ type: "requestExtract" })}>{tr("extract")}</button>
    </article>
  );
}

function Bubbles() {
  const { vm, tr, dispatch } = useUi();
  const columns = ["col.id", "col.type", "col.size", "col.gene", "col.freq", "col.repeat", "col.reconcile", "col.haps"] as const;
  return (
    <div onClick={() => dispatch({ type: "focusFrom", source: "bubbles" })}>
      <div className="copy">
        <h2>{tr("tab.bubbles")}</h2>
        <p>{tr("bubbleEmpty")}</p>
        {vm.windowText ? <p>{vm.region?.symbol} · {vm.windowText}</p> : null}
        <p>{tr("noRows")}</p>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>{columns.map((key) => <th key={key} scope="col">{tr(key)}</th>)}</tr>
          </thead>
          <tbody>
            <tr><td colSpan={columns.length}>{tr("bubbleEmpty")}</td></tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Stats() {
  const { tr } = useUi();
  return (
    <article className="copy">
      <h2>{tr("tab.stats")}</h2>
      <p>{tr("statsEmpty")}</p>
      <h2>{tr("ecoliTitle")}</h2>
      <p>{tr("ecoliMissing")}</p>
      <ul className="assembly">
        {ASSEMBLIES.map((item) => (
          <li key={item.accession}>
            <span>{item.strain}</span>
            <code>{item.accession}</code>
            <span>{tr("notDownloaded")}</span>
          </li>
        ))}
      </ul>
    </article>
  );
}
