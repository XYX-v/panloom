import { useEffect, useMemo, useRef, useState } from "react";

export interface DemoRow {
  id: string;
  observed: string;
  predicted: string;
  masked: string;
}

export type MatrixView = "observed" | "imputed";

interface Props {
  bubbles: string[];
  columnBubbles?: readonly string[];
  rows: DemoRow[];
  selected: string;
  compare?: string | null;
  onSelect: (id: string) => void;
  onActivate?: (id: string) => void;
  selectedColumn?: string | null;
  highlightColumns?: ReadonlySet<string> | null;
  onSelectColumn?: (id: string | null) => void;
  onImputeCell?: (hap: string, index: number) => void;
  onPickCell?: (hap: string, index: number) => void;
  filled?: ReadonlySet<string>;
  viewMode?: MatrixView;
  lang: "zh" | "en";
  onHoverRow?: (id: string | null) => void;
  onHoverColumn?: (id: string | null) => void;
  decisionRows?: readonly (string | undefined)[];
  decisionSiteMarks?: string;
  decisionFilter?: "all" | "hard" | "panel";
  decisionKeep?: string;
}

function cellKey(hap: string, index: number): string {
  return `${hap}:${index}`;
}

const ROW_H = 28;
const OVERSCAN = 4;
const COL_W = 32;
const FIRST_W = 132;
const COL_OVERSCAN = 8;
// Windows move in chunks so a scroll gesture re-renders every few frames, not every pixel.
const ROW_CHUNK = ROW_H * 2;
const COL_CHUNK = COL_W * 4;
const HOVER_NOTIFY_MS = 70;

