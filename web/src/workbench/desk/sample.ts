/** One imputation run on the desk: reference encoding, inference and bookkeeping. */

import {
  MISSING,
  SOURCE,
  alleleChar,
  alleleFlag,
  countAlleleAt,
  encodeRow,
  imputeAsync,
  majorityAt,
  topNeighbors,
  visibleDistance,
  type Flag,
  type ImputeResult,
} from "../../model/impute";
import type { AlleleStat, DeskData } from "./data";
import { provenance, templateSites } from "./files";

export const DEMO_HAP = "HG002#1";
export const DEMO_REMOVED = ["HG002#1", "HG002#2"];

export type Progress = (stage: "reference" | "impute" | "summarise", fraction: number) => void;

const nextTick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
const encoded = new WeakMap<DeskData["sites"], Int8Array[]>();

export async function encodeReference(data: DeskData, onProgress?: Progress): Promise<Int8Array[]> {
  const cached = encoded.get(data.sites);
  if (cached) return cached;
  const rows: Int8Array[] = [];
  const calls = data.sites.calls;
  for (let i = 0; i < calls.length; i += 1) {
    if (i % 40 === 0) {
      onProgress?.("reference", i / calls.length);
      await nextTick();
    }
    rows.push(encodeRow(calls[i]!));
  }
  encoded.set(data.sites, rows);
  return rows;
}

export interface SiteExtra {
  /** Protocol rule applied to the returned allele with the reference used. Null for typed sites. */
  flag: Flag | null;
  /** Single-site hold-out figures from summary.json for this (site, returned allele). */
  stat: AlleleStat | null;
}

export interface Run {
  kind: "upload" | "demo";
  result: ImputeResult;
  query: Int8Array;
  /** Reference haplotype names, in the order used. */
  names: string[];
  typedPanel: "k100" | "k200" | "all" | null;
  extra: SiteExtra[];
  nImputed: number;
  nUnreliable: number;
  nMajority: number;
  nNoNeighbor: number;
  /** Demo only: true alleles held out, and how the hidden ones compare. */
  demo: {
    truth: Int8Array;
    nHidden: number;
    nScored: number;
    nCorrect: number;
    nMajorityCorrect: number;
    /** Reference haplotype most like the held-out one over all sites (context for the demo count). */
    closest: { name: string; mismatch: number; compared: number } | null;
  } | null;
}

export function isUnreliable(run: Run, site: number): boolean {
  const flag = run.extra[site]!.flag;
  if (flag == null) return false;
  const source = run.result.source[site];
  return flag !== "I" || source === SOURCE.majority || source === SOURCE.noNeighbor;
}

function matchPanel(data: DeskData, typed: readonly number[]): Run["typedPanel"] {
  if (typed.length === data.sites.sites.length) return "all";
  const set = new Set(typed);
  for (const kind of ["k100", "k200"] as const) {
    const sites = templateSites(data, kind);
    if (sites.length === set.size && sites.every((s) => set.has(s))) return kind;
  }
  return null;
}

async function run(
  data: DeskData,
  kind: Run["kind"],
  query: Int8Array,
  train: Int8Array[],
  names: string[],
  typed: number[],
  truth: Int8Array | null,
  onProgress: Progress,
): Promise<Run> {
  const result = await imputeAsync(query, train, typed, (f) => onProgress("impute", f));
  const extra: SiteExtra[] = new Array(result.nSite);
  let nImputed = 0;
  let nUnreliable = 0;
  let nMajority = 0;
  let nNoNeighbor = 0;
  let demo: Run["demo"] = null;
  if (truth) {
    const all = visibleDistance(truth, train, Array.from({ length: truth.length }, (_, i) => i));
    const best = topNeighbors(all.dist, 1)[0]!;
    demo = {
      truth,
      nHidden: 0,
      nScored: 0,
      nCorrect: 0,
      nMajorityCorrect: 0,
      closest: all.compared[best] ? { name: names[best]!, mismatch: all.mismatch[best]!, compared: all.compared[best]! } : null,
    };
  }
  for (let site = 0; site < result.nSite; site += 1) {
    if (site % 500 === 0) {
      onProgress("summarise", site / result.nSite);
      await nextTick();
    }
    const source = result.source[site];
    if (source === SOURCE.observed) {
      extra[site] = { flag: null, stat: null };
      continue;
    }
    const allele = result.pred[site]!;
    const stat = data.summary.sites[site]!.alleles.find((a) => a.allele === alleleChar(allele)) ?? null;
    const flag = alleleFlag({
      nRef: train.length,
      ...countAlleleAt(train, site, allele),
      accuracy: stat?.accuracy ?? null,
      ciLo: stat?.ci?.[0] ?? null,
    });
    extra[site] = { flag, stat };
    nImputed += 1;
    if (source === SOURCE.majority) nMajority += 1;
    if (source === SOURCE.noNeighbor) nNoNeighbor += 1;
    if (flag !== "I" || source !== SOURCE.vote) nUnreliable += 1;
    if (demo) {
      demo.nHidden += 1;
      const t = demo.truth[site]!;
      if (t !== MISSING) {
        demo.nScored += 1;
        if (t === allele) demo.nCorrect += 1;
        if (t === majorityAt(train, site)) demo.nMajorityCorrect += 1;
      }
    }
  }
  return { kind, result, query, names, typedPanel: matchPanel(data, typed), extra, nImputed, nUnreliable, nMajority, nNoNeighbor, demo };
}

