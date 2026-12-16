import { describe, expect, it } from "vitest";
import type { ConsistencyFinding } from "./consistency.js";
import { findingId, ratchetFindings, updatedKnownFindings, type KnownFinding } from "./knownFindings.js";

const finding = (surface: string, actual = "x"): ConsistencyFinding => ({ surface, prompt: "read-only", field: "path", expected: "opening", actual, divergesAt: "runAgent.ts" });

describe("findingId", () => {
  it("names the finding by every field, so a changed value is a new finding", () => {
    expect(findingId(finding("cloud"))).toBe("read-only | cloud | path | opening | x");
    expect(findingId(finding("cloud", "y"))).not.toBe(findingId(finding("cloud")));
  });
});

describe("ratchetFindings", () => {
  it("regression: splits findings into known and unknown, and reports a known finding that disappeared as closed", () => {
    const known: KnownFinding[] = [
      { id: findingId(finding("cloud")), divergence: "D1", note: "browser worker loop" },
      { id: findingId(finding("rovr")), divergence: "D2", note: "gone now" },
    ];
    const ratchet = ratchetFindings([finding("cloud"), finding("vscode")], known);
    expect(ratchet.known.map((f) => f.surface)).toEqual(["cloud"]);
    expect(ratchet.unknown.map((f) => f.surface)).toEqual(["vscode"]);
    expect(ratchet.closed.map((k) => k.note)).toEqual(["gone now"]);
  });

  it("treats every finding as unknown when the baseline lists none", () => {
    expect(ratchetFindings([finding("cloud")]).unknown).toHaveLength(1);
  });
});

describe("updatedKnownFindings", () => {
  it("keeps a known finding's triage and drops a closed one", () => {
    const prior: KnownFinding[] = [
      { id: findingId(finding("cloud")), divergence: "D1", note: "n" },
      { id: "closed one", divergence: "D3", note: "c" },
    ];
    expect(updatedKnownFindings([finding("cloud")], prior)).toEqual([prior[0]]);
  });

  it("regression: refuses a finding with no divergence id unless triage, then writes it with an empty one", () => {
    expect(() => updatedKnownFindings([finding("vscode")])).toThrow(/no divergence id[\s\S]*read-only \| vscode/);
    expect(updatedKnownFindings([finding("vscode")], [], true)).toEqual([
      { id: findingId(finding("vscode")), divergence: "", note: "path diverges at runAgent.ts" },
    ]);
  });
});
