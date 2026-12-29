import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";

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
  /** Called for every activated cell, before the impute / pick handler. */
  onCellInfo?: (hap: string, index: number) => void;
  /** Columns join the graph by position, so `s:<pos>` columns select themselves, not their bubble. */
  positionColumns?: boolean;
  describeColumn?: (index: number) => string;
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

const DECISION_NAME: Record<string, { zh: string; en: string }> = {
  I: { zh: "可补", en: "imputable" },
  R: { zh: "稀有/低可靠", en: "rare / low-confidence" },
  A: { zh: "面板里没有", en: "absent from panel" },
  "?": { zh: "不可评估", en: "not evaluable" },
};

/** Roving focus position. r = -1 is the header row, c = -1 is the haplotype column. */
interface GridPos {
  r: number;
  c: number;
}

const clamp = (value: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, value));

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
  onCellInfo,
  positionColumns = false,
  describeColumn,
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
  const [active, setActive] = useState<GridPos>({ r: 0, c: 0 });
  const pendingFocus = useRef(false);
  const lastColumn = useRef<string | null>(null);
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
    const start = Math.max(0, Math.min(rows.length - 1, Math.floor(scrollTop / ROW_H) - OVERSCAN));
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

  // The single tab stop must always be a rendered control, even if the active one scrolled away.
  const tabR = active.r < 0 ? -1 : clamp(active.r, windowRows.start, Math.max(windowRows.start, windowRows.end - 1));
  const tabC = active.c < 0 ? -1 : clamp(active.c, windowCols.start, Math.max(windowCols.start, windowCols.end - 1));
  const roving = (r: number, c: number) => ({ "data-gr": r, "data-gc": c, tabIndex: r === tabR && c === tabC ? 0 : -1 });

  useLayoutEffect(() => {
    if (!pendingFocus.current) return;
    const root = scroller.current;
    const el = root?.querySelector<HTMLElement>(`[data-gr="${active.r}"][data-gc="${active.c}"]`);
    if (!root || !el) return;
    pendingFocus.current = false;
    el.focus({ preventScroll: true });
    // Nudge out from under the sticky header row and haplotype column.
    const box = root.getBoundingClientRect();
    const rect = el.getBoundingClientRect();
    if (active.r >= 0) {
      const head = root.querySelector("thead")?.getBoundingClientRect().height ?? ROW_H;
      const above = box.top + head + 2 - rect.top;
      const below = rect.bottom - (box.top + root.clientHeight - 2);
      if (above > 0) root.scrollTop -= above;
      else if (below > 0) root.scrollTop += below;
    }
    if (active.c >= 0) {
      const before = box.left + FIRST_W + 2 - rect.left;
      const after = rect.right - (box.left + root.clientWidth - 2);
      if (before > 0) root.scrollLeft -= before;
      else if (after > 0) root.scrollLeft += after;
    }
  });

  const moveTo = (next: GridPos) => {
    const el = scroller.current;
    if (!el) return;
    if (next.r >= 0) {
      const top = next.r * ROW_H;
      const view = el.clientHeight - ROW_H * 2;
      if (top < el.scrollTop) el.scrollTop = top;
      else if (top > el.scrollTop + view) el.scrollTop = top - Math.max(0, view);
      setScrollTop(Math.floor(el.scrollTop / ROW_CHUNK) * ROW_CHUNK);
    }
    if (next.c >= 0) {
      const left = next.c * COL_W;
      const view = el.clientWidth - FIRST_W - COL_W;
      if (left < el.scrollLeft) el.scrollLeft = left;
      else if (left > el.scrollLeft + view) el.scrollLeft = left - Math.max(0, view);
      setScrollLeft(Math.floor(el.scrollLeft / COL_CHUNK) * COL_CHUNK);
    }
    pendingFocus.current = true;
    setActive({ ...next });
  };

  const onGridKey = (event: ReactKeyboardEvent<HTMLTableElement>) => {
    if (event.altKey || event.metaKey) return;
    const data = (event.target as HTMLElement).dataset;
    if (data.gr == null || data.gc == null) return;
    const r = Number(data.gr);
    const c = Number(data.gc);
    const lastR = rows.length - 1;
    const lastC = bubbles.length - 1;
    const page = Math.max(1, Math.floor((scroller.current?.clientHeight ?? ROW_H * 6) / ROW_H) - 2);
    let next: GridPos;
    if (event.key === "ArrowLeft") next = { r, c: c - 1 };
    else if (event.key === "ArrowRight") next = { r, c: c + 1 };
    else if (event.key === "ArrowUp") next = { r: r - 1, c };
    else if (event.key === "ArrowDown") next = { r: r + 1, c };
    else if (event.key === "Home") next = event.ctrlKey ? { r: 0, c: 0 } : { r, c: -1 };
    else if (event.key === "End") next = event.ctrlKey ? { r: lastR, c: lastC } : { r, c: lastC };
    else if (event.key === "PageUp") next = { r: r < 0 ? r : Math.max(0, r - page), c };
    else if (event.key === "PageDown") next = { r: r + page, c };
    else return;
    event.preventDefault();
    event.stopPropagation();
    const col = clamp(next.c, -1, lastC);
    // The corner header has no control, so the haplotype column starts at the first data row.
    const row = clamp(next.r, col < 0 ? 0 : -1, lastR);
    moveTo({ r: row, c: col });
  };

  const columnOn = (id: string, linked: string, byPosition: boolean) =>
    id === selectedColumn ||
    (linked !== "" && linked === selectedColumn) ||
    Boolean(highlightColumns?.has(id)) ||
    // A position join lists bubble ids too; one bubble spans hundreds of site columns.
    (!byPosition && linked !== "" && Boolean(highlightColumns?.has(linked)));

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
      <table
        className="allele"
        role="grid"
        aria-label={lang === "zh" ? "单倍型 × 位点矩阵。方向键移动，回车或空格选中。" : "Haplotype by site matrix. Arrow keys move, Enter or Space activates."}
        aria-rowcount={rows.length + 1}
        aria-colcount={bubbles.length + 1}
        style={{ width: FIRST_W + bubbles.length * COL_W, tableLayout: "fixed" }}
        onKeyDown={onGridKey}
        onFocus={(event) => {
          const data = (event.target as HTMLElement).dataset;
          if (data.gr == null || data.gc == null || pendingFocus.current) return;
          const r = Number(data.gr);
          const c = Number(data.gc);
          if (r !== active.r || c !== active.c) setActive({ r, c });
        }}
      >
        <colgroup>
          <col style={{ width: FIRST_W }} />
          <col span={Math.max(1, bubbles.length)} style={{ width: COL_W }} />
        </colgroup>
        <caption className="sr-only">
          {lang === "zh" ? "观测格与预测格。斜线格是未知或补全。点斜线格补全。" : "Observed versus predicted cells. Hatched cells are unknown or imputed. Click a hatched cell to fill it."}
        </caption>
        <thead>
          <tr aria-rowindex={1}>
            <th aria-colindex={1}>{lang === "zh" ? "单倍型" : "Haplotype"}</th>
            {windowCols.before > 0 ? <th colSpan={windowCols.before} aria-hidden="true" className="allele__gap" /> : null}
            {bubbles.slice(windowCols.start, windowCols.end).map((id, offset) => {
              const index = windowCols.start + offset;
              const linked = columnBubbles?.[index] || id;
              const byPosition = positionColumns && id.startsWith("s:");
              const key = byPosition ? id : linked;
              const on = columnOn(id, linked, byPosition);
              const about = describeColumn?.(index) ?? id;
              return (
              <th key={id} aria-colindex={index + 2} title={about} data-colkey={linked} data-decision={decisionSiteMarks?.[index] || undefined} data-keep={decisionKeep?.[index] === "1" ? "1" : undefined} className={on ? "is-on" : undefined}>
                <button
                  type="button"
                  className="allele__col"
                  data-surface="matrix-col"
                  data-bubble={linked}
                  {...roving(-1, index)}
                  aria-pressed={on}
                  aria-label={about}
                  title={about}
                  onClick={() => {
                    // Toggle off only on the same column; a neighbour in the same bubble keeps the selection.
                    const off = key === selectedColumn && (lastColumn.current === null || lastColumn.current === id);
                    lastColumn.current = off ? null : id;
                    onSelectColumn?.(off ? null : key);
                  }}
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
            const rowIndex = windowRows.start + sliceIndex;
            const rowClass = row.id === selected ? "is-on" : row.id === compare ? "is-compare" : undefined;
            const decisionRow = decisionRows?.[rowIndex];
            return (
              <tr
                key={row.id}
                aria-rowindex={rowIndex + 2}
                className={rowClass}
                data-hap={row.id}
                data-role={row.id === selected ? "primary" : row.id === compare ? "compare" : undefined}
              >
                <th scope="row" aria-colindex={1}>
                  <button
                    type="button"
                    className="allele__pick"
                    data-surface="matrix-hap"
                    {...roving(rowIndex, -1)}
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
                  const column = bubbles[i] ?? "";
                  const colOn = columnOn(column, bubble, positionColumns && column.startsWith("s:"));
                  const decision = decisionRow?.[i];
                  const state = !hatched
                    ? `${lang === "zh" ? "观测值" : "observed"} ${letter}`
                    : letter === "?" || letter === "."
                      ? lang === "zh" ? "没有观测值" : "not observed"
                      : `${lang === "zh" ? "预测值" : "predicted"} ${letter}`;
                  const tag = decision ? DECISION_NAME[decision]?.[lang] : undefined;
                  return (
                    <td key={`${row.id}-${i}`} aria-colindex={i + 2} data-colkey={bubble} data-keep={decisionKeep?.[i] === "1" ? "1" : undefined} className={colOn ? "is-on" : undefined}>
                      <button
                        type="button"
                        className={["cell", hatched ? "cell--pred" : "cell--obs", hatched && !match ? "cell--miss" : ""].join(" ")}
                        data-surface="matrix-cell"
                        data-bubble={bubble}
                        data-kind={hatched ? "pred" : "obs"}
                        data-predicted={predictedCell ? "1" : undefined}
                        data-filled={isFilled ? "1" : "0"}
                        data-decision={decision || undefined}
                        {...roving(rowIndex, i)}
                        aria-label={`${row.id} · ${describeColumn?.(i) ?? column} · ${state}${tag ? ` · ${tag}` : ""}`}
                        title={`${row.id} ${bubble || i}: ${hatched ? "pred" : "obs"} ${letter}${decision ? ` ${decision}` : ""}`}
                        onClick={() => {
                          onCellInfo?.(row.id, i);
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