export async function runUpload(data: DeskData, query: Int8Array, typed: number[], onProgress: Progress): Promise<Run> {
  const rows = await encodeReference(data, onProgress);
  return run(data, "upload", query, rows, data.sites.haplotypes, typed, null, onProgress);
}

/** HG002#1 with both HG002 haplotypes removed from the reference, only the k=100 list typed. */
export async function runDemo(data: DeskData, onProgress: Progress): Promise<Run> {
  const rows = await encodeReference(data, onProgress);
  const at = data.sites.haplotypes.indexOf(DEMO_HAP);
  const typed = templateSites(data, "k100");
  if (at < 0 || !typed.length) throw new Error("demo data not available in this region");
  const truth = rows[at]!;
  const query = new Int8Array(truth.length).fill(MISSING);
  for (const site of typed) query[site] = truth[site]!;
  const keep = data.sites.haplotypes.map((name, i) => [name, i] as const).filter(([name]) => !DEMO_REMOVED.includes(name));
  return run(data, "demo", query, keep.map(([, i]) => rows[i]!), keep.map(([name]) => name), typed, truth, onProgress);
}

export function resultTsv(data: DeskData, r: Run, now = new Date()): string {
  const sourceName = ["typed", "vote", "majority", "no_neighbor_observed"];
  const lines = provenance(data, "imputation result (one haplotype)", now);
  lines.push(
    r.kind === "demo"
      ? `# input=demo: ${DEMO_HAP} from the reference panel, typed at the k100 rare-aware list; ${DEMO_REMOVED.join(" and ")} removed from the reference`
      : "# input=user file, processed in the browser",
    `# reference_haplotypes=${r.names.length}`,
    `# typed_sites=${r.result.nTyped}; imputed_sites=${r.nImputed}; typed_set=${r.typedPanel ?? "custom (no measured accuracy for this set)"}`,
    "# vote_share = weighted vote of the 10 nearest reference haplotypes for the returned allele. It is not a confidence or a probability of being correct.",
    "# ref_holdout_* = single-site hold-out on the reference panel: of reference haplotypes that truly carry this allele, the fraction recovered. Not measured on this input.",
    "# flag = protocol rule for this allele with the reference used: I imputable, R rare or unreliable, A absent, ? not evaluable",
  );
  const header = ["site_index", "chrom", "pos_grch38", "genes", "allele", "source", "vote_share", "neighbors_with_allele", "neighbors_observed", "ref_holdout_accuracy", "ref_holdout_ci_low", "ref_holdout_ci_high", "ref_holdout_n", "flag"];
  if (r.demo) header.push("held_out_true_allele");
  lines.push(header.join("\t"));
  const { pred, source, share, carriers, present } = r.result;
  for (let i = 0; i < r.result.nSite; i += 1) {
    const s = data.summary.sites[i]!;
    const { flag, stat } = r.extra[i]!;
    const voted = !Number.isNaN(share[i]!);
    const row: Array<string | number> = [
      i + 1,
      data.genes.chrom,
      s.pos,
      s.gene_overlap.join(","),
      alleleChar(pred[i]!),
      sourceName[source[i]!]!,
      voted ? share[i]!.toFixed(6) : "",
      voted ? carriers[i]! : "",
      voted ? present[i]! : "",
      stat?.accuracy ?? "",
      stat?.ci?.[0] ?? "",
      stat?.ci?.[1] ?? "",
      stat?.n ?? "",
      flag ?? "",
    ];
    if (r.demo) row.push(alleleChar(r.demo.truth[i]!));
    lines.push(row.join("\t"));
  }
  return `${lines.join("\n")}\n`;
}
