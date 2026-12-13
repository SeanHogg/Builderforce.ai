/**
 * The real dependencies of a scheduled run — the composition the session's alarm reads.
 *
 * Kept apart from the policy (`scheduledSessionRun.ts`) so the policy stays pure and testable
 * with a fake clock, and loaded lazily by the Durable Object so its static graph stays out of
 * Worker startup (`composition/lazyDurableObjects.ts`).
 */
import type { Env } from '../../env';
import { buildDatabase } from '../../infrastructure/database/connection';
import { containerMinutesGate } from '../credits/containerMinutesGate';
import { tenantHasFeature } from '../tenant/featureEntitlements';
import type { ScheduledSessionRunDeps, SessionRunHost } from './scheduledSessionRun';
import { loadScheduledSessionFacts, writeScheduleState } from './sessionScheduleStore';

export function scheduledRunDeps(env: Env, host: SessionRunHost): ScheduledSessionRunDeps {
  const db = buildDatabase(env);
  return {
    now: () => Date.now(),
    newRunId: () => crypto.randomUUID(),
    loadSession: (sessionId) => loadScheduledSessionFacts(db, sessionId),
    isEntitled: (tenantId, userId) => tenantHasFeature(env, tenantId, userId, 'scheduledRuns'),
    checkMinutes: (tenantId) => containerMinutesGate.check(db, env, tenantId),
    host,
    // A refusal that backs the alarm off (keepLastRun) leaves the last real run on the row.
    recordRun: (target, record, nextRunAt, options) => writeScheduleState(db, target, { ...(options?.keepLastRun ? {} : { lastRun: record }), nextRunAt }),
  };
}
