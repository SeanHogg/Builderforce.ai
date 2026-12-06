import { describe, it, expect, vi, beforeEach } from 'vitest';

const reportCaughtError = vi.fn();
vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: (...a: unknown[]) => reportCaughtError(...a) }));

import { armNextRun, rearmSchedule, selectDue } from './dueSchedules';
import {
  CEREMONY_SCHEDULES, DUE_SCHEDULE_KINDS, QA_SCHEDULES, REPORT_SCHEDULES, WORKFLOW_TRIGGER_SCHEDULES,
} from './dueScheduleKinds';
import type { Db } from '../../infrastructure/database/connection';

const now = new Date('2026-01-01T08:00:00Z');
const DAY = 86_400_000;

/** A select chain that records which builder steps ran and what limit was asked for. */
function fakeSelectDb(rows: unknown[]) {
  const calls: string[] = [];
  let limit: number | undefined;
  const chain: Record<string, unknown> = {};
  for (const m of ['from', 'where', 'orderBy']) chain[m] = () => { calls.push(m); return chain; };
  chain.limit = (n: number) => { calls.push('limit'); limit = n; return chain; };
  chain.then = (resolve: (v: unknown) => unknown) => resolve(rows);
  let selects = 0;
  const db = { select: () => { selects += 1; return chain; } } as unknown as Db;
  return { db, calls, limit: () => limit, selects: () => selects };
}

function fakeUpdateDb() {
  const sets: Array<Record<string, unknown>> = [];
  const db = { update: () => ({ set: (v: Record<string, unknown>) => { sets.push(v); return { where: async () => undefined }; } }) } as unknown as Db;
  return { db, sets };
}

describe('selectDue', () => {
  it('runs ONE ordered, bounded statement and returns its rows', async () => {
    const f = fakeSelectDb([{ id: 'a' }, { id: 'b' }]);
    const rows = await selectDue(f.db, QA_SCHEDULES, now);
    expect(rows).toEqual([{ id: 'a' }, { id: 'b' }]);
    expect(f.selects()).toBe(1);
    expect(f.calls).toEqual(['from', 'where', 'orderBy', 'limit']);
    expect(f.limit()).toBe(QA_SCHEDULES.limit);
  });

  it('every kind is bounded', () => {
    for (const kind of DUE_SCHEDULE_KINDS) expect(kind.limit).toBeGreaterThan(0);
  });
});

describe('armNextRun', () => {
  beforeEach(() => reportCaughtError.mockClear());

  it('returns the next cron instant for a valid cron', () => {
    const r = armNextRun(QA_SCHEDULES, '0 9 * * *', 'UTC', now, 'test');
    expect(r).toEqual({ nextRunAt: new Date('2026-01-01T09:00:00Z'), invalid: false });
    expect(reportCaughtError).not.toHaveBeenCalled();
  });

  it('a malformed cron is reported and disarms a disarm-policy kind, never throwing', () => {
    const r = armNextRun(WORKFLOW_TRIGGER_SCHEDULES, 'garbage', 'UTC', now, 'test/source');
    expect(r).toEqual({ nextRunAt: null, invalid: true });
    expect(reportCaughtError).toHaveBeenCalledTimes(1);
    expect(reportCaughtError.mock.calls[0]?.[1]).toMatchObject({ source: 'test/source' });
  });

  it('a malformed cron retries after retryMs for a retry-policy kind', () => {
    const r = armNextRun(CEREMONY_SCHEDULES, 'garbage', 'UTC', now, 'test');
    expect(r).toEqual({ nextRunAt: new Date(now.getTime() + DAY), invalid: true });
  });

  it('an unsatisfiable cron follows the kind policy (retry in a day, or disarm)', () => {
    expect(armNextRun(QA_SCHEDULES, '0 0 31 2 *', 'UTC', now, 'test')).toEqual({ nextRunAt: new Date(now.getTime() + DAY), invalid: false });
    expect(armNextRun(WORKFLOW_TRIGGER_SCHEDULES, '0 0 31 2 *', 'UTC', now, 'test')).toEqual({ nextRunAt: null, invalid: false });
  });

  it('no cron means no next run and is not an error', () => {
    expect(armNextRun(WORKFLOW_TRIGGER_SCHEDULES, null, 'UTC', now, 'test')).toEqual({ nextRunAt: null, invalid: false });
    expect(reportCaughtError).not.toHaveBeenCalled();
  });
});

describe('rearmSchedule', () => {
  const row = { id: 'r1', tenantId: 3 };

  it('advances lastRunAt / nextRunAt / updatedAt and merges the caller columns', async () => {
    const f = fakeUpdateDb();
    const nextRunAt = new Date('2026-01-02T08:00:00Z');
    await rearmSchedule(f.db, REPORT_SCHEDULES, row, { now, armed: { nextRunAt, invalid: false }, set: { lastStatus: 'ok' } });
    expect(f.sets).toEqual([{ lastRunAt: now, nextRunAt, updatedAt: now, lastStatus: 'ok' }]);
  });

  it('a malformed cron on a null-is-due kind also writes the kind disable columns', async () => {
    const f = fakeUpdateDb();
    await rearmSchedule(f.db, QA_SCHEDULES, row, { now, armed: { nextRunAt: null, invalid: true }, set: { lastStatus: 'invalid_cron' } });
    expect(f.sets[0]).toMatchObject({ nextRunAt: null, enabled: false, lastStatus: 'invalid_cron' });
  });

  it('does not disable a row that was merely unsatisfiable or re-armed', async () => {
    const f = fakeUpdateDb();
    await rearmSchedule(f.db, QA_SCHEDULES, row, { now, armed: { nextRunAt: new Date(now.getTime() + DAY), invalid: false } });
    expect(f.sets[0]).not.toHaveProperty('enabled');
  });
});

describe('DUE_SCHEDULE_KINDS', () => {
  it('keeps the cron-gate probe order (triggers, ceremonies, reports, qa)', () => {
    expect(DUE_SCHEDULE_KINDS.map((k) => k.name)).toEqual(['workflow_triggers', 'ceremony_schedules', 'report_schedules', 'qa_schedules']);
  });

  it('a kind where a NULL next run is due disables on a malformed cron; the others cannot be due while NULL', () => {
    for (const kind of DUE_SCHEDULE_KINDS) {
      if (kind.unarmedIsDue) expect(Object.keys(kind.disable).length).toBeGreaterThan(0);
    }
  });
});
