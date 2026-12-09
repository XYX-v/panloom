import type { LayoutRef, MethodKey, RegionId } from "../app/prefs";
import type { Lang } from "../content/copy";
import { BENCH } from "../content/copy";
import { APP_LICENSE, APP_VERSION } from "../data/export";
import { acc, count } from "../data/format";

type TFn = (text: Record<Lang, string>) => string;

export function StatusBar({
  usingGbz,
  region,
  graph,
  packed,
  layoutRef,
  hapCount,
  siteCount,
  thread,
  node,
  gene,
  pooled,
  method,
  t,
}: {
  lang: Lang;
  usingGbz: boolean;
  region: RegionId;
  graph?: { node_count?: number; path_count?: number; reference?: string; start?: number; end?: number } | null;
  packed?: { node_count?: number; path_count?: number } | null;
  layoutRef: LayoutRef;
  hapCount: number;
  siteCount: number;
  thread: string | null;
  node?: { id: string; length: number } | null;
  gene?: { symbol: string } | null;
  pooled?: number | null;
  method: MethodKey;
  t: TFn;
}) {
  return (
    <p className="bench__status mono" data-surface="status">
      <span>{`${APP_VERSION} · ${APP_LICENSE} · 不能用于临床 · not for clinical use`}</span>
      <span>
        {usingGbz
          ? `GBZ · ${graph?.node_count ?? packed?.node_count ?? 0} nodes · ${graph?.path_count ?? packed?.path_count ?? 0} threads · ref=${layoutRef} · threads≠haplotypes · join=GRCh38 pos · SAMPLE not mapped${layoutRef === "CHM13" ? " · CHM13 layout so is not GRCh38" : ""}`
          : region === "ecoli"
            ? `E. coli · ${graph?.node_count ?? 0} nodes · ${graph?.path_count ?? 0} GAF walks`
            : `${region.toUpperCase()} · SV · ${graph?.node_count ?? 0} nodes · path_count ${graph?.path_count ?? 0}`}
        {graph ? ` · ${graph.reference} ${count(graph.start)}–${count(graph.end)}` : ""}
        {hapCount ? ` · ${hapCount} hap` : ""}
        {siteCount ? ` · ${siteCount} sites` : ""}
        {thread ? ` · ${thread}` : ""}
        {node ? ` · selected ${node.id} ${node.length} bp` : ""}
        {gene ? ` · ${gene.symbol}` : ""}
        {pooled != null ? ` · M2 ${method} ${acc(pooled)}` : ""}
      </span>
      {usingGbz ? null : <span>{region === "ecoli" ? t(BENCH.pathNoteEcoli) : t(BENCH.pathNote)}</span>}
    </p>
  );
}
