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
  lang: "zh" | "en";
  onJumpNode: (id: string) => void;
  onJumpCol: (bubble: string) => void;
}) {
  const title =
    kind === "hap" && hap
      ? hap.id
      : kind === "gene" && gene
        ? gene.symbol
        : node
          ? node.id
          : lang === "zh"
            ? "搜 C4A，或点图，或点矩阵一行"
            : "Search C4A, or click the graph, or click a matrix row";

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
          <li className="mono">
            {lang === "zh" ? "观测" : "obs"} {hap.observed}
          </li>
          <li className="mono">
            {lang === "zh" ? "预测" : "pred"} {hap.predicted}
          </li>
          <li>
            {lang === "zh" ? "缺失" : "missing"} {hap.missing}
          </li>
          {compareId ? <li className="mono">{lang === "zh" ? "对照" : "vs"} {compareId}</li> : null}
          {hap.diffs.length ? (
            <li>
              {lang === "zh" ? "差异位点" : "diff sites"}
              <ul className="facts facts--nested">
                {hap.diffs.slice(0, 24).map((diff) => (
                  <li key={`${diff.bubble}-${diff.col}`}>
                    <button type="button" className="mono" onClick={() => onJumpCol(diff.bubble)}>
                      {diff.col + 1} {diff.observed}→{diff.predicted}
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
          {gene ? <li>{gene.symbol}</li> : null}
          {bubble ? <li className="mono">{bubble}</li> : null}
        </ul>
      ) : (
        <p className="hint">{lang === "zh" ? "搜 C4A，或点图，或点矩阵一行" : "Search C4A, or click the graph, or click a matrix row"}</p>
      )}
    </aside>
  );
}
