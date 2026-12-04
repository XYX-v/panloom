import { useState } from "react";
import { CompareBars } from "../charts/CompareBars";
import type { BarItem } from "../charts/CompareBars";
import { RESULTS } from "../content/copy";
import { acc } from "../data/format";
import { useJson } from "../data/useJson";
import { Explorer } from "./Explorer";
import { useTrial } from "./trial";

interface M2Api {
  deployed_on_figure: string;
  pooled: Record<string, number>;
  bins: Record<string, Record<string, number>>;
  paired_vs_nn: { mean: number; ci: [number, number]; excludes_zero: boolean };
  note: string;
}

interface M1Api {
  hg002_v2: {
    n: number;
    ad: number;
    indel_gbdt: number;
    snv_gbdt: number;
    deployed: string | null;
    deployed_indel: string | null;
    deployed_snv: string | null;
    note: string;
  };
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
    m1_ablation_auroc?: { gnn?: number | null; gnn_no_occ?: number | null };
    human_m2?: {
      deployed?: string;
      site_block?: Record<string, { accuracy_mean?: number }>;
    };
  };
}

interface Hybrid {
  hybrid: number;
  attention: number;
  nn: number;
  bins: { rare: { hybrid: number; nn: number; attention: number } };
  deployed_on_figure: string;
  beats_attention_and_nn: boolean;
  note?: string;
}

const FIGURES = [
  { key: "m2", zh: "M2 合池与分层", en: "M2 pool and bins", src: "api/models/m2.json" },
  { key: "m1", zh: "M1 HG002 自召回", en: "M1 HG002 self-recall", src: "api/models/m1.json" },
  { key: "coverage", zh: "E. coli 覆盖（占用）", en: "E. coli coverage (occupancy)", src: "ecoli_coverage.json" },
  { key: "gene", zh: "E. coli 基因块", en: "E. coli gene-block", src: "models.json" },
  { key: "mash", zh: "E. coli Mash", en: "E. coli Mash", src: "ecoli_mash.json" },
  { key: "undeployed", zh: "未部署 GRU / GNN / hybrid / Mash", en: "Undeployed GRU / GNN / hybrid / Mash", src: "models.json" },
] as const;

type FigKey = (typeof FIGURES)[number]["key"];

