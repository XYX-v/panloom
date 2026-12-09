import type { Dispatch, SetStateAction } from "react";
import { Pills } from "../app/Explorer";
import type { ZoomLevel } from "../app/prefs";
import { AlleleGrid } from "../charts/AlleleGrid";
import type { DemoRow, MatrixView } from "../charts/AlleleGrid";
import { CompareBars } from "../charts/CompareBars";
import type { BarItem } from "../charts/CompareBars";
import type { Lang } from "../content/copy";
import { BENCH } from "../content/copy";
import { count } from "../data/format";
import { missingCount, nDiff, type HapSort } from "../model/hapStats";
import type { BottomKind, FailureRecord, NodeSort } from "./types";

type TFn = (text: Record<Lang, string>) => string;

function fill(template: { zh: string; en: string }, lang: "zh" | "en", vars: Record<string, string | number>) {
  return Object.entries(vars).reduce((text, [key, value]) => text.replaceAll(`{${key}}`, String(value)), lang === "zh" ? template.zh : template.en);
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
  filled,
  viewMode,
  setHoverRow,
  setHoverBubble,
  matrix,
  graphLoading,
  graphError,
  nodeRows,
  selected,
  onSelectNode,
  setZoom,
  setBottomOpen,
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
  filled: Set<string>;
  viewMode: MatrixView;
  setHoverRow: (id: string | null) => void;
  setHoverBubble: (id: string | null) => void;
  matrix: { bubbles: string[]; columnBubbles: string[] };
  graphLoading: boolean;
  graphError?: string | null;
  nodeRows: { id: string; bp: number; backbone: boolean; gene: string; occupancy: number | null }[];
  selected: string | null;
  onSelectNode: (id: string | null) => void;
  setZoom: (level: ZoomLevel) => void;
  setBottomOpen: (open: boolean) => void;
  setNodeSort: (sort: NodeSort) => void;
  reconcileLoading: boolean;
  reconcileError?: string | null;
  reconcileSites: { category: string; pos?: number; reason?: string }[];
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
}) {
  return (
    <section className="bench__bottom" aria-label={lang === "zh" ? "第二视图" : "Second view"}>
      <div className="bench__bottom-bar">
        <Pills
          legend={lang === "zh" ? "底栏" : "Bottom"}
          value={bottom}
          onChange={setBottom}
          options={[
            { key: "matrix", label: t(BENCH.matrix) },
            { key: "haps", label: t(BENCH.haps) },
            { key: "nodes", label: t(BENCH.nodes) },
            { key: "reconcile", label: t(BENCH.sites) },
            { key: "failures", label: t(BENCH.failures) },
            { key: "bubbles", label: t(BENCH.bubbles) },
            { key: "scores", label: t(BENCH.bars) },
          ]}
        />
      </div>
      {bottom === "matrix" ? (
        matrixBusy ? (
          <div className="plate plate--empty skel mono">{t(BENCH.loading)}</div>
        ) : matrixErr ? (
          <div className="plate plate--empty mono">{lang === "zh" ? `${t(BENCH.fetchFailed)}：${matrixErr}` : `${t(BENCH.fetchFailed)}: ${matrixErr}`}</div>
        ) : displayRows.length ? (
          <div className="matrix-shell">
            <div className="matrix-tools">
              <input
                data-surface="hap-filter"
                value={hapFilter}
                onChange={(event) => setHapFilter(event.target.value)}
                placeholder={lang === "zh" ? "过滤单倍型" : "Filter haplotype"}
                aria-label={lang === "zh" ? "过滤单倍型" : "Filter haplotype"}
              />
              <button
                type="button"
                className={hapFilter === "HG002" || hapFilter.startsWith("HG002") ? "chip is-on" : "chip"}
                data-surface="hap-chip"
                data-chip="HG002"
                onClick={() => setHapFilter("HG002")}
              >
                HG002
              </button>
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
                onClick={() => setCluster((value) => !value)}
              >
                {t(BENCH.cluster)}
              </button>
              <span className="mono hint">{fill(BENCH.shownOf, lang, { n: filteredRows.length, total: displayRows.length })}</span>
            </div>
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
              filled={filled}
              viewMode={viewMode}
              lang={lang}
              onHoverRow={setHoverRow}
              onHoverColumn={setHoverBubble}
            />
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
        <div className="tablewrap" data-surface="node-table">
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
              {nodeRows.slice(0, 400).map((row) => (
                <tr key={row.id} className={row.id === selected ? "is-on" : undefined}>
                  <td>
                    <button
                      type="button"
                      className="mono"
                      data-surface="node-row"
                      onClick={() => {
                        onSelectNode(row.id);
                        setZoom("node");
                        setBottomOpen(true);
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
          <ul className="site-list" data-surface="reconcile-sites">
            {reconcileSites.map((rec) => (
              <li key={`${rec.category}-${rec.pos}`}>
                <button type="button" data-surface="reconcile-site" data-pos={String(rec.pos ?? "")} onClick={() => rec.pos != null && jumpToPos(rec.pos)}>
                  {count(rec.pos)} · {rec.category}
                  {rec.reason ? ` · ${rec.reason}` : ""}
                </button>
              </li>
            ))}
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
      ) : barItems.length ? (
        <CompareBars items={barItems} selected={panel === "audit" ? axis : fig} ariaLabel={panel === "audit" ? "M1" : fig} />
      ) : (
        <div className="plate plate--empty skel mono">{t(BENCH.loading)}</div>
      )}
    </section>
  );
}
