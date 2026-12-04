import { DataFlow } from "../charts/DataFlow";
import { COLOPHON, REPRO_CMD, SCIENCE } from "../content/copy";
import { acc, ci, count } from "../data/format";
import { copyText } from "../data/export";
import { useJson } from "../data/useJson";
import { useI18n } from "./i18n";
import { useState } from "react";

interface M2Api {
  deployed_on_figure: string;
  pooled: Record<string, number>;
  bins: Record<string, Record<string, number>>;
  paired_vs_nn: { mean: number; ci: [number, number]; excludes_zero: boolean };
  audit: { n_flagged_pairs: number; rare_attention: { mean: number }; rare_nn: { mean: number } };
  note: string;
}

interface M1Api {
  hg002_v2: {
    n: number;
    n_pos: number;
    ad: number;
    indel_gbdt: number;
    snv_gbdt: number;
    deployed: string | null;
    deployed_indel: string | null;
    deployed_snv: string | null;
    delta: number;
    lo: number;
    hi: number;
    note: string;
  };
  cohort_frequency: { with_freq_gbdt: number; minus_freq_gbdt: number; minus_freq_type_snp: number };
}

interface Coverage {
  pooled: { gbdt: { auroc: number }; majority: { auroc: number }; repeat: { auroc: number } };
  n_neg: number;
  ecoli_coverage_train: boolean;
  note: string;
}

interface Mash {
  mash_accuracy: number;
  mash_non_core: number;
  mlp_non_core: number;
  majority_non_core: number;
  deployed_on_figure: string;
  note: string;
}

interface ModelsCard {
  metrics?: {
    m2_gene_block?: { mlp?: { accuracy_mean: number }; majority?: { accuracy_mean: number } };
  };
}

interface Hybrid {
  hybrid: number;
  attention: number;
  nn: number;
  bins: { rare: { hybrid: number; nn: number; attention: number } };
  deployed_on_figure: string;
  beats_attention_and_nn: boolean;
}

interface Audit {
  n_flagged_pairs: number;
  n_split_across_folds: number;
  original_deploy_still_valid: boolean;
  note: string;
}

interface Masks {
  leakage: Record<string, { nn_drop: number; attention_drop: number }>;
}

