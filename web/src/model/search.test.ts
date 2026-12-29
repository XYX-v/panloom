import { describe, expect, it } from "vitest";
import { hitAvailable, parseSearch, searchHits } from "./search";

const catalog = {
  nodes: [
    { id: "s349695", so: 31957920, length: 1 },
    { id: "s329763", so: 31991051, length: 5580 },
    { id: "s329760", so: 31932655, length: 52028 },
  ],
  haplotypes: ["CHM13#1", "HG002#1", "HG002#2", "HG00232#1"],
  genes: [
    { symbol: "STK19", backbone: ["s329760"], start: 31971091, end: 31982821 },
    { symbol: "C4A", backbone: ["s329760", "s329761"], start: 31982057, end: 32002681 },
    { symbol: "C4A-AS1", backbone: ["s329764"], start: 31999976, end: 32003521 },
  ],
};

describe("parseSearch", () => {
  it("reads a node id", () => {
    expect(parseSearch("s349695").nodeId).toBe("s349695");
  });

  it("reads a haplotype id", () => {
    expect(parseSearch("HG002#1").hapId).toBe("HG002#1");
  });

  it("reads chr:pos, a bare coordinate, and a full reference tag", () => {
    expect(parseSearch("chr6:31991051")).toEqual({ raw: "chr6:31991051", text: "chr6:31991051", chrom: "chr6", pos: 31991051 });
    expect(parseSearch("31991051").pos).toBe(31991051);
    const tagged = parseSearch("GRCh38#0#chr6:31991051");
    expect(tagged.chrom).toBe("chr6");
    expect(tagged.pos).toBe(31991051);
  });
});

describe("searchHits", () => {
  it("jumps C4A to the gene before C4A-AS1", () => {
    const hits = searchHits("C4A", catalog);
    expect(hits[0]?.kind).toBe("gene");
    expect(hits[0]?.id).toBe("C4A");
    expect(hits.some((hit) => hit.id === "C4A-AS1")).toBe(true);
    expect(hits.length).toBeLessThanOrEqual(12);
  });

  it("finds a node, a haplotype prefix, and a locus", () => {
    expect(searchHits("s349695", catalog)[0]).toMatchObject({ kind: "node", id: "s349695" });
    expect(searchHits("HG002", catalog)[0]?.id).toBe("HG002#1");
    expect(searchHits("chr6:31991051", catalog)[0]).toMatchObject({ kind: "pos", id: "s329763" });
  });
});

describe("hitAvailable", () => {
  it("drops a recent node that the current graph does not contain", () => {
    expect(hitAvailable({ kind: "node", id: "s348272", label: "s348272" }, catalog)).toBe(false);
    expect(hitAvailable({ kind: "node", id: "s349695", label: "s349695" }, catalog)).toBe(true);
  });

  it("keeps a coordinate only when a current node covers it", () => {
    expect(hitAvailable({ kind: "pos", id: "chr6:31991051", label: "chr6:31991051" }, catalog, { start: 31980000, end: 32050000 })).toBe(true);
    expect(hitAvailable({ kind: "pos", id: "chr6:32510000", label: "chr6:32510000" }, catalog, { start: 31980000, end: 32050000 })).toBe(false);
  });
});
