import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { GENE_PALETTE, RECONCILE_COLOR } from "../workbench/constants";
import { FIGURE_GENE_COLORS, FIGURE_RECONCILE_COLORS, figureSvg } from "./figure";
import { provenanceHeader } from "./provenance";
import {
  APP_VERSION,
  RECONCILE_CATS,
  completionCsv,
  decisionCsv,
  reproduceSh,
  sessionHtml,
  sessionJson,
  toBed,
  toGfa,
  toReconcileVcf,
  zipStore,
  type SessionSnapshot,
} from "./export";

const snap: SessionSnapshot = {
  region: "c4",
  graph: "gbz",
  thread: "thread_0",
  hap: "HG002#1",
  hap2: null,
  node: "163285711",
  method: "attention_v2",
  mask: "20",
  url: "http://127.0.0.1:5192/?region=c4",
};

const limit = "Numbers come only from JSON. Rare-site attention v2 still loses to NN. M1 is HG002 self-recall, not coverage.";

const graph = {
  region_id: "c4",
  reference: "GRCh38",
  path_count: 2,
  nodes: [
    { id: "n1", length: 10, so: 100, preview: "ACGT" },
    { id: "n2", length: 4, so: null, preview: "" },
  ],
  edges: [{ from: "n1", to: "n2" }],
};

describe("session export", () => {
  it("writes snapshot fields into JSON and HTML without invented scores", () => {
    const json = sessionJson(snap);
    expect(json).toContain('"region": "c4"');
    expect(json).toContain('"thread": "thread_0"');
    expect(json).not.toMatch(/AUROC/i);
    const html = sessionHtml(snap, limit);
    expect(html).toContain("http://127.0.0.1:5192/?region=c4");
    expect(html).toContain("c4");
    expect(html).toContain("gbz");
    expect(html).toContain("thread_0");
    expect(html).toContain("HG002#1");
    expect(html).toContain("163285711");
    expect(html).toContain("attention_v2");
    expect(html).toContain("python -m panloom eval-m2");
    expect(html).toContain("python -m panloom export --region c4");
    expect(html).toContain(limit);
    expect(html).toContain("n/a");
    expect(html).not.toMatch(/AUROC/i);
    expect(html).not.toMatch(/0\.99/);
  });

  it("records the packet protocol for a non-C4 window", () => {
    const html = sessionHtml(
      {
        ...snap,
        region: "amy1",
        url: "http://127.0.0.1:5192/?region=amy1",
        decision: {
          protocol: "m2-decision-1.0",
          I: 1103016,
          R: 8511,
          A: 1870,
          unevaluable: 468379,
          not_clinical: true,
        },
      },
      limit,
    );
    expect(html).toContain("m2-decision-1.0");
    expect(html).toContain("1103016");
    expect(html).toContain("amy1 single-site attention_v2");
    expect(html).not.toContain("C4 single-site");
    expect(html).toContain("Not retrained");
  });

  it("prints five reconcile category counts when the snapshot has totals", () => {
    const html = sessionHtml({ ...snap, reconcile_totals: { match: 533, graph_only: 597 } }, limit);
    expect(html).toContain("533");
    expect(html).toContain("597");
    expect(html).toContain("allele_mismatch");
    expect(html).toContain("incomparable");
    expect(html).toContain("n/a");
    expect(html).not.toMatch(/AUROC/i);
  });
});

