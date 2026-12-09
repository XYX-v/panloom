import { AppLink } from "../app/AppLink";
import { Field, Pills } from "../app/Explorer";
import { PATHS } from "../app/paths";
import { hasWalks, isColorMode, isGraphKind, MASKS, METHODS, REGIONS } from "../app/prefs";
import type { ColorMode, GraphKind, MaskPct, MethodKey, PanelId, RegionId, ZoomLevel } from "../app/prefs";
import type { MatrixView } from "../charts/AlleleGrid";
import { MaskCurve } from "../charts/MaskCurve";
import type { Lang } from "../content/copy";
import { BENCH } from "../content/copy";
import { acc, count } from "../data/format";
import { COLORS, FIGURES, RECONCILE_CATS } from "./constants";
import type { Axis, BottomKind, FigKey } from "./types";

type TFn = (text: Record<Lang, string>) => string;

export function SidePanel({
  lang,
  t,
  panel,
  region,
  changeRegion,
  graphKind,
  setGraphKind,
  setSelected,
  setThread,
  setThread2,
  setZoom,
  activeColor,
  setColor,
  disableReason,
  color,
  reconcileCat,
  pickReconcile,
  reconcileTotals,
  selected,
  thread,
  thread2,
  hap,
  usingGbz,
  threads,
  threadFilter,
  setThreadFilter,
  shownThreads,
  pickThread,
  zoom,
  applyLevel,
  method,
  setMethod,
  setPanel,
  setBottom,
  mask,
  setMask,
  rareLoses,
  rareV2,
  rareNn,
  rareN,
  viewMode,
  setViewMode,
  masks,
  maskKey,
  axis,
  setAxis,
  fig,
  setFig,
  exportPng,
  exportSvg,
  exportCsv,
  exportSession,
  exportCmd,
  copied,
}: {
  lang: Lang;
  t: TFn;
  panel: PanelId;
  region: RegionId;
  changeRegion: (next: RegionId) => void;
  graphKind: GraphKind;
  setGraphKind: (kind: GraphKind) => void;
  setSelected: (id: string | null) => void;
  setThread: (id: string | null) => void;
  setThread2: (id: string | null) => void;
  setZoom: (level: ZoomLevel) => void;
  activeColor: ColorMode;
  setColor: (color: ColorMode) => void;
  disableReason: Partial<Record<ColorMode, string>>;
  color: ColorMode;
  reconcileCat: string | null;
  pickReconcile: (cat: string) => void;
  reconcileTotals?: Record<string, number>;
  selected: string | null;
  thread: string | null;
  thread2: string | null;
  hap: string | null;
  usingGbz: boolean;
  threads: string[];
  threadFilter: string;
  setThreadFilter: (value: string) => void;
  shownThreads: string[];
  pickThread: (id: string) => void;
  zoom: ZoomLevel;
  applyLevel: (level: ZoomLevel) => void;
  method: MethodKey;
  setMethod: (method: MethodKey) => void;
  setPanel: (panel: PanelId) => void;
  setBottom: (bottom: BottomKind) => void;
  mask: MaskPct;
  setMask: (mask: MaskPct) => void;
  rareLoses: boolean;
  rareV2?: number;
  rareNn?: number;
  rareN?: number;
  viewMode: MatrixView;
  setViewMode: (view: MatrixView) => void;
  masks?: Record<string, Record<string, number>>;
  maskKey: string;
  axis: Axis;
  setAxis: (axis: Axis) => void;
  fig: FigKey;
  setFig: (fig: FigKey) => void;
  exportPng: () => void;
  exportSvg: () => void;
  exportCsv: () => void;
  exportSession: () => void;
  exportCmd: () => void;
  copied: boolean;
}) {
  return (
    <aside className="bench__side" aria-label={lang === "zh" ? "控件" : "Controls"}>
      <div className={panel === "look" ? "bench__block is-focus" : "bench__block"} data-block="region">
        <Field label={lang === "zh" ? "区段" : "Region"}>
          <select value={region} onChange={(event) => changeRegion(event.target.value as RegionId)}>
            {REGIONS.map((item) => (
              <option key={item.id} value={item.id}>
                {lang === "zh" ? item.zh : item.en}
              </option>
            ))}
          </select>
        </Field>
        {region !== "ecoli" && hasWalks(region) ? (
          <Pills
            legend={lang === "zh" ? "图" : "Graph"}
            value={graphKind}
            onChange={(next) => {
              if (isGraphKind(next)) {
                setGraphKind(next);
                setSelected(null);
                setThread(null);
                setThread2(null);
                setZoom("overview");
              }
            }}
            options={[
              { key: "gbz", label: t(BENCH.graphGbz) },
              { key: "sv", label: t(BENCH.graphSv) },
            ]}
          />
        ) : null}
        <Pills
          legend={lang === "zh" ? "着色" : "ColorBy"}
          value={activeColor}
          onChange={(next) => {
            if (isColorMode(next)) setColor(next);
          }}
          options={COLORS.map((item) => ({
            key: item.key,
            label: lang === "zh" ? item.zh : item.en,
            disabled: Boolean(disableReason[item.key]),
            title: disableReason[item.key],
          }))}
        />
        {disableReason[color] ? <p className="hint">{disableReason[color]}</p> : null}
        <div className="reconcile-cats" data-surface="reconcile-cats">
          {RECONCILE_CATS.map((item) => (
            <button
              key={item.key}
              type="button"
              className={reconcileCat === item.key ? "is-on" : undefined}
              data-surface="reconcile-cat"
              data-cat={item.key}
              onClick={() => pickReconcile(item.key)}
            >
              {lang === "zh" ? item.zh : item.en}
              {reconcileTotals?.[item.key] != null ? ` ${reconcileTotals[item.key]}` : ""}
            </button>
          ))}
        </div>
      </div>

      <div className="bench__block" data-block="filter">
        <p className="mono hint">{selected ?? thread ?? hap ?? (lang === "zh" ? "搜 C4A，或点图，或点矩阵一行" : "Search C4A, click graph, or a row")}</p>
        {usingGbz && threads.length ? (
          <div data-block="threads">
            <span className="field-label">{t(BENCH.threads)}</span>
            <input
              data-surface="thread-filter"
              value={threadFilter}
              onChange={(event) => setThreadFilter(event.target.value)}
              placeholder="thread_0"
              aria-label={t(BENCH.threads)}
            />
            <div className="thread-list" data-surface="thread-picker">
              {shownThreads.map((name) => (
                <button
                  key={name}
                  type="button"
                  className={name === thread || name === thread2 ? "is-on" : undefined}
                  data-surface="thread-row"
                  data-thread={name}
                  onClick={() => pickThread(name)}
                >
                  {name}
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </div>

      <div className={panel === "look" ? "bench__block is-focus" : "bench__block"} data-block="zoom">
        <Pills
          legend={lang === "zh" ? "级别" : "Zoom"}
          value={zoom}
          onChange={(level) => applyLevel(level)}
          options={[
            { key: "overview", label: lang === "zh" ? "总览" : "Overview" },
            { key: "chain", label: lang === "zh" ? "链" : "Chain" },
            { key: "bubble", label: lang === "zh" ? "气泡" : "Bubble" },
            { key: "node", label: lang === "zh" ? "节点" : "Node" },
          ]}
        />
      </div>

      <div className={panel === "impute" ? "bench__block is-focus" : "bench__block"} data-block="impute">
        <Pills
          legend={lang === "zh" ? "M2 方法" : "M2 method"}
          value={method}
          onChange={(next: MethodKey) => {
            setMethod(next);
            setPanel("impute");
            setBottom("matrix");
          }}
          options={METHODS.map((item) => ({ key: item.key, label: lang === "zh" ? item.zh : item.en }))}
        />
        <Pills
          legend={lang === "zh" ? "遮蔽" : "Mask"}
          value={mask}
          onChange={(next: MaskPct) => {
            setMask(next);
            setPanel("impute");
          }}
          options={MASKS.map((item) => ({ key: item.pct, label: `${item.pct}%` }))}
        />
        {rareLoses ? (
          <p className="warn hint">
            {lang === "zh"
              ? `稀有位点注意力 v2 ${acc(rareV2)} 输给最近邻 ${acc(rareNn)}（n=${count(rareN)}）。`
              : `Rare sites: attention v2 ${acc(rareV2)} loses to NN ${acc(rareNn)} (n=${count(rareN)}).`}
          </p>
        ) : null}
        <Pills
          legend={lang === "zh" ? "矩阵" : "Matrix"}
          value={viewMode}
          onChange={(next: MatrixView) => {
            setViewMode(next);
            setPanel("impute");
            setBottom("matrix");
          }}
          options={[
            { key: "observed", label: t(BENCH.observedOnly) },
            { key: "imputed", label: t(BENCH.withImpute) },
          ]}
        />
        {masks ? <MaskCurve masks={masks} method={method} maskKey={maskKey} /> : null}
      </div>

      <div className={panel === "audit" ? "bench__block is-focus" : "bench__block"} data-block="audit">
        <Pills
          legend={lang === "zh" ? "M1 审计轴" : "M1 audit axis"}
          value={axis}
          onChange={(next: Axis) => {
            setAxis(next);
            setPanel("audit");
            setBottom("scores");
          }}
          options={[
            { key: "freq", label: lang === "zh" ? "队列频率" : "Cohort frequency" },
            { key: "type", label: "indel / SNV" },
          ]}
        />
      </div>

      <div className={panel === "results" ? "bench__block is-focus" : "bench__block"} data-block="results">
        <span className="field-label">{lang === "zh" ? "结果图" : "Result figure"}</span>
        <ul className="endpoints">
          {FIGURES.map((item) => (
            <li key={item.key}>
              <button
                type="button"
                className={item.key === fig ? "is-on" : undefined}
                onClick={() => {
                  setFig(item.key);
                  setPanel("results");
                  setBottom("scores");
                }}
              >
                {lang === "zh" ? item.zh : item.en}
              </button>
            </li>
          ))}
        </ul>
      </div>

      <div className="bench__block" data-block="download">
        <span className="field-label">{lang === "zh" ? "导出" : "Export"}</span>
        <div className="explorer__downloads">
          <button type="button" className="btn btn--quiet" data-surface="export-png" onClick={exportPng}>
            PNG
          </button>
          <button type="button" className="btn btn--quiet" data-surface="export-svg" onClick={exportSvg}>
            SVG
          </button>
          <button type="button" className="btn btn--quiet" data-surface="export-csv" onClick={exportCsv}>
            CSV
          </button>
          <button type="button" className="btn btn--quiet" data-surface="export-session" onClick={exportSession}>
            {t(BENCH.exportSession)}
          </button>
          <button type="button" className="btn btn--quiet" data-surface="export-cmd" onClick={() => void exportCmd()}>
            {copied ? (lang === "zh" ? "已复制" : "Copied") : "eval-m2"}
          </button>
          <AppLink className="btn btn--quiet" to={PATHS.data}>
            API
          </AppLink>
        </div>
      </div>
    </aside>
  );
}
