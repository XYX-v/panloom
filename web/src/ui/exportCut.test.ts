import { describe, expect, it } from "vitest";
import { bubbleCsv, clusterOrder, compareBed, compareVcf, hapSimilarity, reconcileVcf, waveDiffs } from "./exportCut";

describe("allele clustering", () => {
  it("groups similar haplotype rows", () => {
    const names = ["a", "b", "c"];
    const calls = ["000", "111", "001"];
    const order = clusterOrder(names, calls);
    expect(order[0]).toBe(0);
    expect(order[1]).toBe(2);
    expect(hapSimilarity("000", "001")).toBeGreaterThan(hapSimilarity("000", "111"));
  });

  it("lists wave VCF differences without inventing walks", () => {
    const diffs = waveDiffs(
      {
        haplotypes: ["HG#0", "HG#1"],
        bubble_ids: ["b:1", "b:2"],
        bubble_calls: ["0.", "1."],
      },
      "HG#0",
      "HG#1",
    );
    expect(diffs).toEqual([{ id: "b:1", a: "0", b: "1" }]);
  });

  it("writes reconcile records as VCF-like rows without walks", () => {
    const text = reconcileVcf("chr6", [
      { category: "match", pos: 10, ref: "A", alt: "G" },
      { category: "graph_only", pos: 11, ref: "C", alt: "T" },
    ]);
    expect(text).toContain("##fileformat=VCFv4.2");
    expect(text).toContain("chr6\t10\t.\tA\tG\t.\t.\tCAT=match");
    expect(text).not.toContain("Walk");
  });

  it("writes compare BED/VCF from bubble spans without inventing walks", () => {
    const diffs = [{ id: "b:1", a: "0", b: "1" }];
    const bubbles = [{ id: "b:1", start: 100, end: 120, kind: "bubble", members: ["n1"] }];
    const bed = compareBed("chr6", diffs, bubbles);
    const vcf = compareVcf("chr6", diffs, bubbles);
    expect(bed).toContain("chr6\t100\t120\tb:1\t0\t1");
    expect(vcf).toContain("chr6\t100\tb:1\t.\t.\t.\t.\tA=0;B=1");
    expect(vcf).toContain("Not a graph walk");
    const csv = bubbleCsv(bubbles, () => ["C4A"], () => "match");
    expect(csv.split("\n")[0]).toBe("id,kind,start,end,members,genes,reconcile");
    expect(csv).toContain("b:1,bubble,100,120,1,C4A,match");
  });
});
