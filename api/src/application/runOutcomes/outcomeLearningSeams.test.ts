/**
 * The durable-completion seams (MEM-07 + MEM-08): a landed cloud run learns its verified
 * completion and only THEN queues the failures it remediated; a synced run learns when CI
 * verified it. Neither ever throws into the run or the import.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: vi.fn() }));
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { parseRunOutcomeRecord } from '../../domain/runOutcomes/runOutcomeRecord';
import { label, record } from '../../domain/runOutcomes/__fixtures__/runOutcomeRecord';
import { inMemoryProjectFacts } from '../../test/inMemoryProjectFacts';
import { learnLandedCloudRun, learnSyncedRunOutcome, type OutcomeLearningSeamDeps } from './outcomeLearningSeams';
import type { OutcomeLearningPortsFor } from './verifiedOutcomeLearning';

const landed = {
  tenantId: 3, projectId: 42, taskId: 5, taskTitle: 'Fix the invoice retry', executionId: 90,
  summary: 'Moved the invoice retries onto the shared backoff helper.', verify: undefined, prOpened: true,
  completedAt: new Date('2026-12-01T00:00:00.000Z'),
};

function world() {
  const facts = inMemoryProjectFacts();
  const portsFor: OutcomeLearningPortsFor = (tenantId, projectId) => ({
    factExists: async (key) => facts.has(tenantId, projectId, key),
    writeFact: async (fact) => facts.write(tenantId, projectId, fact),
  });
  const failuresRemediatedBy = vi.fn(async () => [{ id: 88, errorMessage: 'tests failed' }]);
  const enqueue = vi.fn(async () => ({ candidateId: 1, duplicate: false as const }));
  const deps: OutcomeLearningSeamDeps = {
    portsFor,
    failures: { failuresRemediatedBy, queueFor: () => ({ find: async () => null, enqueue }) },
  };
  return { facts, deps, failuresRemediatedBy, enqueue };
}

beforeEach(() => vi.clearAllMocks());

describe('learnLandedCloudRun', () => {
  it('regression: a verified completion learns, then queues the task failures it remediated', async () => {
    const { facts, deps, failuresRemediatedBy, enqueue } = world();
    expect(await learnLandedCloudRun(deps, { ...landed, ciVerified: true })).toEqual({ learned: true, key: 'run-outcome:verified:cloud:task:5' });
    expect(facts.all()).toHaveLength(1);
    expect(failuresRemediatedBy).toHaveBeenCalledWith(3, 5, 90);
    expect(enqueue).toHaveBeenCalledWith(expect.objectContaining({ factKey: 'execution-failure:88' }));
  });

  it('regression: an unverified completion leaves its failures unresolved — nothing is read or queued', async () => {
    const { facts, deps, failuresRemediatedBy, enqueue } = world();
    expect(await learnLandedCloudRun(deps, { ...landed, ciVerified: false })).toMatchObject({ learned: false, reason: 'self-reported' });
    expect(facts.all()).toHaveLength(0);
    expect(failuresRemediatedBy).not.toHaveBeenCalled();
    expect(enqueue).not.toHaveBeenCalled();
  });

  it('regression: a replayed completion is a duplicate and queues no failure again', async () => {
    const { deps, failuresRemediatedBy } = world();
    await learnLandedCloudRun(deps, { ...landed, ciVerified: true });
    expect(await learnLandedCloudRun(deps, { ...landed, executionId: 91, ciVerified: true })).toMatchObject({ learned: false, reason: 'duplicate' });
    expect(failuresRemediatedBy).toHaveBeenCalledTimes(1);
  });

  it('reports a projection or a queue failure and never throws', async () => {
    const { deps } = world();
    const broken: OutcomeLearningSeamDeps = { ...deps, portsFor: () => { throw new Error('facts store down'); } };
    expect(await learnLandedCloudRun(broken, { ...landed, ciVerified: true })).toBeUndefined();
    expect(vi.mocked(reportCaughtError)).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ operation: 'learnVerifiedOutcome' }));

    const queueDown: OutcomeLearningSeamDeps = { ...world().deps, failures: { ...deps.failures, failuresRemediatedBy: async () => { throw new Error('executions down'); } } };
    expect(await learnLandedCloudRun(queueDown, { ...landed, ciVerified: true })).toMatchObject({ learned: true });
    expect(vi.mocked(reportCaughtError)).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ operation: 'queueRemediatedFailures' }));
  });
});

describe('learnSyncedRunOutcome', () => {
  it('regression: a synced run whose CI on the merged commit passed becomes ONE learning; a re-import adds none', async () => {
    const parsed = parseRunOutcomeRecord(record({ labels: [label({ status: 'final', value: false, evidence: { commit: 'M1', first: 'success' } })] }), new Date('2026-11-01T00:00:00.000Z'));
    if (!parsed.ok) throw new Error(parsed.detail);
    const { facts, deps } = world();
    expect(await learnSyncedRunOutcome(deps.portsFor, 7, 42, parsed.value)).toMatchObject({ learned: true });
    expect(await learnSyncedRunOutcome(deps.portsFor, 7, 42, parsed.value)).toMatchObject({ learned: false, reason: 'duplicate' });
    expect(facts.all()).toHaveLength(1);
  });
});