describe("decision csv", () => {
  it("writes selected haplotype cells and drops imputable rows when exporting the panel", () => {
    const csv = decisionCsv({
      haplotypes: ["HG002#1", "CHM13#1"],
      labels: ["IRA?", "IIII"],
      reasons: ["ir.a", "iiii"],
      observed: [
        { id: "HG002#1", observed: "0A1." },
        { id: "CHM13#1", observed: "0000" },
      ],
      sites: [{ pos: 1, gene_overlap: ["C4A"] }, { pos: 2 }, { pos: 3 }, { pos: 4 }],
      hap: "HG002#1",
    });
    expect(csv).toContain("haplotype,site_index,pos,allele,label,reason,genes");
    expect(csv).toContain("HG002#1,0,1,0,I,i,C4A");
    expect(csv).toContain("HG002#1,1,2,A,R,r,");
    expect(csv).not.toContain("CHM13#1");
    const hard = decisionCsv({
      haplotypes: ["HG002#1", "CHM13#1"],
      labels: ["IRA?", "IIII"],
      reasons: ["ira?", "iiii"],
      observed: [
        { id: "HG002#1", observed: "0A1." },
        { id: "CHM13#1", observed: "0000" },
      ],
      sites: [{ pos: 1 }, { pos: 2 }, { pos: 3 }, { pos: 4 }],
    });
    expect(hard).toContain("HG002#1,1,2,A,R,r,");
    expect(hard).not.toContain(",I,");
  });
});

describe("reconcile categories", () => {
  it("exposes five keys with zh/en labels", () => {
    expect(RECONCILE_CATS.map((item) => item.key)).toEqual([
      "match",
      "graph_only",
      "linear_only",
      "allele_mismatch",
      "incomparable",
    ]);
    expect(RECONCILE_CATS.find((item) => item.key === "allele_mismatch")?.zh).toBe("等位不符");
    expect(RECONCILE_CATS.find((item) => item.key === "incomparable")?.en).toBe("incomparable");
  });
});

describe("session bundle strings", () => {
  it("writes BED coords and an empty header when none exist", () => {
    expect(toBed([])).toBe("chrom\tstart\tend\tname\n");
    expect(toBed([{ chrom: "chr6", start: 10, end: 20, name: "C4A" }])).toContain("chr6\t10\t20\tC4A");
    expect(toBed([{ name: "no-coords" }])).toBe("chrom\tstart\tend\tname\n");
    expect(toBed([])).not.toMatch(/AUROC/i);
  });

  it("writes GFA H/S/L and a P line only for a loaded walk", () => {
    const gfa = toGfa(graph, { name: "thread_0", nodes: ["n1", "n2"] });
    expect(gfa).toMatch(/^H\t/m);
    expect(gfa).toContain("S\tn1\t*\tLN:i:10\tSO:i:100");
    expect(gfa).toContain("S\tn2\t*\tLN:i:4");
    expect(gfa).toContain("L\tn1\t+\tn2\t+\t0M");
    expect(gfa).toContain("P\tthread_0\tn1+,n2+\t*");
    expect(gfa).not.toContain("SAMPLE");
    expect(gfa).not.toMatch(/AUROC/i);
  });

  it("writes a sequence only when it covers the whole node", () => {
    const gfa = toGfa({
      ...graph,
      nodes: [
        { id: "full", length: 4, preview: "ACGT" },
        { id: "clipped", length: 40, preview: "ACGTACGTACGTACGT" },
        { id: "seq", length: 2, sequence: "GG" },
      ],
      edges: [],
    });
    expect(gfa).toContain("S\tfull\tACGT\tLN:i:4");
    expect(gfa).toContain("S\tclipped\t*\tLN:i:40");
    expect(gfa).toContain("S\tseq\tGG\tLN:i:2");
    expect(gfa).not.toMatch(/^S\t\S+\tN\t/m);
  });

  it("cuts a walk where no link exists and marks reverse pieces", () => {
    const nodes = ["a", "b", "c", "d"].map((id) => ({ id, length: 1 }));
    const gfa = toGfa(
      { path_count: 2, nodes, edges: [{ from: "a", to: "b" }, { from: "c", to: "d" }], paths: [{ name: "back", nodes: ["d", "c"] }] },
      { name: "gap", nodes: ["a", "b", "c", "d"] },
    );
    expect(gfa).toContain("P\tgap_part1\ta+,b+\t*");
    expect(gfa).toContain("P\tgap_part2\tc+,d+\t*");
    expect(gfa).toContain("P\tback\td-,c-\t*");
    expect(gfa).toContain("# paths written: 2 of 2 in this graph");
  });

  it("uses link orientation when the graph carries it", () => {
    const gfa = toGfa(
      { path_count: 1, nodes: [{ id: "a" }, { id: "b" }], edges: [{ from: "a", to: "b", from_orient: "+", to_orient: "-" }] },
      { name: "w", nodes: ["a", "b"] },
    );
    expect(gfa).toContain("L\ta\t+\tb\t-\t0M");
    expect(gfa).toContain("P\tw\ta+,b-\t*");
  });

  it("does not write P lines when path_count is 0 or the walk is missing", () => {
    const none = toGfa({ ...graph, path_count: 0 }, { name: "thread_0", nodes: ["n1"] });
    expect(none).not.toMatch(/^P\t/m);
    expect(none).not.toContain("SAMPLE");
    const missing = toGfa(graph, null);
    expect(missing).not.toMatch(/^P\t/m);
    const empty = toGfa(graph, { name: "thread_0", nodes: [] });
    expect(empty).not.toMatch(/^P\t/m);
  });

  it("writes a VCF-like listing with category= and not a genotype header claim", () => {
    const vcf = toReconcileVcf("chr6", [
      { pos: 31980245, ref: "C", alt: "G", category: "graph_only" },
      { category: "match" },
    ]);
    expect(vcf).toContain("Not a genotype VCF");
    expect(vcf).toContain("category=graph_only");
    expect(vcf).toContain("chr6\t31980245\t.\tC\tG");
    expect(vcf.split("\n").filter((line) => line && !line.startsWith("#"))).toHaveLength(1);
    expect(vcf).not.toMatch(/AUROC/i);
    expect(vcf).not.toContain("SAMPLE");
  });

  it("writes a runnable reproduce.sh with --out and the decision script", () => {
    const sh = reproduceSh("c4");
    const run = sh.split("\n").filter((line) => !line.startsWith("#"));
    expect(run).toContain('"$PY" -m panloom export --region c4 --out "$OUT"/bundle');
    expect(run).toContain(`"$PY" pipeline/decision_verify.py c4 --out "$OUT" --app-version ${APP_VERSION}`);
    expect(run.join("\n")).not.toContain("eval-m2");
    expect(sh).toContain("c4-decision-1.0");
    expect(sh).toContain("results/c4/alleles.json");
    expect(sh).toContain(APP_VERSION);
    expect(reproduceSh("ecoli")).not.toContain("decision_verify.py");
    expect(sh).not.toMatch(/AUROC/i);
    expect(sh).not.toContain("SAMPLE");
  });
});

