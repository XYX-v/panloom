import { useMemo, useRef, useState } from "react";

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
  filled?: ReadonlySet<string>;
  viewMode?: MatrixView;
  lang: "zh" | "en";
  onHoverRow?: (id: string | null) => void;
  onHoverColumn?: (id: string | null) => void;
}

function cellKey(hap: string, index: number): string {
  return `${hap}:${index}`;
}

const ROW_H = 28;
const OVERSCAN = 8;
const COL_W = 32;
const FIRST_W = 132;
const COL_OVERSCAN = 10;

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
  filled = new Set(),
  viewMode = "observed",
  lang,
  onHoverRow,
  onHoverColumn,
}: Props) {
  const scroller = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [height, setHeight] = useState(168);
  const [scrollLeft, setScrollLeft] = useState(0);
  const [viewW, setViewW] = useState(960);
  const [hoverCol, setHoverCol] = useState<string | null>(null);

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
      ref={scroller}
      onScroll={(event) => {
        const el = event.currentTarget;
        // Quantise so React bails out until the visible window actually moves.
        setScrollTop(Math.floor(el.scrollTop / ROW_H) * ROW_H);
        setScrollLeft(Math.floor(el.scrollLeft / COL_W) * COL_W);
        setHeight(el.clientHeight);
        setViewW(el.clientWidth);
      }}
      onMouseLeave={() => {
        setHoverCol(null);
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
              const hover = hoverCol === id || hoverCol === linked;
              return (
              <th key={id} title={id} className={[on ? "is-on" : "", hover ? "is-hover" : ""].filter(Boolean).join(" ") || undefined}>
                <button
                  type="button"
                  className="allele__col"
                  data-surface="matrix-col"
                  data-bubble={linked}
                  aria-pressed={on}
                  onMouseEnter={() => {
                    setHoverCol(linked);
                    onHoverColumn?.(linked);
                  }}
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
          {slice.map((row) => {
            const rowClass = row.id === selected ? "is-on" : row.id === compare ? "is-compare" : undefined;
            return (
              <tr
                key={row.id}
                className={rowClass}
                data-hap={row.id}
                data-role={row.id === selected ? "primary" : row.id === compare ? "compare" : undefined}
                onMouseEnter={() => onHoverRow?.(row.id)}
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
                  const predicted = row.predicted[i] ?? ".";
                  const unknown = observed === ".";
                  const masked = row.masked[i] === "1" || unknown;
                  const key = cellKey(row.id, i);
                  const isFilled = filled.has(key);
                  const showPred = viewMode === "imputed" ? masked : isFilled;
                  const letter = showPred ? predicted : unknown ? "?" : observed;
                  const hatched = showPred || (unknown && !isFilled);
                  const predictedCell = viewMode === "imputed" && showPred;
                  const match = observed === predicted || unknown;
                  const bubble = columnBubbles?.[i] || bubbles[i] || "";
                  const colOn =
                    bubble === selectedColumn ||
                    bubbles[i] === selectedColumn ||
                    Boolean(bubble && highlightColumns?.has(bubble)) ||
                    Boolean(bubbles[i] && highlightColumns?.has(bubbles[i] ?? ""));
                  const colHover = hoverCol === bubble || hoverCol === bubbles[i];
                  return (
                    <td
                      key={`${row.id}-${i}`}
                      className={[colOn ? "is-on" : "", colHover ? "is-hover" : ""].filter(Boolean).join(" ") || undefined}
                    >
                      <button
                        type="button"
                        className={["cell", hatched ? "cell--pred" : "cell--obs", hatched && !match ? "cell--miss" : ""].join(" ")}
                        data-surface="matrix-cell"
                        data-bubble={bubble}
                        data-kind={hatched ? "pred" : "obs"}
                        data-predicted={predictedCell ? "1" : undefined}
                        data-filled={isFilled ? "1" : "0"}
                        title={`${row.id} ${bubble || i}: ${hatched ? "pred" : "obs"} ${letter}`}
                        onMouseEnter={() => {
                          setHoverCol(bubble || null);
                          onHoverColumn?.(bubble || null);
                        }}
                        onClick={() => {
                          if (hatched) onImputeCell?.(row.id, i);
                          else onSelect(row.id);
                          onSelectColumn?.(bubble || null);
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
        <span className="cell cell--obs">A</span> {lang === "zh" ? "观测" : "observed"}
        <span className="cell cell--pred">A</span> {lang === "zh" ? "预测 / 未知" : "predicted / unknown"}
        <span className="cell cell--pred cell--miss">A</span> {lang === "zh" ? "预测错" : "mismatch"}
      </p>
    </div>
  );
}
