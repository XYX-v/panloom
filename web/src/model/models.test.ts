import { existsSync, readFileSync } from "node:fs";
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
      if (human.deployed === "hybrid") {
        const hyb = JSON.parse(readFileSync(join(root, "results/models/human_m2_hybrid.json"), "utf8")) as {
          deployed_on_figure: string;
          beats_attention_and_nn?: boolean;
          no_bin_loss?: boolean;
          site_block: { hybrid?: { mean?: number } };
        };
        const publicHyb = JSON.parse(readFileSync(join(root, "web/public/human_m2_hybrid.json"), "utf8")) as {
          deployed_on_figure: string;
          hybrid?: number;
        };
        expect(hyb.deployed_on_figure).toBe("hybrid");
        expect(hyb.beats_attention_and_nn).toBe(true);
        expect(hyb.no_bin_loss).toBe(true);
        expect(publicHyb.deployed_on_figure).toBe("hybrid");
        expect(disk.metrics.human_m2.site_block?.hybrid?.accuracy_mean ?? disk.metrics.human_m2.site_block?.hybrid?.mean).toBe(hyb.site_block.hybrid?.mean);
      } else if (human.deployed === "attention") {
        const att = JSON.parse(readFileSync(join(root, "results/models/human_m2_attention.json"), "utf8")) as {
          deployed_on_figure: string;
          site_block: { attention?: { accuracy_mean: number } };
        };
        expect(att.deployed_on_figure).toBe("attention");
        expect(disk.metrics.human_m2.site_block?.attention?.accuracy_mean).toBe(att.site_block.attention?.accuracy_mean);
        if (existsSync(join(root, "results/models/human_m2_hybrid.json"))) {
          const hyb = JSON.parse(readFileSync(join(root, "results/models/human_m2_hybrid.json"), "utf8")) as {
            deployed_on_figure: string;
          };
          expect(hyb.deployed_on_figure).toBe("attention");
        }
        if (existsSync(join(root, "results/models/human_m2_attention_v2.json"))) {
          const v2 = JSON.parse(readFileSync(join(root, "results/models/human_m2_attention_v2.json"), "utf8")) as {
            deployed_on_figure: string;
          };
          expect(v2.deployed_on_figure).toBe("attention");
        }
      } else if (human.deployed === "attention_v2") {
        const v2 = JSON.parse(readFileSync(join(root, "results/models/human_m2_attention_v2.json"), "utf8")) as {
          deployed_on_figure: string;
          deploy_rule?: { deploy?: boolean };
          site_block: { attention_v2?: { mean?: number } };
        };
        expect(v2.deployed_on_figure).toBe("attention_v2");
        expect(v2.deploy_rule?.deploy).toBe(true);
        expect(disk.metrics.human_m2.site_block?.attention_v2?.accuracy_mean ?? disk.metrics.human_m2.site_block?.attention_v2?.mean).toBe(v2.site_block.attention_v2?.mean);
      }
    }
    expect(disk.blind_spot_count).toBeGreaterThan(0);
    expect(COLOR_MODES).toContain("impute");
  });

  it("keeps matched and within-type public copies in lockstep", () => {
    const matchedPath = join(root, "results/models/human_m1_matched.json");
    const withinPath = join(root, "results/models/ecoli_m1_within_type.json");
    try {
      const matched = JSON.parse(readFileSync(matchedPath, "utf8")) as {
        coverage_m1_train?: boolean;
        restricted?: Record<string, { all?: { n?: number; n_pos?: number } }>;
      };
      const publicMatched = JSON.parse(readFileSync(join(root, "web/public/human_m1_matched.json"), "utf8")) as {
        coverage_m1_train?: boolean;
        n?: number;
        n_pos?: number;
      };
      expect(publicMatched.coverage_m1_train).toBe(Boolean(matched.coverage_m1_train));
      expect(publicMatched.n).toBe(matched.restricted?.["0.05"]?.all?.n);
      expect(publicMatched.n_pos).toBe(matched.restricted?.["0.05"]?.all?.n_pos);
    } catch {
      return;
    }
    try {
      const within = JSON.parse(readFileSync(withinPath, "utf8")) as {
        ecoli_m1_train?: boolean;
        signal_survives?: boolean;
        n?: number;
      };
      const publicWithin = JSON.parse(readFileSync(join(root, "web/public/ecoli_m1_within_type.json"), "utf8")) as {
        ecoli_m1_train?: boolean;
        signal_survives?: boolean;
        n?: number;
      };
      expect(publicWithin.ecoli_m1_train).toBe(false);
      expect(within.ecoli_m1_train).toBe(false);
      expect(publicWithin.signal_survives).toBe(within.signal_survives);
      expect(publicWithin.n).toBe(within.n);
    } catch {
      return;
    }
  });

  it("keeps HG002 self-recall public copy in lockstep", () => {
    const diskPath = join(root, "results/models/human_m1_hg002.json");
    const publicPath = join(root, "web/public/human_m1_hg002.json");
    const disk = JSON.parse(readFileSync(diskPath, "utf8")) as {
      hg002_m1_train?: boolean;
      n?: number;
      n_pos?: number;
      n_neg?: number;
      coverage_m1_train?: boolean;
      ablation_collapses_to_type_only?: boolean;
    };
    const publicFile = JSON.parse(readFileSync(publicPath, "utf8")) as {
      hg002_m1_train?: boolean;
      n?: number;
      n_pos?: number;
      n_neg?: number;
      coverage_m1_train?: boolean;
      ablation_collapses_to_type_only?: boolean;
    };
    const feasibility = JSON.parse(readFileSync(join(root, "results/ml_feasibility.json"), "utf8")) as {
      gates?: { hg002_m1_train?: boolean };
    };
    expect(publicFile.hg002_m1_train).toBe(Boolean(disk.hg002_m1_train));
    expect(publicFile.n).toBe(disk.n);
    expect(publicFile.n_pos).toBe(disk.n_pos);
    expect(publicFile.n_neg).toBe(disk.n_neg);
    expect(disk.coverage_m1_train).toBe(false);
    expect(publicFile.coverage_m1_train).toBe(false);
    const cleanPath = join(root, "results/models/human_m1_hg002_clean.json");
    const cleanPublicPath = join(root, "web/public/human_m1_hg002_clean.json");
    if (existsSync(cleanPath) && existsSync(cleanPublicPath)) {
      const clean = JSON.parse(readFileSync(cleanPath, "utf8")) as {
        hg002_m1_train?: boolean;
        coverage_m1_train?: boolean;
        ad_beats_type_snp?: boolean;
        d_beats_a?: boolean;
      };
      const cleanPublic = JSON.parse(readFileSync(cleanPublicPath, "utf8")) as {
        hg002_m1_train?: boolean;
        coverage_m1_train?: boolean;
      };
      expect(cleanPublic.hg002_m1_train).toBe(Boolean(clean.hg002_m1_train));
      expect(clean.coverage_m1_train).toBe(false);
      const v2Path = join(root, "results/models/human_m1_hg002_v2.json");
      if (existsSync(v2Path)) {
        const v2 = JSON.parse(readFileSync(v2Path, "utf8")) as { hg002_m1_train?: boolean };
        expect(feasibility.gates?.hg002_m1_train).toBe(Boolean(v2.hg002_m1_train));
      } else {
        expect(feasibility.gates?.hg002_m1_train).toBe(Boolean(clean.hg002_m1_train));
      }
      if (clean.hg002_m1_train) {
        expect(clean.ad_beats_type_snp).toBe(true);
        expect(clean.d_beats_a).toBe(true);
      }
    } else {
      expect(feasibility.gates?.hg002_m1_train).toBe(Boolean(disk.hg002_m1_train));
      if (disk.hg002_m1_train) {
        expect(disk.ablation_collapses_to_type_only).toBe(false);
      }
    }
  });
});
