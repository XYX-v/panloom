import type { ColorMode, GraphKind, LayoutRef, MaskPct, MethodKey, PanelId, RegionId, ZoomLevel } from "../app/prefs";
import type { MatrixView } from "../charts/AlleleGrid";
import type { Lang } from "../content/copy";
import { BENCH } from "../content/copy";
import type { CaseDone, CaseStep } from "../model/demo";
import type { HapSort } from "../model/hapStats";
import { ActivityRail } from "./rail/ActivityRail";
import { AuditSection } from "./rail/AuditSection";
import { DataSection } from "./rail/DataSection";
import { ExportSection } from "./rail/ExportSection";
import { HapsSection } from "./rail/HapsSection";
import { LayersSection } from "./rail/LayersSection";
import { ModelsSection } from "./rail/ModelsSection";
import { railLabel } from "./rail/meta";
import { TasksSection } from "./rail/TasksSection";
import type { Axis, BottomKind, FigKey } from "./types";
import { useBenchUi } from "./ui/benchUi";
import { Icon } from "./ui/Icon";

export { ActivityRail };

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
  thread,
  thread2,
  hap,
  hap2,
  usingGbz,
  threads,
  threadFilter,
  setThreadFilter,
  pickThread,
  pickHaplotype,
  setHap,
  setHap2,
  hapRows,
  hapFilter,
  setHapFilter,
  hapSort,
  setHapSort,
  cluster,
  setCluster,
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
  figDeployed,
  exportPng,
  exportSvg,
  exportCsv,
  exportSession,
  exportCmd,
  copyView,
  copied,
  copiedView,
  layoutRef,
  setLayoutRef,
  canSwitchRef,
  graphStats,
  hapCount,
  siteCount,
  caseDone,
  stepNow,
  allDone,
  status,
  onStartFork,
  onStartCompare,
  onStartReconcile,
  onResetCase,
  jumpToPos,
  reconcileSites,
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
  thread: string | null;
  thread2: string | null;
  hap: string | null;
  hap2: string | null;
  usingGbz: boolean;
  threads: string[];
  threadFilter: string;
  setThreadFilter: (value: string) => void;
  pickThread: (id: string) => void;
  pickHaplotype: (id: string) => void;
  setHap: (id: string | null) => void;
  setHap2: (id: string | null) => void;
  hapRows: { id: string; missing: number }[];
  hapFilter: string;
  setHapFilter: (value: string) => void;
  hapSort: HapSort;
  setHapSort: (sort: HapSort) => void;
  cluster: boolean;
  setCluster: (value: boolean) => void;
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
  figDeployed: Partial<Record<FigKey, boolean>>;
  exportPng: () => void;
  exportSvg: () => void;
  exportCsv: () => void;
  exportSession: () => void;
  exportCmd: () => void | Promise<void>;
  copyView: () => void | Promise<void>;
  copied: boolean;
  copiedView?: boolean;
  layoutRef: LayoutRef;
  setLayoutRef: (ref: LayoutRef) => void;
  canSwitchRef: boolean;
  graphStats: { nodes?: number; edges?: number; paths?: number; reference?: string; start?: number; end?: number };
  hapCount: number;
  siteCount: number;
  caseDone: CaseDone;
  stepNow: CaseStep;
  allDone: boolean;
  status: string;
  onStartFork: () => void;
  onStartCompare: () => void;
  onStartReconcile: () => void;
  onResetCase: () => void;
  jumpToPos: (pos: number) => void;
  reconcileSites: { pos?: number; ref?: string; alt?: string; category?: string }[];
}) {
  const rail = useBenchUi((s) => s.rail);
  const setSideOpen = useBenchUi((s) => s.setSideOpen);
  const title = railLabel(rail, lang);

  return (
    <aside className="bench__side wb-side" data-guide="side" aria-label={title}>
      <header className="wb-side__head">
        <h2 className="wb-side__title">{title}</h2>
        <button type="button" className="wb-icon-btn" aria-label={t(BENCH.collapse)} onClick={() => setSideOpen(false)}>
          <Icon name="panel-left" size={16} />
        </button>
      </header>
      <div className="wb-side__body">
        {rail === "tasks" ? (
          <TasksSection
            lang={lang}
            t={t}
            caseDone={caseDone}
            stepNow={stepNow}
            allDone={allDone}
            status={status}
            onStartFork={onStartFork}
            onStartCompare={onStartCompare}
            onStartReconcile={onStartReconcile}
            onResetCase={onResetCase}
          />
        ) : null}
        {rail === "data" ? (
          <DataSection
            lang={lang}
            t={t}
            region={region}
            changeRegion={changeRegion}
            graphKind={graphKind}
            setGraphKind={setGraphKind}
            setSelected={setSelected}
            setThread={setThread}
            setThread2={setThread2}
            setZoom={setZoom}
            layoutRef={layoutRef}
            setLayoutRef={setLayoutRef}
            canSwitchRef={canSwitchRef}
            graphStats={graphStats}
            hapCount={hapCount}
            siteCount={siteCount}
          />
        ) : null}
        {rail === "layers" ? (
          <LayersSection
            lang={lang}
            t={t}
            activeColor={activeColor}
            setColor={setColor}
            disableReason={disableReason}
            color={color}
            zoom={zoom}
            applyLevel={applyLevel}
          />
        ) : null}
        {rail === "haps" ? (
          <HapsSection
            lang={lang}
            t={t}
            usingGbz={usingGbz}
            region={region}
            threads={threads}
            threadFilter={threadFilter}
            setThreadFilter={setThreadFilter}
            thread={thread}
            thread2={thread2}
            hap={hap}
            hap2={hap2}
            hapRows={hapRows}
            hapFilter={hapFilter}
            setHapFilter={setHapFilter}
            hapSort={hapSort}
            setHapSort={setHapSort}
            cluster={cluster}
            setCluster={setCluster}
            pickThread={pickThread}
            pickHaplotype={pickHaplotype}
            setThread={setThread}
            setThread2={setThread2}
            setHap={setHap}
            setHap2={setHap2}
          />
        ) : null}
        {rail === "models" ? (
          <ModelsSection
            lang={lang}
            t={t}
            panel={panel}
            method={method}
            setMethod={setMethod}
            setPanel={setPanel}
            setBottom={setBottom}
            mask={mask}
            setMask={setMask}
            rareLoses={rareLoses}
            rareV2={rareV2}
            rareNn={rareNn}
            rareN={rareN}
            viewMode={viewMode}
            setViewMode={setViewMode}
            masks={masks}
            maskKey={maskKey}
            axis={axis}
            setAxis={setAxis}
            fig={fig}
            setFig={setFig}
            figDeployed={figDeployed}
            region={region}
          />
        ) : null}
        {rail === "audit" ? (
          <AuditSection
            lang={lang}
            reconcileCat={reconcileCat}
            pickReconcile={pickReconcile}
            reconcileTotals={reconcileTotals}
            reconcileSites={reconcileSites}
            jumpToPos={jumpToPos}
          />
        ) : null}
        {rail === "export" ? (
          <ExportSection
            lang={lang}
            t={t}
            region={region}
            exportPng={exportPng}
            exportSvg={exportSvg}
            exportCsv={exportCsv}
            exportSession={exportSession}
            exportCmd={exportCmd}
            copyView={copyView}
            copied={copied}
            copiedView={copiedView ?? false}
          />
        ) : null}
      </div>
    </aside>
  );
}
