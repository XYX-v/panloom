import { REGIONS } from "../model/catalog";

export const APP_VERSION = "v1.12.1";
export const NOT_CLINICAL = "Research and teaching only. Not for clinical use.";

/** URL parameters that change what the workbench shows. Kept in the address bar by UrlSync. */
const VIEW_KEYS = ["hap", "hap2", "thread", "node", "bubble", "q", "ref", "graph", "color", "layout"] as const;

export interface ExportContext {
  region: string;
  method: string | null;
  mask: string | null;
  filters: Record<string, string>;
  date: string;
}

export type ProvenanceEntry = [key: string, value: string];

function currentSearch(): string {
  return typeof window === "undefined" ? "" : (window.location?.search ?? "");
}

export function regionFromLocation(): string | null {
  return new URLSearchParams(currentSearch()).get("region");
}

/** Method, mask and view filters come from the address bar, only when it names the same region. */
export function exportContext(region: string, overrides: Partial<ExportContext> = {}): ExportContext {
  const params = new URLSearchParams(currentSearch());
  const same = (params.get("region") ?? region) === region;
  const filters: Record<string, string> = {};
  if (same) {
    for (const key of VIEW_KEYS) {
      const value = params.get(key);
      if (value) filters[key] = value;
    }
  }
  return {
    region,
    method: same ? params.get("method") : null,
    mask: same ? params.get("mask") : null,
    filters,
    date: new Date().toISOString(),
    ...overrides,
  };
}

export function regionCoordinates(region: string): string {
  if (region === "ecoli") return "NC_000913.3 (E. coli K-12 MG1655), whole chromosome";
  const hit = REGIONS.find((item) => item.id === region);
  return hit ? `GRCh38 ${hit.chrom}:${hit.start}-${hit.end}` : "not recorded";
}

export function filterText(filters: Record<string, string>): string {
  const parts = Object.entries(filters).map(([key, value]) => `${key}=${value}`);
  return parts.length ? parts.join("; ") : "none recorded";
}

export function headEntries(context: ExportContext): ProvenanceEntry[] {
  return [
    ["app", `PanLoom ${APP_VERSION}`],
    ["exported", context.date],
    ["region", context.region],
    ["coordinates", regionCoordinates(context.region)],
  ];
}

export function commentLines(entries: readonly ProvenanceEntry[], prefix = "# "): string[] {
  return entries.map(([key, value]) => `${prefix}${key}: ${value}`.replace(/[\r\n]+/g, " "));
}

export const ALLELE_SYMBOLS =
  "0 = reference allele; 1-9 = ALT allele 1-9; A-Z = ALT allele 10-35; * = ALT index above 35; . = no call. Indexes follow the ALT order of the wave VCF site.";

const CSV_SKIP =
  "Haplotype ids contain '#': skip these lines by their leading '#' or by count (pandas: skiprows=N). Do not use comment='#'.";

export function csvComments(title: string, entries: readonly ProvenanceEntry[]): string {
  return `# ${title}\n# ${CSV_SKIP}\n${commentLines(entries).join("\n")}\n`;
}

export function decisionProtocol(region: string): string {
  if (region === "c4") return "c4-decision-1.0";
  return REGIONS.some((item) => item.id === region) ? "m2-decision-1.0" : "see provenance.json";
}

function completionHeader(context: ExportContext): string {
  const region = context.region;
  const method = context.method ?? "not recorded";
  const predicted =
    method === "majority" || method === "nn"
      ? "computed in the browser from all observed rows. It is not a held-out evaluation, so 'match' is not an accuracy."
      : "the matrix value for this method. Site-level matrices load no attention_v2 predictions, so predicted is a copy of observed and 'match' carries no accuracy information.";
  const source =
    region === "ecoli"
      ? "web/public/regions/ecoli.m2.json"
      : `web/public/regions/${region}.sites.json (fallback ${region}.alleles.json)`;
  return csvComments("PanLoom completion matrix", [
    ...headEntries(context),
    ["method", `${method} (selected in the workbench)`],
    ["predicted column", predicted],
    ["mask", `${context.mask ?? "not recorded"}% display mask pattern; masked=1 marks cells in that pattern and cells with no call`],
    ["view filters", "none applied: every haplotype and column of the loaded matrix"],
    ["columns", "bubble = column id (s:<pos> is a wave VCF site position, b:<nodes> is a bubble); match = 1 when observed equals predicted"],
    ["allele symbols", ALLELE_SYMBOLS],
    ["source files", source],
    ["use", NOT_CLINICAL],
  ]);
}

function bedHeader(context: ExportContext): string {
  return `${commentLines([
    ...headEntries(context),
    ["method", "GENCODE v47 gene intervals overlapping the window (whole genes, may extend past it)"],
    ["position convention", "BED 0-based half-open: start is the 1-based GTF gene start minus 1; end is the GTF gene end"],
    ["mask", "not applied"],
    ["view filters", "not applied"],
    ["source files", `web/public/regions/${context.region}.genes.json`],
    ["use", NOT_CLINICAL],
  ]).join("\n")}\n`;
}

/**
 * Provenance for files whose formatters stay plain data: the completion CSV is assembled in chunks,
 * so its header is added once, at download or zip time. Other names get no header here.
 */
export function provenanceHeader(filename: string): string {
  const completion = filename.match(/^panloom-(.+?)(?:-completion)?\.csv$/);
  if (completion && !filename.endsWith("-decision.csv")) return completionHeader(exportContext(completion[1]!));
  const bed = filename.match(/^panloom-(.+)\.bed$/);
  if (bed) return bedHeader(exportContext(bed[1]!));
  return "";
}
