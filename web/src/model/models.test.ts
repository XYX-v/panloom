import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { COLOR_MODES } from "./logic";
import { trainingClosed, type ModelCard } from "./models";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");

describe("model product stays closed without scores", () => {
  it("copies feasibility gates and does not invent metrics", () => {
    const disk = JSON.parse(readFileSync(join(root, "results/models.json"), "utf8")) as ModelCard;
    const publicFile = JSON.parse(readFileSync(join(root, "web/public/models.json"), "utf8")) as ModelCard;
    const feasibility = JSON.parse(readFileSync(join(root, "results/ml_feasibility.json"), "utf8")) as {
      gates: { m1_train: boolean; m2_train: boolean };
    };
    expect(publicFile).toEqual(disk);
    expect(disk.gates).toEqual(feasibility.gates);
    expect(disk.gates.m1_train).toBe(false);
    expect(disk.gates.m2_train).toBe(false);
    expect(disk.scores).toBeNull();
    expect(disk.metrics).toBeNull();
    expect(disk.threshold).toBeNull();
    expect(disk.blind_spot_count).toBe(0);
    expect(disk.imputed_cells).toBe(0);
    expect(trainingClosed(disk)).toBe(true);
    const text = JSON.stringify(disk).toLowerCase();
    expect(text.includes("auroc")).toBe(false);
    expect(text.includes("auprc")).toBe(false);
    expect(COLOR_MODES).toContain("impute");
  });
});
