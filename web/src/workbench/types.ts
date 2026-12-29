export type BottomKind = "matrix" | "haps" | "nodes" | "reconcile" | "failures" | "bubbles" | "scores";
export type DecisionFilter = "all" | "hard" | "panel";
export const DECISION_REGIONS = ["c4", "mhc-ii", "amy1", "lpa", "kir", "cfh"] as const;
export function isDecisionRegion(id: string): boolean {
  return (DECISION_REGIONS as readonly string[]).includes(id);
}

export interface DecisionSummary {
  protocol_version?: string;
  counts: { I: number; R: number; A: number; "?": number };
  sensitivity_090_080?: {
    accuracy: number;
    ci_lo: number;
    counts: { I: number; R: number; A: number; "?": number };
    note: string;
  };
  relatedness_stratified?: {
    n_flagged_pairs: number;
    with_relative: { I: number; R: number; A: number; "?": number; n_haplotypes: number };
    without_relative: { I: number; R: number; A: number; "?": number; n_haplotypes: number };
    note: string;
  };
  n_haplotypes: number;
  n_sites: number;
  holdout: string;
  sites: {
    site_index: number;
    pos: number;
    gene_overlap: string[];
    counts: { I: number; R: number; A: number; "?": number };
    alleles?: { allele: string; accuracy: number | null; ci: [number, number] | null; n: number }[];
  }[];
}
export interface DecisionCells {
  haplotypes: string[];
  labels: string[];
  reasons: string[];
  quality_legend?: Record<string, string>;
  reason_legend?: Record<string, string>;
}
export interface DecisionInspect {
  hap: string;
  allele: string;
  label: string;
  reason: string;
  pos: number;
  genes: string[];
  siteCounts: { I: number; R: number; A: number; "?": number };
  alleleStats?: { allele: string; accuracy: number | null; ci: [number, number] | null; n: number };
}
export interface DecisionPanelFile {
  default_target: string;
  default_k: number[];
  budget: string;
  curves: {
    random: { k: number; overall: { accuracy: number | null; ci: [number, number] | null; n: number }; rare: { accuracy: number | null; ci: [number, number] | null; n: number } }[];
    selected_rare_aware: { k: number; overall: { accuracy: number | null; ci: [number, number] | null; n: number }; rare: { accuracy: number | null; ci: [number, number] | null; n: number } }[];
    selected_overall: { k: number; overall: { accuracy: number | null; ci: [number, number] | null; n: number }; rare: { accuracy: number | null; ci: [number, number] | null; n: number } }[];
  };
  recommendations: {
    "rare-aware": Record<string, { k: number; sites: number[]; n_must_type_in_panel: number; n_must_type_available: number; note?: string }>;
  };
  model: { name: string; trained: boolean };
}
export interface DecisionLoo {
  name: string;
  n_target: number;
  target_rule: string;
  note: string;
  individuals: { id: string; pop: string | null; private_rare_alleles: number; n_target: number; rare: { drop: number | null; n: number }; n_flagged_relatives?: number }[];
  haplotypes?: { id: string; private_rare_alleles: number; rare: { drop: number | null; n: number } }[];
  sensitivity?: {
    seed: number;
    overlap_n: number;
    spearman_rare_drop: number | null;
    note: string;
  };
  relatedness_sensitivity?: {
    n_flagged_pairs: number;
    n_with_relative: number;
    n_without_relative: number;
    mean_rare_drop_with_relative: number | null;
    mean_rare_drop_without_relative: number | null;
    note: string;
  };
  population_stratified?: {
    seed: number;
    target_rule: string;
    overlap_n: number;
    spearman_rare_drop: number | null;
    individuals: { id: string; pop: string | null; private_rare_alleles: number; rare: { drop: number | null; n?: number } }[];
  };
}
export interface DecisionCompareWindow {
  id: string;
  protocol_version: string;
  n_sites: number;
  counts: { I: number; R: number; A: number; "?": number };
  frac_I: number;
  frac_unevaluable: number;
  k100_rare_aware: { overall: { accuracy: number | null; n: number }; rare: { accuracy: number | null; n: number } };
  n_must_type_available: number | null;
}
export interface DecisionCompare {
  trained: boolean;
  model: string;
  not_clinical: true;
  skipped: { id: string; reason: string }[];
  windows: DecisionCompareWindow[];
}
export interface DecisionSamples {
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
export interface DecisionGenes {
  cn: null;
  cn_reason: string;
  highlight: string[];
}
export type NodeSort = "id" | "bp" | "backbone" | "gene" | "occupancy";
export type Axis = "freq" | "type";
export type FigKey = "decision" | "m2" | "m1" | "coverage" | "gene" | "mash" | "undeployed";

export interface GenesFile {
  chrom?: string;
  reference?: string;
  genes?: { symbol: string; backbone?: string[]; start?: number; end?: number }[];
}
export interface ReconcileFile {
  records?: { category: string; pos?: number; ref?: string; alt?: string; reason?: string }[];
  totals?: Record<string, number>;
  n_records?: number;
}
export interface FailureRecord {
  pos?: number;
  category?: string;
  ref?: string;
  alt?: string;
  reason?: string;
  strain?: string;
  error?: string;
}
export interface FailuresFile {
  regions?: Record<string, { records?: FailureRecord[]; m1?: FailureRecord[] }>;
}
export interface RegionM1 {
  nodes?: Record<string, number>;
}
export interface RegionM2 {
  bubble_ids?: string[];
  bubble_confidence?: number[][];
  haplotypes?: string[];
  bubble_observed?: string[];
  bubble_predicted?: string[];
  masked_bubble?: string[];
  note?: string;
  examples?: { name: string; observed: number[]; predicted: number[] }[];
}
export interface CompletionFile {
  bubble_ids: string[];
  individuals: { id: string; observed: string; predicted: string; masked: string }[];
  pooled: Record<string, number>;
  bins: Record<string, Record<string, number>>;
  masks: Record<string, Record<string, number>>;
  note: string;
}
export interface AllelesFile {
  haplotypes?: string[];
  bubble_ids?: string[];
  bubble_calls?: string[];
  note?: string;
}
export interface SitesFile {
  haplotypes?: string[];
  calls?: string[];
  site_count?: number;
  sites?: { pos: number; mapping?: string; bubble_ids?: string[] }[];
}
export interface M1Api {
  hg002_v2: {
    ad: number;
    indel_gbdt: number;
    snv_gbdt: number;
    deployed: string | null;
    deployed_indel: string | null;
    deployed_snv: string | null;
  };
  cohort_frequency: {
    with_freq_gbdt: number;
    minus_freq_gbdt: number;
    minus_freq_type_snp: number;
  };
}
export interface M2Api {
  deployed_on_figure: string;
  pooled: Record<string, number>;
  bins: Record<string, Record<string, number>>;
}
export interface Coverage {
  pooled: { gbdt: { auroc: number }; majority: { auroc: number }; repeat: { auroc: number } };
  n_neg: number;
  ecoli_coverage_train: boolean;
}
export interface Mash {
  mash_non_core: number;
  mlp_non_core: number;
  majority_non_core: number;
  deployed_on_figure: string;
}
export interface ScoreMean {
  accuracy_mean?: number;
}
export interface ModelsCard {
  metrics?: {
    m2_gene_block?: { mlp?: ScoreMean; majority?: ScoreMean };
    m1_ablation_auroc?: { gnn?: number | null };
    human_m2?: { site_block?: Record<string, ScoreMean> };
  };
}
export interface Hybrid {
  hybrid: number;
  bins: { rare: { hybrid: number; nn: number } };
}
