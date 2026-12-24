/**
 * regression: the ONE client builder of the outcome request (`runOutcomeRequestOf`) never builds a body the door refuses. An
 * evidence payload within the parse bounds can still serialize past `MAX_RUN_OUTCOME_BODY_BYTES` (a report of long identities):
 * then the trace and the efficiency report are dropped WHOLE (absent, never truncated into something that looks complete) and
 * the routing row still sends.
 */
import { describe, expect, it } from "vitest";
import { MAX_RUN_OUTCOME_BODY_BYTES, type RunOutcomeEfficiency } from "@builderforce/learned-routing";
import type { RunOutcomeRow } from "../../src/contract.js";
import { runOutcomeRequestOf, withinRunOutcomeBodyLimit } from "../../src/telemetry/runOutcomeRequest.js";

const ROW: RunOutcomeRow = {
  entryPoint: "vscode", steps: 2, toolCalls: 1, toolErrors: 0, compactions: 0, stallRecoveries: 0, escalations: 0,
  verify: "not-run", terminalStatus: "finished", model: "model-a",
};
const TRACE = { spans: [{ stage: "kernel", op: "model_request", ms: 5, startedAt: 0, step: 0, model: true as const }], steps: 1, turns: 1, calls: 1, invocations: 1 };

/** A report each of whose findings carries the longest identity the parse admits: 32 members of 400 chars. */
function oversizeReport(): RunOutcomeEfficiency {
  const long = (k: number) => `${k}`.padEnd(400, "x");
  const findings = Array.from({ length: 256 }, (_, k) => ({
    ruleId: "efficiency.cardinality-exceeded", location: "kernel", severity: "error", confidence: "high", params: { observed: 2, allowed: 1 },
    identity: { id: long(k), anchor: long(k + 1), anchorKind: "stage", members: Array.from({ length: 32 }, (_m, i) => long(i)) },
  }));
  return { findings, measured: ["efficiency.cardinality-exceeded"], unmeasured: [] };
}

const bytes = (v: unknown) => new TextEncoder().encode(JSON.stringify(v)).length;

describe("regression: an oversize outcome body", () => {
  it("drops the trace and the efficiency report whole, and the routing row still sends", () => {
    const efficiency = oversizeReport();
    expect(bytes(efficiency)).toBeGreaterThan(MAX_RUN_OUTCOME_BODY_BYTES);
    const request = runOutcomeRequestOf({ ...ROW, trace: TRACE, efficiency }, { clientRunId: "run-1" });
    expect(request).not.toBeNull();
    expect(request).not.toHaveProperty("trace");
    expect(request).not.toHaveProperty("efficiency");
    expect(request).toMatchObject({ clientRunId: "run-1", model: "model-a", terminalStatus: "completed", steps: 2 });
    expect(bytes(request)).toBeLessThanOrEqual(MAX_RUN_OUTCOME_BODY_BYTES);
  });

  it("keeps the evidence of a body within the limit as it is", () => {
    const efficiency: RunOutcomeEfficiency = { findings: [], measured: ["efficiency.cardinality-exceeded"], unmeasured: [] };
    const request = runOutcomeRequestOf({ ...ROW, trace: TRACE, efficiency }, { clientRunId: "run-2" });
    expect(request?.trace).toEqual(TRACE);
    expect(request?.efficiency).toEqual(efficiency);
  });

  it("withinRunOutcomeBodyLimit returns a request with no evidence unchanged", () => {
    const request = runOutcomeRequestOf(ROW, { clientRunId: "run-3" })!;
    expect(withinRunOutcomeBodyLimit(request)).toBe(request);
  });
});
