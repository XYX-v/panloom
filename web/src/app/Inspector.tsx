import { copyText } from "../data/export";
import { count } from "../data/format";
import type { InspectKind } from "./prefs";

export interface InspectorNode {
  id: string;
  length: number;
  so: number | null;
  occupancy?: number;
  backbone: boolean;
  preview?: string;
}

export interface InspectorGene {
  symbol: string;
  start?: number;
  end?: number;
  backbone?: string[];
}

export interface InspectorHap {
  id: string;
  observed: string;
  predicted: string;
  missing: number;
  diffs: { col: number; bubble: string; observed: string; predicted: string }[];
}

export function Inspector({
  kind,
  node,
  hap,
  gene,
  neighbours,
  bubble,
  compareId,
  geneSymbols,
  m1Score,
  thread,
  loading,
  error,
  lang,
  onJumpNode,
  onJumpCol,
}: {
  kind: InspectKind | null;
  node?: InspectorNode;
  hap?: InspectorHap | null;
  gene?: InspectorGene | null;
  neighbours: { ins: string[]; outs: string[] };
  bubble?: string | null;
  compareId?: string | null;
  geneSymbols?: string[];
  m1Score?: number | null;
  thread?: string | null;
  loading?: boolean;
  error?: string | null;
  lang: "zh" | "en";
  onJumpNode: (id: string) => void;
  onJumpCol: (bubble: string) => void;
}) {
  const empty = lang === "zh" ? "点图上的节点、底栏一行，或搜索 C4A" : "Click a graph node, a matrix row, or search C4A";
  const hapTitle =
    kind === "hap" && hap ? (compareId ? `${hap.id} vs ${compareId}` : hap.id) : null;
  const title =
    hapTitle ??
    (kind === "gene" && gene
      ? gene.symbol
      : node
        ? node.id
        : loading
          ? lang === "zh"
            ? "加载中…"
            : "Loading…"
          : lang === "zh"
            ? "选中详情"
            : "Selection");

  async function copyId(id: string) {
    await copyText(id);
  }

  return (
    <aside className="bench__detail" aria-label={lang === "zh" ? "选中详情" : "Selection"} data-inspect={kind ?? ""}>
      <h2>{title}</h2>
      {kind === "hap" && hap ? (
        <ul className="facts">
          <li>
            <button type="button" className="btn btn--quiet" data-surface="copy-id" onClick={() => void copyId(hap.id)}>
              {lang === "zh" ? "复制 id" : "Copy id"}
            </button>
          </li>
          <li>
            {lang === "zh" ? "缺失" : "missing"} {hap.missing}
          </li>
          {compareId ? <li className="mono">{lang === "zh" ? "对照" : "vs"} {compareId}</li> : null}
          <li className="mono">
            {lang === "zh" ? "观测" : "obs"} {hap.observed.slice(0, 24)}
            {hap.observed.length > 24 ? "…" : ""}
          </li>
          <li className="mono">
            {lang === "zh" ? "预测" : "pred"} {hap.predicted.slice(0, 24)}
            {hap.predicted.length > 24 ? "…" : ""}
          </li>
          {hap.diffs.length ? (
            <li>
              {lang === "zh" ? "差异位点" : "diff sites"}
              <ul className="facts facts--nested">
                {hap.diffs.slice(0, 24).map((diff) => (
                  <li key={`${diff.bubble}-${diff.col}`}>
                    <button type="button" className="mono" onClick={() => onJumpCol(diff.bubble)}>
                      {lang === "zh"
                        ? `列 ${diff.col + 1} · ${hap.id} ${diff.observed} · ${compareId ?? "pred"} ${diff.predicted}`
                        : `col ${diff.col + 1} · ${hap.id} ${diff.observed} · ${compareId ?? "pred"} ${diff.predicted}`}
                    </button>
                  </li>
                ))}
              </ul>
            </li>
          ) : (
            <li className="hint">{lang === "zh" ? "与对照无观测差异。" : "No observed differences versus compare."}</li>
          )}
        </ul>
      ) : kind === "gene" && gene ? (
        <ul className="facts">
          <li>
            <button type="button" className="btn btn--quiet" data-surface="copy-id" onClick={() => void copyId(gene.symbol)}>
              {lang === "zh" ? "复制 id" : "Copy id"}
            </button>
          </li>
          {gene.start != null && gene.end != null ? (
            <li className="mono">
              {count(gene.start)}–{count(gene.end)}
            </li>
          ) : null}
          <li>
            {lang === "zh" ? "主干节点" : "backbone nodes"}
            <ul className="facts facts--nested">
              {(gene.backbone ?? []).map((id) => (
                <li key={id}>
                  <button type="button" className="mono" onClick={() => onJumpNode(id)}>
                    {id}
                  </button>
                </li>
              ))}
            </ul>
          </li>
        </ul>
      ) : node ? (
        <ul className="facts">
          <li>
            {count(node.length)} bp
            {node.occupancy != null ? ` · occ=${node.occupancy}` : ""}
            {node.backbone ? (lang === "zh" ? " · 主干" : " · backbone") : ""}
          </li>
          {node.so != null ? (
            <li className="mono">
              {count(node.so)}–{count(node.so + node.length)}
                      {!node.backbone ? (lang === "zh" ? " · 插值 so" : " · interpolated so") : ""}
            </li>
          ) : null}
          <li>
            <button type="button" className="btn btn--quiet" data-surface="copy-id" onClick={() => void copyId(node.id)}>
              {lang === "zh" ? "复制 id" : "Copy id"}
            </button>
          </li>
          {node.preview ? (
            <li>
              <button type="button" className="seq" data-surface="seq-preview" onClick={() => void copyId(node.preview ?? "")} title={lang === "zh" ? "复制序列" : "Copy sequence"}>
                {node.preview}
              </button>
            </li>
          ) : null}
          <li>
            in{" "}
            {neighbours.ins.length
              ? neighbours.ins.map((id) => (
                  <button key={id} type="button" className="mono neighbour" onClick={() => onJumpNode(id)}>
                    {id}
                  </button>
                ))
              : "0"}
          </li>
          <li>
            out{" "}
            {neighbours.outs.length
              ? neighbours.outs.map((id) => (
                  <button key={id} type="button" className="mono neighbour" onClick={() => onJumpNode(id)}>
                    {id}
                  </button>
                ))
              : "0"}
          </li>
          {(geneSymbols ?? []).length ? <li>{(geneSymbols ?? []).join(" · ")}</li> : gene ? <li>{gene.symbol}</li> : null}
          {m1Score != null ? (
            <li className="mono" data-surface="m1-score">
              M1 {m1Score}
            </li>
          ) : (
            <li className="hint" data-surface="m1-score">
              {lang === "zh" ? "本节点无预计算分数" : "no precomputed score for this node"}
            </li>
          )}
          {bubble ? <li className="mono">{bubble}</li> : null}
        </ul>
      ) : error ? (
        <p className="hint">{lang === "zh" ? `加载失败：${error}` : `Fetch failed: ${error}`}</p>
      ) : loading ? (
        <p className="hint skel">{lang === "zh" ? "加载中…" : "Loading…"}</p>
      ) : thread ? (
        <ul className="facts">
          <li className="mono">{thread}</li>
          <li className="hint">
            {lang === "zh" ? "GBWT 走法，不是样本名。SAMPLE 未映射。" : "GBWT walk, not a sample name. SAMPLE not mapped."}
          </li>
        </ul>
      ) : (
        <p className="hint">{empty}</p>
      )}
    </aside>
  );
}
