/**
 * regression: a call is counted when its dispatch STARTS. A run with governance gates and a guard bound runs `governance_check` and
 * `guard_check` for every call before any of a read-only batch dispatches, so a count taken only after a call ran (the tally's
 * `toolCalls`) lagged behind those spans: an `analyze_run_efficiency` call reading the run's OWN trace mid-run saw its own checks and
 * its sibling's as a `call`-scope cardinality error. Counted at the door (`callsDispatched`), the in-flight call and its siblings in
 * the same turn are each one call, and the run reports zero error findings mid-run and at its end.
 */
import { describe, expect, it } from "vitest";
import type { Capability, PolicyGate } from "@builderforce/agent-tools";
import type { ShipPolicy } from "@builderforce/agent-tools/run-guards";
import { openRun, type ModelCompletion, type ModelRequest, type RunOutcomeRow, type RunPorts } from "../../src/index.js";
import { TEST_POLICY, TEST_TASK } from "../support/policyContext.js";

/** A governance gate on a tool this run never calls: the gate hook is bound and checks every call. */
const GATES: PolicyGate[] = [{ id: "no-deploy", tool: "deploy", effect: "block", reason: "never deploy from a test" }];
/** The ship policy's publish refusal: the guards hook's `beforeDispatch` is bound and checks every call. */
const SHIP: ShipPolicy = { mode: "pull_request", merge: "on_green", review: "none", source: "project_settings" };

type Finding = { ruleId: string; location: string; severity: string };

describe("regression: an in-run analyze_run_efficiency call with no trace counts itself and its siblings", () => {
  it("governance and guard gates bound, a sibling call in the same turn: zero error findings mid-run and at the end", async () => {
    const requests: ModelRequest[] = [];
    const rows: RunOutcomeRow[] = [];
    const script: ModelCompletion[] = [
      { content: "", toolCalls: [
        { id: "s1", name: "list_files", arguments: JSON.stringify({ path: "src" }) },
        { id: "a1", name: "analyze_run_efficiency", arguments: "{}" },
      ] },
      { content: "Checked." },
    ];
    let n = 0;
    const ports: RunPorts = {
      model: { complete: async (request) => { requests.push(request); return script[n++] ?? { content: "Checked." }; } },
      capabilities: { capabilities: new Set<Capability>(["static-check"]) },
      store: { load: () => undefined, save: () => undefined },
      events: { emit: () => undefined, outcome: (row) => { rows.push(row); }, workflow: () => undefined },
      human: { ask: async () => ({ kind: "paused" }) },
      context: { pack: () => ({ focus: [], facts: [], recall: [] }) },
    };

    const outcome = await openRun({ task: TEST_TASK, policy: { ...TEST_POLICY, approvalGates: GATES }, ports, surface: { publishGate: { policy: SHIP } } });
    expect(outcome.kind).toBe("finished");

    // The tool's answer, as the model read it on the next turn: the run's own trace, analyzed mid-run.
    const row = requests[1]!.messages.find((m) => m.role === "tool" && (m as { toolCallId?: string }).toolCallId === "a1")!;
    const report = JSON.parse(String(row.content)) as { ok: boolean; findings: Finding[]; measured: string[] };
    expect(report.ok).toBe(true);
    expect(report.measured).toContain("efficiency.cardinality-exceeded");
    expect(report.findings.filter((f) => f.severity === "error")).toEqual([]);

    // Both gates really checked both calls: the spans the `call` scope is held to are there, and so is the count.
    const end = rows.at(-1)!;
    const spans = end.trace!.spans;
    expect(spans.filter((s) => s.stage === "dispatch" && s.op === "governance_check")).toHaveLength(2);
    expect(spans.filter((s) => s.stage === "dispatch" && s.op === "guard_check")).toHaveLength(2);
    expect(end.trace!.calls).toBe(2);
    expect((end.efficiency?.findings ?? []).filter((f) => f.severity === "error")).toEqual([]);
  });
});
