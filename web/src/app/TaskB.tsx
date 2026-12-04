import { useMemo, useState } from "react";
import { AlleleGrid } from "../charts/AlleleGrid";
import { MaskCurve } from "../charts/MaskCurve";
import { TASKS } from "../content/copy";
import { acc, count } from "../data/format";
import { copyText, downloadBlob, toCsv } from "../data/export";
import { useJson } from "../data/useJson";
import { AppLink } from "./AppLink";
import { Explorer, Field, Pills } from "./Explorer";
import { PATHS } from "./paths";
import { MASKS, METHODS, REGIONS, maskKeyOf } from "./prefs";
import type { MaskPct, MethodKey, RegionId } from "./prefs";
import { useTrial } from "./trial";

interface CompletionFile {
  region_id: string;
  note: string;
  bubble_ids: string[];
  individuals: {
    id: string;
    observed: string;
    predicted: string;
    masked: string;
  }[];
  pooled: Record<string, number>;
  bins: Record<string, Record<string, number>>;
  masks: Record<string, Record<string, number>>;
}

interface RegionM2 {
  haplotypes?: string[];
  bubble_ids?: string[];
  bubble_observed?: string[];
  bubble_predicted?: string[];
  masked_bubble?: string[];
  note?: string;
  examples?: { name: string; observed: number[]; predicted: number[] }[];
}

interface AllelesFile {
  haplotypes?: string[];
  bubble_ids?: string[];
  bubble_calls?: string[];
}

