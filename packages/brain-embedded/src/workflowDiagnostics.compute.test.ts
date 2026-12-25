/**
 * The run diagnostics' compute-use block: each field's p50 over the run's model requests, `unmeasured` (never 0) for a field no
 * request reported.
 */
import { describe, expect, it } from 'vitest';
import { computeCounters, parseComputeUse, summarizeComputeUse, type WorkflowMetric } from '@builderforce/agent-run';
import { formatComputeDiagnostics } from './workflowDiagnostics';
import { computeBrainDiagnostics } from './brainDiagnosticsCompute';
import type { BrainTraceEvent } from './brainTraceEvent';

const request = (compute: Record<string, unknown>): WorkflowMetric => ({
  schemaVersion: 1, id: '1:1', stage: 'kernel', operation: 'model_request', entryPoint: 'vscode', step: 0, status: 'completed',
  startedAt: 1, endedAt: 5, durationMs: 4, counters: computeCounters(parseComputeUse(compute))!,
});

describe('formatComputeDiagnostics', () => {
  it('prints measured fields and `unmeasured` for the rest', () => {
    const text = formatComputeDiagnostics(summarizeComputeUse([request({ device: 'gpu', gpuBusyShare: 0.25, layersOffloaded: 32, layersTotal: 32 })])).join('\n');
    expect(text).toContain('### `compute.use`');
    expect(text).toContain('| device | gpu 1 / cpu 0 | |');
    expect(text).toContain('| gpuBusyShare | 0.25 | 1 |');
    expect(text).toContain('| layersOffloaded | 32 | 1 |');
    expect(text).toContain('| peakVramBytes | unmeasured | — |');
  });

  it('regression: an unmeasured field never shows a bare 0 sample count or 0 p50', () => {
    const text = formatComputeDiagnostics(summarizeComputeUse([request({ device: 'gpu', gpuBusyShare: 0.25 })]));
    const unmeasuredRows = text.filter((line) => line.includes('| unmeasured |'));
    expect(unmeasuredRows.length).toBeGreaterThan(0);
    for (const row of unmeasuredRows) expect(row).not.toMatch(/\| 0 \|/);
  });
});

describe('computeBrainDiagnostics compute block', () => {
  const traceOf = (metric: WorkflowMetric) => ({ ts: '2026-12-25T00:00:00Z', category: 'workflow', label: 'workflow.stage.kernel', args: metric }) as unknown as BrainTraceEvent;

  it('attaches compute when a request measured something', () => {
    const d = computeBrainDiagnostics([traceOf(request({ device: 'gpu', gpuBusyShare: 0.5 }))], undefined, []);
    expect(d.compute?.fields.gpuBusyShare).toEqual({ p50: 0.5, samples: 1 });
  });

  it('regression: omits compute (no zeros) when nothing was measured', () => {
    const bare: WorkflowMetric = { ...request({ device: 'gpu' }), counters: undefined };
    delete bare.counters;
    expect(computeBrainDiagnostics([traceOf(bare)], undefined, []).compute).toBeUndefined();
    expect(computeBrainDiagnostics([], undefined, []).compute).toBeUndefined();
  });
});
