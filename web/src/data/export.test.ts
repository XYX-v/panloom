import { describe, expect, it } from "vitest";
import {
  RECONCILE_CATS,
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
    expect(gfa).toContain("S\tn1\tACGT\tLN:i:10\tSO:i:100");
    expect(gfa).toContain("S\tn2\tN\tLN:i:4");
    expect(gfa).toContain("L\tn1\t+\tn2\t+\t0M");
    expect(gfa).toContain("P\tthread_0\tn1+,n2+\t*");
    expect(gfa).not.toContain("SAMPLE");
    expect(gfa).not.toMatch(/AUROC/i);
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

  it("writes reproduce.sh with eval-m2 and export --region", () => {
    const sh = reproduceSh("c4");
    expect(sh).toContain("python -m panloom eval-m2");
    expect(sh).toContain("python -m panloom export --region c4");
    expect(sh).not.toMatch(/AUROC/i);
    expect(sh).not.toContain("SAMPLE");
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
