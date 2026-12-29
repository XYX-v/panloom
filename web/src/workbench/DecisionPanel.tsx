import { acc, ci, count } from "../data/format";
import type { Lang } from "../content/copy";

interface SiteCounts {
  I: number;
  R: number;
  A: number;
  "?": number;
}

interface Summary {
  counts: SiteCounts;
  n_haplotypes: number;
  n_sites: number;
  holdout: string;
  sites: { site_index: number; pos: number; gene_overlap: string[]; counts: SiteCounts }[];
  not_clinical?: boolean;
  sensitivity_090_080?: { counts: SiteCounts; note: string };
  relatedness_stratified?: {
    n_flagged_pairs: number;
    with_relative: SiteCounts;
    without_relative: SiteCounts;
    note: string;
  };
}

interface Score {
  accuracy: number | null;
  ci: [number, number] | null;
  n: number;
}

interface CurvePoint {
  k: number;
  panel?: string;
  overall: Score;
  rare: Score;
}

interface PanelFile {
  default_target: string;
  default_k: number[];
  budget: string;
  curves: {
    random: CurvePoint[];
    selected_rare_aware: CurvePoint[];
    selected_overall: CurvePoint[];
  };
  recommendations: {
    "rare-aware": Record<string, { k: number; sites: number[]; n_must_type_in_panel: number; n_must_type_available: number; note?: string }>;
  };
  model: { name: string; trained: boolean };
}

interface LooFile {
  name: string;
  n_target: number;
  target_rule: string;
  note: string;
  individuals: {
    id: string;
    pop: string | null;
    private_rare_alleles: number;
    n_target: number;
    rare: { drop: number | null; n: number };
    n_flagged_relatives?: number;
  }[];
  sensitivity?: {
    seed: number;
    overlap_n: number;
    spearman_rare_drop: number | null;
    note: string;
  };
  haplotypes?: { id: string; private_rare_alleles: number; rare: { drop: number | null } }[];
  relatedness_sensitivity?: {
    n_flagged_pairs: number;
    n_with_relative: number;
    mean_rare_drop_with_relative: number | null;
    mean_rare_drop_without_relative: number | null;
    note: string;
  };
  population_stratified?: {
    seed: number;
    target_rule: string;
    overlap_n: number;
    spearman_rare_drop: number | null;
    individuals: { id: string; pop: string | null; private_rare_alleles: number; rare: { drop: number | null } }[];
  };
}

interface CompareWindow {
  id: string;
  n_sites: number;
  counts: SiteCounts;
  frac_I: number;
  frac_unevaluable: number;
  k100_rare_aware: { overall: { accuracy: number | null }; rare: { accuracy: number | null } };
  n_must_type_available: number | null;
}

interface CompareFile {
  windows: CompareWindow[];
  skipped: { id: string; reason: string }[];
}

interface SamplesFile {
  n_samples: number;
  n_haplotypes: number;
  n_matched: number;
  n_matched_1000g?: number;
  n_matched_hprc?: number;
  n_with_population?: number;
  n_unmatched: number;
  match_rate: number;
  match_rate_1000g?: number;
  unmatched: string[];
  population_counts: Record<string, number>;
  note: string;
}

interface GenesFile {
  cn: null;
  cn_reason: string;
  cn_partial?: {
    gene: string;
    n_matched: number;
    n_samples: number;
    unit: string;
    note: string;
  };
  highlight: string[];
}

const LETTER: Record<string, { zh: string; en: string }> = {
  I: { zh: "可补", en: "imputable" },
  R: { zh: "稀有/低可靠", en: "rare / low-confidence" },
  A: { zh: "面板里没有", en: "absent from panel" },
  "?": { zh: "不可评估", en: "not evaluable" },
};

function point(curve: CurvePoint[] | undefined, k: number): CurvePoint | undefined {
  return curve?.find((row) => row.k === k);
}

function windowLabel(id: string): string {
  return id === "mhc-ii" ? "MHC-II" : id.toUpperCase();
}