export function Results() {
  const { t, lang } = useTrial();
  const m2 = useJson<M2Api>("api/models/m2.json");
  const m1 = useJson<M1Api>("api/models/m1.json");
  const coverage = useJson<Coverage>("ecoli_coverage.json");
  const mash = useJson<Mash>("ecoli_mash.json");
  const models = useJson<ModelsCard>("models.json");
  const hybrid = useJson<Hybrid>("human_m2_hybrid.json");
  const [fig, setFig] = useState<FigKey>("m2");

  const current = FIGURES.find((item) => item.key === fig) ?? FIGURES[0];
  const mlp = models.data?.metrics?.m2_gene_block?.mlp?.accuracy_mean;
  const maj = models.data?.metrics?.m2_gene_block?.majority?.accuracy_mean;
  const gru = models.data?.metrics?.human_m2?.site_block?.gru?.accuracy_mean;
  const gnn = models.data?.metrics?.m1_ablation_auroc?.gnn;

  let items: BarItem[] = [];
  let caption: string = current.src;
  let deploy = "";

  if (fig === "m2" && m2.data) {
    items = [
      { key: "v2", label: "attention v2", value: m2.data.pooled.attention_v2, deployed: m2.data.deployed_on_figure === "attention_v2" },
      { key: "nn", label: "NN", value: m2.data.pooled.nn },
      { key: "maj", label: "majority", value: m2.data.pooled.majority },
      { key: "rare-v2", label: lang === "zh" ? "稀有 v2" : "rare v2", value: m2.data.bins.rare?.attention_v2, alert: true },
      { key: "rare-nn", label: lang === "zh" ? "稀有 NN" : "rare NN", value: m2.data.bins.rare?.nn },
    ];
    caption = lang === "zh"
      ? `${current.src} · 已部署 attention v2。稀有位点 ${acc(m2.data.bins.rare?.attention_v2)} 仍低于最近邻 ${acc(m2.data.bins.rare?.nn)}。`
      : `${current.src} · deployed attention v2. Rare-site ${acc(m2.data.bins.rare?.attention_v2)} still trails nearest neighbour ${acc(m2.data.bins.rare?.nn)}.`;
    deploy = lang === "zh"
      ? `已部署 ${m2.data.deployed_on_figure}`
      : `deployed ${m2.data.deployed_on_figure}`;
  } else if (fig === "m1" && m1.data) {
    items = [
      { key: "ad", label: "A+D", value: m1.data.hg002_v2.ad, deployed: Boolean(m1.data.hg002_v2.deployed) },
      { key: "indel", label: "indel", value: m1.data.hg002_v2.indel_gbdt, deployed: Boolean(m1.data.hg002_v2.deployed_indel) },
      { key: "snv", label: "SNV", value: m1.data.hg002_v2.snv_gbdt, deployed: Boolean(m1.data.hg002_v2.deployed_snv), alert: true },
    ];
    caption = lang === "zh"
      ? `${current.src} · HG002 单样本自召回，不是群体覆盖。indel 可部署，SNV 未部署。`
      : `${current.src} · HG002 self-recall, not population coverage. Indels may deploy; SNVs do not.`;
    deploy = lang === "zh" ? "HG002 自召回" : "HG002 self-recall";
  } else if (fig === "coverage" && coverage.data) {
    items = [
      { key: "gbdt", label: "coverage GBDT", value: coverage.data.pooled.gbdt.auroc, deployed: coverage.data.ecoli_coverage_train },
      { key: "repeat", label: "repeat", value: coverage.data.pooled.repeat.auroc },
      { key: "maj", label: "majority", value: coverage.data.pooled.majority.auroc },
    ];
    caption = lang === "zh"
      ? `${current.src} · 区间覆盖用构建占用（occupancy），不是事件级盲区。n_neg=${coverage.data.n_neg}`
      : `${current.src} · interval coverage uses construction occupancy, not event-level blindness. n_neg=${coverage.data.n_neg}`;
    deploy = `ecoli_coverage_train ${String(coverage.data.ecoli_coverage_train)}`;
  } else if (fig === "gene") {
    items = [
      { key: "mlp", label: "gene-block MLP", value: mlp, deployed: true },
      { key: "maj", label: "majority", value: maj },
    ];
    caption = `${current.src} · metrics.m2_gene_block`;
    deploy = "deployed mlp";
  } else if (fig === "mash" && mash.data) {
    items = [
      { key: "mash", label: "Mash non-core", value: mash.data.mash_non_core, deployed: false, alert: true },
      { key: "mlp", label: "MLP non-core", value: mash.data.mlp_non_core, deployed: mash.data.deployed_on_figure === "mlp" },
      { key: "maj", label: "majority non-core", value: mash.data.majority_non_core },
    ];
    caption = lang === "zh"
      ? `${current.src} · Mash 非核心未超过 MLP，未部署。`
      : `${current.src} · Mash non-core does not beat MLP and is not deployed.`;
    deploy = lang === "zh" ? `已部署 ${mash.data.deployed_on_figure}；Mash 未部署` : `deployed ${mash.data.deployed_on_figure}; Mash not deployed`;
  } else if (fig === "undeployed") {
    items = [
      { key: "gru", label: "GRU", value: gru, deployed: false, alert: true },
      { key: "gnn", label: "GNN (ecoli M1)", value: gnn, deployed: false, alert: true },
      { key: "hybrid", label: "hybrid", value: hybrid.data?.hybrid, deployed: false, alert: true },
      { key: "mash", label: "Mash non-core", value: mash.data?.mash_non_core, deployed: false, alert: true },
    ];
    caption = lang === "zh"
      ? `models.json · GRU、GNN、hybrid、Mash 均未过部署规则。hybrid 稀有 ${acc(hybrid.data?.bins?.rare?.hybrid)}，最近邻 ${acc(hybrid.data?.bins?.rare?.nn)}。`
      : `models.json · GRU, GNN, hybrid, and Mash miss the deploy rule. Hybrid rare ${acc(hybrid.data?.bins?.rare?.hybrid)} vs NN ${acc(hybrid.data?.bins?.rare?.nn)}.`;
    deploy = lang === "zh" ? "均未部署" : "none deployed";
  }

  return (
    <Explorer
      id="results"
      page
      title={t(RESULTS.title)}
      lead={t(RESULTS.lead)}
      controls={
        <ul className="endpoints">
          {FIGURES.map((item) => (
            <li key={item.key}>
              <button type="button" className={item.key === fig ? "is-on" : undefined} onClick={() => setFig(item.key)}>
                {lang === "zh" ? item.zh : item.en}
              </button>
            </li>
          ))}
        </ul>
      }
      caption={
        <span>
          <span className="mono">{caption}</span>
          {deploy ? ` · ${deploy}` : ""}
        </span>
      }
      result={
        fig === "m2" && m2.data
          ? lang === "zh"
            ? `合池注意力 v2 ${acc(m2.data.pooled.attention_v2)} 高于最近邻 ${acc(m2.data.pooled.nn)}；稀有箱仍输给最近邻。`
            : `Pooled attention v2 ${acc(m2.data.pooled.attention_v2)} beats NN ${acc(m2.data.pooled.nn)}; the rare bin still loses to NN.`
          : fig === "m1"
            ? lang === "zh"
              ? "M1 是 HG002 单样本自召回，不是群体覆盖度。"
              : "M1 is HG002 self-recall, not population coverage."
            : fig === "coverage"
              ? lang === "zh"
                ? "E. coli 区间覆盖用构建 occupancy，不是事件级盲区。"
                : "E. coli interval coverage uses construction occupancy, not event-level blindness."
              : deploy
      }
    >
      {items.length ? (
        <CompareBars items={items} ariaLabel={current.src} />
      ) : (
        <div className="plate plate--empty mono">loading {current.src} …</div>
      )}
    </Explorer>
  );
}
