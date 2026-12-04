export interface GeneBlock {
  symbol: string;
  start?: number;
  end?: number;
}

export function GeneTrack({
  genes,
  start,
  end,
  selected,
  onSelect,
  lang,
}: {
  genes: readonly GeneBlock[];
  start: number;
  end: number;
  selected?: string | null;
  onSelect: (symbol: string) => void;
  lang: "zh" | "en";
}) {
  const span = Math.max(end - start, 1);
  return (
    <div className="gene-track" data-surface="gene-track" role="list" aria-label={lang === "zh" ? "基因轨道" : "Gene track"}>
      {genes.map((gene) => {
        const a = gene.start ?? start;
        const b = gene.end ?? a + 1;
        const left = ((Math.max(a, start) - start) / span) * 100;
        const right = ((Math.min(b, end) - start) / span) * 100;
        const width = Math.max(right - left, 0.4);
        if (right <= 0 || left >= 100) return null;
        return (
          <button
            key={gene.symbol}
            type="button"
            role="listitem"
            className={gene.symbol === selected ? "gene-track__item is-on" : "gene-track__item"}
            data-surface="gene-block"
            data-gene={gene.symbol}
            title={`${gene.symbol} ${a}–${b}`}
            style={{ left: `${left}%`, width: `${width}%` }}
            onClick={() => onSelect(gene.symbol)}
          >
            {gene.symbol}
          </button>
        );
      })}
    </div>
  );
}
