import { RECONCILE_CATS } from "./constants";
import { useEffect, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import "../styles/a11y.css";
import type { ZoomLevel } from "../app/prefs";
import { AlleleGrid } from "../charts/AlleleGrid";
import type { DemoRow, MatrixView } from "../charts/AlleleGrid";
import { CompareBars } from "../charts/CompareBars";
import type { BarItem } from "../charts/CompareBars";
import type { Lang } from "../content/copy";
import { BENCH } from "../content/copy";
import { count } from "../data/format";
import { useJson } from "../data/useJson";
import { missingCount, nDiff, type HapSort } from "../model/hapStats";
import { useSession } from "../session/store";
import { useCellStore, type CellRecord } from "./inspector/CellExplain";
import type { BottomKind, DecisionFilter, FailureRecord, GenesFile, NodeSort } from "./types";
import { Icon } from "./ui/Icon";
import { Kbd } from "./ui/Kbd";
import { MenuButton, type MenuItem } from "./ui/Menu";
import { Tabs, type TabItem } from "./ui/Tabs";
import { useBenchUi } from "./ui/benchUi";
import { toast } from "./ui/toast";

type TFn = (text: Record<Lang, string>) => string;

function fill(template: { zh: string; en: string }, lang: "zh" | "en", vars: Record<string, string | number>) {
  return Object.entries(vars).reduce((text, [key, value]) => text.replaceAll(`{${key}}`, String(value)), lang === "zh" ? template.zh : template.en);
}

function useRowWindow<T extends HTMLElement>(active: boolean, count: number, rowH: number) {
  const ref = useRef<T | null>(null);
  const [range, setRange] = useState({ start: 0, end: 36 });
  useEffect(() => {
    if (!active) return;
    const el = ref.current;
    if (!el) return;
    let frame = 0;
    const update = () => {
      const start = Math.max(0, Math.floor(el.scrollTop / rowH) - 8);
      const end = Math.min(count, start + Math.ceil((el.clientHeight || rowH * 10) / rowH) + 16);
      setRange((prev) => (prev.start === start && prev.end === end ? prev : { start, end }));
    };
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    };
    update();
    el.addEventListener("scroll", onScroll, { passive: true });
    const observer = new ResizeObserver(onScroll);
    observer.observe(el);
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener("scroll", onScroll);
      observer.disconnect();
    };
  }, [active, count, rowH]);
  return { ref, start: range.start, end: Math.min(count, range.end) };
}

function reconcileSum(totals?: Record<string, number>): number {
  if (!totals) return 0;
  return Object.values(totals).reduce((sum, n) => sum + n, 0);
}

