import { useState, type ReactNode } from "react";
import { copyText } from "../../data/export";
import { acc, ci, count } from "../../data/format";
import type { DecisionInspect } from "../types";
import type { Lang } from "../../content/copy";
import type { InspectKind } from "../../app/prefs";
import { Chip, EmptyState, Icon, toast, useBenchUi } from "../ui";
import { IX, tx } from "./copy";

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

export interface ColumnAlleles {
  id: string;
  alleles: { allele: string; n: number }[];
}

async function copyWithToast(text: string, lang: Lang): Promise<void> {
  const ok = await copyText(text);
  toast(ok ? tx(IX.copied, lang) : tx(IX.copyFail, lang), ok ? "ok" : "warn");
}

function Kv({ k, children }: { k: string; children: ReactNode }) {
  return (
    <div className="wb-inspect__row">
      <dt className="wb-inspect__k">{k}</dt>
      <dd className="wb-inspect__v">{children}</dd>
    </div>
  );
}

function NeighbourChips({
  ids,
  onJump,
  moreLabel,
}: {
  ids: string[];
  onJump: (id: string) => void;
  moreLabel: string;
}) {
  const [open, setOpen] = useState(false);
  const shown = open ? ids : ids.slice(0, 8);
  const extra = ids.length - shown.length;
  if (!ids.length) return <span className="wb-inspect__hint">0</span>;
  return (
    <div className="wb-inspect__chips">
      {shown.map((id) => (
        <Chip key={id} onClick={() => onJump(id)}>
          <span className="mono">{id}</span>
        </Chip>
      ))}
      {extra > 0 ? (
        <Chip onClick={() => setOpen(true)}>
          {moreLabel} +{extra}
        </Chip>
      ) : null}
    </div>
  );
}

function SeqPreview({ label, value, lang }: { label: string; value: string; lang: Lang }) {
  const [open, setOpen] = useState(false);
  const short = value.slice(0, 24);
  const clipped = value.length > 24;
  return (
    <Kv k={label}>
      <div className="wb-inspect__actions">
        <span className="mono">
          {open ? value : `${short}${clipped ? "…" : ""}`}
        </span>
        {clipped ? (
          <button type="button" className="wb-inspect__btn" onClick={() => setOpen((v) => !v)}>
            {open ? tx(IX.collapse, lang) : tx(IX.expand, lang)}
          </button>
        ) : null}
        {value ? (
          <button type="button" className="wb-inspect__btn" onClick={() => void copyWithToast(value, lang)}>
            <Icon name="copy" size={14} />
            {tx(IX.copySeq, lang)}
          </button>
        ) : null}
      </div>
      {open && value ? (
        <button type="button" className="wb-inspect__seq" data-surface="seq-full" onClick={() => void copyWithToast(value, lang)}>
          {value}
        </button>
      ) : null}
    </Kv>
  );
}

const DECISION_LABEL: Record<string, { zh: string; en: string }> = {
  I: IX.decisionI,
  R: IX.decisionR,
  A: IX.decisionA,
  "?": IX.decisionQ,
};

const REASON: Record<string, { zh: string; en: string }> = {
  ".": { zh: "目标缺失", en: "target missing" },
  "*": { zh: "等位编码为 *，按缺失", en: "star allele treated as missing" },
  m: { zh: "该位点缺失过多", en: "site missingness too high" },
  n: { zh: "参考观测不足", en: "too few reference observations" },
  a: { zh: "留出面板里 0 次", en: "zero counts in the leave-out panel" },
  r: { zh: "频次或准确率未达阈值", en: "frequency or accuracy below threshold" },
  i: { zh: "频次与准确率达标", en: "frequency and accuracy meet threshold" },
};

function DecisionCard({ cell, lang }: { cell: DecisionInspect; lang: Lang }) {
  const name = DECISION_LABEL[cell.label] ?? IX.decision;
  return (
    <div className="wb-inspect__card" data-surface="inspector-decision" data-decision={cell.label}>
      <p className="wb-inspect__k">{tx(IX.decision, lang)}</p>
      <p className="wb-inspect__id">
        {cell.hap} · {cell.allele === "." ? "?" : cell.allele} · {lang === "zh" ? name.zh : name.en}
      </p>
      <p className="wb-inspect__hint">
        pos {count(cell.pos)}
        {cell.genes.length ? ` · ${cell.genes.join(", ")}` : ""} · {lang === "zh" ? (REASON[cell.reason]?.zh ?? cell.reason) : (REASON[cell.reason]?.en ?? cell.reason)}
      </p>
      {cell.alleleStats ? (
        <p className="wb-inspect__hint">
          {lang === "zh" ? "该等位" : "This allele"} acc {acc(cell.alleleStats.accuracy)} · {ci(cell.alleleStats.ci?.[0], cell.alleleStats.ci?.[1])} · n={count(cell.alleleStats.n)}
        </p>
      ) : null}
      <p className="wb-inspect__hint">
        {tx(IX.decisionSite, lang)} I {cell.siteCounts.I} / R {cell.siteCounts.R} / A {cell.siteCounts.A} / ? {cell.siteCounts["?"]}
      </p>
      <p className="wb-inspect__hint">{tx(IX.decisionNotClinical, lang)}</p>
    </div>
  );
}