export function Science() {
  const { t, lang } = useI18n();
  const m2 = useJson<M2Api>("api/models/m2.json");
  const m1 = useJson<M1Api>("api/models/m1.json");
  const coverage = useJson<Coverage>("ecoli_coverage.json");
  const mash = useJson<Mash>("ecoli_mash.json");
  const models = useJson<ModelsCard>("models.json");
  const hybrid = useJson<Hybrid>("human_m2_hybrid.json");
  const audit = useJson<Audit>("human_m2_audit.json");
  const masks = useJson<Masks>("human_m2_attention_masks.json");
  const [copied, setCopied] = useState(false);

  const mlp = models.data?.metrics?.m2_gene_block?.mlp?.accuracy_mean;
  const maj = models.data?.metrics?.m2_gene_block?.majority?.accuracy_mean;

  return (
    <>
      <section className="chapter" id="method">
        <div className="wrap">
          <p className="kicker mono">{t(SCIENCE.method.kicker)}</p>
          <h2>{t(SCIENCE.method.title)}</h2>
          <p className="lead">{t(SCIENCE.method.lead)}</p>
          <DataFlow lang={lang} />
        </div>
      </section>

      <section className="chapter" id="results-m2">
        <div className="wrap">
          <p className="kicker mono">{t(SCIENCE.m2.kicker)}</p>
          <h2>{t(SCIENCE.m2.title)}</h2>
          <p className="lead">{t(SCIENCE.m2.lead)}</p>
          {m2.data ? (
            <>
              <dl className="stats">
                <div>
                  <dt>attention v2</dt>
                  <dd>{acc(m2.data.pooled.attention_v2)}</dd>
                </div>
                <div>
                  <dt>NN</dt>
                  <dd>{acc(m2.data.pooled.nn)}</dd>
                </div>
                <div>
                  <dt>majority</dt>
                  <dd>{acc(m2.data.pooled.majority)}</dd>
                </div>
                <div>
                  <dt>rare v2 / NN</dt>
                  <dd>
                    {acc(m2.data.bins.rare?.attention_v2)} / {acc(m2.data.bins.rare?.nn)}
                  </dd>
                </div>
              </dl>
              <p className="note muted">
                deployed {m2.data.deployed_on_figure} · v2−NN {acc(m2.data.paired_vs_nn.mean)} ({ci(m2.data.paired_vs_nn.ci[0], m2.data.paired_vs_nn.ci[1])})
                {m2.data.paired_vs_nn.excludes_zero ? " · CI excludes 0" : ""}
              </p>
              <p className="note muted">{m2.data.note}</p>
            </>
          ) : (
            <p className="mono muted">{m2.error ?? "loading api/models/m2.json …"}</p>
          )}
        </div>
      </section>

      <section className="chapter" id="results-m1">
        <div className="wrap">
          <p className="kicker mono">{t(SCIENCE.m1.kicker)}</p>
          <h2>{t(SCIENCE.m1.title)}</h2>
          <p className="lead">{t(SCIENCE.m1.lead)}</p>
          {m1.data ? (
            <>
              <dl className="stats">
                <div>
                  <dt>A+D</dt>
                  <dd>{acc(m1.data.hg002_v2.ad)}</dd>
                </div>
                <div>
                  <dt>indel</dt>
                  <dd>{acc(m1.data.hg002_v2.indel_gbdt)}</dd>
                </div>
                <div>
                  <dt>SNV</dt>
                  <dd>{acc(m1.data.hg002_v2.snv_gbdt)}</dd>
                </div>
                <div>
                  <dt>minus freq</dt>
                  <dd>{acc(m1.data.cohort_frequency.minus_freq_gbdt)}</dd>
                </div>
              </dl>
              <p className="note muted">
                n={count(m1.data.hg002_v2.n)} · deployed {m1.data.hg002_v2.deployed ?? "—"} / indel{" "}
                {m1.data.hg002_v2.deployed_indel ?? "—"} / SNV {m1.data.hg002_v2.deployed_snv ?? "none"} · Δ {acc(m1.data.hg002_v2.delta)} (
                {ci(m1.data.hg002_v2.lo, m1.data.hg002_v2.hi)})
              </p>
              <p className="note muted">{m1.data.hg002_v2.note}</p>
            </>
          ) : (
            <p className="mono muted">{m1.error ?? "loading api/models/m1.json …"}</p>
          )}
        </div>
      </section>

      <section className="chapter" id="results-ecoli">
        <div className="wrap">
          <p className="kicker mono">{t(SCIENCE.ecoli.kicker)}</p>
          <h2>{t(SCIENCE.ecoli.title)}</h2>
          <p className="lead">{t(SCIENCE.ecoli.lead)}</p>
          <dl className="stats">
            <div>
              <dt>coverage GBDT</dt>
              <dd>{acc(coverage.data?.pooled.gbdt.auroc)}</dd>
            </div>
            <div>
              <dt>gene-block MLP</dt>
              <dd>{acc(mlp)}</dd>
            </div>
            <div>
              <dt>gene-block majority</dt>
              <dd>{acc(maj)}</dd>
            </div>
            <div>
              <dt>Mash non-core</dt>
              <dd>{acc(mash.data?.mash_non_core)}</dd>
            </div>
          </dl>
          <p className="note muted">{coverage.data?.note}</p>
          <p className="note muted">{mash.data?.note}</p>
        </div>
      </section>

      <section className="chapter chapter--audit" id="honest">
        <div className="wrap">
          <p className="kicker mono">{t(SCIENCE.honest.kicker)}</p>
          <h2>{t(SCIENCE.honest.title)}</h2>
          <p className="lead">{t(SCIENCE.honest.lead)}</p>
          <table className="plain">
            <thead>
              <tr>
                <th>{lang === "zh" ? "条目" : "Item"}</th>
                <th>{lang === "zh" ? "数字" : "Number"}</th>
                <th>{lang === "zh" ? "判定" : "Call"}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>hybrid vs attention / NN</td>
                <td>
                  {acc(hybrid.data?.hybrid)} / {acc(hybrid.data?.attention)} / {acc(hybrid.data?.nn)} · rare{" "}
                  {acc(hybrid.data?.bins?.rare?.hybrid)} vs NN {acc(hybrid.data?.bins?.rare?.nn)}
                </td>
                <td>{hybrid.data?.deployed_on_figure ?? "—"}</td>
              </tr>
              <tr>
                <td>related pairs across folds</td>
                <td>
                  {count(audit.data?.n_flagged_pairs)} · split {count(audit.data?.n_split_across_folds)}
                </td>
                <td>{audit.data?.original_deploy_still_valid ? "deploy still valid" : "—"}</td>
              </tr>
              <tr>
                <td>leakage drop k=5</td>
                <td>
                  NN {acc(masks.data?.leakage["5"]?.nn_drop)} · attention {acc(masks.data?.leakage["5"]?.attention_drop)}
                </td>
                <td>C4 only</td>
              </tr>
            </tbody>
          </table>
          <p className="note muted">{audit.data?.note}</p>
        </div>
      </section>

      <section className="chapter" id="reproduce">
        <div className="wrap">
          <p className="kicker mono">{t(SCIENCE.reproduce.kicker)}</p>
          <h2>{t(SCIENCE.reproduce.title)}</h2>
          <p className="lead">{t(SCIENCE.reproduce.lead)}</p>
          <pre className="code">
            <code>{REPRO_CMD}</code>
          </pre>
          <button
            type="button"
            className="btn btn--quiet"
            onClick={async () => setCopied(await copyText(REPRO_CMD))}
          >
            {copied ? (lang === "zh" ? "已复制" : "Copied") : lang === "zh" ? "复制复现命令" : "Copy reproduce command"}
          </button>
        </div>
      </section>

      <section className="chapter" id="api">
        <div className="wrap">
          <p className="kicker mono">{t(SCIENCE.api.kicker)}</p>
          <h2>{t(SCIENCE.api.title)}</h2>
          <p className="lead">{t(SCIENCE.api.lead)}</p>
          <pre className="code">
            <code>{`curl -s https://xyx-v.github.io/panloom/api/regions.json
curl -s https://xyx-v.github.io/panloom/api/models/m2.json
curl -s https://xyx-v.github.io/panloom/api/models/m1.json
curl -s https://xyx-v.github.io/panloom/api/demo/completion.json
curl -s https://xyx-v.github.io/panloom/api/openapi.yaml`}</code>
          </pre>
          <p className="note muted">
            {lang === "zh" ? "本机开发端口 5191，预览 5192。不要占用 5173。" : "Dev 5191, preview 5192. Do not take 5173."}
          </p>
        </div>
      </section>

      <footer className="colophon">
        <div className="wrap colophon__grid">
          <h2>{t(COLOPHON.title)}</h2>
          <p>{t(COLOPHON.body)}</p>
          <ul>
            <li>
              <a href="https://github.com/XYX-v/panloom">GitHub</a>
            </li>
            <li>
              <a href="https://github.com/XYX-v/panloom/blob/master/CHANGELOG.md">CHANGELOG</a>
            </li>
          </ul>
        </div>
      </footer>
    </>
  );
}
