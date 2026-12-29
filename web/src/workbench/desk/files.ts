/** Text builders for the desk downloads, and the parser for an uploaded haplotype. */

import { APP_VERSION } from "../../data/export";
import { MISSING, MODEL_NAME, TAU, TOP_M, encodeChar } from "../../model/impute";
import type { DeskData, DeskLang } from "./data";

export function provenance(data: DeskData, title: string, now = new Date()): string[] {
  return [
    `# PanLoom ${title}`,
    `# app_version=${APP_VERSION}`,
    `# region=${data.region}`,
    `# reference=GRCh38`,
    `# chrom=${data.genes.chrom}`,
    `# protocol_version=${data.summary.protocol_version}`,
    `# model=${MODEL_NAME} (tau=${TAU}, top_m=${TOP_M}, beta=0, not retrained)`,
    `# generated=${now.toISOString()}`,
    `# not_clinical=Research and teaching only. Not for clinical use.`,
  ];
}

export function siteListTsv(
  data: DeskData,
  rows: readonly number[],
  filters: string,
  k100: ReadonlySet<number>,
  k200: ReadonlySet<number>,
  now = new Date(),
): string {
  const lines = provenance(data, "site list", now);
  lines.push(
    `# filters=${filters}`,
    `# rows=${rows.length} of ${data.summary.sites.length} sites`,
    `# I/R/A/not_evaluable = number of reference haplotypes (of ${data.summary.n_haplotypes}) with that label under single-site hold-out`,
    "site_index\tchrom\tpos_grch38\tgenes\timputable_I\trare_or_unreliable_R\tabsent_in_panel_A\tnot_evaluable\tin_k100_rare_aware\tin_k200_rare_aware",
  );
  for (const i of rows) {
    const s = data.summary.sites[i]!;
    lines.push(
      [i + 1, data.genes.chrom, s.pos, s.gene_overlap.join(","), s.counts.I, s.counts.R, s.counts.A, s.counts["?"], k100.has(i) ? 1 : 0, k200.has(i) ? 1 : 0].join("\t"),
    );
  }
  return `${lines.join("\n")}\n`;
}

export function siteListBed(data: DeskData, rows: readonly number[], filters: string, now = new Date()): string {
  const lines = provenance(data, "site list (BED)", now);
  lines.push(
    `# filters=${filters}`,
    `# rows=${rows.length} of ${data.summary.sites.length} sites`,
    "# BED is 0-based half-open. Each interval is the single base at the variant POS; allele length is not represented.",
    "# column4=site_index (1-based matrix column) | overlapping genes",
  );
  for (const i of rows) {
    const s = data.summary.sites[i]!;
    lines.push([data.genes.chrom, s.pos - 1, s.pos, `site${i + 1}|${s.gene_overlap.join(",") || "."}`].join("\t"));
  }
  return `${lines.join("\n")}\n`;
}

export type TemplateKind = "k100" | "k200" | "all";

export function templateSites(data: DeskData, kind: TemplateKind): number[] {
  if (kind === "all") return data.sites.sites.map((_, i) => i);
  return [...(data.panel.recommendations["rare-aware"][kind]?.sites ?? [])].sort((a, b) => a - b);
}

export function templateTsv(data: DeskData, kind: TemplateKind, now = new Date()): string {
  const lines = provenance(data, "upload template", now);
  lines.push(
    `# panel=${kind === "all" ? "all sites" : `${kind} rare-aware`}`,
    "# One phased haplotype per file.",
    "# allele = allele number in the HPRC wave VCF: 0 = REF, 1, 2, ... = ALT number, 10-35 written as A-Z. NOT a base letter.",
    "# Leave allele empty (or '.') when the site was not typed.",
    "site_index\tpos\tallele",
  );
  for (const i of templateSites(data, kind)) lines.push(`${i + 1}\t${data.sites.sites[i]!.pos}\t`);
  return `${lines.join("\n")}\n`;
}

export interface Issue {
  /** 1-based line number in the file, 0 for whole-file problems. */
  line: number;
  zh: string;
  en: string;
}

export interface Parsed {
  query: Int8Array;
  /** 0-based sites with an observed allele, ascending. */
  typed: number[];
  errors: Issue[];
  nErrors: number;
  warnings: Issue[];
  nWarnings: number;
}

const MAX_ISSUES = 30;

