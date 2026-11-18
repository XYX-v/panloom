import { useRef, useState, type Dispatch, type MutableRefObject, type SetStateAction } from "react";
import { PANES, type ColorMode, type PaneId } from "../model/logic";
import type { MessageKey } from "../model/messages";
import { IconGrip } from "./icons";
import { Splitter } from "./Splitter";
import { useUi } from "./useUi";

const colorKey: Record<ColorMode, MessageKey> = {
  frequency: "color.frequency",
  bubble: "color.bubble",
  gene: "color.gene",
  repeat: "color.repeat",
  reconcile: "color.reconcile",
  blind: "color.blind",
};

const hintKey: Record<ColorMode, MessageKey> = {
  frequency: "colorHint.frequency",
  bubble: "colorHint.bubble",
  gene: "colorHint.gene",
  repeat: "colorHint.repeat",
  reconcile: "colorHint.reconcile",
  blind: "colorHint.blind",
};

const paneKey: Record<PaneId, MessageKey> = {
  graph: "pane.graph",
  matrix: "pane.matrix",
  track: "pane.track",
};

export function Stage() {
  const { state, dispatch, tr } = useUi();
  const bandRef = useRef<HTMLDivElement>(null);
  const dragSource = useRef<PaneId | null>(null);
  const [over, setOver] = useState<PaneId | null>(null);
  const [main, left, right] = state.layout.panes;
  return (
    <div className="center">
      <Pane id={main} over={over} setOver={setOver} dragSource={dragSource} />
      <Splitter
        axis="y"
        label={tr("splitBand")}
        onDelta={(_dx, dy) => dispatch({ type: "setLayout", patch: { bandHeight: state.layout.bandHeight - dy } })}
        onStep={(direction) => dispatch({ type: "setLayout", patch: { bandHeight: state.layout.bandHeight + direction * 12 } })}
        onReset={() => dispatch({ type: "setLayout", patch: { bandHeight: 188 } })}
      />
      <div className="band" ref={bandRef}>
        <Pane id={left} over={over} setOver={setOver} dragSource={dragSource} />
        <Splitter
          axis="x"
          label={tr("splitPair")}
          onDelta={(dx) => {
            const width = bandRef.current?.clientWidth || 1;
            dispatch({ type: "setLayout", patch: { bandRatio: state.layout.bandRatio + dx / width } });
          }}
          onStep={(direction) => dispatch({ type: "setLayout", patch: { bandRatio: state.layout.bandRatio + direction * 0.03 } })}
          onReset={() => dispatch({ type: "setLayout", patch: { bandRatio: 0.56 } })}
        />
        <Pane id={right} over={over} setOver={setOver} dragSource={dragSource} />
      </div>
    </div>
  );
}

function Pane({
  id,
  over,
  setOver,
  dragSource,
}: {
  id: PaneId;
  over: PaneId | null;
  setOver: Dispatch<SetStateAction<PaneId | null>>;
  dragSource: MutableRefObject<PaneId | null>;
}) {
  const { vm, tr, dispatch } = useUi();
  return (
    <section
      id={id === "graph" ? "graph-pane" : undefined}
      className={over === id ? "pane is-over" : "pane"}
      data-pane={id}
      aria-label={tr(paneKey[id])}
      onDragOver={(event) => {
        event.preventDefault();
        setOver(id);
      }}
      onDragLeave={() => setOver((current) => (current === id ? null : current))}
      onDrop={(event) => {
        event.preventDefault();
        const source = dragSource.current;
        dragSource.current = null;
        setOver(null);
        if (source && source !== id) dispatch({ type: "swapPanes", a: source, b: id });
      }}
    >
      <header className="pane-h">
        <button
          type="button"
          className="grip"
          draggable
          aria-label={tr("dragPane")}
          onDragStart={() => {
            dragSource.current = id;
          }}
          onDragEnd={() => {
            dragSource.current = null;
            setOver(null);
          }}
        >
          <IconGrip />
        </button>
        <strong>{tr(paneKey[id])}</strong>
        {id === "graph" ? <span className="hint">{tr("mainCanvas")}</span> : null}
        {vm.region ? <span className="sync">{vm.region.symbol}</span> : <span className="spacer" />}
        <label className="sr-only" htmlFor={`move-${id}`}>{tr("move")}</label>
        <select
          id={`move-${id}`}
          aria-label={tr("move")}
          value=""
          onChange={(event) => {
            const target = event.target.value as PaneId;
            if (PANES.includes(target)) dispatch({ type: "swapPanes", a: id, b: target });
          }}
        >
          <option value="">{tr("move")}</option>
          {PANES.filter((pane) => pane !== id).map((pane) => (
            <option key={pane} value={pane}>{tr(paneKey[pane])}</option>
          ))}
        </select>
      </header>
      <div className="pane-b">
        {id === "graph" ? <GraphBody /> : null}
        {id === "matrix" ? <MatrixBody /> : null}
        {id === "track" ? <TrackBody /> : null}
      </div>
    </section>
  );
}

