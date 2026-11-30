import { beforeEach, describe, expect, it } from "vitest";
import { forgetAnalysisJournal, keyLabel, recordRun, toolFields, whyRan } from "./l3AnalysisJournal";

beforeEach(() => forgetAnalysisJournal());

describe("whyRan", () => {
  it("names the first ask of a root, a changed tree, and each way an unchanged tree runs again", () => {
    expect(whyRan("r", "a")).toBe("first-ask");
    recordRun("r", "a", true);
    expect(whyRan("r", "b")).toBe("tree-changed");
    expect(whyRan("r", "a")).toBe("evicted");
    recordRun("r", "a", 60_000);
    expect(whyRan("r", "a")).toBe("partial-expired");
    recordRun("r", "a", false);
    expect(whyRan("r", "a")).toBe("not-kept");
  });

  it("keeps each root's memory apart", () => {
    recordRun("r1", "a", true);
    expect(whyRan("r2", "a")).toBe("first-ask");
  });
});

describe("keyLabel", () => {
  it("shortens the sha to 12 characters and keeps the scope", () => {
    expect(keyLabel("0123456789abcdef|r|.|.|-|g")).toBe("0123456789ab|r|.|.|-|g");
    expect(keyLabel(null)).toBe("unidentified");
  });
});

describe("toolFields", () => {
  it("reads each tool's status (with its reason), truncated and keep, and only what exists", () => {
    const result = { extracted: [], snapshot: { truncated: true, tools: [{ name: "knip", status: "failed" }, { name: "jscpd", status: "not_measured", reason: "analyzer-unavailable" }] } };
    expect(toolFields(result as never, 30_000)).toEqual({ knip: "failed", jscpd: "not_measured(analyzer-unavailable)", truncated: true, keep: 30_000 });
  });

  it("regression: tool entries carry their run time into the journal, with and without a reason", () => {
    const result = { extracted: [], snapshot: { tools: [
      { name: "knip", status: "complete", ms: 1234.4 },
      { name: "jscpd", status: "not_measured", reason: "analyzer-unavailable", ms: 7 },
      { name: "dependency-cruiser", status: "complete" },
    ] } };
    expect(toolFields(result as never, true)).toEqual({
      knip: "complete:1234", jscpd: "not_measured(analyzer-unavailable):7", "dependency-cruiser": "complete", keep: true,
    });
  });

  it("a run with no snapshot reports only the keep", () => {
    expect(toolFields({ extracted: [], snapshot: null }, false)).toEqual({ keep: false });
  });
});
