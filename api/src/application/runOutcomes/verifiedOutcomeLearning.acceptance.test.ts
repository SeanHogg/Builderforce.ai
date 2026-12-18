/**
 * MEM-07 acceptance — execution outcome learning.
 *
 *   - A verified completion creates ONE attributable outcome linked to its execution evidence.
 *   - Retries, re-dispatches of the same task and low-confidence / self-reported completions
 *     create no additional learning.
 *   - An authorized retrieval (the governed memory recall) cites the outcome after a replay,
 *     and a different tenant cannot retrieve it; a lapsed outcome is not recalled.
 *
 * Drives the real projection (`learnVerifiedOutcome`) and the real recall over an in-memory
 * `project_facts` (`test/inMemoryProjectFacts.ts`).
 */
import { describe, expect, it, vi } from 'vitest';
import type { InRunVerifyOutcome } from '@builderforce/agent-run';
import { inMemoryProjectFacts } from '../../test/inMemoryProjectFacts';
import { OUTCOME_LEARNING_RETENTION, type VerifiedCompletion } from '../../domain/runOutcomes/verifiedOutcomeLearning';
import { OUTCOME_LEARNING_SOURCE, learnVerifiedOutcome, type OutcomeLearningPortsFor } from './verifiedOutcomeLearning';
import { cloudVerifiedCompletion } from './verifiedCompletions';

const TENANT = 3;
const OTHER_TENANT = 7;
const PROJECT = 42;
const COMPLETED_AT = new Date('2026-12-01T10:00:00.000Z');
const KEY = 'run-outcome:verified:cloud:task:5';
const DAYS = OUTCOME_LEARNING_RETENTION.days;

function store() {
  const facts = inMemoryProjectFacts();
  const portsFor: OutcomeLearningPortsFor = (tenantId, projectId) => ({
    factExists: async (key) => facts.has(tenantId, projectId, key),
    writeFact: async (fact) => facts.write(tenantId, projectId, fact),
  });
  return { facts, portsFor };
}

function completion(over: Partial<VerifiedCompletion> = {}): VerifiedCompletion {
  return {
    tenantId: TENANT,
    projectId: PROJECT,
    runId: 'cloud:task:5',
    executionId: 812,
    summary: 'Fixed the invoice retry loop so failed charges back off exponentially.',
    verification: { source: 'ci', passed: true, confidence: 1 },
    evidence: [{ kind: 'execution', id: '812' }, { kind: 'run-outcome', id: 'cloud:812' }],
    completedAt: COMPLETED_AT,
    ...over,
  };
}

describe('MEM-07 a verified completion', () => {
  it('creates ONE attributable outcome linked to its execution evidence, with retention metadata', async () => {
    const { facts, portsFor } = store();
    const result = await learnVerifiedOutcome(portsFor, completion());

    expect(result).toEqual({ learned: true, key: KEY });
    expect(facts.all()).toHaveLength(1);
    const [fact] = facts.all();
    expect(fact).toMatchObject({ tenantId: TENANT, projectId: PROJECT, source: OUTCOME_LEARNING_SOURCE, originExecutionId: 812 });
    expect(fact!.content).toContain('Evidence: execution:812, run-outcome:cloud:812');
    expect(fact!.content).toContain('Verified by ci');
    expect(fact!.content).toContain(`retention=run-outcome:${DAYS}d`);
    expect(fact!.expiresAt).toEqual(new Date(COMPLETED_AT.getTime() + DAYS * 86_400_000));
  });

  it('regression: a re-dispatch of the same task (a new execution) and a re-delivered completion add no learning', async () => {
    const { facts, portsFor } = store();
    await learnVerifiedOutcome(portsFor, completion());
    const redispatch = await learnVerifiedOutcome(portsFor, cloudVerifiedCompletion({
      tenantId: TENANT, projectId: PROJECT, taskId: 5, executionId: 813, summary: 'Fixed the invoice retry loop again, on a second run.',
      ciVerified: true, verify: undefined, prOpened: true, completedAt: COMPLETED_AT,
    }));
    const redelivered = await learnVerifiedOutcome(portsFor, completion());

    expect(redispatch).toEqual({ learned: false, key: KEY, reason: 'duplicate' });
    expect(redelivered).toMatchObject({ learned: false, reason: 'duplicate' });
    expect(facts.all()).toHaveLength(1);
    expect(facts.all()[0]!.writes).toBe(1);
    expect(facts.all()[0]!.originExecutionId).toBe(812);
  });

  it('regression: a self-reported, a low-confidence, a failed or an evidence-free completion creates no learning', async () => {
    const { facts, portsFor } = store();
    const results = await Promise.all([
      learnVerifiedOutcome(portsFor, completion({ runId: 'cloud:task:1', verification: { source: 'self-reported', passed: true, confidence: 1 } })),
      learnVerifiedOutcome(portsFor, completion({ runId: 'cloud:task:2', verification: { source: 'sandbox', passed: true, confidence: 0.5 } })),
      learnVerifiedOutcome(portsFor, completion({ runId: 'cloud:task:3', verification: { source: 'sandbox', passed: false, confidence: 0.9 } })),
      learnVerifiedOutcome(portsFor, completion({ runId: 'cloud:task:4', evidence: [{ kind: 'execution', id: '  ' }] })),
    ]);
    expect(results.map((r) => (r.learned ? 'learned' : r.reason))).toEqual(['self-reported', 'low-confidence', 'not-verified', 'no-evidence']);
    expect(facts.all()).toHaveLength(0);
  });

  it('stores the summary secret-redacted', async () => {
    const { facts, portsFor } = store();
    const token = `ghp_${'a1B2c3D4e5'.repeat(4)}`;
    await learnVerifiedOutcome(portsFor, completion({ summary: `Rotated the deploy credential ${token} and fixed the release job.` }));
    expect(facts.all()[0]!.content).not.toContain(token);
  });

  it('regression: the summary and the cited check commands are private-data redacted too', async () => {
    const { facts, portsFor } = store();
    await learnVerifiedOutcome(portsFor, completion({
      summary: 'Paged ops@acme.example and repointed the pool at db-prod-3.acme.internal (10.20.30.40).',
      evidence: [{ kind: 'execution', id: '812' }, { kind: 'check', id: 'curl https://status.acme.example/health' }],
    }));
    const content = facts.all()[0]!.content;
    for (const leaked of ['ops@acme.example', 'db-prod-3.acme.internal', '10.20.30.40', 'status.acme.example']) expect(content).not.toContain(leaked);
    expect(content).toContain('check:curl <url>');
  });

  it('reports a write the store refused instead of claiming a learning', async () => {
    const portsFor: OutcomeLearningPortsFor = () => ({
      factExists: async () => false,
      writeFact: async () => ({ factsWritten: 0, factsSkipped: [KEY], relationsWritten: 0, staleMarked: 0 }),
    });
    expect(await learnVerifiedOutcome(portsFor, completion())).toEqual({ learned: false, key: KEY, reason: 'refused' });
  });

  it('binds the ports to the completion’s own tenant and project', async () => {
    const portsFor = vi.fn(store().portsFor);
    await learnVerifiedOutcome(portsFor, completion({ tenantId: OTHER_TENANT, projectId: 9 }));
    expect(portsFor).toHaveBeenCalledWith(OTHER_TENANT, 9);
  });
});

