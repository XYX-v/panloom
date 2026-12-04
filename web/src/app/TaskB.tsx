import { useMemo, useState } from "react";
import { AlleleGrid } from "../charts/AlleleGrid";
import { MaskCurve } from "../charts/MaskCurve";
import type { MethodKey } from "../charts/MaskCurve";
import { TASKS } from "../content/copy";
import { acc, count } from "../data/format";
import { copyText, downloadBlob, toCsv } from "../data/export";
import { useJson } from "../data/useJson";
import { useI18n } from "./i18n";

interface CompletionFile {
  region_id: string;
  preview_method: string;
  note: string;
  bubble_ids: string[];
  individuals: {
    id: string;
    observed: string;
    predicted: string;
    masked: string;
    masked_n: number;
    masked_match: number;
  }[];
  pooled: Record<string, number>;
  bins: Record<string, Record<string, number>>;
  masks: Record<string, Record<string, number>>;
}

const MASKS = [
  { key: "random:0.05", pct: 5 },
  { key: "random:0.20", pct: 20 },
  { key: "random:0.50", pct: 50 },
] as const;

const METHODS: { key: MethodKey; zh: string; en: string }[] = [
  { key: "majority", zh: "众数", en: "Majority" },
  { key: "nn", zh: "最近邻", en: "Nearest neighbour" },
  { key: "attention_v2", zh: "注意力 v2", en: "Attention v2" },
];

export function TaskB() {
  const { t, lang } = useI18n();
  const copy = TASKS.impute;
  const { data, error } = useJson<CompletionFile>("api/demo/completion.json");
  const [hap, setHap] = useState<string | null>(null);
  const [mask, setMask] = useState(1);
  const [method, setMethod] = useState<MethodKey>("attention_v2");
  const [copied, setCopied] = useState(false);

  const selected = hap ?? data?.individuals[0]?.id ?? "";
  const maskKey = MASKS[mask]?.key ?? "random:0.20";
  const maskPct = MASKS[mask]?.pct ?? 20;
  const methodLabel = METHODS.find((item) => item.key === method);
  const pooled = data?.masks[maskKey]?.[method];
  const rareV2 = data?.bins.rare?.attention_v2;
  const rareNn = data?.bins.rare?.nn;
  const rareN = data?.bins.rare?.n_scored;

  const result = t(copy.result)
    .replace("{mask}", `${maskPct}%`)
    .replace("{method}", lang === "zh" ? (methodLabel?.zh ?? method) : (methodLabel?.en ?? method))
    .replace("{pooled}", acc(pooled))
    .replace("{rareV2}", acc(rareV2))
    .replace("{rareNn}", acc(rareNn))
    .replace("{rareN}", count(rareN));

  const bins = useMemo(() => ["rare", "mid", "common"] as const, []);

  function exportCsv() {
    if (!data) return;
    const headers = ["haplotype", "bubble", "observed", "predicted", "masked", "match"];
    const rows: Array<Array<string | number>> = [];
    for (const row of data.individuals) {
      for (let i = 0; i < data.bubble_ids.length; i += 1) {
        const observed = row.observed[i] ?? "";
        const predicted = row.predicted[i] ?? "";
        const masked = row.masked[i] === "1" ? 1 : 0;
        rows.push([row.id, data.bubble_ids[i] ?? String(i), observed, predicted, masked, observed === predicted ? 1 : 0]);
      }
    }
    downloadBlob("panloom-c4-completion.csv", new Blob([toCsv(headers, rows)], { type: "text/csv" }));
  }

  return (
    <section className="task" id={copy.id}>
      <div className="wrap">
        <p className="kicker mono">{t(copy.kicker)}</p>
        <h2>{t(copy.title)}</h2>
        <p className="lead">{t(copy.lead)}</p>

        {data ? (
          <>
            <div className="controls">
              <label>
                {lang === "zh" ? "个体" : "Haplotype"}
                <select value={selected} onChange={(event) => setHap(event.target.value)}>
                  {data.individuals.map((row) => (
                    <option key={row.id} value={row.id}>
                      {row.id}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {lang === "zh" ? `遮蔽 ${maskPct}%` : `Mask ${maskPct}%`}
                <input
                  type="range"
                  min={0}
                  max={2}
                  step={1}
                  value={mask}
                  onChange={(event) => setMask(Number(event.target.value))}
                />
              </label>
              <fieldset>
                <legend>{lang === "zh" ? "方法" : "Method"}</legend>
                {METHODS.map((item) => (
                  <label key={item.key} className="choice">
                    <input
                      type="radio"
                      name="m2-method"
                      checked={method === item.key}
                      onChange={() => setMethod(item.key)}
                    />
                    {lang === "zh" ? item.zh : item.en}
                  </label>
                ))}
              </fieldset>
              <div className="export-row">
                <button type="button" className="btn btn--quiet" onClick={exportCsv}>
                  CSV
                </button>
                <button
                  type="button"
                  className="btn btn--quiet"
                  onClick={async () => {
                    const ok = await copyText(`python -m panloom eval-m2`);
                    setCopied(ok);
                  }}
                >
                  {copied ? (lang === "zh" ? "已复制" : "Copied") : lang === "zh" ? "复制命令" : "Copy command"}
                </button>
              </div>
            </div>

            <AlleleGrid
              bubbles={data.bubble_ids}
              rows={data.individuals}
              selected={selected}
              onSelect={setHap}
              lang={lang}
            />

            <div className="split">
              <MaskCurve masks={data.masks} method={method} maskKey={maskKey} />
              <ul className="bins">
                {bins.map((bin) => (
                  <li key={bin}>
                    <span className="mono">{bin}</span>
                    <strong>{acc(data.bins[bin]?.[method])}</strong>
                    <small>
                      n={count(data.bins[bin]?.n_scored)} · NN {acc(data.bins[bin]?.nn)}
                    </small>
                  </li>
                ))}
              </ul>
            </div>
            <p className="note muted">{data.note}</p>
            <p className="result" role="status">
              {result}
            </p>
          </>
        ) : (
          <div className="plate plate--empty mono">{error ?? "loading api/demo/completion.json …"}</div>
        )}
      </div>
    </section>
  );
}
