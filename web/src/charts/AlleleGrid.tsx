export interface DemoRow {
  id: string;
  observed: string;
  predicted: string;
  masked: string;
}

export type MatrixView = "observed" | "imputed";

interface Props {
  bubbles: string[];
  rows: DemoRow[];
  selected: string;
  compare?: string | null;
  onSelect: (id: string) => void;
  selectedColumn?: string | null;
  onSelectColumn?: (id: string | null) => void;
  onImputeCell?: (hap: string, index: number) => void;
  filled?: ReadonlySet<string>;
  viewMode?: MatrixView;
  lang: "zh" | "en";
}

function cellKey(hap: string, index: number): string {
  return `${hap}:${index}`;
}

export function AlleleGrid({
  bubbles,
  rows,
  selected,
  compare = null,
  onSelect,
  selectedColumn = null,
  onSelectColumn,
  onImputeCell,
  filled = new Set(),
  viewMode = "observed",
  lang,
}: Props) {
  return (
    <div className="gridwrap" data-view={viewMode}>
      <table className="allele">
        <caption className="sr-only">
          {lang === "zh" ? "观测格与预测格。斜线格是未知或补全。点斜线格补全。" : "Observed versus predicted cells. Hatched cells are unknown or imputed. Click a hatched cell to fill it."}
        </caption>
        <thead>
          <tr>
            <th>{lang === "zh" ? "个体" : "Haplotype"}</th>
            {bubbles.map((id, index) => (
              <th key={id} title={id} className={id === selectedColumn ? "is-on" : undefined}>
                <button
                  type="button"
                  className="allele__col"
                  data-surface="matrix-col"
                  data-bubble={id}
                  aria-pressed={id === selectedColumn}
                  onClick={() => onSelectColumn?.(id === selectedColumn ? null : id)}
                >
                  {index + 1}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const rowClass = row.id === selected ? "is-on" : row.id === compare ? "is-compare" : undefined;
            return (
              <tr key={row.id} className={rowClass} data-hap={row.id} data-role={row.id === selected ? "primary" : row.id === compare ? "compare" : undefined}>
                <th>
                  <button type="button" className="allele__pick" data-surface="matrix-hap" onClick={() => onSelect(row.id)}>
                    {row.id}
                  </button>
                </th>
                {Array.from({ length: bubbles.length }).map((_, i) => {
                  const observed = row.observed[i] ?? ".";
                  const predicted = row.predicted[i] ?? ".";
                  const unknown = observed === ".";
                  const masked = row.masked[i] === "1" || unknown;
                  const key = cellKey(row.id, i);
                  const isFilled = filled.has(key);
                  const showPred = viewMode === "imputed" ? masked : isFilled;
                  const letter = showPred ? predicted : unknown ? "?" : observed;
                  const hatched = showPred || (unknown && !isFilled);
                  const match = observed === predicted || unknown;
                  const bubble = bubbles[i] ?? "";
                  return (
                    <td key={`${row.id}-${i}`} className={bubble === selectedColumn ? "is-on" : undefined}>
                      <button
                        type="button"
                        className={["cell", hatched ? "cell--pred" : "cell--obs", hatched && !match ? "cell--miss" : ""].join(" ")}
                        data-surface="matrix-cell"
                        data-bubble={bubble}
                        data-kind={hatched ? "pred" : "obs"}
                        data-filled={isFilled ? "1" : "0"}
                        title={`${row.id} ${bubble || i}: ${hatched ? "pred" : "obs"} ${letter}`}
                        onClick={() => {
                          if (hatched) onImputeCell?.(row.id, i);
                          else onSelect(row.id);
                          onSelectColumn?.(bubble || null);
                        }}
                      >
                        {letter}
                      </button>
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="legend mono">
        <span className="cell cell--obs">A</span> {lang === "zh" ? "观测" : "observed"}
        <span className="cell cell--pred">A</span> {lang === "zh" ? "预测 / 未知" : "predicted / unknown"}
        <span className="cell cell--pred cell--miss">A</span> {lang === "zh" ? "预测错" : "mismatch"}
      </p>
    </div>
  );
}
