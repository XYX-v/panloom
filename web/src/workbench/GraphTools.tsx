import type { Dispatch, SetStateAction } from "react";
import { Pills } from "../app/Explorer";
import { isLayoutRef } from "../app/prefs";
import type { LayoutMode, LayoutRef, ZoomLevel } from "../app/prefs";
import type { Lang } from "../content/copy";
import { BENCH } from "../content/copy";

type TFn = (text: Record<Lang, string>) => string;

export function GraphTools({
  lang,
  t,
  layout,
  setLayout,
  layoutRef,
  canSwitchRef,
  setLayoutRef,
  ghosts,
  setGhosts,
  isolate,
  setIsolate,
  selected,
  applyLevel,
  sideOpen,
  setSideOpen,
  bottomOpen,
  setBottomOpen,
  detailOpen,
  setDetailOpen,
}: {
  lang: Lang;
  t: TFn;
  layout: LayoutMode;
  setLayout: (layout: LayoutMode) => void;
  layoutRef: LayoutRef;
  canSwitchRef: boolean;
  setLayoutRef: (ref: LayoutRef) => void;
  ghosts: boolean;
  setGhosts: Dispatch<SetStateAction<boolean>>;
  isolate: boolean;
  setIsolate: Dispatch<SetStateAction<boolean>>;
  selected: string | null;
  applyLevel: (level: ZoomLevel) => void;
  sideOpen: boolean;
  setSideOpen: Dispatch<SetStateAction<boolean>>;
  bottomOpen: boolean;
  setBottomOpen: Dispatch<SetStateAction<boolean>>;
  detailOpen: boolean;
  setDetailOpen: Dispatch<SetStateAction<boolean>>;
}) {
  return (
    <div className="bench__tools" data-surface="graph-tools">
      <Pills
        legend={lang === "zh" ? "布局" : "Layout"}
        value={layout}
        onChange={setLayout}
        options={[
          { key: "blocks", label: t(BENCH.blocks) },
          { key: "tubes", label: t(BENCH.tubes) },
        ]}
      />
      <span data-surface="layout-ref">
        <Pills
          legend={t(BENCH.layoutRef)}
          value={layoutRef}
          onChange={(next) => {
            if (isLayoutRef(next) && canSwitchRef) setLayoutRef(next);
          }}
          options={[
            {
              key: "GRCh38",
              label: "GRCh38",
              disabled: !canSwitchRef,
              title: canSwitchRef ? undefined : lang === "zh" ? "path_names 没有第二条参考" : "path_names has no second reference",
            },
            {
              key: "CHM13",
              label: "CHM13",
              disabled: !canSwitchRef,
              title: canSwitchRef ? undefined : lang === "zh" ? "path_names 没有第二条参考" : "path_names has no second reference",
            },
          ]}
        />
      </span>
      <button type="button" className={ghosts ? "btn btn--quiet is-on" : "btn btn--quiet"} aria-pressed={ghosts} onClick={() => setGhosts((value) => !value)}>
        {t(BENCH.ghosts)}
      </button>
      <button type="button" className={isolate ? "btn btn--quiet is-on" : "btn btn--quiet"} aria-pressed={isolate} onClick={() => setIsolate((value) => !value)}>
        {t(BENCH.isolate)}
      </button>
      <button type="button" className="btn btn--quiet" disabled={!selected} onClick={() => applyLevel("node")}>
        {t(BENCH.zoomSelected)}
      </button>
      <button type="button" className="btn btn--quiet" onClick={() => applyLevel("overview")}>
        {t(BENCH.resetZoom)}
      </button>
      <button type="button" className="btn btn--quiet" onClick={() => setSideOpen((open) => !open)} aria-pressed={!sideOpen}>
        {sideOpen ? t(BENCH.collapse) : t(BENCH.expand)}
      </button>
      <button type="button" className="btn btn--quiet" onClick={() => setBottomOpen((open) => !open)}>
        {bottomOpen ? t(BENCH.hideBottom) : t(BENCH.showBottom)}
      </button>
      <button type="button" className="btn btn--quiet" onClick={() => setDetailOpen((open) => !open)}>
        {detailOpen ? t(BENCH.hideDetail) : t(BENCH.showDetail)}
      </button>
      <span className="hint">{t(BENCH.canvasHint)}</span>
    </div>
  );
}
