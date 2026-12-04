import { useState } from "react";
import { TASKS } from "../content/copy";
import { acc } from "../data/format";
import { useJson } from "../data/useJson";
import { useI18n } from "./i18n";

interface M1File {
  hg002_v2: {
    ad: number;
    indel_gbdt: number;
    snv_gbdt: number;
    deployed: string | null;
    deployed_indel: string | null;
    deployed_snv: string | null;
    note: string;
  };
  cohort_frequency: {
    with_freq_gbdt: number;
    minus_freq_gbdt: number;
    minus_freq_type_snp: number;
    with_freq_type_snp: number;
    note: string;
  };
  limitations: string[];
}

type Mode = "freq" | "type";

export function TaskC() {
  const { t, lang } = useI18n();
  const copy = TASKS.audit;
  const { data, error } = useJson<M1File>("api/models/m1.json");
  const [mode, setMode] = useState<Mode>("freq");
  const [withFreq, setWithFreq] = useState(true);
  const [event, setEvent] = useState<"pooled" | "indel" | "snv">("pooled");

  const score = (() => {
    if (!data) return null;
    if (mode === "freq") return withFreq ? data.cohort_frequency.with_freq_gbdt : data.cohort_frequency.minus_freq_gbdt;
    if (event === "indel") return data.hg002_v2.indel_gbdt;
    if (event === "snv") return data.hg002_v2.snv_gbdt;
    return data.hg002_v2.ad;
  })();

  const result =
    data && mode === "freq"
      ? t(copy.resultFreq)
          .replace("{withFreq}", acc(data.cohort_frequency.with_freq_gbdt))
          .replace("{minusFreq}", acc(data.cohort_frequency.minus_freq_gbdt))
          .replace("{typeSnp}", acc(data.cohort_frequency.minus_freq_type_snp))
      : data
        ? t(copy.resultType)
            .replace("{indel}", acc(data.hg002_v2.indel_gbdt))
            .replace("{snv}", acc(data.hg002_v2.snv_gbdt))
            .replace("{ad}", acc(data.hg002_v2.ad))
        : "";

  return (
    <section className="task" id={copy.id}>
      <div className="wrap">
        <p className="kicker mono">{t(copy.kicker)}</p>
        <h2>{t(copy.title)}</h2>
        <p className="lead">{t(copy.lead)}</p>

        {data ? (
          <>
            <div className="controls">
              <fieldset>
                <legend>{lang === "zh" ? "审计轴" : "Audit axis"}</legend>
                <label className="choice">
                  <input type="radio" name="audit-mode" checked={mode === "freq"} onChange={() => setMode("freq")} />
                  {lang === "zh" ? "队列频率" : "Cohort frequency"}
                </label>
                <label className="choice">
                  <input type="radio" name="audit-mode" checked={mode === "type"} onChange={() => setMode("type")} />
                  {lang === "zh" ? "indel / SNV" : "indel / SNV"}
                </label>
              </fieldset>
              {mode === "freq" ? (
                <label className="choice">
                  <input type="checkbox" checked={withFreq} onChange={() => setWithFreq(!withFreq)} />
                  {withFreq
                    ? lang === "zh"
                      ? "含队列频率"
                      : "With cohort frequency"
                    : lang === "zh"
                      ? "不含队列频率"
                      : "Without cohort frequency"}
                </label>
              ) : (
                <fieldset>
                  <legend>{lang === "zh" ? "事件类型" : "Event type"}</legend>
                  {(["pooled", "indel", "snv"] as const).map((key) => (
                    <label key={key} className="choice">
                      <input type="radio" name="event" checked={event === key} onChange={() => setEvent(key)} />
                      {key}
                    </label>
                  ))}
                </fieldset>
              )}
            </div>

            <p className="score" aria-live="polite">
              AUROC <strong>{acc(score)}</strong>
              <span className="mono">
                {mode === "freq"
                  ? withFreq
                    ? "GBDT · with freq"
                    : "GBDT · minus freq"
                  : event === "pooled"
                    ? `A+D · deployed ${data.hg002_v2.deployed ?? "—"}`
                    : event === "indel"
                      ? `deployed ${data.hg002_v2.deployed_indel ?? "—"}`
                      : `deployed ${data.hg002_v2.deployed_snv ?? "none"}`}
              </span>
            </p>
            <p className="note muted">{mode === "freq" ? data.cohort_frequency.note : data.hg002_v2.note}</p>
            <ul className="limits">
              {data.limitations.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            <p className="result" role="status">
              {result}
            </p>
          </>
        ) : (
          <div className="plate plate--empty mono">{error ?? "loading api/models/m1.json …"}</div>
        )}
      </div>
    </section>
  );
}
