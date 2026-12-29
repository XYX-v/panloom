import { useState } from "react";
import type { ColorMode } from "../app/prefs";
import type { Lang } from "../content/copy";
import { RECONCILE_CATS } from "../data/export";
import type { GeneBlock } from "../charts/GeneTrack";
import { GENE_PALETTE, RECONCILE_COLOR } from "./constants";
import { Icon } from "./ui/Icon";
import { useLayerStore } from "./ui/layerStore";

const ZOOM_PAD_KEY = "panloom.bench.zoomPad";

function readFlag(key: string, fallback = true): boolean {
  if (typeof window === "undefined") return fallback;
  const raw = window.localStorage.getItem(key);
  if (raw == null) return fallback;
  return raw !== "0";
}

function writeFlag(key: string, value: boolean): void {
  try {
    window.localStorage.setItem(key, value ? "1" : "0");
  } catch {
    /* storage blocked */
  }
}

function Swatch({ color, label }: { color: string; label: string }) {
  return (
    <span className="wb-legend__item">
      <i className="wb-legend__swatch" style={{ background: color }} aria-hidden="true" />
      {label}
    </span>
  );
}

function Gradient({ low, mid, high, labels }: { low: string; mid: string; high: string; labels: [string, string, string] }) {
  return (
    <div className="wb-legend__grad">
      <span
        className="wb-legend__bar"
        style={{ background: `linear-gradient(90deg, ${low}, ${mid}, ${high})` }}
        aria-hidden="true"
      />
      <div className="wb-legend__grad-labels">
        <span>{labels[0]}</span>
        <span>{labels[1]}</span>
        <span>{labels[2]}</span>
      </div>
    </div>
  );
}

