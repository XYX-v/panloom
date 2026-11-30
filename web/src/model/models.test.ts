import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { COLOR_MODES } from "./logic";
import { ecoliModelsOpen, trainingClosed, type ModelCard } from "./models";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");

describe("model product copies feasibility gates", () => {
  it("copies feasibility gates and only reports E. coli metrics that exist on disk", () => {
    const disk = JSON.parse(readFileSync(join(root, "results/models.json"), "utf8")) as ModelCard;
    const publicFile = JSON.parse(readFileSync(join(root, "web/public/models.json"), "utf8")) as ModelCard;
    const feasibility = JSON.parse(readFileSync(join(root, "results/ml_feasibility.json"), "utf8")) as {
      gates: ModelCard["gates"];
    };
    const metrics = JSON.parse(readFileSync(join(root, "results/models/ecoli_metrics.json"), "utf8")) as {
      m1: Record<string, { auroc: number | null; auprc: number | null }>;
      m1_deployed: string;
    };
    expect(publicFile).toEqual(disk);
    expect(disk.gates).toEqual(feasibility.gates);
    expect(disk.gates.m1_train).toBe(feasibility.gates.m1_train);
    expect(disk.gates.m2_train).toBe(feasibility.gates.m2_train);
    expect(trainingClosed(disk)).toBe(!disk.gates.m1_train && !disk.gates.m2_train);
    expect(ecoliModelsOpen(disk)).toBe(true);
    expect(disk.gates.ecoli_m1_explore).toBe(true);
    expect(disk.metrics?.m1?.gbdt?.auroc).toBe(metrics.m1.gbdt.auroc);
    expect(disk.metrics?.m1_deployed).toBe(metrics.m1_deployed);
    if (disk.metrics?.human_m2) {
      const human = JSON.parse(readFileSync(join(root, "results/models/human_m2.json"), "utf8")) as {
        beats_majority: boolean;
        deployed: string;
        site_block: { nn?: { accuracy_mean: number }; majority?: { accuracy_mean: number } };
      };
      expect(disk.metrics.human_m2.beats_majority).toBe(human.beats_majority);
      expect(disk.metrics.human_m2.deployed).toBe(human.deployed);
      expect(disk.gates.m2_train).toBe(human.beats_majority);
      expect(disk.metrics.human_m2.site_block?.nn?.accuracy_mean).toBe(human.site_block.nn?.accuracy_mean);
      expect(disk.metrics.human_m2.site_block?.majority?.accuracy_mean).toBe(human.site_block.majority?.accuracy_mean);
    }
    expect(disk.blind_spot_count).toBeGreaterThan(0);
    expect(COLOR_MODES).toContain("impute");
  });
});
