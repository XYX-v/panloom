import { describe, expect, it } from "vitest";
import { acc, ci, count } from "./format";

describe("format", () => {
  it("never invents a missing number", () => {
    expect(acc(undefined)).toBe("—");
    expect(acc(null)).toBe("—");
    expect(count(undefined)).toBe("—");
    expect(ci(null, 0.1)).toBe("—");
  });

  it("prints published scores at fixed precision", () => {
    expect(acc(0.9906427080828771)).toBe("0.991");
    expect(acc(0.6474005345220806)).toBe("0.647");
    expect(count(52023)).toBe("52,023");
    expect(ci(0.000167, 0.025883)).toBe("0.000–0.026");
  });
});
