/**
 * The cell report's compute use (§7 criterion 7): a p50 per field over the repeats' model requests that reported it, and
 * `unmeasured` when none did. A replay cell runs no inference, so it renders `unmeasured` — never `0`.
 */
import { describe, expect, it } from "vitest";
import { COMPUTE_NUMERIC_FIELDS, computeCounters, parseComputeUse, type WorkflowMetric } from "@builderforce/agent-run";
import { benchRun, span } from "./benchRun.test-util.js";
import { buildReport, cellCompute } from "./report.js";
import { computeLine, renderMarkdown } from "./reportMarkdown.js";

/** A closed model-request span carrying the compute use an engine reported. */
function requestWith(compute: Record<string, unknown>, at: number): WorkflowMetric {
  return { ...span("kernel", "model_request", 3, at), counters: computeCounters(parseComputeUse(compute))! };
}

describe("cell compute use", () => {
  it("a cell without compute samples reports and renders every field `unmeasured`, never 0", () => {
    const report = buildReport("replay", [{ run: benchRun(), drift: [] }, { run: benchRun(), drift: [] }]);
    const cell = report.cells[0]!;
    expect(cell.compute?.device).toBe("unmeasured");
    for (const field of COMPUTE_NUMERIC_FIELDS) expect(cell.compute?.fields[field]).toBe("unmeasured");
    const md = renderMarkdown(report, [], []);
    const line = md.split("\n").find((l) => l.startsWith("Compute use (p50)"));
    expect(line).toBe(`Compute use (p50) · device unmeasured · ${COMPUTE_NUMERIC_FIELDS.map((f) => `${f} unmeasured`).join(" · ")}`);
    expect(line).not.toMatch(/\b0\b/);
  });

  it("a report written before the field existed renders `unmeasured` too", () => {
    expect(computeLine(undefined)).toContain("device unmeasured · gpuBusyShare unmeasured");
  });

  it("reports each field's p50 over the repeats that measured it", () => {
    const runs = [
      benchRun({ workflow: [requestWith({ device: "gpu", gpuBusyShare: 0.3, decodeTokensPerSec: 50 }, 1_000)] }),
      benchRun({ workflow: [requestWith({ device: "gpu", gpuBusyShare: 0.7 }, 2_000)] }),
      benchRun({ workflow: [requestWith({ device: "cpu", gpuBusyShare: 0.5, decodeTokensPerSec: 20 }, 3_000)] }),
    ];
    const compute = cellCompute(runs);
    expect(compute.device).toEqual({ gpu: 2, cpu: 1 });
    expect(compute.fields.gpuBusyShare).toEqual({ p50: 0.5, samples: 3 });
    expect(compute.fields.decodeTokensPerSec).toEqual({ p50: 20, samples: 2 });
    expect(compute.fields.peakVramBytes).toBe("unmeasured");
    expect(computeLine(compute)).toContain("device gpu 2 / cpu 1 · gpuBusyShare 0.5 · gpuBusyMs unmeasured");
  });

  it("counts a span delivered twice (live and durable copy) once", () => {
    const request = requestWith({ device: "gpu", gpuBusyShare: 0.9 }, 1_000);
    const compute = cellCompute([benchRun({ workflow: [request, { ...request }] })]);
    expect(compute.fields.gpuBusyShare).toEqual({ p50: 0.9, samples: 1 });
  });
});
