import { describe, expect, it } from "vitest";
import {
  evaluateFinishGates, initialFinishGateState, isInconclusiveFinishBlock,
  type FinishGateArgs, type FinishGatePorts,
} from "../../src/policy/finish/gates.js";
import { ciFinishDecision } from "../../src/policy/finish/ciGate.js";

function finishInput(patch: Partial<FinishGateArgs> = {}, ports: FinishGatePorts = {}): FinishGateArgs {
  return {
    writtenPaths: [],
    requiredSignoff: undefined,
    delegated: false,
    summary: "done",
    output: "",
    gates: initialFinishGateState(undefined),
    enterVerify: () => {},
    ports,
    ...patch,
  };
}

const A_TS = "src/a.ts";

// ── AE-10: completion evidence bound to the exact diff ──────────────────────────────────────────────────────────────
describe("evaluateFinishGates — branch CI bound to the current revision", () => {
  const OLD = "1111111aaaaaaa";
  const NEW = "2222222bbbbbbb";
  const green = (revision: string | null | undefined) => async (counters: { pendingBlocks: number; failureBlocks: number }) => ({
    ...ciFinishDecision({ status: "success", sha: revision ?? "", count: 1, failed: [] }, counters),
    ...(revision === undefined ? {} : { revision }),
  });
  const bound = (ports: FinishGatePorts) => finishInput({ writtenPaths: [A_TS], summary: "Implemented the change." }, ports);

  it("a green CI for a prior revision blocks with branch_ci_stale and is reported to onBlocked", async () => {
    const blocked: Array<{ reason: string; detail: Record<string, unknown> }> = [];
    const a = bound({
      pollBranchCi: green(OLD),
      currentRevision: async () => NEW,
      onBlocked: (reason, _block, detail) => { blocked.push({ reason, detail }); },
    });
    const v = await evaluateFinishGates(a);
    expect(v.reason).toBe("branch_ci_stale");
    expect(v.block).toMatch(/prior revision/);
    expect(v.block).toContain(OLD.slice(0, 7));
    expect(v.block).toContain(NEW.slice(0, 7));
    expect(a.gates.ciVerified).toBe(false);
    expect(blocked).toEqual([{ reason: "branch_ci_stale", detail: { evidenceRevision: OLD, currentRevision: NEW } }]);
  });

  it("a green CI for the current revision passes", async () => {
    const a = bound({ pollBranchCi: green(NEW), currentRevision: async () => NEW });
    expect(await evaluateFinishGates(a)).toEqual({ block: null });
    expect(a.gates.ciVerified).toBe(true);
  });

  it("without the currentRevision port, or without a decision revision, behaviour is unchanged", async () => {
    const noPort = bound({ pollBranchCi: green(OLD) });
    expect(await evaluateFinishGates(noPort)).toEqual({ block: null });
    expect(noPort.gates.ciVerified).toBe(true);
    let asked = 0;
    const noRevision = bound({ pollBranchCi: green(undefined), currentRevision: async () => { asked += 1; return NEW; } });
    expect(await evaluateFinishGates(noRevision)).toEqual({ block: null });
    expect(noRevision.gates.ciVerified).toBe(true);
    expect(asked).toBe(0);
  });

  it("a null revision on either side never blocks", async () => {
    expect(await evaluateFinishGates(bound({ pollBranchCi: green(null), currentRevision: async () => NEW }))).toEqual({ block: null });
    expect(await evaluateFinishGates(bound({ pollBranchCi: green(OLD), currentRevision: async () => null }))).toEqual({ block: null });
  });

  it("holds while the evidence is stale, then passes exactly once when evidence for the current diff arrives", async () => {
    let evidence = OLD;
    const reasons: string[] = [];
    const a = bound({
      pollBranchCi: async (counters) => ({ ...ciFinishDecision({ status: "success", sha: evidence, count: 1, failed: [] }, counters), revision: evidence }),
      currentRevision: async () => NEW,
      onBlocked: (reason) => { reasons.push(reason); },
    });
    expect((await evaluateFinishGates(a)).reason).toBe("branch_ci_stale");
    expect((await evaluateFinishGates(a)).reason).toBe("branch_ci_stale");
    evidence = NEW;
    expect(await evaluateFinishGates(a)).toEqual({ block: null });
    expect(reasons).toEqual(["branch_ci_stale", "branch_ci_stale"]);
    expect(a.gates.ciVerified).toBe(true);
  });

  it("a read-only (bound: false) run finishes with no diff and never consults the revision", async () => {
    let asked = 0;
    const a = finishInput({ writtenPaths: [], summary: "Answered the question." }, {
      bound: false,
      pollBranchCi: green(OLD),
      currentRevision: async () => { asked += 1; return NEW; },
    });
    expect(await evaluateFinishGates(a)).toEqual({ block: null });
    expect(asked).toBe(0);
  });

  it("a stale CI block is the model's to fix, not inconclusive", () => {
    expect(isInconclusiveFinishBlock("branch_ci_stale")).toBe(false);
  });
});