export function parseHaplotype(
  text: string,
  ctx: { region: string; positions: readonly number[]; observed: (site: number, allele: number) => boolean },
): Parsed {
  const nSite = ctx.positions.length;
  const query = new Int8Array(nSite).fill(MISSING);
  const errors: Issue[] = [];
  const warnings: Issue[] = [];
  let nErrors = 0;
  let nWarnings = 0;
  const fail = (line: number, zh: string, en: string) => {
    nErrors += 1;
    if (errors.length < MAX_ISSUES) errors.push({ line, zh, en });
  };
  const warn = (line: number, zh: string, en: string) => {
    nWarnings += 1;
    if (warnings.length < MAX_ISSUES) warnings.push({ line, zh, en });
  };

  const firstLine = new Map<number, number>();
  let sawData = false;
  const lines = text.replace(/^\uFEFF/, "").split(/\r\n|\n|\r/);
  for (let n = 0; n < lines.length; n += 1) {
    const raw = lines[n]!;
    const line = n + 1;
    if (!raw.trim()) continue;
    if (raw.trimStart().startsWith("#")) {
      const region = /^\s*#\s*region\s*=\s*([\w-]+)/.exec(raw)?.[1];
      if (region && region !== ctx.region) {
        fail(line, `这个文件是给区段 ${region} 的，当前区段是 ${ctx.region}。`, `This file is for region ${region}; the current region is ${ctx.region}.`);
      }
      continue;
    }
    const fields = (raw.includes("\t") ? raw.split("\t") : raw.trim().split(/[\s,]+/)).map((f) => f.trim());
    while (fields.length > 3 && !fields[fields.length - 1]) fields.pop();
    if (!sawData && /^site_?index$/i.test(fields[0] ?? "")) {
      sawData = true;
      if (fields.length > 3) {
        fail(line, "表头多于 3 列。每个文件只能放一条单倍型（site_index、pos、allele 三列）。", "The header has more than 3 columns. One haplotype per file (site_index, pos, allele).");
        break;
      }
      continue;
    }
    sawData = true;
    if (fields.length > 3) {
      fail(line, `这一行有 ${fields.length} 列，应为 3 列。每个文件只能放一条单倍型。`, `${fields.length} columns, expected 3. One haplotype per file.`);
      continue;
    }
    if (fields.length < 2) {
      fail(line, "缺少列。需要 site_index、pos、allele（allele 可以留空）。", "Missing columns. Need site_index, pos, allele (allele may be empty).");
      continue;
    }
    const [idxText = "", posText = "", alleleText = ""] = fields;
    const index = /^\d+$/.test(idxText) ? Number(idxText) : Number.NaN;
    if (!(index >= 1 && index <= nSite)) {
      fail(line, `site_index “${idxText}” 不是 1–${nSite} 之间的整数。`, `site_index "${idxText}" is not an integer from 1 to ${nSite}.`);
      continue;
    }
    const site = index - 1;
    if (Number(posText) !== ctx.positions[site]) {
      fail(
        line,
        `位置对不上：第 ${index} 号位点在本区段是 ${ctx.positions[site]}，文件里写的是 “${posText}”。请用本区段下载的模板。`,
        `Position mismatch: site ${index} is at ${ctx.positions[site]} in this region, the file says "${posText}". Use a template from this region.`,
      );
      continue;
    }
    const previous = firstLine.get(site);
    if (previous != null) {
      fail(line, `第 ${index} 号位点重复了（第 ${previous} 行已经填过）。二倍体请拆成两个文件。`, `Site ${index} is listed twice (first on line ${previous}). Split a diploid sample into two files.`);
      continue;
    }
    firstLine.set(site, line);
    if (alleleText === "" || alleleText === ".") continue;
    if (/[|/]/.test(alleleText)) {
      fail(line, `“${alleleText}” 是二倍体写法。每次只能传一条定相单倍型，每格只填一个等位。`, `"${alleleText}" is a diploid genotype. Upload one phased haplotype: one allele per cell.`);
      continue;
    }
    if (alleleText === "*") {
      warn(line, `第 ${index} 号位点的 * 按“没测到”处理（模型本身就把 * 当缺失）。`, `"*" at site ${index} is treated as not typed (the model treats * as missing).`);
      continue;
    }
    const value = encodeChar(alleleText);
    if (value < 0) {
      fail(line, `等位 “${alleleText}” 无法识别。填 0–9 或大写 A–Z（等位编号），没测到就留空。`, `Allele "${alleleText}" is not recognised. Use 0-9 or A-Z (allele number), or leave it empty.`);
      continue;
    }
    if (!ctx.observed(site, value)) {
      if ("ACGT".includes(alleleText)) {
        fail(
          line,
          `“${alleleText}” 看起来像碱基字母。这里要填等位编号（0=参考序列，1、2…=第几个替代等位）；第 ${index} 号位点的参考面板里没有编号 ${value}。`,
          `"${alleleText}" looks like a base letter. Enter the allele number (0 = REF, 1, 2... = ALT); allele number ${value} never occurs at site ${index} in the reference.`,
        );
        continue;
      }
      warn(line, `第 ${index} 号位点的编号 ${alleleText} 在参考面板里从没出现过，请核对判型来源。`, `Allele ${alleleText} at site ${index} never occurs in the reference panel. Check how it was called.`);
    }
    query[site] = value;
  }

  const typed: number[] = [];
  for (let i = 0; i < nSite; i += 1) if (query[i]! >= 0) typed.push(i);
  if (!nErrors && !typed.length) {
    fail(0, "没有任何已填的等位。请在 allele 列填入测到的值。", "No allele is filled in. Enter your typed values in the allele column.");
  }
  return { query, typed, errors, nErrors, warnings, nWarnings };
}

export function download(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const issueText = (issue: Issue, lang: DeskLang) =>
  `${issue.line ? (lang === "zh" ? `第 ${issue.line} 行：` : `Line ${issue.line}: `) : ""}${issue[lang]}`;
