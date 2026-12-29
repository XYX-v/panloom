import type { LayoutRef, MethodKey, RegionId } from "../app/prefs";
import type { Lang } from "../content/copy";
import { BENCH } from "../content/copy";
import { APP_LICENSE, APP_VERSION } from "../data/export";
import { acc, count } from "../data/format";
import { Icon } from "./ui/Icon";
import { useToasts } from "./ui/toast";

type TFn = (text: Record<Lang, string>) => string;

export function StatusBar({
  lang,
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
  hap,
  pooled,
  pooledAll,
  decisionCounts,
  maskPct,
  method,
  m2Deployed,
  inspectorOpen,
  onToggleInspector,
  t,
}: {
  lang: Lang;
  usingGbz: boolean;
  region: RegionId;
  graph?: { node_count?: number; edge_count?: number; path_count?: number; reference?: string; start?: number; end?: number } | null;
  packed?: { node_count?: number; path_count?: number } | null;
  layoutRef: LayoutRef;
  hapCount: number;
  siteCount: number;
  thread: string | null;
  node?: { id: string; length: number } | null;
  gene?: { symbol: string } | null;
  hap?: string | null;
  pooled?: number | null;
  pooledAll?: number | null;
  decisionCounts?: { I: number; R: number; A: number; "?": number } | null;
  maskPct?: string | null;
  method: MethodKey;
  m2Deployed: boolean;
  inspectorOpen: boolean;
  onToggleInspector: () => void;
  t: TFn;
}) {
  const nodes = graph?.node_count ?? packed?.node_count ?? 0;
  const edges = graph?.edge_count ?? 0;
  const paths = graph?.path_count ?? packed?.path_count ?? 0;
  // "GRCh38#0#chr6:…" reads as noise; show assembly and chromosome only.
  const [assembly = "", , contig = ""] = (graph?.reference ?? "").split("#");
  const where = contig ? `${assembly} ${contig.split(":")[0]}` : assembly;
  const coords = graph ? `${where}:${count(graph.start)}–${count(graph.end)}` : region.toUpperCase();
  const selected = node ? `${node.id} ${node.length} bp` : hap ? hap : thread ? thread : gene ? gene.symbol : "";
  const decision =
    decisionCounts == null
      ? null
      : lang === "zh"
        ? `${region.toUpperCase()} · 可补 ${count(decisionCounts.I)} · 稀有 ${count(decisionCounts.R)} · 缺 ${count(decisionCounts.A)} · ? ${count(decisionCounts["?"])}`
        : `${region.toUpperCase()} · imputable ${count(decisionCounts.I)} · rare ${count(decisionCounts.R)} · absent ${count(decisionCounts.A)} · n/e ${count(decisionCounts["?"])}`;
  const m2 =
    pooled == null && pooledAll == null
      ? null
      : lang === "zh"
        ? `M2 · ${method}${maskPct && pooled != null ? ` · 遮蔽 ${maskPct}% ${acc(pooled)}` : ""}${pooledAll != null ? ` · 合池 ${acc(pooledAll)}` : ""}`
        : `M2 · ${method}${maskPct && pooled != null ? ` · mask ${maskPct}% ${acc(pooled)}` : ""}${pooledAll != null ? ` · pooled ${acc(pooledAll)}` : ""}`;
  const last = useToasts((s) => s.last);
  const caveat = lang === "zh" ? BENCH.notClinical.zh : BENCH.notClinical.en;
  const m2Title = !m2
    ? ""
    : m2Deployed
      ? lang === "zh"
        ? `${m2} · 已部署`
        : `${m2} · deployed`
      : lang === "zh"
        ? `${m2} · 未部署`
        : `${m2} · not deployed`;

  return (
    <p className="bench__status mono" data-surface="status" data-guide="status">
      <span className="bench__status-left">
        <span className="bench__caveat" title={`${caveat} · SAMPLE not mapped`}>{caveat}</span>
        {last ? (
          <span className="bench__status-flash" data-surface="status-flash" title={last}>
            {lang === "zh" ? `刚才 · ${last}` : `Just now · ${last}`}
          </span>
        ) : null}
        <span title={coords}>{coords}</span>
        {selected ? (
          <span className="bench__status-chip" title={selected}>
            {lang === "zh" ? `选中 ${selected}` : `Selected ${selected}`}
          </span>
        ) : null}
      </span>
      <span className="bench__status-right">
        {decision ? (
          <span data-surface="status-decision" title={lang === "zh" ? `${decision} · 单点留出 attention_v2 · 不是临床结论 · 合池稀有 0.495 不是这组数` : `${decision} · single-site attention_v2 · not clinical · pooled rare 0.495 is not this set`}>
            {decision}
          </span>
        ) : null}
        {m2 ? (
          <span className="bench__m2" title={m2Title}>
            <span className={m2Deployed ? "bench__m2-dot is-on" : "bench__m2-dot"} aria-hidden="true" />
            {m2}
          </span>
        ) : null}
        <span className="bench__status-extra">{lang === "zh" ? `${count(nodes)} 节点` : `${count(nodes)} nodes`}</span>
        <span className="bench__status-extra">{lang === "zh" ? `${count(edges)} 边` : `${count(edges)} edges`}</span>
        <span className="bench__status-extra" title={usingGbz ? "GBWT threads" : "path_count"}>{usingGbz ? `${paths} threads` : `path_count ${paths}`}</span>
        {hapCount ? <span className="bench__status-extra">{lang === "zh" ? `${hapCount} 单倍型` : `${hapCount} haplotypes`}</span> : null}
        {siteCount ? <span className="bench__status-extra">{lang === "zh" ? `${count(siteCount)} 位点` : `${count(siteCount)} sites`}</span> : null}
        {usingGbz ? <span className="bench__status-extra" title="threads≠haplotypes · join=GRCh38 pos · SAMPLE not mapped">SAMPLE not mapped</span> : null}
        <span className="bench__status-extra" title={`${APP_VERSION} ${APP_LICENSE}`}>{`${APP_VERSION} · ${APP_LICENSE}`}</span>
        <button
          type="button"
          className="bench__status-inspect"
          aria-pressed={inspectorOpen}
          aria-label={inspectorOpen ? (lang === "zh" ? "收起详情" : "Collapse inspector") : lang === "zh" ? "展开详情" : "Expand inspector"}
          title={inspectorOpen ? (lang === "zh" ? "收起详情" : "Collapse inspector") : lang === "zh" ? "展开详情" : "Expand inspector"}
          onClick={onToggleInspector}
        >
          <Icon name="panel-right" size={12} />
        </button>
      </span>
      <span className="sr-only">
        {usingGbz
          ? `GBZ · ${nodes} nodes · ${paths} threads · ref=${layoutRef} · threads≠haplotypes · join=GRCh38 pos · SAMPLE not mapped${layoutRef === "CHM13" ? " · CHM13 layout so is not GRCh38" : ""}`
          : region === "ecoli"
            ? `E. coli · ${nodes} nodes · ${paths} GAF walks`
            : `${region.toUpperCase()} · SV · ${nodes} nodes · path_count ${paths}`}
        {graph ? ` · ${graph.reference} ${count(graph.start)}–${count(graph.end)}` : ""}
        {` · ${APP_LICENSE} · 不能用于临床 · not for clinical use`}
        {usingGbz ? "" : ` · ${region === "ecoli" ? t(BENCH.pathNoteEcoli) : t(BENCH.pathNote)}`}
      </span>
    </p>
  );
}