describe('MEM-07 recall of the outcome', () => {
  it('an authorized recall cites the outcome with its evidence after a replay; another tenant retrieves nothing', async () => {
    const { facts, portsFor } = store();
    await learnVerifiedOutcome(portsFor, completion());
    await learnVerifiedOutcome(portsFor, completion({ executionId: 813 })); // the replay

    const mine = await facts.recall({ tenantId: TENANT, projectId: PROJECT }, 'invoice retry backoff');
    expect(mine.ok).toBe(true);
    const entries = mine.ok ? mine.entries ?? [] : [];
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ key: KEY, scope: 'project' });
    expect(entries[0]!.content).toContain('execution:812');

    const theirs = await facts.recall({ tenantId: OTHER_TENANT, projectId: PROJECT }, 'invoice retry backoff');
    expect(theirs).toEqual({ ok: true, query: 'invoice retry backoff', entries: [] });
  });

  it('regression: an outcome past its retention is not recalled', async () => {
    const { facts, portsFor } = store();
    await learnVerifiedOutcome(portsFor, completion());
    const lapsed = new Date(COMPLETED_AT.getTime() + (DAYS + 1) * 86_400_000);
    const recalled = await facts.recall({ tenantId: TENANT, projectId: PROJECT }, 'invoice retry backoff', 5, lapsed);
    expect(recalled).toEqual({ ok: true, query: 'invoice retry backoff', entries: [] });
  });
});

describe('cloudVerifiedCompletion', () => {
  const base = { tenantId: TENANT, projectId: PROJECT, taskId: 5, executionId: 812, summary: 'Fixed the invoice retry loop for good.', prOpened: true, completedAt: COMPLETED_AT };
  const ran = (reason: 'verify_passed' | 'verify_failed'): InRunVerifyOutcome => ({
    surface: 'sandbox', kind: 'ran', reason, commands: ['npm test'], failedCommands: [], mayFinish: reason === 'verify_passed', note: '',
  } as InRunVerifyOutcome);

  it('regression: branch CI is a verification, keyed on the TASK and linked to the execution, ledger row, checks and PR', () => {
    const c = cloudVerifiedCompletion({ ...base, ciVerified: true, verify: ran('verify_passed') });
    expect(c.runId).toBe('cloud:task:5');
    expect(c.verification).toEqual({ source: 'ci', passed: true, confidence: 1 });
    expect(c.evidence).toEqual([
      { kind: 'execution', id: '812' },
      { kind: 'run-outcome', id: 'cloud:812' },
      { kind: 'check', id: 'npm test' },
      { kind: 'pull-request', id: 'execution-812' },
    ]);
  });

  it('a passing sandbox check verifies; a failing one does not; with neither the completion is self-reported', () => {
    expect(cloudVerifiedCompletion({ ...base, ciVerified: false, verify: ran('verify_passed') }).verification).toMatchObject({ source: 'sandbox', passed: true });
    expect(cloudVerifiedCompletion({ ...base, ciVerified: false, verify: ran('verify_failed') }).verification).toMatchObject({ source: 'sandbox', passed: false });
    expect(cloudVerifiedCompletion({ ...base, ciVerified: false, verify: undefined }).verification.source).toBe('self-reported');
  });
});
