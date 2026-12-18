/**
 * MEM-07 for synced device runs: the run-outcome import's record as a verified completion.
 */
import { describe, expect, it } from 'vitest';
import { parseRunOutcomeRecord, type ParsedRunOutcome } from '../../domain/runOutcomes/runOutcomeRecord';
import { label, record, RUN_ID } from '../../domain/runOutcomes/__fixtures__/runOutcomeRecord';
import { outcomeLearningDecision } from '../../domain/runOutcomes/verifiedOutcomeLearning';
import { syncedVerifiedCompletion } from './verifiedCompletions';

const NOW = new Date('2026-11-01T00:00:00.000Z');

function parsed(labels: Array<Record<string, unknown>>, over: Record<string, unknown> = {}): ParsedRunOutcome {
  const result = parseRunOutcomeRecord(record({ labels, ...over }), NOW);
  if (!result.ok) throw new Error(result.detail);
  return result.value;
}

const green = label({ status: 'final', value: false, evidence: { commit: 'MERGE123', first: 'success' } });

describe('syncedVerifiedCompletion', () => {
  it('regression: CI green on the merged commit verifies the run, keyed on the device run id, citing its commits', () => {
    const c = syncedVerifiedCompletion(7, 42, parsed([green]));
    expect(c).toMatchObject({ tenantId: 7, projectId: 42, runId: RUN_ID, executionId: null, verification: { source: 'ci', passed: true } });
    expect(c.summary).toBe('Verified change to src/a.ts in 1 commit(s) on feature/x; CI on the merged commit passed.');
    expect(c.evidence).toEqual([
      { kind: 'run-outcome', id: RUN_ID },
      { kind: 'check', id: 'ci-after-merge:MERGE123' },
      { kind: 'commit', id: 'abcdef1234567' }, // the parser normalises a SHA to lower case
    ]);
    expect(outcomeLearningDecision(c)).toEqual({ learn: true, key: `run-outcome:verified:${RUN_ID}` });
  });

  it('regression: a censored CI label, a window that ended with no CI run, or an observed revert is not a verification', () => {
    const censored = syncedVerifiedCompletion(7, 42, parsed([label()]));
    const noRun = syncedVerifiedCompletion(7, 42, parsed([label({ status: 'final', value: false, evidence: { commit: 'MERGE123' } })]));
    const reverted = syncedVerifiedCompletion(7, 42, parsed([green, label({ kind: 'reverted', status: 'censored', value: true, eventAt: '2026-10-15T00:00:00.000Z' })]));
    for (const c of [censored, noRun, reverted]) expect(outcomeLearningDecision(c)).toEqual({ learn: false, reason: 'not-verified' });
  });

  it('a record with no CI label is self-reported; one that attributed no change has nothing to teach', () => {
    expect(outcomeLearningDecision(syncedVerifiedCompletion(7, 42, parsed([])))).toEqual({ learn: false, reason: 'self-reported' });
    expect(outcomeLearningDecision(syncedVerifiedCompletion(7, 42, parsed([green], { attribution: [] })))).toEqual({ learn: false, reason: 'empty-summary' });
  });
});