describe("download provenance", () => {
  const stamp = [APP_VERSION, "GRCh38 chr6:31980000-32050000", "Not for clinical use", "source files"];

  it("adds comment headers without changing the data of decision and completion CSV", () => {
    const decision = decisionCsv({ haplotypes: ["x#1"], labels: ["R"], reasons: ["r"], observed: [], sites: [{ pos: 5 }], region: "c4" });
    for (const word of [...stamp, "c4-decision-1.0", "reason r: rare_unreliable", "allele symbols"]) expect(decision).toContain(word);
    expect(decision.split("\n").filter((line) => !line.startsWith("#"))).toEqual(["haplotype,site_index,pos,allele,label,reason,genes", "x#1,0,5,,R,r,", ""]);
    const plain = completionCsv([{ id: "x#1", observed: "0", predicted: "0", masked: "1" }], ["s:5"]);
    expect(plain.startsWith("haplotype,bubble")).toBe(true);
    const header = provenanceHeader("panloom-c4-completion.csv");
    for (const word of [...stamp, "method", "mask", "predicted column"]) expect(header).toContain(word);
    expect(header.split("\n").filter(Boolean).every((line) => line.startsWith("#"))).toBe(true);
    expect(provenanceHeader("panloom-c4.csv")).toContain("completion matrix");
    expect(provenanceHeader("panloom-mhc-ii.bed")).toContain("GRCh38 chr6:32510000-32600000");
    expect(provenanceHeader("panloom-c4-decision.csv")).toBe("");
    expect(provenanceHeader("panloom-c4-session.zip")).toBe("");
  });

  it("stamps zipped CSV files and records provenance in session JSON", async () => {
    const text = await zipStore([{ name: "panloom-c4.bed", body: toBed([]) }]).text();
    expect(text).toContain("# app: PanLoom");
    const json = JSON.parse(sessionJson(snap)) as { provenance: { app_version: string; coordinates: string; not_for_clinical_use: boolean } };
    expect(json.provenance.app_version).toBe(APP_VERSION);
    expect(json.provenance.coordinates).toBe("GRCh38 chr6:31980000-32050000");
    expect(json.provenance.not_for_clinical_use).toBe(true);
  });

  it("states how many reconcile records are listed", () => {
    const vcf = toReconcileVcf("chr6", [{ pos: 1, ref: "A", alt: "G", category: "match" }], { region: "c4", nRecords: 1238 });
    expect(vcf.startsWith("##fileformat=VCFv4.2\n")).toBe(true);
    expect(vcf).toContain("##panloom_records_listed: 1 of 1238");
    expect(vcf).toContain("##panloom_coordinates: GRCh38 chr6:31980000-32050000");
  });

  it("publishes every human reconcile record", () => {
    for (const region of ["c4", "mhc-ii", "amy1", "lpa", "kir"]) {
      const doc = JSON.parse(readFileSync(join(__dirname, `../../public/regions/${region}.reconcile.json`), "utf8")) as {
        records: { category: string }[];
        n_records: number;
        totals: Record<string, number>;
      };
      expect(doc.records).toHaveLength(doc.n_records);
      for (const [key, total] of Object.entries(doc.totals)) expect(doc.records.filter((row) => row.category === key)).toHaveLength(total);
    }
  });
});

