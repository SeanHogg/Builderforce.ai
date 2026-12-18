/**
 * The post-mortem's hand-off to the learning review queue (MEM-08): what
 * `IncidentService.publishPostmortem` now does instead of teaching Evermind the raw lesson.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  find: vi.fn(async (..._args: unknown[]): Promise<{ id: number | null; status: string } | null> => null),
  queue: vi.fn(async (..._args: unknown[]): Promise<{ candidateId: number | null; duplicate: boolean }> => ({ candidateId: 31, duplicate: false })),
  queueFor: vi.fn(),
  report: vi.fn(),
}));
// The production queue (`learningQueueFor`) is replaced; the queueing rules (`queueFailureLearning`) are the real ones.
vi.mock('../llm/evermindLearningQueue', async (importActual) => ({
  ...(await importActual<typeof import('../llm/evermindLearningQueue')>()),
  learningQueueFor: (env: unknown, db: unknown, producer: unknown) => (tenantId: number, projectId: number) => {
    const args = [env, db, tenantId, projectId, producer];
    mocks.queueFor(...args);
    return { find: (factKey: string) => mocks.find(factKey), enqueue: (candidate: unknown) => mocks.queue(...args, candidate) };
  },
}));
vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: mocks.report }));

import { queuePostmortemLearning, queueResolvedIncidentLearning } from './incidentLearning';

const env = {} as never;
const db = {} as never;
const INCIDENT = '7c1d2e3f-0000-4000-8000-000000000001';
const inc = {
  id: INCIDENT, projectId: 42, status: 'resolved', title: 'Search outage', severity: 'sev1', affectedSystem: 'search',
  externalRef: 'INC-4410', externalUrl: 'https://acme.pagerduty.com/incidents/INC-4410',
};
const rca = {
  rootCause: 'An index rebuild ran during peak traffic (ref INC-4410)', whatWentWrong: null,
  resolution: 'Moved index rebuilds behind a traffic window check', remediationTaskIds: [5], postmortemUrl: '/knowledge/documents/d1',
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.find.mockResolvedValue(null);
  mocks.queue.mockResolvedValue({ candidateId: 31, duplicate: false });
});

/** A db whose successive `select` statements resolve to the given rows, recording each statement's WHERE. */
function scriptedSelects(results: unknown[][]) {
  const wheres: unknown[] = [];
  const db = {
    select: () => {
      const rows = results.shift() ?? [];
      const chain: Record<string, unknown> = {
        from: () => chain,
        where: (w: unknown) => { wheres.push(w); return chain; },
        orderBy: () => chain,
        limit: () => chain,
        then: (ok: (v: unknown) => unknown, err?: (e: unknown) => unknown) => Promise.resolve(rows).then(ok, err),
      };
      return chain;
    },
  };
  return { db: db as never, wheres };
}

