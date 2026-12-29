import { describe, expect, it } from "vitest";
import { attentionRows } from "./siteRows";

const row = (id: string, observed: string) => ({ id, observed, predicted: observed, masked: "" });

describe("attentionRows", () => {
  it("fills a missing cell from the nearest other individuals", () => {
    const rows = [row("A#1", "0.000000"), row("B#1", "01000000"), row("C#1", "10111111")];
    expect(attentionRows(rows, "5")[0]!.predicted[1]).toBe("1");
  });

  it("does not use the other haplotype of the same individual", () => {
    const rows = [row("A#1", "0.000000"), row("A#2", "02000000"), row("B#1", "01000000")];
    expect(attentionRows(rows, "5")[0]!.predicted[1]).toBe("1");
  });

  it("shows nothing when no reference observed the site", () => {
    const rows = [row("A#1", "0.000000"), row("B#1", "0.000000")];
    expect(attentionRows(rows, "5")[0]!.predicted[1]).toBe(".");
  });

  it("leaves a haplotype with no observed site untouched", () => {
    const rows = [row("A#1", "........"), row("B#1", "01000000")];
    expect(attentionRows(rows, "5")[0]!.predicted).toBe("........");
  });

  it("predicts hidden cells instead of copying them", () => {
    const rows = [row("A#1", "1".repeat(200)), row("B#1", "0".repeat(200))];
    const out = attentionRows(rows, "50")[0]!;
    const hidden = [...out.masked].flatMap((flag, i) => (flag === "1" ? [i] : []));
    expect(hidden.length).toBeGreaterThan(0);
    expect(hidden.every((i) => out.predicted[i] === "0")).toBe(true);
  });
});
