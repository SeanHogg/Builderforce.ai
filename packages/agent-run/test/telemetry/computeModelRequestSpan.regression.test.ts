/**
 * regression: a completion's on-device compute use rides that turn's `kernel.model_request` span, recorded in ONE place
 * (`measureModelRequest`) whichever host's transport served it. A completion without `compute` puts no counters on the span and
 * records no zeros, so a gateway or replay turn reads `unmeasured`, never 0%.
 */
import { describe, expect, it } from "vitest";
import type { Capability } from "@builderforce/agent-tools";
import { openRun, parseComputeUse, summarizeComputeUse, type ModelCompletion, type RunPorts, type WorkflowMetric } from "../../src/index.js";
import { schemas, TEST_POLICY, TEST_TASK } from "../support/policyContext.js";

const COMPUTE = parseComputeUse({
  device: "gpu", adapter: "Test Adapter", gpuBusyMs: 410, gpuBusyShare: 0.41, layersOffloaded: 28, layersTotal: 28,
  peakVramBytes: 4_000_000_000, peakRamBytes: 900_000_000, prefillTokensPerSec: 1200, decodeTokensPerSec: 55,
})!;

/** A measuring host whose model answers each turn from the script; every closed workflow metric is kept. */
function host(script: ModelCompletion[]) {
  let n = 0;
  const metrics: WorkflowMetric[] = [];
  const ports: RunPorts = {
    model: { complete: async () => script[n++] ?? { content: "Done." } },
    capabilities: { capabilities: new Set<Capability>() },
    store: { load: () => undefined, save: () => undefined },
    events: { emit: () => undefined, workflow: (m) => { if (m.status !== "running") metrics.push(m); } },
    human: { ask: async () => ({ kind: "paused" }) },
    context: { pack: () => ({ focus: [], facts: [], recall: [] }) },
    platform: {
      closed: true,
      verbatimText: true,
      schemas: () => schemas(["write_file"]),
      selection: { query: "", limit: 50, required: new Set<string>() },
      execute: async () => ({ data: { ok: true } }),
    },
  };
  return { ports, metrics };
}

const requests = (metrics: readonly WorkflowMetric[]) => metrics.filter((m) => m.stage === "kernel" && m.operation === "model_request");

describe("regression: compute use on the model_request span", () => {
  it("a completion WITH compute puts its numbers (and only numbers) on that turn's request span", async () => {
    const run = host([{ content: "Done.", compute: COMPUTE }]);
    const outcome = await openRun({ task: TEST_TASK, policy: TEST_POLICY, ports: run.ports });
    expect(outcome.kind).toBe("finished");
    const [request] = requests(run.metrics);
    expect(request?.counters).toEqual({
      computeOnGpu: 1, computeGpuBusyShare: 0.41, computeGpuBusyMs: 410, computeLayersOffloaded: 28, computeLayersTotal: 28,
      computePeakVramBytes: 4_000_000_000, computePeakRamBytes: 900_000_000, computePrefillTokensPerSec: 1200, computeDecodeTokensPerSec: 55,
    });
    expect(Object.values(request!.counters!).every((v) => typeof v === "number")).toBe(true);
    const summary = summarizeComputeUse(run.metrics);
    expect(summary.device).toEqual({ gpu: 1, cpu: 0 });
    expect(summary.fields.gpuBusyShare).toEqual({ p50: 0.41, samples: 1 });
  });

  it("a completion WITHOUT compute puts no counters on the span and records no zeros", async () => {
    const run = host([{ content: "Done." }]);
    await openRun({ task: TEST_TASK, policy: TEST_POLICY, ports: run.ports });
    const spans = requests(run.metrics);
    expect(spans.length).toBeGreaterThan(0);
    for (const span of spans) expect(span.counters).toBeUndefined();
    const summary = summarizeComputeUse(run.metrics);
    expect(summary.device).toBe("unmeasured");
    expect(Object.values(summary.fields).every((f) => f === "unmeasured")).toBe(true);
  });

  it("only the turn that reported compute carries it", async () => {
    const write: ModelCompletion = { content: "", toolCalls: [{ id: "w1", name: "write_file", arguments: JSON.stringify({ path: "a.ts", content: "a" }) }] };
    const run = host([write, { content: "Wrote a.ts.", compute: { ...COMPUTE, device: "cpu", gpuBusyShare: null } }]);
    await openRun({ task: TEST_TASK, policy: TEST_POLICY, ports: run.ports });
    const [first, second] = requests(run.metrics);
    expect(first?.counters).toBeUndefined();
    expect(second?.counters).toMatchObject({ computeOnGpu: 0, computeDecodeTokensPerSec: 55 });
    expect(second?.counters).not.toHaveProperty("computeGpuBusyShare");
  });
});
