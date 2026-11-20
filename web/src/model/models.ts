export interface BinaryMetric {
  auroc?: number | null;
  auprc?: number | null;
  brier?: number | null;
  n?: number;
  n_pos?: number;
  n_neg?: number;
  prevalence?: number;
}

export interface ImputeMetric {
  accuracy_mean: number;
  accuracy_std?: number;
  repeats?: number;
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
    m2_gene_block?: {
      mlp?: ImputeMetric;
      majority?: ImputeMetric;
      non_core?: Record<string, PairedDelta>;
    };
    human_m2?: {
      source?: string;
      split?: string;
      deployed?: string;
      beats_majority?: boolean;
      site_block?: Record<string, ImputeMetric & { ci?: [number, number] | null; bins?: Record<string, PairedDelta> }>;
      paired?: Record<string, PairedDelta>;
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
