import { describe, it, expect, vi } from 'vitest';

vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: vi.fn() }));
vi.mock('./QaHeatmapService', () => ({ QaHeatmapService: class { rankZones = async () => []; } }));
vi.mock('./deriveTargetRoutes', () => ({ deriveTargetZones: async () => [] }));
vi.mock('./dispatchQaRunner', () => ({ dispatchQaRunner: async () => false }));

import { runQaExplorationSweep } from './runQaExplorationSweep';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';

function schedule(id: string, cron: string) {
  return { id, cron, timezone: 'UTC', tenantId: 1, projectId: 1, targetId: null, enabled: true, heatBudget: 5, sinceDays: 7 };
}

/** First select = the due rows; every later select (target lookup) = empty. */
function fakeDb(due: unknown[]) {
  const updates: Array<Record<string, unknown>> = [];
  let selects = 0;
  const chain = (rows: unknown[]) => {
    const c: Record<string, unknown> = {};
    for (const m of ['from', 'where', 'orderBy', 'limit']) c[m] = () => c;
    c.then = (resolve: (v: unknown) => unknown) => resolve(rows);
    return c;
  };
  const db = {
    select: () => chain(selects++ === 0 ? due : []),
    update: () => ({ set: (v: Record<string, unknown>) => { updates.push(v); return { where: async () => undefined }; } }),
  } as unknown as Db;
  return { db, updates };
}

describe('runQaExplorationSweep', () => {
  it('regression: a malformed cron in one schedule does not stop the others', async () => {
    const { db, updates } = fakeDb([schedule('bad', 'garbage'), schedule('good', '0 9 * * *')]);
    const res = await runQaExplorationSweep({} as Env, db);
    // The bad row is disabled so it is not retried every pass; the good row is still re-armed.
    expect(updates[0]).toMatchObject({ enabled: false, lastStatus: 'invalid_cron', nextRunAt: null });
    expect(updates[1]).toMatchObject({ lastStatus: 'no_target' });
    expect(updates[1]?.nextRunAt).toBeInstanceOf(Date);
    expect(res.rearmed).toBe(1);
  });

  it('regression: malformed cron string does not abort the QA sweep', async () => {
    // The malformed row comes FIRST: before the safe wrapper, its throw escaped the loop and the
    // schedules behind it never ran. The sweep must finish, report it, and disable only that row.
    const { db, updates } = fakeDb([schedule('bad', 'not a cron'), schedule('after-1', '0 9 * * *'), schedule('after-2', '*/15 * * * *')]);
    await expect(runQaExplorationSweep({} as Env, db)).resolves.toMatchObject({ rearmed: 2 });
    expect(updates).toHaveLength(3);
    expect(updates[0]).toMatchObject({ enabled: false, nextRunAt: null, lastStatus: 'invalid_cron' });
    expect(updates[1]?.enabled).toBeUndefined();
    expect(updates[2]?.enabled).toBeUndefined();
  });
});
