import { useState } from "react";
import { CompareBars } from "../charts/CompareBars";
import { TASKS } from "../content/copy";
import { acc } from "../data/format";
import { useJson } from "../data/useJson";
import { AppLink } from "./AppLink";
import { Explorer, Pills } from "./Explorer";
import { PATHS } from "./paths";
import { useTrial } from "./trial";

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

type Axis = "freq" | "type";

export function TaskC() {
  const { t, lang, markDone, done } = useTrial();
  const copy = TASKS.audit;
  const { data, error } = useJson<M1File>("api/models/m1.json");
  const [axis, setAxis] = useState<Axis>("freq");
  const [picked, setPicked] = useState<string>("with_freq");

  const freqItems = data
    ? [
        { key: "with_freq", label: lang === "zh" ? "含频率 GBDT" : "GBDT with freq", value: data.cohort_frequency.with_freq_gbdt, deployed: false },
        { key: "minus_freq", label: lang === "zh" ? "去掉频率 GBDT" : "GBDT minus freq", value: data.cohort_frequency.minus_freq_gbdt, deployed: false, alert: true },
        { key: "type_snp", label: lang === "zh" ? "type_snp 基线" : "type_snp baseline", value: data.cohort_frequency.minus_freq_type_snp, deployed: true },
      ]
    : [];

  const typeItems = data
    ? [
        { key: "indel", label: "indel GBDT", value: data.hg002_v2.indel_gbdt, deployed: Boolean(data.hg002_v2.deployed_indel) },
        { key: "snv", label: "SNV GBDT", value: data.hg002_v2.snv_gbdt, deployed: Boolean(data.hg002_v2.deployed_snv), alert: true },
        { key: "pooled", label: lang === "zh" ? "合池 A+D" : "pooled A+D", value: data.hg002_v2.ad, deployed: Boolean(data.hg002_v2.deployed) },
      ]
    : [];

  const items = axis === "freq" ? freqItems : typeItems;
  const selected = items.some((item) => item.key === picked) ? picked : items[0]?.key;

  const result =
    data && axis === "freq"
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

  function changeAxis(next: Axis) {
    setAxis(next);
    setPicked(next === "freq" ? "with_freq" : "indel");
    markDone("audit");
  }

  return (
    <Explorer
      id={copy.id}
      page
      title={t(copy.title)}
      lead={t(copy.lead)}
      controls={
        <>
          <Pills
            legend={lang === "zh" ? "审计轴" : "Audit axis"}
            value={axis}
            onChange={changeAxis}
            options={[
              { key: "freq", label: lang === "zh" ? "队列频率" : "Cohort frequency" },
              { key: "type", label: "indel / SNV" },
            ]}
          />
          <p className="hint">
            {lang === "zh"
              ? "深蓝是可部署或基线；茜红是未部署或掉到基线以下。点条形会改选中点。"
              : "Navy is deployed or the baseline; madder is undeployed or below baseline. Click a bar to pin it."}
          </p>
        </>
      }
      caption={
        <span>
          <span className="mono">api/models/m1.json</span>
          {lang === "zh"
            ? " · 深蓝可部署或基线，茜红未部署。去掉队列频率后分数掉到 type_snp 以下；这是 HG002 自召回，不是群体覆盖。"
            : " · Navy is deployed or baseline, madder is not deployed. Dropping cohort frequency falls below type_snp. HG002 self-recall, not population coverage."}
        </span>
      }
      result={error ?? result}
      next={
        done.audit ? (
          <AppLink className="next" to={PATHS.results}>
            {t(copy.next)} →
          </AppLink>
        ) : null
      }
    >
      {data ? (
        <CompareBars
          items={items}
          selected={selected}
          onSelect={(key) => {
            setPicked(key);
            markDone("audit");
          }}
          ariaLabel={axis === "freq" ? "cohort frequency AUROC" : "indel SNV AUROC"}
        />
      ) : (
        <div className="plate plate--empty mono">{error ?? "loading api/models/m1.json …"}</div>
      )}
    </Explorer>
  );
}
