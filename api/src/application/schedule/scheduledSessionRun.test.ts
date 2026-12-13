import { describe, expect, it, vi } from 'vitest';
import type { PlanLimitRefusalInput } from '@builderforce/spend-contract';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { recordContainerMinutes } from '../runtime/containerMinutes';
import {
  runScheduledSession,
  SCHEDULED_RUN_MAX_MS,
  type ScheduledSessionFacts,
  type ScheduledSessionRunDeps,
} from './scheduledSessionRun';
import { SESSION_SCHEDULE_PREFIX } from './sessionScheduleInstance';

/**
 * One scheduled run's policy (Agent World phase F), with a fake clock: a Pro session that is
 * out of container minutes is refused on the 402 path and NO container starts; an entitled
 * one runs on the host, records the run, re-arms — and the container's time is recorded as a
 * `container_minutes` spend against the session's workspace (the ManagedContainerDO path).
 */
vi.mock('../../infrastructure/cache/readThroughCache', () => ({
  OUTAGE_STALE_TTL_SECONDS: 7 * 24 * 3600,
  getOrSetCached: async (_env: unknown, _key: string, load: () => Promise<unknown>) => load(),
  invalidateCached: async () => {},
}));

const SESSION = '11111111-2222-4333-8444-555555555555';
const T0 = Date.UTC(2026, 11, 10, 9, 0, 0); // a Thursday, 09:00 UTC

const facts = (over: Partial<ScheduledSessionFacts> = {}): ScheduledSessionFacts => ({
  sessionId: SESSION,
  tenantId: 9,
  ownerUserId: 'user-1',
  schedule: { enabled: true, everyMinutes: 60, timezone: 'UTC' },
  ...over,
});

function deps(over: Partial<ScheduledSessionRunDeps> = {}) {
  let clock = T0;
  const run = vi.fn(async () => {
    clock += 5 * 60_000; // the run takes five minutes
    return { status: 'succeeded' as const };
  });
  const recordRun = vi.fn(async () => {});
  const full: ScheduledSessionRunDeps = {
    now: () => clock,
    newRunId: () => 'run-1',
    loadSession: async () => facts(),
    isEntitled: async () => true,
    checkMinutes: async () => null,
    host: { run },
    recordRun,
    ...over,
  };
  return { deps: full, run, recordRun };
}

const exhausted: PlanLimitRefusalInput = {
  code: 'container_minutes_exhausted',
} as unknown as PlanLimitRefusalInput;

describe('runScheduledSession', () => {
  it('refuses on the 402 path when container minutes are exhausted — no container starts, the alarm stays armed', async () => {
    const { deps: d, run, recordRun } = deps({ checkMinutes: async () => exhausted });
    const result = await runScheduledSession(d, SESSION);
    expect(run).not.toHaveBeenCalled();
    expect(result.record).toMatchObject({ status: 'refused', reason: 'container_minutes_exhausted', httpStatus: 402, refusal: exhausted });
    expect(result.nextRunAt?.toISOString()).toBe('2026-12-10T10:00:00.000Z');
    expect(recordRun).toHaveBeenCalledWith({ tenantId: 9, sessionId: SESSION }, result.record, result.nextRunAt);
  });

  it('refuses a plan without scheduledRuns (Free) with 402 and disarms', async () => {
    const { deps: d, run } = deps({ isEntitled: async () => false });
    const result = await runScheduledSession(d, SESSION);
    expect(run).not.toHaveBeenCalled();
    expect(result.record).toMatchObject({ status: 'refused', reason: 'plan_required', httpStatus: 402 });
    expect(result.nextRunAt).toBeNull();
  });

  it('an entitled session runs on the host, records the run and re-arms from the END of the run', async () => {
    const { deps: d, run, recordRun } = deps();
    const result = await runScheduledSession(d, SESSION);
    expect(run).toHaveBeenCalledWith({ runId: 'run-1', sessionId: SESSION, tenantId: 9, ownerUserId: 'user-1', maxRunMs: SCHEDULED_RUN_MAX_MS, sessionDue: true, dueObjectIds: [], approvedGrants: null });
    expect(result.record).toMatchObject({
      runId: 'run-1',
      status: 'succeeded',
      startedAt: '2026-12-10T09:00:00.000Z',
      finishedAt: '2026-12-10T09:05:00.000Z',
    });
    expect(result.nextRunAt?.toISOString()).toBe('2026-12-10T10:00:00.000Z');
    expect(recordRun).toHaveBeenCalledTimes(1);
  });

  it('an entitled run’s container minutes are recorded against the session’s workspace', async () => {
    const inserted: unknown[] = [];
    const db = {
      select: () => ({ from: () => ({ where: () => ({ limit: async () => [{ tenantId: 9 }] }) }) }),
      insert: () => ({
        values: (value: unknown) => {
          inserted.push(value);
          return { onConflictDoNothing: () => ({ returning: async () => [{ id: 1 }] }) };
        },
      }),
    } as unknown as Db;
    // The span ManagedContainerDO hands over when the session's container (named
    // `session-schedule:<sessionId>`, SessionContainerDO) stops after a five-minute run.
    const recorded = await recordContainerMinutes(db, {} as Env, {
      kind: 'session-schedule',
      instance: `${SESSION_SCHEDULE_PREFIX}${SESSION}`,
      startedAtMs: T0,
      stoppedAtMs: T0 + 5 * 60_000,
      minutes: 5,
    });
    expect(recorded).toBe(true);
    expect(inserted).toEqual([expect.objectContaining({
      tenantId: 9,
      denomination: 'container_minutes',
      amount: '-5',
      entryKind: 'spend',
      reference: `container:${SESSION_SCHEDULE_PREFIX}${SESSION}:${T0}`,
    })]);
  });

  it('a session that is gone or switched off runs nothing and disarms', async () => {
    for (const loaded of [null, facts({ schedule: { enabled: false, everyMinutes: 60, timezone: 'UTC' } })]) {
      const { deps: d, run, recordRun } = deps({ loadSession: async () => loaded });
      expect(await runScheduledSession(d, SESSION)).toEqual({ nextRunAt: null, record: null });
      expect(run).not.toHaveBeenCalled();
      expect(recordRun).not.toHaveBeenCalled();
    }
  });

  it('a host that throws is recorded as failed and the schedule stays armed', async () => {
    const { deps: d } = deps({ host: { run: async () => { throw new Error('boom'); } } });
    const result = await runScheduledSession(d, SESSION);
    expect(result.record).toMatchObject({ status: 'failed', reason: 'host_error', detail: 'boom' });
    expect(result.nextRunAt).not.toBeNull();
  });
});