describe('queuePostmortemLearning', () => {
  it('regression: queues the redacted lesson under the incident key in the incident’s own tenant and project — nothing is learned directly', async () => {
    expect(await queuePostmortemLearning(env, db, 3, inc, rca)).toBe(true);
    expect(mocks.queueFor).toHaveBeenCalledWith(env, db, 3, 42, 'incident');
    expect(mocks.find).toHaveBeenCalledWith(`incident-learning:${INCIDENT}`);
    expect(mocks.queue).toHaveBeenCalledTimes(1);
    const [, , tenantId, projectId, producer, candidate] = mocks.queue.mock.calls[0] as [unknown, unknown, number, number, string, { statement: string; factKey: string }];
    expect([tenantId, projectId, producer]).toEqual([3, 42, 'incident']);
    expect(candidate.factKey).toBe(`incident-learning:${INCIDENT}`);
    expect(candidate.statement).toContain('Remediation: Moved index rebuilds behind a traffic window check.');
    expect(candidate.statement).not.toContain('INC-4410');
  });

  it('regression: an incident that is not resolved queues nothing', async () => {
    expect(await queuePostmortemLearning(env, db, 3, { ...inc, status: 'mitigated' }, rca)).toBe(false);
    expect(mocks.find).not.toHaveBeenCalled();
    expect(mocks.queue).not.toHaveBeenCalled();
  });

  it('a replayed post-mortem finds the queued candidate and queues nothing', async () => {
    mocks.find.mockResolvedValue({ id: 9, status: 'approved' });
    expect(await queuePostmortemLearning(env, db, 3, inc, rca)).toBe(false);
    expect(mocks.queue).not.toHaveBeenCalled();
  });

  it('reports a queue failure and never throws into the post-mortem', async () => {
    mocks.queue.mockRejectedValue(new Error('queue down'));
    expect(await queuePostmortemLearning(env, db, 3, inc, rca)).toBe(false);
    expect(mocks.report).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ operation: 'queuePostmortemLearning' }));
  });

  it('without an env nothing is queued', async () => {
    expect(await queuePostmortemLearning(undefined, db, 3, inc, rca)).toBe(false);
    expect(mocks.find).not.toHaveBeenCalled();
  });
});

describe('queueResolvedIncidentLearning', () => {
  const stored = { ...inc, rootCause: 'An index rebuild ran during peak traffic', postmortemUrl: '/knowledge/documents/d1' };

  it('regression: a post-mortem published BEFORE the resolve is queued at the resolve, from the stored RCA and its remediation tasks', async () => {
    const { db: scripted } = scriptedSelects([[stored], [{ id: 5, title: 'Remediation: Gate index rebuilds on traffic' }, { id: 6, title: 'Remediation: Alert on rebuild duration' }]]);
    expect(await queueResolvedIncidentLearning(env, scripted, 3, INCIDENT)).toBe(true);
    const candidate = mocks.queue.mock.calls[0]!.at(-1) as { statement: string; factKey: string };
    expect(candidate.factKey).toBe(`incident-learning:${INCIDENT}`);
    expect(candidate.statement).toContain('Root cause: An index rebuild ran during peak traffic.');
    expect(candidate.statement).toContain('Remediation: Gate index rebuilds on traffic; Alert on rebuild duration.');
    expect(candidate.statement).toContain(`[incident=${INCIDENT} rca=/knowledge/documents/d1 remediation=#5, #6]`);
  });

  it('regression: the resolve after the post-mortem already queued it is a replay', async () => {
    mocks.find.mockResolvedValue({ id: 31, status: 'pending' });
    const { db: scripted } = scriptedSelects([[stored], [{ id: 5, title: 'Remediation: Gate index rebuilds on traffic' }]]);
    expect(await queueResolvedIncidentLearning(env, scripted, 3, INCIDENT)).toBe(false);
    expect(mocks.queue).not.toHaveBeenCalled();
  });

  it('an incident with no post-mortem yet queues nothing at the resolve (the post-mortem will), and reads the incident tenant-scoped', async () => {
    const { db: scripted, wheres } = scriptedSelects([[{ ...stored, postmortemUrl: null }]]);
    expect(await queueResolvedIncidentLearning(env, scripted, 3, INCIDENT)).toBe(false);
    expect(wheres).toHaveLength(1);
    expect(mocks.queue).not.toHaveBeenCalled();
  });

  it('a resolved incident with a post-mortem but no remediation on record queues nothing; a read failure is reported', async () => {
    const { db: scripted } = scriptedSelects([[{ ...stored, rootCause: 'cause' }], []]);
    expect(await queueResolvedIncidentLearning(env, scripted, 3, INCIDENT)).toBe(false);
    expect(mocks.queue).not.toHaveBeenCalled();

    const broken = { select: () => { throw new Error('db down'); } } as never;
    expect(await queueResolvedIncidentLearning(env, broken, 3, INCIDENT)).toBe(false);
    expect(mocks.report).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ operation: 'queueResolvedIncidentLearning' }));
  });
});
