import { describe, expect, it, vi } from "vitest";
import type { RunDelta } from "@builderforce/agent-tools/run-delta";
import type { PreparedDelta } from "./preparedPorts";
import { measureSession } from "./sessionMeasure";

const prepared = { input: { files: [] }, analyzers: undefined } as unknown as PreparedDelta;
const delta = (runId: string): RunDelta => ({ runId }) as unknown as RunDelta;
const tier = { before: [], after: [] };

describe("measureSession", () => {
  it("is the static tier alone without an analyzer port", async () => {
    const compute = vi.fn(async () => delta("static"));
    const out = await measureSession("/r", prepared, { compute, onError: vi.fn() });
    expect(out.runId).toBe("static");
    expect(compute).toHaveBeenCalledTimes(1);
  });

  it("merges the analyzers into the prepared inputs and recomputes, like phase 2 of a run", async () => {
    const compute = vi.fn(async (p: PreparedDelta) => delta(p.analyzers ? "final" : "static"));
    const out = await measureSession("/r", prepared, { compute, analyze: async () => tier, onError: vi.fn(), today: () => "2026-12-06" });
    expect(out.runId).toBe("final");
    expect(compute.mock.calls[1]![0]).toMatchObject({ analyzers: tier, options: { analyzers: "run", asOf: "2026-12-06" } });
  });

  it("regression: an analyzer that throws is reported, its tools are failed, and a delta still lands", async () => {
    const onError = vi.fn();
    const compute = vi.fn(async (p: PreparedDelta) => delta(p.analyzers ? "final" : "static"));
    const boom = new Error("boom");
    const out = await measureSession("/r", prepared, { compute, analyze: async () => { throw boom; }, onError });
    expect(onError).toHaveBeenCalledWith(boom);
    expect(out.runId).toBe("final");
    const merged = compute.mock.calls[1]![0].analyzers!;
    expect(merged.after.every((r) => r.status === "failed" && r.reason === "analyzer-threw")).toBe(true);
  });

  it("regression: the static delta stands, and the error is reported, when the recompute fails", async () => {
    const onError = vi.fn();
    let calls = 0;
    const compute = vi.fn(async () => { if (++calls === 2) throw new Error("recompute"); return delta("static"); });
    const out = await measureSession("/r", prepared, { compute, analyze: async () => tier, onError });
    expect(out.runId).toBe("static");
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it("regression: an analyzer still running at the budget is reported timed out, not measured", async () => {
    const compute = vi.fn(async (p: PreparedDelta) => delta(p.analyzers ? "final" : "static"));
    const analyze = (_root: string, _p: PreparedDelta, signal: AbortSignal) =>
      new Promise<typeof tier>((resolve) => signal.addEventListener("abort", () => resolve(tier)));
    const out = await measureSession("/r", prepared, { compute, analyze, onError: vi.fn() }, { budgetMs: 5 });
    expect(out.runId).toBe("final");
    expect(compute.mock.calls[1]![0].analyzers!.after.every((r) => r.status === "failed" && r.reason === "timeout")).toBe(true);
  });
});
