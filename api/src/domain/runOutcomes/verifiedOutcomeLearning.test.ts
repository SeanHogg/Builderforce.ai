import { describe, expect, it } from 'vitest';
import {
  LEARNING_RETENTION,
  executionFailureLearningMemoryKey,
  incidentLearningMemoryKey,
  learningExpiryOf,
  learningRetentionOf,
  verifiedOutcomeMemoryKey,
} from '@builderforce/agent-tools';
import { citedEvidence, outcomeLearningDecision, renderOutcomeLearning, type VerifiedCompletion } from './verifiedOutcomeLearning';

const completion: VerifiedCompletion = {
  tenantId: 1, projectId: 2, runId: 'cloud:task:5', executionId: 9,
  summary: 'Moved the billing webhook onto the shared queue.',
  verification: { source: 'sandbox', passed: true, confidence: 0.8 },
  evidence: [{ kind: 'execution', id: '9' }],
  completedAt: new Date('2026-12-01T00:00:00.000Z'),
};

describe('memory fact keys for learnings', () => {
  it('key a verified outcome by the run alone and a failure by its own id; an empty id makes no key', () => {
    expect(verifiedOutcomeMemoryKey(' cloud:task:5 ')).toBe('run-outcome:verified:cloud:task:5');
    expect(verifiedOutcomeMemoryKey('  ')).toBeNull();
    expect(incidentLearningMemoryKey('abc')).toBe('incident-learning:abc');
    expect(incidentLearningMemoryKey('')).toBeNull();
    expect(incidentLearningMemoryKey('x'.repeat(300))!.length).toBeLessThanOrEqual(120);
    expect(executionFailureLearningMemoryKey(81)).toBe('execution-failure:81');
    expect(executionFailureLearningMemoryKey(' ')).toBeNull();
  });

  it('regression: ONE retention table — outcomes and incident lessons two years, execution failures one, text learns none', () => {
    expect(learningRetentionOf('run-outcome:verified:cloud:task:5')).toEqual({ policy: 'run-outcome', days: 730 });
    expect(learningRetentionOf('incident-learning:abc')).toEqual(LEARNING_RETENTION.incidentLearning);
    expect(learningRetentionOf('execution-failure:81')).toEqual({ policy: 'execution-failure', days: 365 });
    expect(learningRetentionOf('learn-1a2b3c4d')).toBeNull();
    const from = new Date('2026-01-01T00:00:00.000Z');
    expect(learningExpiryOf('execution-failure:81', from)).toEqual(new Date('2027-01-01T00:00:00.000Z'));
    expect(learningExpiryOf('auth-flow', from)).toBeNull();
  });
});

describe('outcomeLearningDecision', () => {
  it('learns a verdict exactly at the confidence floor', () => {
    expect(outcomeLearningDecision(completion)).toEqual({ learn: true, key: 'run-outcome:verified:cloud:task:5' });
  });

  it('refuses a run without an id and a summary too short to teach anything', () => {
    expect(outcomeLearningDecision({ ...completion, runId: '' })).toEqual({ learn: false, reason: 'no-run-id' });
    expect(outcomeLearningDecision({ ...completion, summary: 'done' })).toEqual({ learn: false, reason: 'empty-summary' });
  });
});

describe('citedEvidence', () => {
  it('cites each distinct non-empty reference once, in order, bounded', () => {
    const many = Array.from({ length: 20 }, (_, i) => ({ kind: 'check' as const, id: `c${i}` }));
    expect(citedEvidence([{ kind: 'execution', id: '9' }, { kind: 'execution', id: ' 9 ' }, { kind: 'check', id: '' }])).toEqual(['execution:9']);
    expect(citedEvidence(many)).toHaveLength(12);
  });
});

describe('renderOutcomeLearning', () => {
  it('is execution-independent past its evidence and carries the retention policy from the ONE table', () => {
    const text = renderOutcomeLearning(completion, completion.summary);
    expect(text).toContain('[outcome run=cloud:task:5 retention=run-outcome:730d completed=2026-12-01T00:00:00.000Z]');
    expect(text).not.toContain('revision=');
  });
});
