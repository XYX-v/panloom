import { describe, expect, it } from "vitest";
import {
  bubbleForNode,
  bubbleMembers,
  currentCaseStep,
  DEMO_MS,
  DEMO_REGION,
  DEMO_STEPS,
  demoFocusId,
  focusNode,
  EMPTY_CASE,
  hapBubbleNodes,
  lazyRows,
  maskPattern,
  predictRow,
  type AlleleRow,
} from "./demo";

describe("demo play", () => {
  it("walks overview → chain → bubble → node on C4 at 1500ms", () => {
    expect(DEMO_REGION).toBe("c4");
    expect(DEMO_MS).toBe(1500);
    expect(DEMO_STEPS.map((step) => step.level)).toEqual(["overview", "chain", "bubble", "node"]);
    expect(DEMO_STEPS.every((step) => step.region === "c4")).toBe(true);
  });

  it("maps a matrix bubble id onto graph node members", () => {
    expect(bubbleMembers("b:s349695")).toEqual(["s349695"]);
    expect(bubbleMembers("b:s352179.s352180")).toEqual(["s352179", "s352180"]);
    expect(bubbleForNode(["b:s349695", "b:s353635"], "s353635")).toBe("b:s353635");
    expect(demoFocusId(["s329760", "s349695"])).toBe("s329760");
    expect(demoFocusId([])).toBeNull();
    expect(
      focusNode([
        { id: "1", backbone: false, length: 1 },
        { id: "20", backbone: false, length: 40 },
        { id: "9", backbone: true, length: 900 },
      ]),
    ).toBe("20");
  });
});

describe("C4 case helpers", () => {
  const bubbles = ["b:s349695", "b:s352179.s352180", "b:s353635"];
  const rows: AlleleRow[] = [
    { id: "HG002#1", observed: "0x0", predicted: "0x0", masked: "000" },
    { id: "HG005#1", observed: "xxx", predicted: "xx0", masked: "001" },
    { id: "CHM13#2", observed: "...", predicted: "xxx", masked: "111" },
    { id: "HG00097#1", observed: "0xx", predicted: "0xx", masked: "000" },
    { id: "HG012#1", observed: "xxx", predicted: "xxx", masked: "000" },
  ];

  it("lights allele-linked bubble members, not a DFS of the whole graph", () => {
    const nodes = hapBubbleNodes(bubbles, "x0x");
    expect(nodes).toContain("s349695");
    expect(nodes).toContain("s353635");
    expect(nodes).toContain("s352179");
    expect(nodes).not.toContain("s352180");
    const c4 = hapBubbleNodes(
      [
        "b:s349695",
        "b:s352179.s352180.s352181.s352182.s352183.s352184.s355491.s356415.s359058",
        "b:s353635",
        "b:s346622",
        "b:s348269.s348270.s348271.s348272.s348273.s349372.s349373.s356416",
        "b:s359454",
        "b:s357234",
      ],
      "xx000xx",
    );
    expect(c4.length).toBeGreaterThan(0);
    expect(c4).toContain("s349695");
  });

  it("changes predicted letters when the method changes", () => {
    const v2 = predictRow(rows, 1, "attention_v2");
    const majority = predictRow(rows, 1, "majority");
    const nn = predictRow(rows, 1, "nn");
    expect(v2).toBe("xx0");
    expect(majority).toBe("0xx");
    expect(nn).toBe("xxx");
    expect(new Set([v2, majority, nn]).size).toBe(3);
  });

  it("lazy rows match eager prediction and masking, and stay fast on a full-size matrix", () => {
    for (const method of ["majority", "nn", "attention_v2"] as const) {
      const lazy = lazyRows(rows, method, "20");
      lazy.forEach((row, i) => {
        expect(row.predicted).toBe(predictRow(rows, i, method));
        expect(row.masked).toBe(maskPattern(row.id, row.observed, "20"));
      });
    }
    const big = Array.from({ length: 464 }, (_, r) => ({
      id: `h${r}`,
      observed: Array.from({ length: 970 }, (_, c) => ((r * 31 + c * 7) % 5 === 0 ? "." : String((r + c) % 3))).join(""),
      predicted: "",
      masked: "",
    }));
    const t0 = performance.now();
    lazyRows(big, "nn", "50").slice(0, 30).forEach((row) => row.predicted);
    expect(performance.now() - t0).toBeLessThan(1500);
  });

  it("mask bits match the string hash they used to", () => {
    const hash = (text: string) => {
      let h = 2166136261;
      for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
      return h >>> 0;
    };
    const id = "HG002#1";
    const observed = "x0.x1";
    const pct = "20" as const;
    let expectMask = "";
    for (let i = 0; i < observed.length; i += 1) {
      if (observed[i] === ".") {
        expectMask += "1";
        continue;
      }
      expectMask += hash(`${id}|${i}|${pct}`) / 4294967295 < 0.2 ? "1" : "0";
    }
    expect(maskPattern(id, observed, pct)).toBe(expectMask);
  });

  it("keeps unknown cells masked and remasks by percentage", () => {
    expect(maskPattern("CHM13#2", "...", "5")).toBe("111");
    expect(maskPattern("HG002#1", "xx0", "5")).not.toBe(maskPattern("HG002#1", "xx0", "50"));
  });

  it("advances the case to the first unfinished step", () => {
    expect(currentCaseStep(EMPTY_CASE)).toBe("fork");
    expect(currentCaseStep({ ...EMPTY_CASE, fork: true, matrix: true })).toBe("compare");
  });
});