describe("exported figure", () => {
  const figure = figureSvg({
    graph: {
      region_id: "c4",
      start: 31980000,
      end: 32050000,
      nodes: [
        { id: "a", length: 52000, so: 31932655, x: 31932655, y: 0, backbone: true },
        { id: "b", length: 9000, so: null, x: 32049000, y: 2, backbone: false },
      ],
      edges: [{ from: "a", to: "b" }],
    },
    genes: [{ symbol: "C4A", start: 31982057, end: 32002681, strand: "+" }],
    colorMode: "backbone",
  });

  it("has title, coordinates, gene track, legend and footnote as text", () => {
    for (const word of ["PanLoom C4", "GRCh38 chr6:31980000-32050000", "C4A (+)", "reference backbone", "Not for clinical use", "colour mode: backbone"]) {
      expect(figure).toContain(word);
    }
  });

  it("keeps every node inside the canvas", () => {
    const width = Number(figure.match(/viewBox="0 0 (\d+) /)![1]);
    const rects = [...figure.matchAll(/<rect x="([\d.]+)" y="[\d.]+" width="([\d.]+)"/g)];
    expect(rects.length).toBeGreaterThan(2);
    for (const [, x, w] of rects) expect(Number(x) + Number(w)).toBeLessThanOrEqual(width);
  });

  it("uses the same gene and reconcile colours as the workbench", () => {
    expect(FIGURE_GENE_COLORS).toEqual(GENE_PALETTE);
    expect(FIGURE_RECONCILE_COLORS).toEqual(RECONCILE_COLOR);
  });
});

describe("zip store", () => {
  it("packs named files without inventing extra members", async () => {
    const blob = zipStore([
      { name: "panloom-c4-session.json", body: sessionJson(snap) },
      { name: "reproduce.sh", body: reproduceSh("c4") },
    ]);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const text = new TextDecoder().decode(bytes);
    expect(text).toContain("panloom-c4-session.json");
    expect(text).toContain("reproduce.sh");
    expect(text).toContain('"region": "c4"');
    expect(text).not.toMatch(/AUROC/i);
    expect(bytes[0]).toBe(0x50);
    expect(bytes[1]).toBe(0x4b);
  });
});
