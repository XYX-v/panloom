import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");

describe("static api", () => {
  it("copies published M2 scores without rewriting them", () => {
    const src = JSON.parse(readFileSync(join(root, "web/public/human_m2_attention_v2.json"), "utf8")) as {
      attention_v2: number;
      nn: number;
      bins: { rare: { attention_v2: number; nn: number } };
      deployed_on_figure: string;
    };
    const api = JSON.parse(readFileSync(join(root, "web/public/api/models/m2.json"), "utf8")) as {
      pooled: { attention_v2: number; nn: number };
      bins: { rare: { attention_v2: number; nn: number } };
      deployed_on_figure: string;
    };
    expect(api.deployed_on_figure).toBe(src.deployed_on_figure);
    expect(api.pooled.attention_v2).toBe(src.attention_v2);
    expect(api.pooled.nn).toBe(src.nn);
    expect(api.bins.rare.attention_v2).toBe(src.bins.rare.attention_v2);
    expect(api.bins.rare.attention_v2).toBeLessThan(api.bins.rare.nn);
  });

  it("keeps the HG002 self-recall note on the M1 payload", () => {
    const src = JSON.parse(readFileSync(join(root, "web/public/human_m1_hg002_v2.json"), "utf8")) as {
      ad: number;
      indel_gbdt: number;
      snv_gbdt: number;
      note: string;
    };
    const api = JSON.parse(readFileSync(join(root, "web/public/api/models/m1.json"), "utf8")) as {
      hg002_v2: { ad: number; indel_gbdt: number; snv_gbdt: number; note: string };
    };
    expect(api.hg002_v2.ad).toBe(src.ad);
    expect(api.hg002_v2.indel_gbdt).toBe(src.indel_gbdt);
    expect(api.hg002_v2.snv_gbdt).toBe(src.snv_gbdt);
    expect(api.hg002_v2.note).toContain("self-recall");
  });

  it("publishes C4 GBZ counts instead of the 35-node SV schematic", () => {
    const api = JSON.parse(readFileSync(join(root, "web/public/api/regions.json"), "utf8")) as {
      regions: {
        id: string;
        node_count: number;
        sv: { node_count: number; path_count: number };
        gbz: { node_count: number; path_count: number; named_sample_paths: number; walks: string };
      }[];
    };
    const c4 = api.regions.find((item) => item.id === "c4");
    expect(c4).toBeTruthy();
    expect(c4?.gbz.node_count).toBeGreaterThanOrEqual(1000);
    expect(c4?.sv.node_count).toBe(35);
    expect(c4?.sv.path_count).toBe(0);
    expect(c4?.node_count).toBe(c4?.gbz.node_count);
    expect(c4?.gbz.walks).toBe("inline");
    expect(c4?.gbz.named_sample_paths).toBe(0);
    const amy1 = api.regions.find((item) => item.id === "amy1");
    expect(amy1?.gbz.walks).toBe("deferred");
    expect(amy1?.gbz.path_count).toBeGreaterThan(0);
    expect(amy1?.gbz.named_sample_paths).toBe(0);
    const kir = api.regions.find((item) => item.id === "kir");
    expect(kir?.gbz.walks).toBe("deferred");
    expect(kir?.gbz.path_count).toBeGreaterThan(0);
    expect(kir?.gbz.named_sample_paths).toBe(0);
    const ecoli = api.regions.find((item) => item.id === "ecoli");
    expect(ecoli?.gbz.walks).toBe("none");
  });
});
