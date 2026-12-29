import { GENE_PALETTE } from "../workbench/constants";

export interface GeneBlock {
  symbol: string;
  start?: number;
  end?: number;
}

function inkOn(hex: string): string {
  const n = hex.replace("#", "");
  if (n.length < 6) return "#ffffff";
  const r = Number.parseInt(n.slice(0, 2), 16);
  const g = Number.parseInt(n.slice(2, 4), 16);
  const b = Number.parseInt(n.slice(4, 6), 16);
  const y = (r * 299 + g * 587 + b * 114) / 1000;
  return y > 150 ? "#0c1830" : "#ffffff";
}

export function GeneTrack({
  genes,
  start,
  end,
  selected,
  onSelect,
  lang,
  palette = GENE_PALETTE,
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
        const fill = palette[index % palette.length] ?? "#8aabc6";
        return (
          <button
            key={`${gene.symbol}-${gene.start}`}
            type="button"
            className={gene.symbol === selected ? "gene-track__item is-on" : "gene-track__item"}
            data-surface="gene-block"
            data-gene={gene.symbol}
            title={`${gene.symbol} ${a}–${b}`}
            style={{ left: `${left}%`, width: `${width}%`, background: fill, color: inkOn(fill) }}
            onClick={() => onSelect(gene.symbol)}
          >
            {gene.symbol}
          </button>
        );
      })}
    </div>
  );
}