function AlleleBar({ column, lang }: { column: ColumnAlleles; lang: Lang }) {
  const total = column.alleles.reduce((n, item) => n + item.n, 0) || 1;
  return (
    <div className="wb-inspect__card" data-surface="inspector-alleles">
      <p className="wb-inspect__k">{tx(IX.alleles, lang)}</p>
      <p className="wb-inspect__id mono">{column.id}</p>
      <div className="wb-inspect__alleles">
        {column.alleles.map((item) => (
          <div key={item.allele} className="wb-inspect__allele">
            <span className="mono">{item.allele}</span>
            <div className="wb-inspect__bar" data-miss={item.allele === "." || item.allele === "u" ? "1" : "0"}>
              <i style={{ width: `${Math.max(2, (item.n / total) * 100)}%` }} />
            </div>
            <span className="wb-inspect__meta">{item.n}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function DetailPanel({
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
  overlapCount,
  geneNodes,
  column,
  decision,
  onJumpNode,
  onJumpCol,
  onJumpGene,
  onZoomNode,
  onLocateMatrix,
  onSetA,
  onSetB,
  onOpenCompare,
  onTrySearch,
  onPickFork,
  tryGene,
  tryHap,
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
  lang: Lang;
  overlapCount?: number;
  geneNodes?: readonly string[];
  column?: ColumnAlleles | null;
  decision?: DecisionInspect | null;
  onJumpNode: (id: string) => void;
  onJumpCol: (bubble: string) => void;
  onJumpGene?: (symbol: string) => void;
  onZoomNode?: () => void;
  onLocateMatrix?: () => void;
  onSetA?: (id: string) => void;
  onSetB?: (id: string) => void;
  onOpenCompare?: () => void;
  onTrySearch?: (query: string) => void;
  onPickFork?: () => void;
  tryGene?: string | null;
  tryHap?: string | null;
}) {
  const marks = useBenchUi((s) => s.marks);
  const addMark = useBenchUi((s) => s.addMark);
  const setInspectorTab = useBenchUi((s) => s.setInspectorTab);
  const markedOf = (kind: "node" | "hap" | "gene" | "col", id: string) => marks.some((mark) => mark.kind === kind && mark.id === id);

  if (loading) {
    return <p className="wb-inspect__hint skel">{tx(IX.loading, lang)}</p>;
  }
  if (error) {
    return <p className="wb-inspect__hint">{`${tx(IX.fetchFailed, lang)}：${error}`}</p>;
  }
  const decisionCard = decision ? <DecisionCard cell={decision} lang={lang} /> : null;

  if (kind === "hap" && hap) {
    const marked = markedOf("hap", hap.id);
    return (
      <>
        {decisionCard}
        <div className="wb-inspect__card">
          <dl className="wb-inspect__dl">
            <Kv k={tx(IX.id, lang)}>
              <button type="button" className="wb-inspect__id" onClick={() => void copyWithToast(hap.id, lang)}>
                {hap.id}
                <Icon name="copy" size={12} />
              </button>
            </Kv>
            <Kv k={tx(IX.missing, lang)}>{hap.missing}</Kv>
            {compareId ? (
              <Kv k={tx(IX.vs, lang)}>
                <span className="mono">{compareId}</span>
              </Kv>
            ) : null}
            <SeqPreview label={tx(IX.observed, lang)} value={hap.observed} lang={lang} />
            <SeqPreview label={tx(IX.predicted, lang)} value={hap.predicted} lang={lang} />
          </dl>
        </div>
        <div className="wb-inspect__actions">
          <button type="button" className="btn btn--quiet" data-surface="copy-id" onClick={() => void copyWithToast(hap.id, lang)}>
            {tx(IX.copyId, lang)}
          </button>
          <button
            type="button"
            className={`wb-inspect__btn${marked ? " is-on" : ""}`}
            onClick={() => addMark({ kind: "hap", id: hap.id, label: hap.id })}
          >
            <Icon name={marked ? "bookmark-fill" : "bookmark"} size={14} />
            {marked ? tx(IX.bookmarked, lang) : tx(IX.bookmark, lang)}
          </button>
          {onSetA ? (
            <button type="button" className="wb-inspect__btn" onClick={() => onSetA(hap.id)}>
              {tx(IX.setA, lang)}
            </button>
          ) : null}
          {onSetB ? (
            <button type="button" className="wb-inspect__btn" onClick={() => onSetB(hap.id)}>
              {tx(IX.setB, lang)}
            </button>
          ) : null}
          <button
            type="button"
            className="wb-inspect__btn"
            onClick={() => {
              onSetA?.(hap.id);
              onOpenCompare?.();
              setInspectorTab("compare");
            }}
          >
            {tx(IX.openCompare, lang)}
          </button>
        </div>
        {hap.diffs.length ? (
          <div className="wb-inspect__card">
            <p className="wb-inspect__k">{tx(IX.mismatches, lang)}</p>
            <ul className="wb-inspect__mismatch">
              {hap.diffs.slice(0, 24).map((diff) => (
                <li key={`${diff.bubble}-${diff.col}`}>
                  <button type="button" onClick={() => onJumpCol(diff.bubble)}>
                    <span>{diff.bubble || `c${diff.col + 1}`}</span>
                    <span>{hap.id} {diff.observed}</span>
                    <span>{compareId ?? "pred"} {diff.predicted}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="wb-inspect__hint">{tx(IX.noDiff, lang)}</p>
        )}
      </>
    );
  }

  if (kind === "gene" && gene) {
    const size =
      gene.start != null && gene.end != null ? `${((Math.abs(gene.end - gene.start) + 1) / 1000).toFixed(1)} kb` : "—";
    const marked = markedOf("gene", gene.symbol);
    return (
      <>
        <div className="wb-inspect__card">
          <dl className="wb-inspect__dl">
            <Kv k={tx(IX.symbol, lang)}>
              <button type="button" className="wb-inspect__id" onClick={() => void copyWithToast(gene.symbol, lang)}>
                {gene.symbol}
                <Icon name="copy" size={12} />
              </button>
            </Kv>
            {gene.start != null && gene.end != null ? (
              <Kv k={tx(IX.coords, lang)}>
                <span className="mono">
                  {count(gene.start)}–{count(gene.end)}
                </span>
              </Kv>
            ) : null}
            <Kv k={tx(IX.size, lang)}>{size}</Kv>
            <Kv k={tx(IX.overlapNodes, lang)}>{overlapCount ?? gene.backbone?.length ?? 0}</Kv>
          </dl>
        </div>
        <div className="wb-inspect__actions">
          <button type="button" className="btn btn--quiet" data-surface="copy-id" onClick={() => void copyWithToast(gene.symbol, lang)}>
            {tx(IX.copyId, lang)}
          </button>
          <button type="button" className="wb-inspect__btn" onClick={() => onJumpGene?.(gene.symbol)}>
            <Icon name="target" size={14} />
            {tx(IX.jumpGene, lang)}
          </button>
          <button
            type="button"
            className={`wb-inspect__btn${marked ? " is-on" : ""}`}
            onClick={() => addMark({ kind: "gene", id: gene.symbol, label: gene.symbol })}
          >
            <Icon name={marked ? "bookmark-fill" : "bookmark"} size={14} />
            {marked ? tx(IX.bookmarked, lang) : tx(IX.bookmark, lang)}
          </button>
        </div>
        {(geneNodes ?? gene.backbone ?? []).length ? (
          <div className="wb-inspect__card">
            <p className="wb-inspect__k">{tx(IX.overlapNodes, lang)}</p>
            <div className="wb-inspect__chips">
              {(geneNodes ?? gene.backbone ?? []).slice(0, 16).map((id) => (
                <Chip key={id} onClick={() => onJumpNode(id)}>
                  <span className="mono">{id}</span>
                </Chip>
              ))}
            </div>
          </div>
        ) : null}
      </>
    );
  }

  if (node) {
    const marked = markedOf("node", node.id);
    const symbols = geneSymbols ?? [];
    return (
      <>
        <div className="wb-inspect__card">
          <dl className="wb-inspect__dl">
            <Kv k={tx(IX.id, lang)}>
              <button type="button" className="wb-inspect__id" onClick={() => void copyWithToast(node.id, lang)}>
                {node.id}
                <Icon name="copy" size={12} />
              </button>
            </Kv>
            <Kv k={tx(IX.length, lang)}>{`${count(node.length)} bp`}</Kv>
            <Kv k={tx(IX.type, lang)}>{node.backbone ? tx(IX.backbone, lang) : tx(IX.bubble, lang)}</Kv>
            <Kv k={tx(IX.occupancy, lang)}>{node.occupancy != null ? node.occupancy : "—"}</Kv>
            {node.so != null ? (
              <Kv k={tx(IX.so, lang)}>
                <span className="mono">
                  {count(node.so)}–{count(node.so + node.length)}
                  {!node.backbone ? ` · ${tx(IX.interpolated, lang)}` : ""}
                </span>
              </Kv>
            ) : null}
            <Kv k={tx(IX.genes, lang)}>
              {symbols.length ? (
                <div className="wb-inspect__chips">
                  {symbols.map((symbol) => (
                    <Chip key={symbol} variant={gene?.symbol === symbol ? "on" : "default"} onClick={() => onJumpGene?.(symbol)}>
                      {symbol}
                    </Chip>
                  ))}
                </div>
              ) : gene ? (
                <Chip onClick={() => onJumpGene?.(gene.symbol)}>{gene.symbol}</Chip>
              ) : (
                <span className="wb-inspect__hint">—</span>
              )}
            </Kv>
            <Kv k={tx(IX.inBubble, lang)}>
              {bubble ? (
                <Chip onClick={() => onJumpCol(bubble)}>
                  <span className="mono">{bubble}</span>
                </Chip>
              ) : (
                <span className="wb-inspect__hint">—</span>
              )}
            </Kv>
            <Kv k={tx(IX.upstream, lang)}>
              <NeighbourChips ids={neighbours.ins} onJump={onJumpNode} moreLabel={tx(IX.more, lang)} />
            </Kv>
            <Kv k={tx(IX.downstream, lang)}>
              <NeighbourChips ids={neighbours.outs} onJump={onJumpNode} moreLabel={tx(IX.more, lang)} />
            </Kv>
            {m1Score !== undefined ? (
              m1Score != null ? (
                <Kv k={tx(IX.m1, lang)}>
                  <span className="mono" data-surface="m1-score">
                    {m1Score}
                  </span>
                </Kv>
              ) : (
                <Kv k={tx(IX.m1, lang)}>
                  <span className="wb-inspect__hint" data-surface="m1-score">
                    {tx(IX.noM1, lang)}
                  </span>
                </Kv>
              )
            ) : null}
          </dl>
        </div>
        {node.preview ? (
          <button
            type="button"
            className="seq wb-inspect__seq"
            data-surface="seq-preview"
            onClick={() => void copyWithToast(node.preview ?? "", lang)}
            title={tx(IX.copySeq, lang)}
          >
            {node.preview}
          </button>
        ) : null}
        <div className="wb-inspect__actions">
          <button
            type="button"
            className="wb-inspect__btn"
            onClick={() => {
              if (onZoomNode) onZoomNode();
              else onJumpNode(node.id);
            }}
          >
            <Icon name="target" size={14} />
            {tx(IX.zoomNode, lang)}
          </button>
          <button type="button" className="btn btn--quiet" data-surface="copy-id" onClick={() => void copyWithToast(node.id, lang)}>
            {tx(IX.copyId, lang)}
          </button>
          <button
            type="button"
            className={`wb-inspect__btn${marked ? " is-on" : ""}`}
            onClick={() => addMark({ kind: "node", id: node.id, label: node.id })}
          >
            <Icon name={marked ? "bookmark-fill" : "bookmark"} size={14} />
            {marked ? tx(IX.bookmarked, lang) : tx(IX.bookmark, lang)}
          </button>
          <button
            type="button"
            className="wb-inspect__btn"
            onClick={() => {
              if (bubble) onJumpCol(bubble);
              onLocateMatrix?.();
            }}
          >
            <Icon name="grid" size={14} />
            {tx(IX.locateMatrix, lang)}
          </button>
        </div>
        {decisionCard}
        {column ? <AlleleBar column={column} lang={lang} /> : null}
      </>
    );
  }

  if (column) {
    return (
      <>
        {decisionCard}
        <AlleleBar column={column} lang={lang} />
      </>
    );
  }

  if (thread) {
    return (
      <div className="wb-inspect__card">
        <dl className="wb-inspect__dl">
          <Kv k={tx(IX.id, lang)}>
            <span className="mono">{thread}</span>
          </Kv>
        </dl>
        <p className="wb-inspect__hint">{tx(IX.threadNote, lang)}</p>
      </div>
    );
  }

  return (
    <EmptyState
      icon="info"
      title={tx(IX.emptyTitle, lang)}
      actions={[
        ...(tryGene
          ? [{ key: "gene", label: lang === "zh" ? `选 ${tryGene}` : `Select ${tryGene}`, icon: "flag" as const, onClick: () => onTrySearch?.(tryGene) }]
          : []),
        { key: "fork", label: tx(IX.tryFork, lang), icon: "target", onClick: () => onPickFork?.() },
        ...(tryHap
          ? [{ key: "hap", label: lang === "zh" ? `选 ${tryHap}` : `Select ${tryHap}`, icon: "dna" as const, onClick: () => onTrySearch?.(tryHap) }]
          : []),
      ]}
    />
  );
}
