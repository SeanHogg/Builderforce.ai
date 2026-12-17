import { describe, expect, it } from "vitest";
import type { ConsistencyFinding } from "./consistency.js";
import { findingId, updatedKnownFindings, type KnownFinding } from "./knownFindings.js";

const stopFinding = (surface: string): ConsistencyFinding => ({
  surface,
  prompt: "stop-midrun",
  field: "accepted",
  expected: "true",
  actual: "false",
  divergesAt: "packages/agent-run/src/runSettle.ts",
});

describe("updatedKnownFindings (D7)", () => {
  it("regression: accepts a finding triaged to D7 without --triage", () => {
    const findings = [stopFinding("cloud"), stopFinding("workforce")];
    const prior: KnownFinding[] = findings.map((f) => ({ id: findingId(f), divergence: "D7", note: "a Stop settles as failed/cancelled" }));
    const next = updatedKnownFindings(findings, prior);
    expect(next.map((k) => k.divergence)).toEqual(["D7", "D7"]);
  });
});