export function TaskB() {
  const { t, lang, region, setRegion, method, setMethod, mask, setMask, markDone, done } = useTrial();
  const copy = TASKS.impute;
  const demo = useJson<CompletionFile>("api/demo/completion.json");
  const regionM2 = useJson<RegionM2>(region === "c4" ? "" : `regions/${region}.m2.json`, true);
  const alleles = useJson<AllelesFile>(region === "c4" ? "" : `regions/${region}.alleles.json`, true);
  const v2 = useJson<{ bins: Record<string, Record<string, number>>; masks: Record<string, Record<string, number>> }>(
    "human_m2_attention_v2.json",
  );
  const [hap, setHap] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const matrix = useMemo(() => {
    if (region === "c4" && demo.data) {
      return {
        bubbles: demo.data.bubble_ids,
        rows: demo.data.individuals,
        note: demo.data.note,
      };
    }
    if (regionM2.data?.examples?.length) {
      const width = Math.min(40, regionM2.data.examples[0]?.observed.length ?? 0);
      return {
        bubbles: Array.from({ length: width }, (_, i) => String(i + 1)),
        rows: regionM2.data.examples.map((row) => ({
          id: row.name,
          observed: row.observed.slice(0, width).map(String).join(""),
          predicted: row.predicted.slice(0, width).map(String).join(""),
          masked: "1".repeat(width),
        })),
        note: regionM2.data.note ?? "",
      };
    }
    const ids = regionM2.data?.bubble_ids ?? alleles.data?.bubble_ids ?? [];
    const haps = (regionM2.data?.haplotypes ?? alleles.data?.haplotypes ?? []).slice(0, 16);
    const observed = regionM2.data?.bubble_observed ?? alleles.data?.bubble_calls ?? [];
    const predicted = regionM2.data?.bubble_predicted ?? observed;
    const masked = regionM2.data?.masked_bubble ?? [];
    const rows = haps.map((id, index) => ({
      id,
      observed: observed[index] ?? "",
      predicted: predicted[index] ?? "",
      masked: masked[index] ?? "1".repeat(ids.length),
    }));
    return { bubbles: ids.slice(0, 40), rows, note: regionM2.data?.note ?? "" };
  }, [region, demo.data, regionM2.data, alleles.data]);

  const selected = hap ?? matrix.rows[0]?.id ?? "";
  const maskKey = maskKeyOf(mask);
  const methodLabel = METHODS.find((item) => item.key === method);
  const bins = v2.data?.bins ?? demo.data?.bins;
  const masks = v2.data?.masks ?? demo.data?.masks;
  const pooled = masks?.[maskKey]?.[method] ?? demo.data?.pooled[method];
  const rareV2 = bins?.rare?.attention_v2;
  const rareNn = bins?.rare?.nn;
  const rareN = bins?.rare?.n_scored;
  const rareLoses = rareV2 != null && rareNn != null && rareV2 < rareNn;

  const result = t(copy.result)
    .replace("{mask}", `${mask}%`)
    .replace("{method}", lang === "zh" ? (methodLabel?.zh ?? method) : (methodLabel?.en ?? method))
    .replace("{pooled}", acc(pooled))
    .replace("{rareV2}", acc(rareV2))
    .replace("{rareNn}", acc(rareNn))
    .replace("{rareN}", count(rareN));

  function exportCsv() {
    if (!matrix.rows.length) return;
    const headers = ["haplotype", "bubble", "observed", "predicted", "masked", "match"];
    const rows: Array<Array<string | number>> = [];
    for (const row of matrix.rows) {
      for (let i = 0; i < matrix.bubbles.length; i += 1) {
        const observed = row.observed[i] ?? "";
        const predicted = row.predicted[i] ?? "";
        const masked = row.masked[i] === "1" ? 1 : 0;
        rows.push([row.id, matrix.bubbles[i] ?? String(i), observed, predicted, masked, observed === predicted ? 1 : 0]);
      }
    }
    downloadBlob(`panloom-${region}-completion.csv`, new Blob([toCsv(headers, rows)], { type: "text/csv" }));
  }

  function changeMethod(next: MethodKey) {
    setMethod(next);
    markDone("impute");
  }

  function changeMask(next: MaskPct) {
    setMask(next);
    markDone("impute");
  }

  return (
    <Explorer
      id={copy.id}
      page
      title={t(copy.title)}
      lead={t(copy.lead)}
      controls={
        <>
          <Field label={lang === "zh" ? "区段" : "Region"}>
            <select
              value={region}
              onChange={(event) => {
                setRegion(event.target.value as RegionId);
                setHap(null);
              }}
            >
              {REGIONS.filter((item) => item.id !== "ecoli").map((item) => (
                <option key={item.id} value={item.id}>
                  {lang === "zh" ? item.zh : item.en}
                </option>
              ))}
              <option value="ecoli">E. coli</option>
            </select>
          </Field>
          <Field label={lang === "zh" ? "个体" : "Haplotype"}>
            <select value={selected} onChange={(event) => setHap(event.target.value)}>
              {matrix.rows.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.id}
                </option>
              ))}
            </select>
          </Field>
          <Pills
            legend={lang === "zh" ? "遮蔽" : "Mask"}
            value={mask}
            onChange={changeMask}
            options={MASKS.map((item) => ({ key: item.pct, label: `${item.pct}%` }))}
          />
          <Pills
            legend={lang === "zh" ? "方法" : "Method"}
            value={method}
            onChange={changeMethod}
            options={METHODS.map((item) => ({
              key: item.key,
              label: lang === "zh" ? item.zh : item.en,
            }))}
          />
        </>
      }
      caption={
        <span>
          <span className="mono">
            {region === "c4" ? "api/demo/completion.json" : `regions/${region}.m2.json`}
            {" · "}
            human_m2_attention_v2.json
          </span>
          {rareLoses ? (
            <span className="warn">
              {" "}
              {lang === "zh"
                ? "稀有位点注意力 v2 输给最近邻，必须写在图上。"
                : "Rare sites: attention v2 still loses to nearest neighbour."}
            </span>
          ) : null}
        </span>
      }
      downloads={
        <>
          <button type="button" className="btn btn--quiet" onClick={exportCsv}>
            CSV
          </button>
          <button
            type="button"
            className="btn btn--quiet"
            onClick={async () => setCopied(await copyText("python -m panloom eval-m2"))}
          >
            {copied ? (lang === "zh" ? "已复制" : "Copied") : lang === "zh" ? "复制 python -m panloom eval-m2" : "Copy python -m panloom eval-m2"}
          </button>
        </>
      }
      result={demo.error ?? result}
      next={
        done.impute ? (
          <AppLink className="next" to={PATHS.audit}>
            {t(copy.next)} →
          </AppLink>
        ) : null
      }
    >
      <div className="viz-stack">
        {matrix.rows.length ? (
          <AlleleGrid bubbles={matrix.bubbles} rows={matrix.rows} selected={selected} onSelect={setHap} lang={lang} />
        ) : (
          <div className="plate plate--empty mono">{regionM2.error ?? "loading matrix …"}</div>
        )}
        {masks ? <MaskCurve masks={masks} method={method} maskKey={maskKey} /> : null}
        {bins ? (
          <ul className="bins">
            {(["rare", "mid", "common"] as const).map((bin) => {
              const lose = bin === "rare" && (bins[bin]?.[method] ?? 1) < (bins[bin]?.nn ?? 0);
              return (
                <li key={bin}>
                  <span className="mono">{bin}</span>
                  <strong className={lose ? "warn" : undefined}>{acc(bins[bin]?.[method])}</strong>
                  <small className={lose ? "warn" : "muted"}>
                    n={count(bins[bin]?.n_scored)} · NN {acc(bins[bin]?.nn)}
                    {lose ? (lang === "zh" ? " · 输给最近邻" : " · loses to NN") : ""}
                  </small>
                </li>
              );
            })}
          </ul>
        ) : null}
      </div>
    </Explorer>
  );
}
