/**
 * The cloud bench driver's efficiency evidence: the trace the run's terminal tick DELIVERED, or none at all (a run that delivered no
 * trace has no measurement: never a rebuild from its read-back spans, never a zero), and `telemetryWrites` = the run's OWN workflow
 * span rows (the kit's one `ownSpanRows` count). Informational.
 */
import { describe, expect, it } from 'vitest';
import { WORKFLOW_AUDIT_CATEGORY } from '@builderforce/agent-run';
import { cloudEfficiencyEvidence, type BenchTimelineRow } from './benchDriver';

const row = (category: string | null, args: string | null = null): BenchTimelineRow => ({ category, toolName: 'x', toolCallId: null, args, result: null });
const spanRow = (stage: string) => row(WORKFLOW_AUDIT_CATEGORY, JSON.stringify({ stage }));

describe('cloudEfficiencyEvidence', () => {
  it('counts the workflow span rows written, and nothing else, as telemetry writes', () => {
    const rows = [row(WORKFLOW_AUDIT_CATEGORY), row('tool'), row(WORKFLOW_AUDIT_CATEGORY), row(null)];
    expect(cloudEfficiencyEvidence(rows, undefined).telemetryWrites).toBe(2);
  });

  it('regression: a sub-agent\'s span rows (labelled `child`) are not the owner\'s telemetry writes', () => {
    const rows = [row(WORKFLOW_AUDIT_CATEGORY, JSON.stringify({ stage: 'kernel' })), row(WORKFLOW_AUDIT_CATEGORY, JSON.stringify({ stage: 'kernel', child: 'child:0' }))];
    expect(cloudEfficiencyEvidence(rows, undefined).telemetryWrites).toBe(1);
  });

  it('regression: uses the trace the terminal tick delivered, never a rebuild from the rows', () => {
    const delivered = { spans: [{ stage: 'kernel', op: 'model_request', ms: 5, startedAt: 0, step: 0, model: true as const }], steps: 1, turns: 1, calls: 0, invocations: 2 };
    const { trace } = cloudEfficiencyEvidence([spanRow('start'), spanRow('kernel')], delivered);
    expect(trace).toBe(delivered);
  });

  it('regression: a run that delivered no trace reports it absent, even with span rows read back (never rebuilt, never zero)', () => {
    const evidence = cloudEfficiencyEvidence([spanRow('start'), spanRow('kernel')], undefined);
    expect(evidence.trace).toBeUndefined();
    expect(evidence.telemetryWrites).toBe(2);
  });
});
