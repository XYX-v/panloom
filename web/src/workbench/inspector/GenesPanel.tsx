import { useMemo, useState } from "react";
import type { Lang } from "../../content/copy";
import { EmptyState, Icon } from "../ui";
import { IX, tx } from "./copy";

export interface InspectGeneRow {
  symbol: string;
  start?: number;
  end?: number;
}

function geneKb(start?: number, end?: number): string {
  if (start == null || end == null) return "—";
  return `${((Math.abs(end - start) + 1) / 1000).toFixed(1)} kb`;
}

export function GenesPanel({
  genes,
  selected,
  lang,
  onJumpGene,
}: {
  genes: readonly InspectGeneRow[];
  selected?: string | null;
  lang: Lang;
  onJumpGene?: (symbol: string) => void;
}) {
  const [q, setQ] = useState("");
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = [...genes].sort((a, b) => (a.start ?? Number.POSITIVE_INFINITY) - (b.start ?? Number.POSITIVE_INFINITY) || a.symbol.localeCompare(b.symbol));
    if (!needle) return list;
    return list.filter((gene) => gene.symbol.toLowerCase().includes(needle));
  }, [genes, q]);

  if (!genes.length) {
    return <EmptyState icon="flag" title={tx(IX.noGenes, lang)} />;
  }

  return (
    <>
      <input
        className="wb-inspect__search"
        type="search"
        value={q}
        onChange={(event) => setQ(event.target.value)}
        placeholder={tx(IX.geneSearch, lang)}
        aria-label={tx(IX.geneSearch, lang)}
        data-surface="inspector-gene-search"
      />
      <div className="wb-inspect__card" data-surface="inspector-genes">
        {rows.map((gene) => (
          <button
            key={`${gene.symbol}-${gene.start}`}
            type="button"
            className={`wb-inspect__listbtn${selected === gene.symbol ? " is-on" : ""}`}
            data-surface="inspector-gene"
            onClick={() => onJumpGene?.(gene.symbol)}
          >
            <Icon name="flag" size={14} />
            <span>{gene.symbol}</span>
            <span className="wb-inspect__meta">{geneKb(gene.start, gene.end)}</span>
          </button>
        ))}
        {!rows.length ? <p className="wb-inspect__hint">{tx(IX.noneFiltered, lang)}</p> : null}
      </div>
    </>
  );
}
