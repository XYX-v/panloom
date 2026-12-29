import type { InspectKind } from "../../app/prefs";
import type { Lang } from "../../content/copy";
import { Icon, Tabs, useBenchUi, type InspectorTab } from "../ui";
import { BookmarksPanel } from "./BookmarksPanel";
import { CellExplain } from "./CellExplain";
import { ComparePanel } from "./ComparePanel";
import {
  DetailPanel,
  type ColumnAlleles,
  type InspectorGene,
  type InspectorHap,
  type InspectorNode,
} from "./DetailPanel";
import type { DecisionInspect } from "../types";
import { GenesPanel, type InspectGeneRow } from "./GenesPanel";
import { IX, tx } from "./copy";

export type { ColumnAlleles, InspectorGene, InspectorHap, InspectorNode };

const TABS: InspectorTab[] = ["detail", "compare", "genes", "marks"];

function asTab(key: string): InspectorTab {
  return TABS.includes(key as InspectorTab) ? (key as InspectorTab) : "detail";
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
  onJumpGene,
  onJumpHap,
  onTrySearch,
  onPickFork,
  tryGene,
  tryHap,
  onZoomNode,
  onLocateMatrix,
  onSetA,
  onSetB,
  options = [],
  a = null,
  b = null,
  onChangeA,
  onChangeB,
  onSwap,
  onClear,
  observedA,
  observedB,
  columnIds,
  genes = [],
  selectedGene,
  overlapCount,
  geneNodes,
  column,
  usingGbz,
  decision,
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
  onJumpNode: (id: string) => void;
  onJumpCol: (bubble: string) => void;
  onJumpGene?: (symbol: string) => void;
  onJumpHap?: (id: string) => void;
  onTrySearch?: (query: string) => void;
  onPickFork?: () => void;
  tryGene?: string | null;
  tryHap?: string | null;
  onZoomNode?: () => void;
  onLocateMatrix?: () => void;
  onSetA?: (id: string) => void;
  onSetB?: (id: string) => void;
  options?: readonly string[];
  a?: string | null;
  b?: string | null;
  onChangeA?: (id: string | null) => void;
  onChangeB?: (id: string | null) => void;
  onSwap?: () => void;
  onClear?: () => void;
  observedA?: string;
  observedB?: string;
  columnIds?: readonly string[];
  genes?: readonly InspectGeneRow[];
  selectedGene?: string | null;
  overlapCount?: number;
  geneNodes?: readonly string[];
  column?: ColumnAlleles | null;
  usingGbz?: boolean;
  decision?: DecisionInspect | null;
}) {
  const inspectorTab = useBenchUi((s) => s.inspectorTab);
  const setInspectorTab = useBenchUi((s) => s.setInspectorTab);
  const setInspectorOpen = useBenchUi((s) => s.setInspectorOpen);
  const marks = useBenchUi((s) => s.marks);

  const hapTitle = kind === "hap" && hap ? (compareId ? `${hap.id} vs ${compareId}` : hap.id) : null;
  const title =
    hapTitle ??
    (kind === "gene" && gene
      ? gene.symbol
      : node
        ? node.id
        : column
          ? column.id
          : loading
            ? tx(IX.loading, lang)
            : tx(IX.panel, lang));

  const pairCount = Number(Boolean(a)) + Number(Boolean(b));

  return (
    <aside
      className="bench__detail wb-inspect"
      aria-label={tx(IX.panel, lang)}
      data-inspect={kind ?? ""}
      data-surface="inspector"
      data-guide="inspector"
    >
      <header className="wb-inspect__head">
        <h2>{title}</h2>
        <button type="button" className="wb-inspect__x" aria-label={tx(IX.close, lang)} onClick={() => setInspectorOpen(false)}>
          <Icon name="x" size={14} />
        </button>
      </header>
      <Tabs
        variant="line"
        size="sm"
        value={inspectorTab}
        onChange={(key) => setInspectorTab(asTab(key))}
        items={[
          { key: "detail", label: tx(IX.tabDetail, lang) },
          { key: "compare", label: tx(IX.tabCompare, lang), badge: pairCount || undefined },
          { key: "genes", label: tx(IX.tabGenes, lang), badge: genes.length || undefined },
          { key: "marks", label: tx(IX.tabMarks, lang), badge: marks.length || undefined },
        ]}
      />
      <div className="wb-inspect__body" data-inspect-tab={inspectorTab}>
        {inspectorTab === "compare" ? (
          <ComparePanel
            options={options}
            a={a}
            b={b}
            observedA={observedA}
            observedB={observedB}
            columnIds={columnIds}
            usingGbz={usingGbz}
            lang={lang}
            onChangeA={onChangeA}
            onChangeB={onChangeB}
            onSwap={onSwap}
            onClear={onClear}
            onJumpCol={onJumpCol}
          />
        ) : inspectorTab === "genes" ? (
          <GenesPanel genes={genes} selected={selectedGene} lang={lang} onJumpGene={onJumpGene} />
        ) : inspectorTab === "marks" ? (
          <BookmarksPanel lang={lang} onJumpNode={onJumpNode} onJumpHap={onJumpHap} onJumpGene={onJumpGene} onJumpCol={onJumpCol} />
        ) : (
          <>
          <CellExplain lang={lang} clearOn={`${node?.id ?? ""}|${selectedGene ?? ""}`} />
          <DetailPanel
            kind={kind}
            node={node}
            hap={hap}
            gene={gene}
            neighbours={neighbours}
            bubble={bubble}
            compareId={compareId}
            geneSymbols={geneSymbols}
            m1Score={m1Score}
            thread={thread}
            loading={loading}
            error={error}
            lang={lang}
            overlapCount={overlapCount}
            geneNodes={geneNodes}
            column={column}
            decision={decision}
            onJumpNode={onJumpNode}
            onJumpCol={onJumpCol}
            onJumpGene={onJumpGene}
            onZoomNode={onZoomNode}
            onLocateMatrix={onLocateMatrix}
            onSetA={onSetA}
            onSetB={onSetB}
            onOpenCompare={() => setInspectorTab("compare")}
            onTrySearch={onTrySearch}
            onPickFork={onPickFork}
            tryGene={tryGene}
            tryHap={tryHap}
          />
          </>
        )}
      </div>
    </aside>
  );
}