function GraphBody() {
  const { state, vm, tr, dispatch } = useUi();
  const mode = state.viewMode;
  return (
    <div className="loom" onClick={() => dispatch({ type: "focusFrom", source: "graph" })}>
      <div className="loom-warp" />
      <div className="loom-weft" />
      <div className="loom-copy">
        {mode === "loading" ? (
          <>
            <p className="kicker">{tr("loadingKicker")}</p>
            <h2>{tr("loadingTitle")}</h2>
            <p>{tr("loadingBody")}</p>
            <div className="skel" style={{ width: "92%" }} />
            <div className="skel" style={{ width: "70%" }} />
            <div className="skel" style={{ width: "46%" }} />
            <button type="button" className="btn-weft" onClick={(event) => { event.stopPropagation(); dispatch({ type: "setViewMode", mode: "empty" }); }}>
              {tr("backToEmpty")}
            </button>
          </>
        ) : null}
        {mode === "error" ? (
          <>
            <p className="kicker">{tr("errorKicker")}</p>
            <h2>{tr("err.extract")}</h2>
            <p>{tr("errorBody")}</p>
            {vm.windowText ? <p>{vm.region?.symbol} · {vm.windowText}</p> : null}
            <button type="button" className="btn-weft" onClick={(event) => { event.stopPropagation(); dispatch({ type: "setViewMode", mode: "empty" }); }}>
              {tr("backToEmpty")}
            </button>
          </>
        ) : null}
        {mode === "empty" ? (
          <>
            <h2>{vm.region ? tr("graphRegionLead", { symbol: vm.region.symbol }) : tr("graphEmptyTitle")}</h2>
            <p>{vm.region ? tr("fromConfig") : tr("graphEmptyBody")}</p>
            {vm.windowText ? <p>{vm.windowText}</p> : null}
            <button
              type="button"
              className="btn-weft"
              disabled={!vm.region}
              onClick={(event) => { event.stopPropagation(); dispatch({ type: "requestExtract" }); }}
            >
              {tr("extract")}
            </button>
            {!vm.region ? <p>{tr("extractNeedRegion")}</p> : null}
          </>
        ) : null}
      </div>
      <div className="legend">
        <span>{tr(colorKey[state.colorMode])}</span>
        <span><i className="swatch swatch-observed" />{tr("legendObserved")}</span>
        <span><i className="swatch swatch-predicted" />{tr("legendPredicted")}</span>
        <span>{tr("legendNoScores")}</span>
      </div>
      <p className="sr-only">{tr(hintKey[state.colorMode])}</p>
    </div>
  );
}

function MatrixBody() {
  const { state, vm, tr, dispatch } = useUi();
  return (
    <div className="matrix-bed" onClick={() => dispatch({ type: "focusFrom", source: "matrix" })}>
      <div className="copy">
        {state.viewMode === "loading" ? <p className="kicker">{tr("loadingKicker")}</p> : null}
        {state.viewMode === "error" ? <p className="kicker">{tr("errorKicker")}</p> : null}
        <h2>{vm.region ? tr("matrixRegionLead", { symbol: vm.region.symbol }) : tr("matrixEmptyTitle")}</h2>
        <p>{tr("matrixEmptyBody")}</p>
        {vm.windowText ? <p>{vm.windowText}</p> : null}
        <p>{tr("fromConfig")}</p>
      </div>
    </div>
  );
}

function TrackBody() {
  const { state, vm, tr, dispatch } = useUi();
  const region = vm.region;
  return (
    <div className="copy" onClick={() => dispatch({ type: "focusFrom", source: "track" })}>
      {state.viewMode === "loading" ? <p className="kicker">{tr("loadingKicker")}</p> : null}
      {state.viewMode === "error" ? <p className="kicker">{tr("errorKicker")}</p> : null}
      <h2>{region ? tr("trackWindowNote") : tr("trackEmptyTitle")}</h2>
      <div className="ruler">
        <span>{vm.windowText ?? tr("noCoord")}</span>
        <i />
        <span>{region ? tr("notExtracted") : tr("windowNone")}</span>
      </div>
      <p>{region ? tr("fromConfig") : tr("trackEmptyBody")}</p>
      {vm.windowText ? <p>{vm.windowText}</p> : null}
    </div>
  );
}