function pct(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

function CountPct({ n, share }: { n: number; share: number }) {
  return (
    <span className="wb-decision__num">
      <b>{count(n)}</b>
      <small>{pct(share)}</small>
    </span>
  );
}

function Curve({
  random,
  selected,
  bin,
  lang,
}: {
  random: CurvePoint[];
  selected: CurvePoint[];
  bin: "overall" | "rare";
  lang: Lang;
}) {
  const W = 320;
  const H = 88;
  const pad = { l: 28, r: 8, t: 8, b: 16 };
  const ks = random.map((row) => row.k);
  const xmax = Math.max(...ks, 1);
  const vals = [...random, ...selected].map((row) => row[bin].accuracy).filter((v): v is number => v != null);
  const ymin = Math.max(0, Math.min(...vals, 1) - 0.05);
  const ymax = 1;
  const x = (k: number) => pad.l + ((W - pad.l - pad.r) * k) / xmax;
  const y = (v: number) => pad.t + ((H - pad.t - pad.b) * (ymax - v)) / Math.max(ymax - ymin, 1e-6);
  const path = (rows: CurvePoint[]) =>
    rows
      .filter((row) => row[bin].accuracy != null)
      .map((row, i) => `${i ? "L" : "M"}${x(row.k).toFixed(1)},${y(row[bin].accuracy as number).toFixed(1)}`)
      .join(" ");
  return (
    <svg className="wb-decision__curve" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={bin}>
      <path d={path(random)} fill="none" stroke="var(--mute)" strokeWidth="1.5" />
      <path d={path(selected)} fill="none" stroke="var(--navy)" strokeWidth="1.8" />
      <text x={pad.l} y={H - 2} className="wb-decision__axis">
        k
      </text>
      <text x={W - 4} y={14} textAnchor="end" className="wb-decision__axis">
        {lang === "zh" ? (bin === "rare" ? "稀有" : "全体") : bin}
      </text>
    </svg>
  );
}

export function DecisionPanel({
  lang,
  region,
  summary,
  panel,
  loo,
  samples,
  genes,
  compare,
  hap,
  siteIndex,
  cellLabel,
  onPickSite,
  onPickHap,
  onPickRegion,
  loading,
  error,
}: {
  lang: Lang;
  region: string;
  summary: Summary | null;
  panel: PanelFile | null;
  loo: LooFile | null;
  samples: SamplesFile | null;
  genes: GenesFile | null;
  compare: CompareFile | null;
  hap: string | null;
  siteIndex: number | null;
  cellLabel: string | null;
  onPickSite: (index: number) => void;
  onPickHap: (id: string) => void;
  onPickRegion: (id: string) => void;
  loading: boolean;
  error: string | null;
}) {
  if (loading) return <div className="plate plate--empty skel mono">{lang === "zh" ? "加载决策包…" : "Loading decision packets…"}</div>;
  if (error) return <div className="plate plate--empty mono">{error}</div>;
  if (!summary || !panel || !loo || !samples) {
    return <div className="plate plate--empty mono">{lang === "zh" ? "这个区段还没有决策包。" : "No decision packets for this region."}</div>;
  }

  const k100 = point(panel.curves.selected_rare_aware, 100);
  const k200 = point(panel.curves.selected_rare_aware, 200);
  const k100r = point(panel.curves.random, 100);
  const k200r = point(panel.curves.random, 200);
  const rec = panel.recommendations["rare-aware"]?.k100;
  const rec200 = panel.recommendations["rare-aware"]?.k200;
  const ranked = [...loo.individuals].sort((a, b) => (b.rare.drop ?? -1) - (a.rare.drop ?? -1)).slice(0, 8);
  const rankedHaps = [...(loo.haplotypes ?? [])].sort((a, b) => (b.rare.drop ?? -1) - (a.rare.drop ?? -1)).slice(0, 8);
  const rankedPop = [...(loo.population_stratified?.individuals ?? [])].sort((a, b) => (b.rare.drop ?? -1) - (a.rare.drop ?? -1)).slice(0, 8);
  const site = siteIndex != null ? summary.sites[siteIndex] : null;
  const letter = cellLabel && LETTER[cellLabel];

  return (
    <div className="wb-decision" data-surface="decision">
      <p className="wb-decision__lead">
        {lang === "zh"
          ? `单点留出，attention_v2，未重训。${count(summary.n_haplotypes)} 条单倍型 × ${count(summary.n_sites)} 个位点。不是临床结论。合池稀有 0.495 不是这组数。`
          : `Single-site hold-out, attention_v2, not retrained. ${count(summary.n_haplotypes)} haplotypes × ${count(summary.n_sites)} sites. Not clinical. Pooled rare 0.495 is not this set.`}
      </p>
      {compare?.windows.length ? (
        <table className="wb-decision__compare" data-surface="decision-compare">
          <caption>
            {lang === "zh"
              ? "六窗对照（含 CFH）。点一行切换区段。"
              : "Six windows including CFH. Click a row to switch."}
          </caption>
          <thead>
            <tr>
              <th>{lang === "zh" ? "窗口" : "window"}</th>
              <th>{lang === "zh" ? "位点" : "sites"}</th>
              <th>{lang === "zh" ? "可补" : "imputable"}</th>
              <th>{lang === "zh" ? "不可评估" : "not evaluable"}</th>
              <th>{lang === "zh" ? "k=100 稀有" : "k=100 rare"}</th>
              <th>{lang === "zh" ? "必须位点" : "must-type"}</th>
            </tr>
          </thead>
          <tbody>
            {compare.windows.map((row) => (
              <tr key={row.id} data-window={row.id} data-current={row.id === region ? "1" : "0"}>
                <td>
                  <button type="button" className="wb-decision__chip" onClick={() => onPickRegion(row.id)}>
                    {windowLabel(row.id)}
                  </button>
                </td>
                <td>{count(row.n_sites)}</td>
                <td>
                  <CountPct n={row.counts.I} share={row.frac_I} />
                </td>
                <td>
                  <CountPct n={row.counts["?"]} share={row.frac_unevaluable} />
                </td>
                <td>{acc(row.k100_rare_aware.rare.accuracy)}</td>
                <td>{count(row.n_must_type_available)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      <div className="wb-decision__grid">
        <section>
          <h3>{lang === "zh" ? "A 这个等位能不能省掉分型" : "A Can this allele skip typing"}</h3>
          <ul className="wb-decision__counts">
            {(["I", "R", "A", "?"] as const).map((key) => (
              <li key={key} data-letter={key}>
                <b>{count(summary.counts[key])}</b>
                <span>{lang === "zh" ? LETTER[key].zh : LETTER[key].en}</span>
              </li>
            ))}
          </ul>
          {hap && site && letter ? (
            <p className="wb-decision__cell" data-letter={cellLabel ?? ""}>
              {hap} · pos {site.pos}
              {site.gene_overlap.length ? ` · ${site.gene_overlap.join(", ")}` : ""} · {lang === "zh" ? letter.zh : letter.en}
            </p>
          ) : site ? (
            <p>
              pos {site.pos}
              {site.gene_overlap.length ? ` · ${site.gene_overlap.join(", ")}` : ""} · I {site.counts.I} / R {site.counts.R} / A {site.counts.A} / ? {site.counts["?"]}
            </p>
          ) : (
            <p className="muted">{lang === "zh" ? "点矩阵一列看这个位点的格子标签。" : "Click a matrix column to see site labels."}</p>
          )}
          {(summary.sensitivity_090_080 || summary.relatedness_stratified) ? (
            <details className="wb-decision__notes">
              <summary>{lang === "zh" ? "敏感性 / 亲缘（不替换主标签）" : "Sensitivity / relatedness (does not replace labels)"}</summary>
              {summary.sensitivity_090_080 ? (
                <p data-surface="decision-sensitivity">
                  {lang === "zh"
                    ? `0.90/0.80：可补 ${count(summary.sensitivity_090_080.counts.I)}，稀有 ${count(summary.sensitivity_090_080.counts.R)}。`
                    : `0.90/0.80: imputable ${count(summary.sensitivity_090_080.counts.I)}, rare ${count(summary.sensitivity_090_080.counts.R)}.`}
                </p>
              ) : null}
              {summary.relatedness_stratified ? (
                <p>
                  {lang === "zh"
                    ? `有近亲 hap 可补 ${count(summary.relatedness_stratified.with_relative.I)}，无近亲 ${count(summary.relatedness_stratified.without_relative.I)}。${count(summary.relatedness_stratified.n_flagged_pairs)} 对 flagged。`
                    : `Imputable with a relative ${count(summary.relatedness_stratified.with_relative.I)}, without ${count(summary.relatedness_stratified.without_relative.I)}. ${count(summary.relatedness_stratified.n_flagged_pairs)} flagged pairs.`}
                </p>
              ) : null}
            </details>
          ) : null}
        </section>
        <section>
          <h3>{lang === "zh" ? "B 只测 k 个位点" : "B Type only k sites"}</h3>
          <p className="wb-decision__kline">
            {lang === "zh" ? "rare-aware；k=100 与 k=200 并列，不单封最优 k。" : "Rare-aware; k=100 and k=200 together, no single best k."}
          </p>
          {k100 && k100r ? (
            <table className="wb-decision__k">
              <thead>
                <tr>
                  <th>k</th>
                  <th>{lang === "zh" ? "选择 overall" : "selected overall"}</th>
                  <th>{lang === "zh" ? "随机" : "random"}</th>
                  <th>{lang === "zh" ? "稀有" : "rare"}</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>100</td>
                  <td>
                    {acc(k100.overall.accuracy)}
                    <small>
                      n={count(k100.overall.n)} · {ci(k100.overall.ci?.[0], k100.overall.ci?.[1])}
                    </small>
                  </td>
                  <td>{acc(k100r.overall.accuracy)}</td>
                  <td>
                    {acc(k100.rare.accuracy)}
                    <small>n={count(k100.rare.n)}</small>
                  </td>
                </tr>
                {k200 && k200r ? (
                  <tr>
                    <td>200</td>
                    <td>{acc(k200.overall.accuracy)}</td>
                    <td>{acc(k200r.overall.accuracy)}</td>
                    <td>
                      {acc(k200.rare.accuracy)}
                      <small>n={count(k200.rare.n)}</small>
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          ) : null}
          <Curve random={panel.curves.random} selected={panel.curves.selected_rare_aware} bin="rare" lang={lang} />
          {rec ? (
            <p className="wb-decision__must">
              {lang === "zh"
                ? `必须位点 ${count(rec.n_must_type_available)} · k=100 留 ${count(rec.n_must_type_in_panel)} · k=200 留 ${count(rec200?.n_must_type_in_panel)}`
                : `${count(rec.n_must_type_available)} must-type · k=100 keeps ${count(rec.n_must_type_in_panel)} · k=200 keeps ${count(rec200?.n_must_type_in_panel)}`}
              <span className="wb-decision__chips">
                {rec.sites.slice(0, 8).map((index) => (
                  <button key={index} type="button" className="wb-decision__chip" onClick={() => onPickSite(index)}>
                    {index + 1}
                  </button>
                ))}
              </span>
            </p>
          ) : null}
        </section>
        <section className="wb-decision__c">
          <h3>{lang === "zh" ? "C 谁在参考里最值钱" : "C Who is most valuable in the panel"}</h3>
          <p className="wb-decision__kline">
            {lang === "zh"
              ? `${loo.name} · ${count(loo.n_target)} 个目标。${loo.target_rule === "simple_random_match_rate_below_0.80" ? "仍是 1000G 对上 43% 时冻结的随机 64 人，没有按新名册重抽。不是“该新测谁”。" : `${loo.target_rule}。不是“该新测谁”。`}`
              : `${loo.name} · ${count(loo.n_target)} targets. ${loo.target_rule === "simple_random_match_rate_below_0.80" ? "Frozen random 64 from when 1000G matched 43%; roster not redrawn. Not a sequencing list." : `${loo.target_rule}. Not a sequencing list.`}`}
          </p>
          <table className="wb-decision__ranktab">
            <thead>
              <tr>
                <th>{lang === "zh" ? "个体" : "id"}</th>
                <th>Δrare</th>
                <th>private</th>
                <th>pop</th>
              </tr>
            </thead>
            <tbody>
              {ranked.map((row) => (
                <tr key={row.id}>
                  <td>
                    <button type="button" className="mono" onClick={() => onPickHap(`${row.id}#1`)}>
                      {row.id}
                    </button>
                  </td>
                  <td>{row.rare.drop == null ? "—" : acc(row.rare.drop, 4)}</td>
                  <td>{row.private_rare_alleles}</td>
                  <td>
                    {row.pop ?? "—"}
                    {row.n_flagged_relatives ? ` · rel ${row.n_flagged_relatives}` : ""}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {(loo.sensitivity || loo.relatedness_sensitivity || loo.population_stratified || rankedPop.length || rankedHaps.length) ? (
            <details className="wb-decision__notes">
              <summary>{lang === "zh" ? "敏感性、亲缘、次排序（不替换主表）" : "Sensitivity, relatedness, secondary ranks"}</summary>
              {loo.sensitivity ? (
                <p>
                  {lang === "zh"
                    ? `种子 ${loo.sensitivity.seed}：重叠 ${count(loo.sensitivity.overlap_n)}/64，稀有 drop Spearman ${acc(loo.sensitivity.spearman_rare_drop, 2)}。`
                    : `Seed ${loo.sensitivity.seed}: overlap ${count(loo.sensitivity.overlap_n)}/64, rare-drop Spearman ${acc(loo.sensitivity.spearman_rare_drop, 2)}.`}
                </p>
              ) : null}
              {loo.relatedness_sensitivity ? (
                <p>
                  {lang === "zh"
                    ? `亲缘 ${count(loo.relatedness_sensitivity.n_flagged_pairs)} 对，${count(loo.relatedness_sensitivity.n_with_relative)} 人有近亲；有近亲 mean Δrare ${acc(loo.relatedness_sensitivity.mean_rare_drop_with_relative, 4)}，无近亲 ${acc(loo.relatedness_sensitivity.mean_rare_drop_without_relative, 4)}。`
                    : `Relatedness: ${count(loo.relatedness_sensitivity.n_flagged_pairs)} pairs, ${count(loo.relatedness_sensitivity.n_with_relative)} with a relative; mean Δrare with ${acc(loo.relatedness_sensitivity.mean_rare_drop_with_relative, 4)}, without ${acc(loo.relatedness_sensitivity.mean_rare_drop_without_relative, 4)}.`}
                </p>
              ) : null}
              {loo.population_stratified ? (
                <p>
                  {lang === "zh"
                    ? `人群分层重抽（不替换主排序）：${loo.population_stratified.target_rule}，重叠 ${count(loo.population_stratified.overlap_n)}/64，Spearman ${acc(loo.population_stratified.spearman_rare_drop, 2)}。`
                    : `Pop-stratified redraw (does not replace rank): ${loo.population_stratified.target_rule}, overlap ${count(loo.population_stratified.overlap_n)}/64, Spearman ${acc(loo.population_stratified.spearman_rare_drop, 2)}.`}
                </p>
              ) : null}
              {rankedPop.length ? (
                <ol className="wb-decision__rank" data-surface="decision-pop-rank">
                  {rankedPop.map((row) => (
                    <li key={row.id}>
                      <button type="button" className="mono" onClick={() => onPickHap(`${row.id}#1`)}>
                        {row.id}
                      </button>
                      <span>
                        Δrare {row.rare.drop == null ? "—" : acc(row.rare.drop, 4)} · private {row.private_rare_alleles}
                        {row.pop ? ` · ${row.pop}` : ""}
                      </span>
                    </li>
                  ))}
                </ol>
              ) : null}
              {rankedHaps.length ? (
                <ol className="wb-decision__rank" data-surface="decision-hap-rank">
                  {rankedHaps.map((row) => (
                    <li key={row.id}>
                      <button type="button" className="mono" onClick={() => onPickHap(row.id)}>
                        {row.id}
                      </button>
                      <span>
                        Δrare {row.rare.drop == null ? "—" : acc(row.rare.drop, 4)} · private {row.private_rare_alleles}
                      </span>
                    </li>
                  ))}
                </ol>
              ) : null}
            </details>
          ) : null}
        </section>
      </div>
      <p className="wb-decision__foot">
        {lang === "zh"
          ? `HPRC Release 2 名册 ${count(samples.n_matched_hprc ?? samples.n_matched)} / ${count(samples.n_samples)}。1000 Genomes 精确匹配 ${count(samples.n_matched_1000g ?? 0)} / ${count(samples.n_samples)}。CHM13 是参考，HG002 是 GIAB（NA24385），别名来自 HPRC 表，没有手写。拷贝数 ${genes?.cn ?? "null"}。${genes?.cn_reason ?? ""} ${samples.note}`
          : `HPRC Release 2 roster ${count(samples.n_matched_hprc ?? samples.n_matched)} / ${count(samples.n_samples)}. 1000 Genomes exact match ${count(samples.n_matched_1000g ?? 0)} / ${count(samples.n_samples)}. CHM13 is the reference, HG002 is GIAB (NA24385); aliases come from the HPRC table, none invented. Copy number ${genes?.cn ?? "null"}. ${genes?.cn_reason ?? ""} ${samples.note}`}
      </p>
    </div>
  );
}
