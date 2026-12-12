import { describe, expect, it, vi } from 'vitest';
import { approveGrants } from '@builderforce/agent-workforce/grant-approval';
import { nextFireFor, runScheduledSession, type ScheduledSessionFacts, type ScheduledSessionRunDeps } from './scheduledSessionRun';

/** WC-G020 / WC-G023 on the run policy: what a wake runs, and what it hands the host. */
vi.mock('../../infrastructure/cache/readThroughCache', () => ({
  getOrSetCached: async (_env: unknown, _key: string, load: () => Promise<unknown>) => load(),
  invalidateCached: async () => {},
}));

const SESSION = '11111111-2222-4333-8444-555555555555';
const T0 = Date.UTC(2026, 11, 10, 9, 0, 0); // Thursday 09:00 UTC
const quarter = { enabled: true, everyMinutes: 15 as const, timezone: 'UTC' };
const hourly = { enabled: true, everyMinutes: 60 as const, timezone: 'UTC' };

const grants = {
  name: 'g', autonomy: 'supervised' as const,
  agents: [], externalActions: [], alwaysApprove: [], sources: [], ceiling: {},
};

const facts = (over: Partial<ScheduledSessionFacts> = {}): ScheduledSessionFacts => ({
  sessionId: SESSION, tenantId: 9, ownerUserId: 'user-1', schedule: hourly, ...over,
});

function build(loaded: ScheduledSessionFacts) {
  const run = vi.fn(async () => ({ status: 'succeeded' as const }));
  const recordRun = vi.fn(async () => {});
  const deps: ScheduledSessionRunDeps = {
    now: () => T0 + 15 * 60_000,
    newRunId: () => 'run-1',
    loadSession: async () => loaded,
    isEntitled: async () => true,
    checkMinutes: async () => null,
    host: { run },
    recordRun,
  };
  return { deps, run, recordRun };
}

describe('nextFireFor with object schedules', () => {
  it('regression: an enabled object schedule arms the session alarm even when the session schedule is off', () => {
    const next = nextFireFor(facts({ schedule: null, objectSchedules: [{ objectId: 'o1', title: 'o1', schedule: quarter }] }), T0);
    expect(next?.toISOString()).toBe('2026-12-10T09:15:00.000Z');
  });
  it('is unchanged without object schedules', () => {
    expect(nextFireFor(facts(), T0)?.toISOString()).toBe('2026-12-10T10:00:00.000Z');
    expect(nextFireFor(facts({ schedule: null }), T0)).toBeNull();
  });
});

describe('runScheduledSession — a wake runs what is due', () => {
  const both = facts({ objectSchedules: [{ objectId: 'o1', title: 'o1', schedule: quarter }] });

  it('regression: a wake at an object-only instant runs the due object, scoped, not the whole session', async () => {
    const { deps, run } = build(both);
    await runScheduledSession(deps, SESSION, T0 + 15 * 60_000);
    expect(run).toHaveBeenCalledWith(expect.objectContaining({ sessionDue: false, dueObjectIds: ['o1'] }));
  });
  it('a wake on the hour runs the session and the object together, in one run', async () => {
    const { deps, run } = build(both);
    await runScheduledSession(deps, SESSION, T0 + 60 * 60_000);
    expect(run).toHaveBeenCalledTimes(1);
    expect(run).toHaveBeenCalledWith(expect.objectContaining({ sessionDue: true, dueObjectIds: ['o1'] }));
  });
  it('an older cursor (no armed instant) still runs the session-level run, as before', async () => {
    const { deps, run } = build(facts());
    await runScheduledSession(deps, SESSION);
    expect(run).toHaveBeenCalledWith(expect.objectContaining({ sessionDue: true, dueObjectIds: [] }));
  });
  it('a wake that finds nothing due (the schedule changed since it was armed) runs nothing and re-arms', async () => {
    const { deps, run, recordRun } = build(both);
    const result = await runScheduledSession(deps, SESSION, T0 + 7 * 60_000);
    expect(run).not.toHaveBeenCalled();
    expect(recordRun).not.toHaveBeenCalled();
    expect(result.nextRunAt).not.toBeNull();
  });
});

describe('runScheduledSession — the approved grants reach the host', () => {
  it('regression: the owner\'s pre-approved grant set is handed to the run, and null when there is none', async () => {
    const approval = approveGrants(grants, 'user-1', new Date(T0));
    const approved = build(facts({ grantApproval: approval }));
    await runScheduledSession(approved.deps, SESSION, T0 + 60 * 60_000);
    expect(approved.run).toHaveBeenCalledWith(expect.objectContaining({ approvedGrants: approval }));
    const none = build(facts());
    await runScheduledSession(none.deps, SESSION, T0 + 60 * 60_000);
    expect(none.run).toHaveBeenCalledWith(expect.objectContaining({ approvedGrants: null }));
  });
});
