/**
 * The cloud bench driver's efficiency evidence: the trace the run's terminal tick DELIVERED when it has one (never a rebuild), a
 * trace rebuilt from the read-back spans only for a run that delivered none, and `telemetryWrites` = the run's OWN workflow span
 * rows (the kit's one `ownSpanRows` count). Informational.
 */
import { describe, expect, it } from 'vitest';
import { WORKFLOW_AUDIT_CATEGORY, freshTally, type WorkflowMetric } from '@builderforce/agent-run';
import { cloudEfficiencyEvidence, type BenchTimelineRow } from './benchDriver';

const row = (category: string | null, args: string | null = null): BenchTimelineRow => ({ category, toolName: 'x', toolCallId: null, args, result: null });
const metric = (stage: string, startedAt: number): WorkflowMetric =>
  ({ schemaVersion: 1, id: `${stage}${startedAt}`, entryPoint: 'cloud', step: 0, stage, status: 'completed', startedAt, durationMs: 3 }) as WorkflowMetric;

describe('cloudEfficiencyEvidence', () => {
  it('counts the workflow span rows written, and nothing else, as telemetry writes', () => {
    const rows = [row(WORKFLOW_AUDIT_CATEGORY), row('tool'), row(WORKFLOW_AUDIT_CATEGORY), row(null)];
    expect(cloudEfficiencyEvidence(rows, [], { ticks: 1 }).telemetryWrites).toBe(2);
  });

  it('regression: a sub-agent\'s span rows (labelled `child`) are not the owner\'s telemetry writes', () => {
    const rows = [row(WORKFLOW_AUDIT_CATEGORY, JSON.stringify({ stage: 'kernel' })), row(WORKFLOW_AUDIT_CATEGORY, JSON.stringify({ stage: 'kernel', child: 'child:0' }))];
    expect(cloudEfficiencyEvidence(rows, [], { ticks: 1 }).telemetryWrites).toBe(1);
  });

  it('regression: uses the trace the terminal tick delivered, never a rebuild from the rows', () => {
    const delivered = { spans: [{ stage: 'kernel', op: 'model_request', ms: 5, startedAt: 0, step: 0, model: true as const }], steps: 1, turns: 1, calls: 0, invocations: 2 };
    const { trace } = cloudEfficiencyEvidence([], [metric('start', 100), metric('kernel', 110)], { ticks: 9, trace: delivered });
    expect(trace).toBe(delivered);
  });

  it('rebuilds the trace from the read-back spans with the ticks as invocations and a whole tally\'s turns when none was delivered', () => {
    const { trace } = cloudEfficiencyEvidence([], [metric('start', 100), metric('kernel', 110)], { ticks: 3, tally: { ...freshTally(), turns: 2 } });
    expect(trace).toMatchObject({ invocations: 3, turns: 2, spans: [{ stage: 'start', startedAt: 0 }, { stage: 'kernel', startedAt: 10 }] });
    expect(trace).not.toHaveProperty('calls');
  });

  it('regression: the rebuilt trace holds only what the run\'s own trace would: no sub-agent span, only the final settle\'s operations', () => {
    const at = (stage: string, startedAt: number, extra: Partial<WorkflowMetric> = {}) => ({ ...metric(stage, startedAt), ...extra }) as WorkflowMetric;
    const spans = [
      at('kernel', 100), at('settle', 110), at('settle', 111, { operation: 'store_save' } as Partial<WorkflowMetric>),
      at('kernel', 120, { depth: 1 }),
      at('start', 125), at('kernel', 130), at('settle', 140), at('settle', 141, { operation: 'store_save' } as Partial<WorkflowMetric>),
    ];
    const { trace } = cloudEfficiencyEvidence([], spans, { ticks: 2 });
    // The terminal `settle` stage span closes after the delivered evidence is computed, so neither trace holds it.
    expect(trace.spans.map((s) => [s.stage, s.op])).toEqual([['kernel', undefined], ['start', undefined], ['kernel', undefined], ['settle', 'store_save']]);
  });

  it('regression: a turn\'s retried requests count in the rebuilt trace\'s turn scope', () => {
    const { trace } = cloudEfficiencyEvidence([], [], { ticks: 1, tally: { ...freshTally(), turns: 2, retriedRequests: 1 } });
    expect(trace.turns).toBe(3);
  });

  it('leaves turns absent (unmeasured) for a partial tally', () => {
    const { trace } = cloudEfficiencyEvidence([], [], { ticks: 1, tally: { ...freshTally(), turns: 2, partial: true } });
    expect(trace).not.toHaveProperty('turns');
  });
});