export function BottomPane({
  lang,
  t,
  bottom,
  setBottom,
  matrixBusy,
  matrixErr,
  displayRows,
  filteredRows,
  hapFilter,
  setHapFilter,
  hapSort,
  setHapSort,
  cluster,
  setCluster,
  hap,
  hap2,
  pickHaplotype,
  setReference,
  usingGbz,
  joinColumn,
  linkedBubble,
  highlightColumns,
  onSelectColumn,
  onImputeCell,
  onPickCell,
  filled,
  viewMode,
  setViewMode,
  setHoverRow,
  setHoverBubble,
  matrix,
  graphLoading,
  graphError,
  nodeRows,
  selected,
  onSelectNode,
  setZoom,
  setNodeSort,
  reconcileLoading,
  reconcileError,
  reconcileSites,
  jumpToPos,
  reconcileCat,
  reconcileTotals,
  failuresLoading,
  failuresError,
  failureRows,
  bubbleRows,
  barItems,
  panel,
  axis,
  fig,
  stepMismatch,
  decision,
  decisionRows,
  decisionSiteMarks,
  decisionFilter,
  setDecisionFilter,
  decisionKeep,
}: {
  lang: Lang;
  t: TFn;
  bottom: BottomKind;
  setBottom: Dispatch<SetStateAction<BottomKind>>;
  matrixBusy: boolean;
  matrixErr?: string | null;
  displayRows: DemoRow[];
  filteredRows: DemoRow[];
  hapFilter: string;
  setHapFilter: (value: string) => void;
  hapSort: HapSort;
  setHapSort: (sort: HapSort) => void;
  cluster: boolean;
  setCluster: Dispatch<SetStateAction<boolean>>;
  hap: string | null;
  hap2: string | null;
  pickHaplotype: (id: string) => void;
  setReference: (id: string) => void;
  usingGbz: boolean;
  joinColumn: string | null;
  linkedBubble: string | null;
  highlightColumns: ReadonlySet<string> | null;
  onSelectColumn: (id: string | null) => void;
  onImputeCell: (id: string, index: number) => void;
  onPickCell?: (id: string, index: number) => void;
  filled: Set<string>;
  viewMode: MatrixView;
  setViewMode: (mode: MatrixView) => void;
  setHoverRow: (id: string | null) => void;
  setHoverBubble: (id: string | null) => void;
  matrix: { bubbles: string[]; columnBubbles: string[] };
  graphLoading: boolean;
  graphError?: string | null;
  nodeRows: { id: string; bp: number; backbone: boolean; gene: string; occupancy: number | null }[];
  selected: string | null;
  onSelectNode: (id: string | null) => void;
  setZoom: (level: ZoomLevel) => void;
  setNodeSort: (sort: NodeSort) => void;
  reconcileLoading: boolean;
  reconcileError?: string | null;
  reconcileSites: { category: string; pos?: number; ref?: string; alt?: string; reason?: string }[];
  jumpToPos: (pos: number) => void;
  reconcileCat: string | null;
  reconcileTotals?: Record<string, number>;
  failuresLoading: boolean;
  failuresError?: string | null;
  failureRows: FailureRecord[];
  bubbleRows: { id: string; kind: string; members: number }[];
  barItems: BarItem[];
  panel: string;
  axis: string;
  fig: string;
  stepMismatch: (dir: 1 | -1) => void;
  decision?: ReactNode;
  decisionRows?: readonly (string | undefined)[];
  decisionSiteMarks?: string;
  decisionFilter?: DecisionFilter;
  setDecisionFilter?: (filter: DecisionFilter) => void;
  decisionKeep?: string;
}) {
  const dockOpen = useBenchUi((s) => s.dockOpen);
  const dockMax = useBenchUi((s) => s.dockMax);
  const setDockOpen = useBenchUi((s) => s.setDockOpen);
  const setDockMax = useBenchUi((s) => s.setDockMax);
  const nodeWin = useRowWindow<HTMLDivElement>(bottom === "nodes", nodeRows.length, 28);
  const siteWin = useRowWindow<HTMLUListElement>(bottom === "reconcile", reconcileSites.length, 30);

  const region = useSession((s) => s.region);
  const method = useSession((s) => s.method);
  const mask = useSession((s) => s.mask);
  const genes = useJson<GenesFile>(region !== "ecoli" ? `regions/${region}.genes.json` : "", true);
  const matrixEnd = useRef<HTMLSpanElement>(null);

  const describeColumn = (index: number): string => {
    const id = matrix.bubbles[index] ?? "";
    const zh = lang === "zh";
    const head = zh ? `第 ${index + 1} 列` : `Column ${index + 1}`;
    if (!id.startsWith("s:")) return id.startsWith("b:") ? `${head} · ${zh ? "气泡" : "bubble"} ${id}` : `${head} · ${id}`;
    const pos = Number(id.slice(2));
    const names = (genes.data?.genes ?? [])
      .filter((gene) => gene.start != null && gene.end != null && pos >= gene.start && pos <= gene.end)
      .map((gene) => gene.symbol);
    const place = `${genes.data?.chrom ? `${genes.data.chrom}:` : zh ? "位置 " : "position "}${count(pos)}`;
    return `${head} · ${place} · ${names.length ? `${zh ? "基因" : "gene"} ${names.join(", ")}` : zh ? "无重叠基因" : "no overlapping gene"}`;
  };

  // Predicted values only exist for a cell once the matrix shows predictions for it.
  const readCell = (id: string, index: number, row: DemoRow) => {
    const filledNow = filled.has(`${id}:${index}`);
    return {
      observed: row.observed[index] ?? ".",
      predicted: viewMode === "imputed" || filledNow ? (row.predicted[index] ?? ".") : null,
      method,
      mask,
      view: viewMode,
      filled: filledNow,
    };
  };

  function showCell(id: string, index: number) {
    const row = filteredRows.find((item) => item.id === id);
    if (!row) return;
    const rowIndex = filteredRows.indexOf(row);
    const record: CellRecord = {
      ...readCell(id, index, row),
      region,
      hap: id,
      index,
      column: describeColumn(index),
      decision: decisionRows?.[rowIndex]?.[index],
    };
    useCellStore.getState().setCell(record);
    const ui = useBenchUi.getState();
    ui.setInspectorTab("detail");
    if (!ui.inspectorOpen) {
      const shown = record.observed === "." ? (lang === "zh" ? "没有观测值" : "not observed") : `${lang === "zh" ? "观测值" : "observed"} ${record.observed}`;
      toast(lang === "zh" ? `${id}：${shown}。打开右侧检查器看说明。` : `${id}: ${shown}. Open the inspector for details.`);
    }
  }

  // The click itself may fill the cell, so refresh the card once the rows have caught up.
  useEffect(() => {
    const { cell, setCell } = useCellStore.getState();
    if (!cell || cell.region !== region) return;
    const row = filteredRows.find((item) => item.id === cell.hap);
    if (!row) return;
    const next = readCell(cell.hap, cell.index, row);
    if ((Object.keys(next) as (keyof typeof next)[]).some((key) => next[key] !== cell[key])) setCell({ ...cell, ...next });
  }, [filteredRows, filled, viewMode, method, mask, region]);

  const hapCount = displayRows.length;
  const cols = matrix.bubbles.length;
  const tabs: TabItem[] = [
    { key: "matrix", label: t(BENCH.matrix), icon: "grid", badge: hapCount && cols ? `${hapCount}×${cols}` : hapCount || undefined },
    { key: "haps", label: lang === "zh" ? "单倍型" : "Haps", icon: "dna", badge: hapCount || undefined },
    { key: "nodes", label: lang === "zh" ? "节点" : "Nodes", icon: "list", badge: nodeRows.length || undefined },
    { key: "reconcile", label: t(BENCH.sites), icon: "shield", badge: reconcileSum(reconcileTotals) || undefined },
    { key: "failures", label: t(BENCH.failures), icon: "warn", badge: failureRows.length || undefined },
    { key: "bubbles", label: t(BENCH.bubbles), icon: "layers", badge: bubbleRows.length || undefined },
    { key: "scores", label: t(BENCH.bars), icon: "model", badge: barItems.length || undefined },
  ];

  // On a narrow dock the strip scrolls, so keep the current tab in sight.
  useEffect(() => {
    const strip = document.querySelector<HTMLElement>(".bench__bottom-bar .wb-tabs");
    const active = strip?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!strip || !active) return;
    const gap = active.getBoundingClientRect().left - strip.getBoundingClientRect().left;
    const spare = strip.clientWidth - active.offsetWidth;
    if (gap < 0 || gap > spare) strip.scrollLeft += gap - spare / 2;
  }, [bottom, tabs.length, hapCount]);

  function onTab(key: string) {
    setBottom(key as BottomKind);
    setDockOpen(true);
  }

  return (
    <section className="bench__bottom" data-guide="dock" aria-label={lang === "zh" ? "第二视图" : "Second view"}>
      <div
        className="bench__bottom-bar"
        onDoubleClick={() => setDockMax(!dockMax)}
      >
        <Tabs variant="line" size="sm" value={bottom} onChange={onTab} items={tabs} />
        <div className="bench__dock-actions">
          <button
            type="button"
            className="wb-icon-btn"
            aria-label={dockMax ? (lang === "zh" ? "还原" : "Restore") : lang === "zh" ? "最大化" : "Maximize"}
            title={dockMax ? (lang === "zh" ? "还原" : "Restore") : lang === "zh" ? "最大化" : "Maximize"}
            onClick={() => setDockMax(!dockMax)}
          >
            <Icon name={dockMax ? "restore" : "maximize"} />
          </button>
          <button
            type="button"
            className="wb-icon-btn"
            aria-label={dockOpen ? (lang === "zh" ? "折叠底栏" : "Collapse dock") : lang === "zh" ? "展开底栏" : "Expand dock"}
            title={dockOpen ? t(BENCH.hideBottom) : t(BENCH.showBottom)}
            onClick={() => setDockOpen(!dockOpen)}
          >
            <Icon name={dockOpen ? "chevron-down" : "chevron-up"} />
          </button>
        </div>
      </div>
      <div className="bench__bottom-body">
      {bottom === "matrix" ? (
        matrixBusy ? (
          <div className="plate plate--empty skel mono">{t(BENCH.loading)}</div>
        ) : matrixErr ? (
          <div className="plate plate--empty mono">{lang === "zh" ? `${t(BENCH.fetchFailed)}：${matrixErr}` : `${t(BENCH.fetchFailed)}: ${matrixErr}`}</div>
        ) : displayRows.length ? (
          <div className="matrix-shell">
            <a
              className="matrix-skip"
              href="#matrix-end"
              onClick={(event) => {
                event.preventDefault();
                matrixEnd.current?.focus();
              }}
            >
              {lang === "zh" ? "跳过矩阵" : "Skip matrix"}
            </a>
            <div className="matrix-tools">
              <input
                data-surface="hap-filter"
                value={hapFilter}
                onChange={(event) => setHapFilter(event.target.value)}
                placeholder={lang === "zh" ? "过滤单倍型" : "Filter haplotype"}
                aria-label={lang === "zh" ? "过滤单倍型" : "Filter haplotype"}
              />
              {displayRows.some((row) => row.id.startsWith("HG002")) ? (
              <button
                type="button"
                className={hapFilter === "HG002" || hapFilter.startsWith("HG002") ? "chip is-on" : "chip"}
                data-surface="hap-chip"
                data-chip="HG002"
                onClick={() => {
                  setHapFilter("HG002");
                  toast(lang === "zh" ? "矩阵只留 HG002 开头的行" : "Matrix filtered to HG002*");
                }}
              >
                HG002
              </button>
              ) : null}
              <div className="matrix-tools__secondary">
                <select value={hapSort} onChange={(event) => setHapSort(event.target.value as HapSort)} aria-label={lang === "zh" ? "排序" : "Sort"} disabled={cluster}>
                  <option value="id">id</option>
                  <option value="missing">{lang === "zh" ? "缺失数" : "missing"}</option>
                  <option value="diff">{lang === "zh" ? "与当前 hap 差异" : "diff vs hap"}</option>
                </select>
                <button
                  type="button"
                  className={cluster ? "chip is-on" : "chip"}
                  data-surface="cluster"
                  aria-pressed={cluster}
                  disabled={!hap}
                  title={!hap ? (lang === "zh" ? "先在矩阵里点一条单倍型，才能按它聚类" : "Select a haplotype first, then cluster") : t(BENCH.cluster)}
                  onClick={() => {
                    setCluster((value) => {
                      const next = !value;
                      toast(
                        next
                          ? lang === "zh"
                            ? `已按 ${hap} 聚类相近单倍型`
                            : `Clustered haplotypes near ${hap}`
                          : lang === "zh"
                            ? "已取消聚类"
                            : "Cluster off",
                      );
                      return next;
                    });
                  }}
                >
                  {t(BENCH.cluster)}
                </button>
                <select
                  value={hap ?? ""}
                  onChange={(event) => {
                    const id = event.target.value;
                    if (id) setReference(id);
                  }}
                  aria-label={lang === "zh" ? "参考单倍型" : "Reference haplotype"}
                >
                  <option value="">{lang === "zh" ? "参考 hap" : "Ref hap"}</option>
                  {filteredRows.slice(0, 80).map((row) => (
                    <option key={row.id} value={row.id}>
                      {row.id}
                    </option>
                  ))}
                </select>
                <select
                  value={viewMode}
                  onChange={(event) => setViewMode(event.target.value as MatrixView)}
                  aria-label={lang === "zh" ? "矩阵视图" : "Matrix view"}
                >
                  <option value="observed">{t(BENCH.observedOnly)}</option>
                  <option value="imputed">{t(BENCH.withImpute)}</option>
                </select>
                <span className="mono hint">{fill(BENCH.shownOf, lang, { n: filteredRows.length, total: displayRows.length })}</span>
              </div>
              <div className="matrix-tools__overflow">
                <MenuButton
                  label={lang === "zh" ? "更多" : "More"}
                  icon="more"
                  align="end"
                  items={
                    [
                      { key: "id", label: "id", onSelect: () => setHapSort("id") },
                      { key: "missing", label: lang === "zh" ? "缺失数" : "missing", onSelect: () => setHapSort("missing") },
                      { key: "diff", label: lang === "zh" ? "与当前 hap 差异" : "diff vs hap", onSelect: () => setHapSort("diff") },
                      { key: "cluster", label: t(BENCH.cluster), icon: "cluster", disabled: !hap, onSelect: () => setCluster((value) => !value) },
                      { key: "obs", label: t(BENCH.observedOnly), onSelect: () => setViewMode("observed") },
                      { key: "imp", label: t(BENCH.withImpute), onSelect: () => setViewMode("imputed") },
                    ] satisfies MenuItem[]
                  }
                />
              </div>
              {decisionRows && setDecisionFilter ? (
                <>
                  <button type="button" className={decisionFilter === "all" ? "chip is-on" : "chip"} data-surface="decision-filter" data-filter="all" onClick={() => { setDecisionFilter("all"); toast(lang === "zh" ? "矩阵显示全部位点" : "Showing all sites"); }}>
                    {lang === "zh" ? "全部" : "All"}
                  </button>
                  <button type="button" className={decisionFilter === "hard" ? "chip is-on" : "chip"} data-surface="decision-filter" data-filter="hard" onClick={() => { setDecisionFilter("hard"); toast(lang === "zh" ? "只强调难位，其余格子变淡" : "Hard sites kept, others dimmed"); }}>
                    {lang === "zh" ? "难位" : "Hard"}
                  </button>
                  <button type="button" className={decisionFilter === "panel" ? "chip is-on" : "chip"} data-surface="decision-filter" data-filter="panel" title={lang === "zh" ? "只留 k=100 建议位点，其余变淡" : "Keep k=100 recommended sites, dim the rest"} onClick={() => { setDecisionFilter("panel"); toast(lang === "zh" ? "只留 k=100 面板位点，其余变淡" : "k=100 panel sites only; others dimmed"); }}>
                    {lang === "zh" ? "k=100" : "k=100"}
                  </button>
                </>
              ) : null}
              <button type="button" className="chip" onClick={() => stepMismatch(-1)} aria-label={decisionRows ? (lang === "zh" ? "上一处难位" : "Previous hard site") : lang === "zh" ? "上一处不一致" : "Previous mismatch"}>
                {lang === "zh" ? "上一处" : "Prev"}
              </button>
              <button type="button" className="chip" onClick={() => stepMismatch(1)} aria-label={decisionRows ? (lang === "zh" ? "下一处难位" : "Next hard site") : lang === "zh" ? "下一处不一致" : "Next mismatch"}>
                {lang === "zh" ? "下一处" : "Next"}
              </button>
              <span className="mono hint matrix-tools__jk">
                <Kbd>J</Kbd>
                <Kbd>K</Kbd>
              </span>
              <div className="matrix-legend matrix-legend--full" aria-hidden="true">
                {decisionRows ? (
                  <>
                    <span className="matrix-legend__chip">
                      <span className="cell cell--obs" data-decision="I">I</span>
                      {lang === "zh" ? "可补" : "imputable"}
                    </span>
                    <span className="matrix-legend__chip">
                      <span className="cell cell--obs" data-decision="R">R</span>
                      {lang === "zh" ? "稀有/低可靠" : "rare"}
                    </span>
                    <span className="matrix-legend__chip">
                      <span className="cell cell--obs" data-decision="A">A</span>
                      {lang === "zh" ? "面板里没有" : "absent"}
                    </span>
                    <span className="matrix-legend__chip">
                      <span className="cell cell--obs" data-decision="?">?</span>
                      {lang === "zh" ? "不可评估" : "n/e"}
                    </span>
                  </>
                ) : (
                  <>
                    <span className="matrix-legend__chip">
                      <span className="cell cell--obs">0</span>
                      {lang === "zh" ? "等位 0" : "allele 0"}
                    </span>
                    <span className="matrix-legend__chip">
                      <span className="cell cell--obs">1</span>
                      {lang === "zh" ? "等位 1" : "allele 1"}
                    </span>
                    <span className="matrix-legend__chip">
                      <span className="cell">.</span>
                      {lang === "zh" ? "缺失" : "missing"}
                    </span>
                    <span className="matrix-legend__chip">
                      <span className="cell cell--pred">·</span>
                      {lang === "zh" ? "补全" : "imputed"}
                    </span>
                  </>
                )}
              </div>
              <details className="matrix-legend-pop">
                <summary className="matrix-legend-pop__btn" title={lang === "zh" ? "图例" : "Legend"}>
                  {decisionRows ? (
                    <>
                      <span className="cell cell--obs" data-decision="I">I</span>
                      <span className="cell cell--obs" data-decision="R">R</span>
                      <span className="cell cell--obs" data-decision="A">A</span>
                      <span className="cell cell--obs" data-decision="?">?</span>
                    </>
                  ) : (
                    <>
                      <span className="cell cell--obs">0</span>
                      <span className="cell cell--obs">1</span>
                      <span className="cell">.</span>
                      <span className="cell cell--pred">·</span>
                    </>
                  )}
                  <span className="sr-only">{lang === "zh" ? "图例" : "Legend"}</span>
                </summary>
                <div className="matrix-legend matrix-legend--pop">
                  {decisionRows ? (
                    <>
                      <span className="matrix-legend__chip">
                        <span className="cell cell--obs" data-decision="I">I</span>
                        {lang === "zh" ? "可补" : "imputable"}
                      </span>
                      <span className="matrix-legend__chip">
                        <span className="cell cell--obs" data-decision="R">R</span>
                        {lang === "zh" ? "稀有/低可靠" : "rare"}
                      </span>
                      <span className="matrix-legend__chip">
                        <span className="cell cell--obs" data-decision="A">A</span>
                        {lang === "zh" ? "面板里没有" : "absent"}
                      </span>
                      <span className="matrix-legend__chip">
                        <span className="cell cell--obs" data-decision="?">?</span>
                        {lang === "zh" ? "不可评估" : "n/e"}
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="matrix-legend__chip">
                        <span className="cell cell--obs">0</span>
                        {lang === "zh" ? "等位 0" : "allele 0"}
                      </span>
                      <span className="matrix-legend__chip">
                        <span className="cell cell--obs">1</span>
                        {lang === "zh" ? "等位 1" : "allele 1"}
                      </span>
                      <span className="matrix-legend__chip">
                        <span className="cell">.</span>
                        {lang === "zh" ? "缺失" : "missing"}
                      </span>
                      <span className="matrix-legend__chip">
                        <span className="cell cell--pred">·</span>
                        {lang === "zh" ? "补全" : "imputed"}
                      </span>
                    </>
                  )}
                </div>
              </details>
            </div>
            {filteredRows.length ? (
            <AlleleGrid
              bubbles={matrix.bubbles}
              columnBubbles={matrix.columnBubbles}
              rows={filteredRows}
              selected={hap ?? ""}
              compare={hap2}
              onSelect={pickHaplotype}
              onActivate={setReference}
              selectedColumn={usingGbz ? joinColumn : linkedBubble}
              highlightColumns={highlightColumns}
              onSelectColumn={onSelectColumn}
              onImputeCell={onImputeCell}
              onPickCell={onPickCell}
              onCellInfo={showCell}
              positionColumns={usingGbz}
              describeColumn={describeColumn}
              filled={filled}
              viewMode={viewMode}
              lang={lang}
              onHoverRow={setHoverRow}
              onHoverColumn={setHoverBubble}
              decisionRows={decisionRows}
              decisionSiteMarks={decisionSiteMarks}
              decisionFilter={decisionFilter}
              decisionKeep={decisionKeep}
            />
            ) : (
              <div className="plate plate--empty">
                <p className="mono">{lang === "zh" ? `过滤「${hapFilter}」没有匹配的单倍型` : `No haplotypes match “${hapFilter}”`}</p>
                <button type="button" className="chip" onClick={() => setHapFilter("")}>
                  {lang === "zh" ? "清过滤" : "Clear filter"}
                </button>
              </div>
            )}
            <span id="matrix-end" ref={matrixEnd} tabIndex={-1} className="matrix-end">
              {lang === "zh" ? "矩阵结束" : "End of matrix"}
            </span>
          </div>
        ) : (
          <div className="plate plate--empty mono">{lang === "zh" ? "这个区段没有矩阵。" : "No matrix for this region."}</div>
        )
      ) : bottom === "haps" ? (
        matrixBusy ? (
          <div className="plate plate--empty skel mono">{t(BENCH.loading)}</div>
        ) : filteredRows.length ? (
        <div className="tablewrap" data-surface="hap-table">
          <table className="data-table">
            <thead>
              <tr>
                <th>
                  <button type="button" onClick={() => setHapSort("id")}>
                    id
                  </button>
                </th>
                <th>
                  <button type="button" onClick={() => setHapSort("missing")}>
                    missing
                  </button>
                </th>
                <th>
                  <button type="button" onClick={() => setHapSort("diff")}>
                    n_diff
                  </button>
                </th>
              </tr>
            </thead>
            <tbody>
              {filteredRows.slice(0, 80).map((row) => {
                const ref = hap ? displayRows.find((item) => item.id === hap)?.observed ?? "" : "";
                return (
                  <tr key={row.id} className={row.id === hap ? "is-on" : row.id === hap2 ? "is-compare" : undefined}>
                    <td>
                      <button type="button" className="mono" data-surface="hap-row" onClick={() => pickHaplotype(row.id)}>
                        {row.id}
                      </button>
                    </td>
                    <td className="mono">{missingCount(row.observed)}</td>
                    <td className="mono">{hap ? nDiff(row.observed, ref) : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        ) : (
          <div className="plate plate--empty mono">{t(BENCH.none)}</div>
        )
      ) : bottom === "nodes" ? (
        graphLoading ? (
          <div className="plate plate--empty skel mono">{t(BENCH.loading)}</div>
        ) : graphError ? (
          <div className="plate plate--empty mono">{lang === "zh" ? `${t(BENCH.fetchFailed)}：${graphError}` : `${t(BENCH.fetchFailed)}: ${graphError}`}</div>
        ) : nodeRows.length ? (
        <div className="tablewrap" data-surface="node-table" ref={nodeWin.ref}>
          <table className="data-table">
            <thead>
              <tr>
                {(["id", "bp", "backbone", "gene", "occupancy"] as NodeSort[]).map((key) => (
                  <th key={key}>
                    <button type="button" onClick={() => setNodeSort(key)}>
                      {key}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {nodeWin.start > 0 ? (
                <tr aria-hidden="true">
                  <td colSpan={5} style={{ height: nodeWin.start * 28, padding: 0, border: 0 }} />
                </tr>
              ) : null}
              {nodeRows.slice(nodeWin.start, nodeWin.end).map((row) => (
                <tr key={row.id} className={row.id === selected ? "is-on" : undefined}>
                  <td>
                    <button
                      type="button"
                      className="mono"
                      data-surface="node-row"
                      onClick={() => {
                        onSelectNode(row.id);
                        setZoom("node");
                        setDockOpen(true);
                      }}
                    >
                      {row.id}
                    </button>
                  </td>
                  <td className="mono">{count(row.bp)}</td>
                  <td>{row.backbone ? "Y" : ""}</td>
                  <td>{row.gene}</td>
                  <td className="mono">{row.occupancy ?? "—"}</td>
                </tr>
              ))}
              {nodeWin.end < nodeRows.length ? (
                <tr aria-hidden="true">
                  <td colSpan={5} style={{ height: (nodeRows.length - nodeWin.end) * 28, padding: 0, border: 0 }} />
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
        ) : (
          <div className="plate plate--empty mono">{t(BENCH.none)}</div>
        )
      ) : bottom === "reconcile" ? (
        reconcileLoading ? (
          <div className="plate plate--empty skel mono">{t(BENCH.loading)}</div>
        ) : reconcileError ? (
          <div className="plate plate--empty mono">{lang === "zh" ? `${t(BENCH.fetchFailed)}：${reconcileError}` : `${t(BENCH.fetchFailed)}: ${reconcileError}`}</div>
        ) : reconcileSites.length ? (
          <ul className="site-list" data-surface="reconcile-sites" ref={siteWin.ref}>
            {siteWin.start > 0 ? <li aria-hidden="true" style={{ height: siteWin.start * 30 }} /> : null}
            {reconcileSites.slice(siteWin.start, siteWin.end).map((rec, i) => (
              <li key={`${rec.category}-${rec.pos}-${siteWin.start + i}`}>
                <button type="button" data-surface="reconcile-site" data-pos={String(rec.pos ?? "")} onClick={() => rec.pos != null && jumpToPos(rec.pos)}>
                  <span>{count(rec.pos)}</span>
                  <span className="site-list__cat">
                    <i data-cat={rec.category} aria-hidden="true" />
                    {RECONCILE_CATS.find((cat) => cat.key === rec.category)?.[lang] ?? rec.category}
                  </span>
                  <span className="site-list__alleles">
                    {rec.ref || rec.alt ? `${rec.ref || "—"} → ${rec.alt || "—"}` : ""}
                    {rec.reason ? ` · ${rec.reason}` : ""}
                  </span>
                  <span className="site-list__go">{lang === "zh" ? "跳到图上" : "Show"}</span>
                </button>
              </li>
            ))}
            {siteWin.end < reconcileSites.length ? (
              <li aria-hidden="true" style={{ height: (reconcileSites.length - siteWin.end) * 30 }} />
            ) : null}
          </ul>
        ) : (
          <div className="plate plate--empty mono" data-surface="reconcile-sites">
            {reconcileCat
              ? lang === "zh"
                ? `这一类没有列出的位点${reconcileTotals?.[reconcileCat] != null ? `（JSON 计数 ${reconcileTotals[reconcileCat]}）` : "（JSON 可能截断）"}。`
                : `No listed sites for this category${reconcileTotals?.[reconcileCat] != null ? ` (JSON total ${reconcileTotals[reconcileCat]})` : " (JSON may be clipped)"}.`
              : lang === "zh"
                ? "点一类对账，底栏列出位点。"
                : "Click a reconcile category to list sites."}
          </div>
        )
      ) : bottom === "failures" ? (
        failuresLoading ? (
          <div className="plate plate--empty skel mono">{t(BENCH.loading)}</div>
        ) : failuresError ? (
          <div className="plate plate--empty mono">{lang === "zh" ? `${t(BENCH.fetchFailed)}：${failuresError}` : `${t(BENCH.fetchFailed)}: ${failuresError}`}</div>
        ) : failureRows.length ? (
          <div className="tablewrap" data-surface="failures" data-n={String(failureRows.length)}>
            <p className="mono hint">n={failureRows.length}</p>
            <table className="data-table">
              <thead>
                <tr>
                  <th>pos</th>
                  <th>category</th>
                  <th>ref</th>
                  <th>alt</th>
                  <th>reason</th>
                </tr>
              </thead>
              <tbody>
                {failureRows.map((rec, index) => (
                  <tr key={`${rec.category}-${rec.pos}-${index}`}>
                    <td>
                      <button
                        type="button"
                        className="mono"
                        data-surface="failure-row"
                        data-pos={String(rec.pos ?? "")}
                        onClick={() => rec.pos != null && jumpToPos(rec.pos)}
                      >
                        {rec.pos ?? "—"}
                      </button>
                    </td>
                    <td>{rec.category ?? ""}</td>
                    <td className="mono">{rec.ref ?? ""}</td>
                    <td className="mono">{rec.alt ?? ""}</td>
                    <td>{rec.reason ?? rec.strain ?? rec.error ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="plate plate--empty mono" data-surface="failures" data-n="0">
            {lang === "zh" ? "没有非 match 的对账记录。" : "No non-match reconcile records."}
          </div>
        )
      ) : bottom === "bubbles" ? (
        bubbleRows.length ? (
          <div className="tablewrap" data-surface="bubbles">
            <table className="data-table">
              <thead>
                <tr>
                  <th>id</th>
                  <th>{lang === "zh" ? "层级" : "kind"}</th>
                  <th>members</th>
                </tr>
              </thead>
              <tbody>
                {bubbleRows.map((row) => (
                  <tr key={row.id} className={row.id === linkedBubble ? "is-on" : undefined}>
                    <td>
                      <button
                        type="button"
                        className="mono"
                        data-surface="bubble-row"
                        data-bubble={row.id}
                        onClick={() => onSelectColumn(row.id)}
                      >
                        {row.id}
                      </button>
                    </td>
                    <td>{row.kind}</td>
                    <td className="mono">{row.members}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="plate plate--empty mono">{lang === "zh" ? "这个区段没有气泡 id。" : "No bubble ids for this region."}</div>
        )
      ) : decision ? (
        decision
      ) : barItems.length ? (
        <CompareBars items={barItems} selected={panel === "audit" ? axis : fig} ariaLabel={panel === "audit" ? "M1" : fig} />
      ) : (
        <div className="plate plate--empty skel mono">{t(BENCH.loading)}</div>
      )}
      </div>
    </section>
  );
}
