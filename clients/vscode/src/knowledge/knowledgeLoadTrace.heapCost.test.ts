import { beforeEach, describe, expect, it } from "vitest";
import { largestHeapCosts, resetHeapCosts, useHeapCostSink } from "../diagnostics/heapCost";
import { createLoadTrace } from "./knowledgeLoadTrace";
import type { LagSampler } from "./review/reviewHostLag";

const lagOf = (maxMs: number): LagSampler => () => ({ enable: () => true, disable: () => true, max: maxMs * 1e6, mean: 1e6, percentile: () => maxMs * 1e6 });

beforeEach(() => { resetHeapCosts(); useHeapCostSink(undefined); });

describe("a view load is measured by the ONE cost meter", () => {
  it("regression: a load's lag comes from the heap cost primitive and its line `view.load heapUsed=… delta=… lagMax=…` is written once", async () => {
    const lines: string[] = [];
    useHeapCostSink((l) => lines.push(l));
    const trace = createLoadTrace({ lagSampler: lagOf(250) });
    await trace.run("load", "root-1", async () => ({ nodes: [] }));
    expect(trace.snapshot().entries[0]!.hostLag?.maxMs).toBe(250);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^view\.load heapUsed=[\d.]+MB delta=[+-][\d.]+MB lagMax=250ms$/);
    expect(largestHeapCosts().map((c) => c.op)).toEqual(["view.load"]);
  });

  it("measures a load that throws too, and leaves other calls (scopes, lastSeen, …) unmeasured", async () => {
    const lines: string[] = [];
    useHeapCostSink((l) => lines.push(l));
    // lagOf(250): above the 200 ms line the cost meter logs from (`worthLogging`), so the measured load writes its line.
    const trace = createLoadTrace({ lagSampler: lagOf(250) });
    await expect(trace.run("load", "root-1", async () => { throw new Error("boom"); })).rejects.toThrow("boom");
    await trace.run("scopes", undefined, async () => []);
    expect(lines).toHaveLength(1);
  });

  it("a load in flight reads its stall so far from the same sampler", async () => {
    const trace = createLoadTrace({ lagSampler: lagOf(90) });
    let release: () => void = () => undefined;
    const pending = trace.run("load", "root-1", () => new Promise<null>((resolve) => { release = () => resolve(null); }));
    expect(trace.snapshot().inFlight[0]!.hostLag?.maxMs).toBe(90);
    release();
    await pending;
  });
});
