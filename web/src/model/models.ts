export interface CalibrationBin {
  mean_pred: number;
  frac_pos: number;
}

export interface BinaryMetric {
  auroc?: number | null;
  auprc?: number | null;
  brier?: number | null;
  n?: number;
  n_pos?: number;
  n_neg?: number;
  prevalence?: number;
  calibration?: CalibrationBin[];
}

export interface ImputeMetric {
  accuracy_mean: number;
  accuracy_std?: number;
  repeats?: number;
  mean?: number;
}

export interface PairedDelta {
  mean: number | null;
  ci?: [number, number] | null;
  n?: number;
  excludes_zero?: boolean | null;
}

export interface ModelCard {
  generated_by: string;
  source: string;
  scope?: string;
  gates: {
    m1_train: boolean;
    m2_train: boolean;
    ecoli_m1_train?: boolean;
    ecoli_m1_explore?: boolean;
    ecoli_m2_train?: boolean;
    ecoli_coverage_train?: boolean;
    coverage_m1_train?: boolean;
    hg002_m1_train?: boolean;
    m2_preconditions?: boolean;
  };
  scores: string | null;
  metrics: {
    m1?: Record<string, BinaryMetric>;
    m1_deployed?: string;
    m1_ablation_auroc?: {
      full?: number | null;
      no_size?: number | null;
      no_occ?: number | null;
      gnn?: number | null;
      gnn_no_occ?: number | null;
    };
    m2?: Record<string, Record<string, ImputeMetric>>;
    m2_paired?: Record<string, Record<string, PairedDelta>>;
    m1_audit_auroc?: Record<string, number | boolean | null>;
    m1_covered?: { n?: number; n_neg?: number; auroc?: number | null };
    m1_no_iai39?: { without?: number | null; held?: number | null };
    m1_repeat?: Record<string, { auroc?: number | null; n?: number; n_pos?: number; n_neg?: number }>;
    m2_gene_block?: {
      mlp?: ImputeMetric;
      majority?: ImputeMetric;
      non_core?: Record<string, PairedDelta>;
      by_method?: Record<string, ImputeMetric>;
    };
    human_m1?: {
      deployed?: string;
      n?: number;
      n_pos?: number;
      n_neg?: number;
      pooled?: Record<string, BinaryMetric>;
      note?: string;
    };
    human_m1_hg002?: {
      hg002_m1_train?: boolean;
      deployed?: string | null;
      n?: number;
      n_pos?: number;
      n_neg?: number;
      gbdt?: number | null;
      type_snp?: number | null;
      delta?: number | null;
      lo?: number | null;
      hi?: number | null;
      ablation_no_density?: number | null;
      ablation_type_only?: number | null;
      ablation_collapses_to_type_only?: boolean;
      gate?: string;
      note?: string;
    };
    human_m1_hg002_clean?: {
      hg002_m1_train?: boolean;
      deployed?: string | null;
      n?: number;
      n_pos?: number;
      n_neg?: number;
      ad?: number | null;
      gbdt?: number | null;
      type_snp?: number | null;
      delta?: number | null;
      lo?: number | null;
      hi?: number | null;
      d_only?: number | null;
      a_only?: number | null;
      d_vs_a?: number | null;
      d_vs_a_lo?: number | null;
      d_vs_a_hi?: number | null;
      gate?: string;
      note?: string;
    };
    human_m1_hg002_v2?: {
      hg002_m1_train?: boolean;
      deployed?: string | null;
      deployed_indel?: string | null;
      deployed_snv?: string | null;
      n?: number;
      n_pos?: number;
      n_neg?: number;
      ad?: number | null;
      type_snp?: number | null;
      best_baseline?: string | null;
      best_baseline_auroc?: number | null;
      delta?: number | null;
      lo?: number | null;
      hi?: number | null;
      indel_gbdt?: number | null;
      snv_gbdt?: number | null;
      gate?: string;
      note?: string;
    };
    ecoli_coverage?: {
      n?: number;
      n_pos?: number;
      n_neg?: number;
      pooled?: Record<string, BinaryMetric>;
      ecoli_coverage_train?: boolean;
      note?: string;
    };
    human_m2?: {
      source?: string;
      split?: string;
      deployed?: string;
      beats_majority?: boolean;
      site_block?: Record<string, ImputeMetric & { ci?: [number, number] | null; bins?: Record<string, PairedDelta & { n_scored?: number }> }>;
      paired?: Record<string, PairedDelta>;
      leakage?: {
        by_k?: Record<string, { nn?: { accuracy_drop?: number | null }; attention?: { accuracy_drop?: number | null } }>;
      };
      attention_tau?: number;
      attention_masks?: Record<string, Record<string, ImputeMetric & { ci?: [number, number] | null }>>;
      retrain?: { abs_delta?: number | null; tol?: number; within_tol?: boolean | null };
      note?: string;
    };
  } | null;
  threshold: number | null;
  blind_spot_count: number;
  imputed_cells: number;
  notes: string[];
}

export function trainingClosed(card: ModelCard): boolean {
  return !card.gates.m1_train && !card.gates.m2_train;
}

export function ecoliModelsOpen(card: ModelCard): boolean {
  return Boolean(card.gates.ecoli_m1_train || card.gates.ecoli_m1_explore || card.gates.ecoli_m2_train);
}
