export interface GeneBlock {
  symbol: string;
  start?: number;
  end?: number;
}

const FALLBACK = ["#1a3a72", "#b44c6a", "#4d7ab0", "#7a5088", "#3d7a8c", "#4a6aa0", "#c45d78", "#5a6a82"];

export function GeneTrack({
  genes,
  start,
  end,
  selected,
  onSelect,
  lang,
  palette = FALLBACK,
}: {
  genes: readonly GeneBlock[];
  start: number;
  end: number;
  selected?: string | null;
  onSelect: (symbol: string) => void;
  lang: "zh" | "en";
  palette?: readonly string[];
}) {
  const span = Math.max(end - start, 1);
  return (
    <div className="gene-track" data-surface="gene-track" role="group" aria-label={lang === "zh" ? "基因轨道" : "Gene track"}>
      {genes.map((gene, index) => {
        const a = gene.start ?? start;
        const b = gene.end ?? a + 1;
        const left = ((Math.max(a, start) - start) / span) * 100;
        const right = ((Math.min(b, end) - start) / span) * 100;
        const width = Math.max(right - left, 0.4);
        if (right <= 0 || left >= 100) return null;
        const fill = palette[index % palette.length] ?? FALLBACK[0];
        return (
          <button
            key={gene.symbol}
            type="button"
            className={gene.symbol === selected ? "gene-track__item is-on" : "gene-track__item"}
            data-surface="gene-block"
            data-gene={gene.symbol}
            title={`${gene.symbol} ${a}–${b}`}
            style={{ left: `${left}%`, width: `${width}%`, background: fill }}
            onClick={() => onSelect(gene.symbol)}
          >
            {gene.symbol}
          </button>
        );
      })}
    </div>
  );
}
