import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { citationsOf, type ReproduceFile } from "./reproduce";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");

describe("literature comparisons", () => {
  it("keeps the public file in lockstep with results", () => {
    const full = JSON.parse(readFileSync(join(root, "results/reproduce.json"), "utf8")) as ReproduceFile & {
      items: Array<{ ours: { copy_number?: null }; figure: string }>;
    };
    const view = JSON.parse(readFileSync(join(root, "web/public/regions/reproduce.json"), "utf8")) as ReproduceFile;
    expect(view.items.map((item) => item.id)).toEqual(full.items.map((item) => item.id));
    expect(view.items).toHaveLength(3);
    const rccx = full.items.find((item) => item.id === "c4-rccx");
    expect(rccx?.ours.copy_number).toBeNull();
    expect(citationsOf(view.items[0])[0].doi).toBe("10.1371/journal.pgen.1000344");
  });

  it("copies literature figures into the public tree", () => {
    for (const name of ["ecoli-core.svg", "stx2a.svg", "c4-rccx.svg"]) {
      const body = readFileSync(join(root, "web/public/reproduce", name), "utf8");
      expect(body).toContain("<svg");
    }
  });
});