function token(name: string, fallback: string): string {
  if (typeof window === "undefined") return fallback;
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

export function CanvasOverlay({
  colorMode,
  genes = [],
  lang,
  onZoomIn,
  onZoomOut,
  onFit,
}: {
  colorMode: string;
  genes?: readonly GeneBlock[];
  lang: Lang;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFit: () => void;
}) {
  const legend = useLayerStore((s) => s.showLegend);
  const setShowLegend = useLayerStore((s) => s.setShowLegend);
  const [zoomPad, setZoomPad] = useState(() => readFlag(ZOOM_PAD_KEY, false));
  // Short windows start with the legend folded so it does not cover the graph.
  const [collapsed, setCollapsed] = useState(() => typeof window !== "undefined" && (window.innerHeight < 1000 || window.innerWidth < 900));

  const zh = lang === "zh";
  const occLow = token("--occ-low", "#e8eef6");
  const occMid = token("--occ-mid", "#8aabc6");
  const occHigh = token("--occ-high", "#3a5a96");
  const navy = token("--navy", "#3a5a96");
  const link = token("--link", "#3a5a96");
  const mute = token("--mute", "#3d5474");
  const madder = token("--madder", "#d64545");

  const mode = colorMode as ColorMode;
  const title =
    mode === "occupancy"
      ? zh
        ? "占用"
        : "Occupancy"
      : mode === "gene"
        ? zh
          ? "基因"
          : "Gene"
        : mode === "reconcile"
          ? zh
            ? "对账"
            : "Reconcile"
          : mode === "confidence"
            ? zh
              ? "补全置信"
              : "Impute confidence"
            : mode === "blind"
              ? zh
                ? "盲区"
                : "Blind"
              : mode === "length"
                ? zh
                  ? "长度"
                  : "Length"
                : zh
                  ? "主干"
                  : "Backbone";

  return (
    <>
      {legend ? (
        <aside className="wb-legend" data-surface="graph-legend" data-collapsed={collapsed ? "1" : "0"}>
          <header className="wb-legend__head">
            <button
              type="button"
              className="wb-legend__toggle"
              onClick={() => setCollapsed((value) => !value)}
              aria-expanded={!collapsed}
              title={collapsed ? (zh ? "展开图例" : "Expand legend") : zh ? "折叠图例" : "Collapse legend"}
            >
              <Icon name={collapsed ? "chevron-right" : "chevron-down"} size={12} />
              <span>{zh ? "图例" : "Legend"}</span>
              <span className="wb-legend__mode">{title}</span>
            </button>
            <button
              type="button"
              className="wb-icon-btn"
              aria-label={zh ? "隐藏图例" : "Hide legend"}
              title={zh ? "隐藏图例" : "Hide legend"}
              onClick={() => setShowLegend(false)}
            >
              <Icon name="x" size={12} />
            </button>
          </header>
          {collapsed ? null : (
            <div className="wb-legend__body">
              {mode === "occupancy" ? (
                <Gradient low={occLow} mid={occMid} high={occHigh} labels={zh ? ["低", "中", "高"] : ["low", "mid", "high"]} />
              ) : null}
              {mode === "backbone" ? (
                <div className="wb-legend__row">
                  <Swatch color={navy} label={zh ? "主干" : "backbone"} />
                  <Swatch color={link} label={zh ? "非主干" : "off-backbone"} />
                </div>
              ) : null}
              {mode === "length" ? (
                <Gradient low={mute} mid={link} high={navy} labels={zh ? ["短", "中", "长"] : ["short", "mid", "long"]} />
              ) : null}
              {mode === "gene" ? (
                <div className="wb-legend__row">
                  {(genes.length ? genes.slice(0, 8) : GENE_PALETTE.map((_, i) => ({ symbol: `g${i + 1}` }))).map((gene, index) => (
                    <Swatch
                      key={`${gene.symbol}-${index}`}
                      color={GENE_PALETTE[index % GENE_PALETTE.length] ?? navy}
                      label={gene.symbol}
                    />
                  ))}
                </div>
              ) : null}
              {mode === "reconcile" ? (
                <div className="wb-legend__row">
                  {RECONCILE_CATS.map((cat) => (
                    <Swatch key={cat.key} color={RECONCILE_COLOR[cat.key] ?? mute} label={zh ? cat.zh : cat.en} />
                  ))}
                </div>
              ) : null}
              {mode === "confidence" ? (
                <Gradient low={mute} mid={link} high={navy} labels={zh ? ["低", "中", "高"] : ["low", "mid", "high"]} />
              ) : null}
              {mode === "blind" ? (
                <Gradient
                  low="rgba(177, 53, 7, 0.12)"
                  mid="rgba(177, 53, 7, 0.45)"
                  high={madder}
                  labels={zh ? ["低", "中", "高"] : ["low", "mid", "high"]}
                />
              ) : null}
            </div>
          )}
        </aside>
      ) : null}
      {zoomPad ? (
        <div className="wb-zoom-pad" data-surface="zoom-pad">
          <button type="button" className="wb-icon-btn" title={zh ? "缩小" : "Zoom out"} aria-label={zh ? "缩小" : "Zoom out"} onClick={onZoomOut}>
            <Icon name="minus" />
          </button>
          <button type="button" className="wb-icon-btn" title={zh ? "放大" : "Zoom in"} aria-label={zh ? "放大" : "Zoom in"} onClick={onZoomIn}>
            <Icon name="plus" />
          </button>
          <button type="button" className="wb-icon-btn" title={zh ? "适应窗口" : "Fit"} aria-label={zh ? "适应窗口" : "Fit"} onClick={onFit}>
            <Icon name="fit" />
          </button>
          <button
            type="button"
            className="wb-icon-btn"
            title={zh ? "隐藏缩放钮" : "Hide zoom buttons"}
            aria-label={zh ? "隐藏缩放钮" : "Hide zoom buttons"}
            onClick={() => {
              setZoomPad(false);
              writeFlag(ZOOM_PAD_KEY, false);
            }}
          >
            <Icon name="x" size={12} />
          </button>
        </div>
      ) : null}
    </>
  );
}
