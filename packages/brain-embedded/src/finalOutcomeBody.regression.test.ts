/**
 * regression: the graded report (`reportOutcome`: VS Code, Rovr, web) was sent without the door's body limit: oversize evidence on
 * the agent's row rode it as it was and the door refused the whole report (413), grade included. Both report paths of `startRun`
 * now build their body through the ONE `finalOutcomeBody`, which applies the limit last.
 */
import { describe, expect, it } from 'vitest';
import { MAX_RUN_OUTCOME_BODY_BYTES, parseRunOutcomeTelemetry, type RunOutcomeEfficiency } from '@builderforce/learned-routing';
import { finalOutcomeBody, type BrainRunOutcome } from './runOutcomeReport';

const TRACE = { spans: [{ stage: 'kernel', op: 'model_request', ms: 5, startedAt: 0, step: 0, model: true as const }], steps: 1, turns: 1, calls: 0, invocations: 1 };
const GRADE: BrainRunOutcome = { clientRunId: 'run-1', model: 'model-a', role: 'code', source: 'ide', terminalStatus: 'completed', merged: true, steps: 3 };

/** A report whose findings carry the longest identities the parse admits: well past the body limit. */
function oversizeReport(): RunOutcomeEfficiency {
  const long = (k: number) => `${k}`.padEnd(400, 'x');
  const findings = Array.from({ length: 256 }, (_, k) => ({
    ruleId: 'efficiency.cardinality-exceeded', location: 'kernel', severity: 'error', confidence: 'high', params: { observed: 2, allowed: 1 },
    identity: { id: long(k), anchor: long(k + 1), anchorKind: 'stage', members: Array.from({ length: 32 }, (_m, i) => long(i)) },
  }));
  return { findings, measured: ['efficiency.cardinality-exceeded'], unmeasured: [] };
}

const bytes = (v: unknown) => new TextEncoder().encode(JSON.stringify(v)).length;

describe('regression: finalOutcomeBody on the graded path', () => {
  it('oversize evidence is dropped whole and the grade still sends', () => {
    const agentFields = parseRunOutcomeTelemetry({ trace: TRACE, efficiency: oversizeReport() });
    expect(agentFields.efficiency).toBeDefined();
    const body = finalOutcomeBody(agentFields, { ...GRADE });
    expect(body).not.toHaveProperty('trace');
    expect(body).not.toHaveProperty('efficiency');
    expect(body).toMatchObject(GRADE);
    expect(bytes(body)).toBeLessThanOrEqual(MAX_RUN_OUTCOME_BODY_BYTES);
  });

  it('evidence within the limit rides the grade as it is', () => {
    const efficiency: RunOutcomeEfficiency = { findings: [], measured: ['efficiency.cardinality-exceeded'], unmeasured: [] };
    const body = finalOutcomeBody(parseRunOutcomeTelemetry({ trace: TRACE, efficiency }), { ...GRADE, routingSignal: false as const });
    expect(body.trace).toEqual(TRACE);
    expect(body.efficiency).toEqual(efficiency);
    expect(body.routingSignal).toBe(false);
  });

  it('the uniform record path is held to the same limit', () => {
    const record = { ...parseRunOutcomeTelemetry({ trace: TRACE, efficiency: oversizeReport() }), clientRunId: 'run-2', model: 'model-a', source: 'ide' as const, terminalStatus: 'failed' as const, steps: 0 };
    const body = finalOutcomeBody(record, { steps: 2, routingSignal: false as const });
    expect(body).not.toHaveProperty('efficiency');
    expect(body).toMatchObject({ clientRunId: 'run-2', steps: 2, routingSignal: false });
  });
});
