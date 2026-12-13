import { describe, expect, it, vi } from 'vitest';
import { PLAN_REFUSED_BACKOFF_MS, runScheduledSession, type ScheduledSessionFacts, type ScheduledSessionRunDeps } from './scheduledSessionRun';

vi.mock('../../infrastructure/cache/readThroughCache', () => ({
  getOrSetCached: async (_env: unknown, _key: string, load: () => Promise<unknown>) => load(),
  invalidateCached: async () => {},
}));

const SESSION = '11111111-2222-4333-8444-555555555555';
const T0 = Date.UTC(2026, 11, 10, 9, 0, 0);
const quarter = { enabled: true, everyMinutes: 15 as const, timezone: 'UTC' };

function build(facts: ScheduledSessionFacts, entitled: boolean) {
  const run = vi.fn(async () => ({ status: 'succeeded' as const }));
  const recordRun = vi.fn(async () => {});
  const deps: ScheduledSessionRunDeps = {
    now: () => T0 + 15 * 60_000,
    newRunId: () => 'run-1',
    loadSession: async () => facts,
    isEntitled: async () => entitled,
    checkMinutes: async () => null,
    host: { run },
    recordRun,
  };
  return { deps, run, recordRun };
}

describe('runScheduledSession — plan_required', () => {
  it('regression: plan_required with object schedules left reports the refusal and stays armed', async () => {
    const { deps, run, recordRun } = build({ sessionId: SESSION, tenantId: 9, ownerUserId: null, schedule: null, objectSchedules: [{ objectId: 'o1', title: 'o1', schedule: quarter }] }, true);
    const result = await runScheduledSession(deps, SESSION, T0 + 15 * 60_000);
    expect(run).not.toHaveBeenCalled();
    expect(result.record).toMatchObject({ status: 'refused', reason: 'plan_required' });
    expect(result.nextRunAt).not.toBeNull();
  });

  it('regression: the re-arm backs off to 24 hours and the refusal does not overwrite the last real run', async () => {
    const { deps, recordRun } = build({ sessionId: SESSION, tenantId: 9, ownerUserId: null, schedule: null, objectSchedules: [{ objectId: 'o1', title: 'o1', schedule: quarter }] }, true);
    const result = await runScheduledSession(deps, SESSION, T0 + 15 * 60_000);
    expect(result.nextRunAt?.getTime()).toBe(T0 + 15 * 60_000 + PLAN_REFUSED_BACKOFF_MS);
    expect(recordRun).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ reason: 'plan_required' }), result.nextRunAt, { keepLastRun: true });
  });

  it('a session-only refusal is still recorded as the last run', async () => {
    const { deps, recordRun } = build({ sessionId: SESSION, tenantId: 9, ownerUserId: 'u1', schedule: { enabled: true, everyMinutes: 60, timezone: 'UTC' } }, false);
    await runScheduledSession(deps, SESSION, T0 + 60 * 60_000);
    expect(recordRun).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ reason: 'plan_required' }), null);
  });

  it('a lapsed plan with object schedules stays armed too', async () => {
    const { deps } = build({ sessionId: SESSION, tenantId: 9, ownerUserId: 'u1', schedule: null, objectSchedules: [{ objectId: 'o1', title: 'o1', schedule: quarter }] }, false);
    expect((await runScheduledSession(deps, SESSION, T0 + 15 * 60_000)).nextRunAt).not.toBeNull();
  });

  it('a session-only schedule on a lapsed plan still disarms', async () => {
    const { deps } = build({ sessionId: SESSION, tenantId: 9, ownerUserId: 'u1', schedule: { enabled: true, everyMinutes: 60, timezone: 'UTC' } }, false);
    const result = await runScheduledSession(deps, SESSION, T0 + 60 * 60_000);
    expect(result.record).toMatchObject({ reason: 'plan_required' });
    expect(result.nextRunAt).toBeNull();
  });
});
