import { describe, expect, it } from 'vitest';
import { failureLearningDecision, renderFailureLearning, type FailureClosure, type LearningRedactor } from './failureLearning';

const mark: LearningRedactor = (text, terms) => terms.reduce<string>((out, t) => (t ? out.split(t).join('<private>') : out), text);

const incident: FailureClosure = {
  kind: 'incident', failureId: 'inc-1', status: 'resolved', title: 'Checkout down', severity: 'sev2', affectedSystem: 'payments',
  rootCause: 'Pool limit removed', resolution: 'Restored it', remediationTaskIds: [4], postmortemUrl: '/knowledge/documents/d1',
};
const failure: FailureClosure = {
  kind: 'execution-failure', failureId: '81', status: 'resolved', title: 'Fix the invoice retry', rootCause: 'tsc: TS2322 in billing.ts', remediationExecutionId: 90,
};

describe('failureLearningDecision', () => {
  it('keys an incident by its id and an execution failure by the FAILED execution', () => {
    expect(failureLearningDecision(incident)).toEqual({ queue: true, factKey: 'incident-learning:inc-1' });
    expect(failureLearningDecision(failure)).toEqual({ queue: true, factKey: 'execution-failure:81' });
  });

  it('regression: an unresolved failure, or one without a remediation, is not queued', () => {
    expect(failureLearningDecision({ ...failure, status: 'failed' })).toEqual({ queue: false, reason: 'unresolved' });
    expect(failureLearningDecision({ ...failure, remediationExecutionId: null })).toEqual({ queue: false, reason: 'no-remediation' });
    expect(failureLearningDecision({ ...incident, resolution: null, remediationTaskIds: [] })).toEqual({ queue: false, reason: 'no-remediation' });
    expect(failureLearningDecision({ ...failure, failureId: ' ' })).toEqual({ queue: false, reason: 'no-key' });
  });
});

describe('renderFailureLearning', () => {
  it('renders an incident with its RCA and remediation provenance, through the redactor', () => {
    const text = renderFailureLearning({ ...incident, privateTerms: ['Pool'] }, mark);
    expect(text).toContain('Incident lesson: Checkout down (sev2, payments).');
    expect(text).toContain('Root cause: <private> limit removed.');
    expect(text).toContain('[incident=inc-1 rca=/knowledge/documents/d1 remediation=#4]');
  });

  it('renders an execution failure with the failed and the remediating execution', () => {
    const text = renderFailureLearning(failure, mark);
    expect(text).toContain('Execution failure lesson: a run of "Fix the invoice retry" failed before a verified run completed it.');
    expect(text).toContain('Failure: tsc: TS2322 in billing.ts.');
    expect(text).toContain('[execution=81 remediation=execution:90]');
  });
});
