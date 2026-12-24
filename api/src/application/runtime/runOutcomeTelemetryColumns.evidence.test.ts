/**
 * The ONE column mapper writes a run's own trace and efficiency report into `run_model_outcomes.trace` / `.efficiency`
 * (migrations 1427 / 0041), for the client door and the cloud scorer alike; absent evidence is NULL (not measured).
 */
import { describe, expect, it } from 'vitest';
import { runOutcomeTelemetryColumns } from './runOutcomeTelemetryColumns';

const trace = { spans: [{ stage: 'kernel', op: 'model_request', ms: 12, startedAt: 0, step: 0, model: true as const }], steps: 1, turns: 1, calls: 0, invocations: 1 };
const efficiency = { findings: [], measured: ['efficiency.cardinality-exceeded'], unmeasured: [{ ruleId: 'efficiency.sink-write-amplification', reason: 'telemetry-writes-absent' }] };

describe('runOutcomeTelemetryColumns — trace and efficiency', () => {
  it('maps the trace and the efficiency report to their columns, unchanged', () => {
    const columns = runOutcomeTelemetryColumns({ trace, efficiency });
    expect(columns.trace).toEqual(trace);
    expect(columns.efficiency).toEqual(efficiency);
  });

  it('regression: a row with no evidence stores NULL in both columns (not measured), and its other columns are unchanged', () => {
    const columns = runOutcomeTelemetryColumns({ toolCalls: 3 });
    expect(columns.trace).toBeNull();
    expect(columns.efficiency).toBeNull();
    expect(columns).toMatchObject({ toolCalls: 3, compactions: 0, verify: 'not-run', parentRunId: null });
  });
});
