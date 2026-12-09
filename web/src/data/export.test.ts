import { describe, expect, it } from "vitest";
import { sessionHtml, sessionJson, type SessionSnapshot } from "./export";

const snap: SessionSnapshot = {
  region: "c4",
  graph: "gbz",
  thread: "thread_0",
  hap: "HG002#1",
  hap2: null,
  node: "163285711",
  method: "attention_v2",
  mask: "20",
  url: "http://127.0.0.1:5192/?region=c4",
};

const limit = "Numbers come only from JSON. Rare-site attention v2 still loses to NN. M1 is HG002 self-recall, not coverage.";

describe("session export", () => {
  it("writes snapshot fields into JSON and HTML without invented scores", () => {
    const json = sessionJson(snap);
    expect(json).toContain('"region": "c4"');
    expect(json).toContain('"thread": "thread_0"');
    expect(json).not.toMatch(/AUROC/i);
    const html = sessionHtml(snap, limit);
    expect(html).toContain("http://127.0.0.1:5192/?region=c4");
    expect(html).toContain("c4");
    expect(html).toContain("gbz");
    expect(html).toContain("thread_0");
    expect(html).toContain("HG002#1");
    expect(html).toContain("163285711");
    expect(html).toContain("attention_v2");
    expect(html).toContain("python -m panloom eval-m2");
    expect(html).toContain(limit);
    expect(html).not.toMatch(/AUROC/i);
    expect(html).not.toMatch(/0\.99/);
  });
});
