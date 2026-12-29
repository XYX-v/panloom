import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { DeskData, GenesDoc, PanelDoc, SitesDoc, SummaryDoc } from "./data";
import { parseHaplotype, siteListBed, siteListTsv, templateSites, templateTsv } from "./files";
import { resultTsv, runDemo, runUpload } from "./sample";

const here = dirname(fileURLToPath(import.meta.url));
const read = <T>(path: string): T => JSON.parse(readFileSync(join(here, "../../../public", path), "utf8")) as T;

const data: DeskData = {
  region: "c4",
  sites: read<SitesDoc>("regions/c4.sites.json"),
  summary: read<SummaryDoc>("decision/c4/c4.summary.json"),
  panel: read<PanelDoc>("decision/c4/c4.typing_panel.json"),
  genes: read<GenesDoc>("decision/c4/c4.genes.json"),
};
const positions = data.sites.sites.map((s) => s.pos);
const ctx = { region: "c4", positions, observed: (_site: number, allele: number) => allele <= 1 };
const p = (i: number) => positions[i]!;

describe("site list export", () => {
  it("writes provenance and 0-based BED intervals", () => {
    const bed = siteListBed(data, [0, 5], "gene:any").trim().split("\n");
    expect(bed.filter((l) => l.startsWith("#")).join("\n")).toContain("protocol_version=c4-decision-1.0");
    expect(bed.at(-2)!.split("\t").slice(0, 3)).toEqual(["chr6", String(p(0) - 1), String(p(0))]);
    const tsv = siteListTsv(data, [0], "x", new Set([0]), new Set()).trim().split("\n");
    const c = data.summary.sites[0]!.counts;
    expect(tsv.at(-1)!.split("\t").slice(4)).toEqual([c.I, c.R, c.A, c["?"], 1, 0].map(String));
  });
});

describe("upload parsing", () => {
  it("accepts a filled template", () => {
    const sites = templateSites(data, "k100");
    expect(sites.length).toBe(data.panel.recommendations["rare-aware"].k100!.sites.length);
    const filled = templateTsv(data, "k100").replace(/^(\d+\t\d+\t)$/gm, "$10");
    const out = parseHaplotype(filled, ctx);
    expect(out.nErrors).toBe(0);
    expect(out.typed).toEqual(sites);
  });

  it("reports line-level problems", () => {
    const text = [
      "site_index\tpos\tallele",
      `1\t${p(0)}\t0|1`,
      `2\t${p(1) + 1}\t0`,
      `3\t${p(2)}\tG`,
      `0\t1\t0`,
      `4\t${p(3)}\t0\t1`,
      `5\t${p(4)}\t0`,
      `5\t${p(4)}\t0`,
      `6 ${p(5)} a`,
    ].join("\n");
    const out = parseHaplotype(text, ctx);
    expect(out.errors.map((e) => e.line)).toEqual([2, 3, 4, 5, 6, 8, 9]);
    expect(out.errors[2]!.en).toContain("base letter");
  });

  it("treats blank, dot and star as not typed and rejects an empty table or wrong region", () => {
    const out = parseHaplotype(`1\t${p(0)}\t\n2\t${p(1)}\t.\n3\t${p(2)}\t*\n4 ${p(3)}`, ctx);
    expect(out.typed).toEqual([]);
    expect(out.errors.map((e) => e.line)).toEqual([0]);
    expect(out.nWarnings).toBe(1);
    expect(parseHaplotype(`# region=kir\n1\t${p(0)}\t0`, ctx).errors[0]!.line).toBe(1);
  });
});

describe("desk runs", () => {
  it("demo agrees with the Python fixture counts", async () => {
    const fixture = JSON.parse(readFileSync(join(here, "../../model/__fixtures__/impute-c4.json"), "utf8")) as {
      cases: { n_hidden: number; n_scored: number; n_correct: number; n_correct_majority: number }[];
    };
    const want = fixture.cases[0]!;
    const run = await runDemo(data, () => {});
    expect(run.typedPanel).toBe("k100");
    expect(run.demo).toMatchObject({
      nHidden: want.n_hidden,
      nScored: want.n_scored,
      nCorrect: want.n_correct,
      nMajorityCorrect: want.n_correct_majority,
    });
    expect(run.names).not.toContain("HG002#2");
    const rows = resultTsv(data, run).split("\n").filter((l) => l && !l.startsWith("#"));
    expect(rows.length).toBe(positions.length + 1);
    expect(rows[1]!.split("\t").length).toBe(rows[0]!.split("\t").length);
  });

  it("an upload uses the whole reference panel", async () => {
    const query = new Int8Array(positions.length).fill(-1);
    query[0] = 0;
    const run = await runUpload(data, query, [0], () => {});
    expect(run.names.length).toBe(data.sites.haplotypes.length);
    expect(run.typedPanel).toBeNull();
    expect(run.nImputed).toBe(positions.length - 1);
  });
});
