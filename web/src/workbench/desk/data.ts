/** Shapes of the shipped JSON the desk reads, plus small formatting helpers. */

export type DeskLang = "zh" | "en";
export type DeskTab = "sites" | "sample";

export interface SitesDoc {
  region_id: string;
  haplotypes: string[];
  calls: string[];
  sites: { pos: number }[];
}

export interface AlleleStat {
  allele: string;
  accuracy: number | null;
  ci: [number, number] | null;
  n: number;
}

export interface SummaryDoc {
  region: string;
  protocol_version: string;
  n_haplotypes: number;
  sites: {
    site_index: number;
    pos: number;
    gene_overlap: string[];
    counts: { I: number; R: number; A: number; "?": number };
    alleles: AlleleStat[];
  }[];
}

export interface Score {
  accuracy: number | null;
  ci: [number, number] | null;
  n: number;
  n_individuals?: number;
}

export interface CurvePoint {
  k: number;
  overall: Score;
  rare: Score;
  n_repeats?: number;
  must_type_median?: number;
}

export interface PanelRec {
  k: number;
  sites: number[];
  n_must_type_in_panel: number;
  n_must_type_available: number;
}

export interface PanelDoc {
  protocol_version: string;
  curves: { random: CurvePoint[]; selected_rare_aware: CurvePoint[] };
  recommendations: { "rare-aware": { k100?: PanelRec; k200?: PanelRec } };
}

export interface GenesDoc {
  region: string;
  chrom: string;
  reference: string;
}

export interface DeskData {
  region: string;
  sites: SitesDoc;
  summary: SummaryDoc;
  panel: PanelDoc;
  genes: GenesDoc;
}

export const PAGE_SIZE = 100;

export const int = (n: number) => n.toLocaleString("en-US");

export const pct = (v: number | null | undefined, digits = 1) =>
  v == null || Number.isNaN(v) ? "—" : `${(v * 100).toFixed(digits)}%`;

/** Vote share: never round a value below 1 up to 100%. */
export function sharePct(v: number): string {
  if (Number.isNaN(v)) return "—";
  if (v < 1 && v > 0.999) return ">99.9%";
  if (v > 0 && v < 0.001) return "<0.1%";
  return `${(v * 100).toFixed(1)}%`;
}

export const ciText = (ci: [number, number] | null | undefined) => (ci ? `${pct(ci[0])}–${pct(ci[1])}` : "—");