export function AlleleGrid({
  bubbles,
  columnBubbles,
  rows,
  selected,
  compare = null,
  onSelect,
  onActivate,
  selectedColumn = null,
  highlightColumns = null,
  onSelectColumn,
  onImputeCell,
  onPickCell,
  filled = new Set(),
  viewMode = "observed",
  lang,
  onHoverRow,
  onHoverColumn,
  decisionRows,
  decisionSiteMarks,
  decisionFilter = "all",
  decisionKeep,
}: Props) {
  const scroller = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [height, setHeight] = useState(168);
  const [scrollLeft, setScrollLeft] = useState(0);
  const [viewW, setViewW] = useState(960);
  const hoverKey = useRef<string | null>(null);
  const hoverRowKey = useRef<string | null>(null);
  const notify = useRef<{ timer: number | null; col: string | null; row: string | null }>({ timer: null, col: null, row: null });
  const hoverCbs = useRef({ onHoverRow, onHoverColumn });
  hoverCbs.current = { onHoverRow, onHoverColumn };

  // Column hover is painted straight on the DOM; the parent hears about it a moment later.
  const paintHover = (key: string | null) => {
    const root = scroller.current;
    if (!root) return;
    root.querySelectorAll(".is-hover").forEach((el) => el.classList.remove("is-hover"));
    if (key) root.querySelectorAll(`[data-colkey="${CSS.escape(key)}"]`).forEach((el) => el.classList.add("is-hover"));
  };
  const queueNotify = (col: string | null, row: string | null) => {
    const n = notify.current;
    n.col = col;
    n.row = row;
    if (n.timer != null) return;
    n.timer = window.setTimeout(() => {
      n.timer = null;
      hoverCbs.current.onHoverColumn?.(n.col);
      hoverCbs.current.onHoverRow?.(n.row);
    }, HOVER_NOTIFY_MS);
  };

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    let raf = 0;
    const measure = () => {
      raf = 0;
      // Round up to a chunk so a live panel drag does not re-render the matrix every frame.
      setHeight(Math.ceil(el.clientHeight / ROW_CHUNK) * ROW_CHUNK);
      setViewW(Math.ceil(el.clientWidth / COL_CHUNK) * COL_CHUNK);
    };
    measure();
    const observer = new ResizeObserver(() => {
      if (!raf) raf = requestAnimationFrame(measure);
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
      if (raf) cancelAnimationFrame(raf);
      if (notify.current.timer != null) window.clearTimeout(notify.current.timer);
    };
  }, []);

  const windowRows = useMemo(() => {
    const visible = Math.max(8, Math.ceil(height / ROW_H));
    const start = Math.max(0, Math.floor(scrollTop / ROW_H) - OVERSCAN);
    const end = Math.min(rows.length, start + visible + OVERSCAN * 2);
    return { start, end, top: start * ROW_H, bottom: (rows.length - end) * ROW_H };
  }, [rows.length, scrollTop, height]);

  const slice = rows.slice(windowRows.start, windowRows.end);

  const windowCols = useMemo(() => {
    const total = bubbles.length;
    const visible = Math.ceil(Math.max(viewW - FIRST_W, COL_W) / COL_W);
    const start = Math.max(0, Math.floor(scrollLeft / COL_W) - COL_OVERSCAN);
    const end = Math.min(total, start + visible + COL_OVERSCAN * 2);
    return { start, end, before: start, after: total - end };
  }, [bubbles.length, scrollLeft, viewW]);

  return (
    <div
      className="gridwrap"
      data-view={viewMode}
      data-filter={decisionFilter !== "all" ? decisionFilter : undefined}
      ref={scroller}
      onScroll={(event) => {
        const el = event.currentTarget;
        // Quantise so React bails out until the visible window actually moves.
        setScrollTop(Math.floor(el.scrollTop / ROW_CHUNK) * ROW_CHUNK);
        setScrollLeft(Math.floor(el.scrollLeft / COL_CHUNK) * COL_CHUNK);
      }}
      onMouseOver={(event) => {
        const target = event.target as HTMLElement;
        const colKey = target.closest<HTMLElement>("[data-bubble]")?.dataset.bubble ?? null;
        const rowKey = target.closest<HTMLElement>("tr[data-hap]")?.dataset.hap ?? null;
        const colChanged = colKey != null && colKey !== hoverKey.current;
        const rowChanged = rowKey !== hoverRowKey.current;
        if (!colChanged && !rowChanged) return;
        if (colChanged) {
          hoverKey.current = colKey;
          paintHover(colKey);
        }
        hoverRowKey.current = rowKey;
        queueNotify(hoverKey.current, rowKey);
      }}
      onMouseLeave={() => {
        hoverKey.current = null;
        hoverRowKey.current = null;
        paintHover(null);
        if (notify.current.timer != null) {
          window.clearTimeout(notify.current.timer);
          notify.current.timer = null;
        }
        onHoverRow?.(null);
        onHoverColumn?.(null);
      }}
    >
      <table className="allele" style={{ width: FIRST_W + bubbles.length * COL_W, tableLayout: "fixed" }}>
        <colgroup>
          <col style={{ width: FIRST_W }} />
          <col span={Math.max(1, bubbles.length)} style={{ width: COL_W }} />
        </colgroup>
        <caption className="sr-only">
          {lang === "zh" ? "观测格与预测格。斜线格是未知或补全。点斜线格补全。" : "Observed versus predicted cells. Hatched cells are unknown or imputed. Click a hatched cell to fill it."}
        </caption>
        <thead>
          <tr>
            <th>{lang === "zh" ? "单倍型" : "Haplotype"}</th>
            {windowCols.before > 0 ? <th colSpan={windowCols.before} aria-hidden="true" className="allele__gap" /> : null}
            {bubbles.slice(windowCols.start, windowCols.end).map((id, offset) => {
              const index = windowCols.start + offset;
              const linked = columnBubbles?.[index] || id;
              const on =
                id === selectedColumn ||
                (linked ? linked === selectedColumn : false) ||
                Boolean(highlightColumns?.has(id)) ||
                Boolean(linked && highlightColumns?.has(linked));
              return (
              <th key={id} title={id} data-colkey={linked} data-decision={decisionSiteMarks?.[index] || undefined} data-keep={decisionKeep?.[index] === "1" ? "1" : undefined} className={on ? "is-on" : undefined}>
                <button
                  type="button"
                  className="allele__col"
                  data-surface="matrix-col"
                  data-bubble={linked}
                  aria-pressed={on}
                  onClick={() => onSelectColumn?.(linked === selectedColumn ? null : linked)}
                >
                  {index + 1}
                </button>
              </th>
              );
            })}
            {windowCols.after > 0 ? <th colSpan={windowCols.after} aria-hidden="true" className="allele__gap" /> : null}
          </tr>
        </thead>
        <tbody>
          {windowRows.top > 0 ? (
            <tr aria-hidden="true">
              <td colSpan={bubbles.length + 1} style={{ height: windowRows.top, padding: 0, border: 0 }} />
            </tr>
          ) : null}
          {slice.map((row, sliceIndex) => {
            const rowClass = row.id === selected ? "is-on" : row.id === compare ? "is-compare" : undefined;
            const decisionRow = decisionRows?.[windowRows.start + sliceIndex];
            return (
              <tr
                key={row.id}
                className={rowClass}
                data-hap={row.id}
                data-role={row.id === selected ? "primary" : row.id === compare ? "compare" : undefined}
              >
                <th>
                  <button
                    type="button"
                    className="allele__pick"
                    data-surface="matrix-hap"
                    onClick={() => onSelect(row.id)}
                    onDoubleClick={() => onActivate?.(row.id)}
                  >
                    {row.id}
                  </button>
                </th>
                {windowCols.before > 0 ? <td colSpan={windowCols.before} aria-hidden="true" className="allele__gap" /> : null}
                {Array.from({ length: windowCols.end - windowCols.start }).map((_, offset) => {
                  const i = windowCols.start + offset;
                  const observed = row.observed[i] ?? ".";
                  const unknown = observed === ".";
                  const key = cellKey(row.id, i);
                  const isFilled = filled.has(key);
                  // Observed view does not read predicted/masked, so a method switch stays cheap.
                  const needsPred = viewMode === "imputed" || isFilled;
                  const predicted = needsPred ? (row.predicted[i] ?? ".") : "";
                  const masked = needsPred ? row.masked[i] === "1" || unknown : unknown;
                  const showPred = viewMode === "imputed" ? masked : isFilled;
                  const letter = showPred ? predicted : unknown ? "?" : observed;
                  const hatched = showPred || (unknown && !isFilled);
                  const predictedCell = viewMode === "imputed" && showPred;
                  const match = !needsPred || observed === predicted || unknown;
                  const bubble = columnBubbles?.[i] || bubbles[i] || "";
                  const colOn =
                    bubble === selectedColumn ||
                    bubbles[i] === selectedColumn ||
                    Boolean(bubble && highlightColumns?.has(bubble)) ||
                    Boolean(bubbles[i] && highlightColumns?.has(bubbles[i] ?? ""));
                  return (
                    <td key={`${row.id}-${i}`} data-colkey={bubble} data-keep={decisionKeep?.[i] === "1" ? "1" : undefined} className={colOn ? "is-on" : undefined}>
                      <button
                        type="button"
                        className={["cell", hatched ? "cell--pred" : "cell--obs", hatched && !match ? "cell--miss" : ""].join(" ")}
                        data-surface="matrix-cell"
                        data-bubble={bubble}
                        data-kind={hatched ? "pred" : "obs"}
                        data-predicted={predictedCell ? "1" : undefined}
                        data-filled={isFilled ? "1" : "0"}
                        data-decision={decisionRow?.[i] || undefined}
                        title={`${row.id} ${bubble || i}: ${hatched ? "pred" : "obs"} ${letter}${decisionRow?.[i] ? ` ${decisionRow[i]}` : ""}`}
                        onClick={() => {
                          if (hatched) onImputeCell?.(row.id, i);
                          else if (onPickCell) onPickCell(row.id, i);
                          else {
                            onSelect(row.id);
                            onSelectColumn?.(bubbles[i] || bubble || null);
                          }
                        }}
                      >
                        {letter}
                      </button>
                    </td>
                  );
                })}
                {windowCols.after > 0 ? <td colSpan={windowCols.after} aria-hidden="true" className="allele__gap" /> : null}
              </tr>
            );
          })}
          {windowRows.bottom > 0 ? (
            <tr aria-hidden="true">
              <td colSpan={bubbles.length + 1} style={{ height: windowRows.bottom, padding: 0, border: 0 }} />
            </tr>
          ) : null}
        </tbody>
      </table>
      <p className="legend mono">
        {decisionRows ? (
          <>
            <span className="cell cell--obs" data-decision="I">I</span> {lang === "zh" ? "可补" : "imputable"}
            <span className="cell cell--obs" data-decision="R">R</span> {lang === "zh" ? "稀有/低可靠" : "rare / low-conf"}
            <span className="cell cell--obs" data-decision="A">A</span> {lang === "zh" ? "面板里没有" : "absent"}
            <span className="cell cell--obs" data-decision="?">?</span> {lang === "zh" ? "不可评估" : "not evaluable"}
          </>
        ) : (
          <>
            <span className="cell cell--obs">A</span> {lang === "zh" ? "观测" : "observed"}
            <span className="cell cell--pred">A</span> {lang === "zh" ? "预测 / 未知" : "predicted / unknown"}
            <span className="cell cell--pred cell--miss">A</span> {lang === "zh" ? "预测错" : "mismatch"}
          </>
        )}
      </p>
    </div>
  );
}
