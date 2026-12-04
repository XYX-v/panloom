export interface DemoRow {
  id: string;
  observed: string;
  predicted: string;
  masked: string;
}

interface Props {
  bubbles: string[];
  rows: DemoRow[];
  selected: string;
  onSelect: (id: string) => void;
  lang: "zh" | "en";
}

export function AlleleGrid({ bubbles, rows, selected, onSelect, lang }: Props) {
  return (
    <div className="gridwrap">
      <table className="allele">
        <caption className="sr-only">
          {lang === "zh" ? "观测格与预测格。斜线格是被遮蔽后预测的。" : "Observed versus predicted cells. Hatched cells were masked."}
        </caption>
        <thead>
          <tr>
            <th>{lang === "zh" ? "个体" : "Haplotype"}</th>
            {bubbles.map((id, index) => (
              <th key={id} title={id}>
                {index + 1}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className={row.id === selected ? "is-on" : undefined}>
              <th>
                <button type="button" className="allele__pick" onClick={() => onSelect(row.id)}>
                  {row.id}
                </button>
              </th>
              {Array.from(row.observed).map((_, i) => {
                const observed = row.observed[i] ?? ".";
                const predicted = row.predicted[i] ?? ".";
                const masked = row.masked[i] === "1";
                const match = observed === predicted;
                return (
                  <td key={`${row.id}-${i}`}>
                    <span
                      className={[
                        "cell",
                        masked ? "cell--pred" : "cell--obs",
                        masked && !match ? "cell--miss" : "",
                      ].join(" ")}
                      title={`${row.id} ${bubbles[i] ?? i}: ${masked ? "pred" : "obs"} ${masked ? predicted : observed}`}
                    >
                      {masked ? predicted : observed}
                    </span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="legend mono">
        <span className="cell cell--obs">A</span> {lang === "zh" ? "观测" : "observed"}
        <span className="cell cell--pred">A</span> {lang === "zh" ? "预测（遮蔽）" : "predicted (masked)"}
        <span className="cell cell--pred cell--miss">A</span> {lang === "zh" ? "预测错" : "mismatch"}
      </p>
    </div>
  );
}
