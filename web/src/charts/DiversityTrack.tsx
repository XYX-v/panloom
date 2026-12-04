export interface ColumnStat {
  id: string;
  entropy: number;
  missing: number;
}

export function DiversityTrack({
  columns,
  selected,
  onSelect,
  onHover,
  lang,
}: {
  columns: readonly ColumnStat[];
  selected?: string | null;
  onSelect: (id: string | null) => void;
  onHover?: (id: string | null) => void;
  lang: "zh" | "en";
}) {
  const maxH = Math.max(1e-6, ...columns.map((col) => col.entropy));
  return (
    <div
      className="div-track"
      data-surface="div-track"
      role="list"
      aria-label={lang === "zh" ? "多样性轨道" : "Diversity track"}
      onMouseLeave={() => onHover?.(null)}
    >
      {columns.map((col, index) => {
        const h = Math.max(8, (col.entropy / maxH) * 100);
        return (
          <button
            key={col.id}
            type="button"
            role="listitem"
            className={col.id === selected ? "div-track__bar is-on" : "div-track__bar"}
            data-surface="div-bar"
            data-bubble={col.id}
            title={`${index + 1} H=${col.entropy.toFixed(2)} miss=${(col.missing * 100).toFixed(0)}%`}
            aria-pressed={col.id === selected}
            style={{ height: `${h}%`, opacity: 0.35 + 0.65 * (1 - col.missing) }}
            onMouseEnter={() => onHover?.(col.id)}
            onClick={() => onSelect(col.id === selected ? null : col.id)}
          />
        );
      })}
    </div>
  );
}
