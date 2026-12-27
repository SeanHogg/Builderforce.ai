import { describe, expect, it, vi } from "vitest";
import type { RunDelta } from "@builderforce/agent-tools/run-delta";
import type { PreparedDelta } from "../preparedPorts";
import { measureL3 } from "./l3Phase";
import type { PreparedAnalyzers } from "./repoAnalyzers";

const prepared = { input: { files: [] } } as unknown as PreparedDelta;
const tier: PreparedAnalyzers = { before: [], after: [] };
const delta = { runId: "final" } as unknown as RunDelta;

describe("measureL3", () => {
  it("merges the analyzers into the prepared inputs and recomputes with { analyzers: 'run', asOf }", async () => {
    const compute = vi.fn(async () => delta);
    const signal = new AbortController().signal;
    const out = await measureL3("/r", prepared, { analyze: async () => tier, compute, onError: vi.fn(), today: () => "2026-12-06" }, signal);
    expect(out).toEqual({ delta, analyzed: true });
    expect(compute).toHaveBeenCalledWith({ ...prepared, analyzers: tier, options: { analyzers: "run", asOf: "2026-12-06" } }, signal);
  });

  it("regression: an analyzer pass that throws is reported, every tool is failed analyzer-threw, and a delta still lands", async () => {
    const onError = vi.fn();
    const compute = vi.fn(async () => delta);
    const boom = new Error("boom");
    const out = await measureL3("/r", prepared, { analyze: async () => { throw boom; }, compute, onError }, new AbortController().signal);
    expect(onError).toHaveBeenCalledWith(boom);
    expect(out.analyzed).toBe(false);
    const merged = (compute.mock.calls[0] as unknown as [PreparedDelta])[0].analyzers!;
    expect(merged.after.length).toBeGreaterThan(0);
    expect(merged.after.every((r) => r.status === "failed" && r.reason === "analyzer-threw")).toBe(true);
  });

  it("regression: a throw after the signal aborted is a timeout", async () => {
    const compute = vi.fn(async () => delta);
    const abort = new AbortController();
    abort.abort();
    await measureL3("/r", prepared, { analyze: async () => { throw new Error("stopped"); }, compute, onError: vi.fn() }, abort.signal);
    const merged = (compute.mock.calls[0] as unknown as [PreparedDelta])[0].analyzers!;
    expect(merged.after.every((r) => r.reason === "timeout")).toBe(true);
  });

  it("rejects when the recompute fails (the caller decides what stands)", async () => {
    await expect(measureL3("/r", prepared, { analyze: async () => tier, compute: async () => { throw new Error("recompute"); }, onError: vi.fn() }, new AbortController().signal))
      .rejects.toThrow("recompute");
  });
});
