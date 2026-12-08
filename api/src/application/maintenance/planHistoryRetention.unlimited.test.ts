import { describe, expect, it, vi } from 'vitest';
import type { Db } from '../../infrastructure/database/connection';

const windows = vi.hoisted(() => new Map<number, number | null>());
vi.mock('../../domain/tenant/PlanLimits', async (orig) => ({
  ...(await orig<typeof import('../../domain/tenant/PlanLimits')>()),
  // The tenant id rides in on `plan` so each row can name its own window.
  resolveHistoryRetentionDays: ({ effectivePlan }: { effectivePlan: string }) => windows.get(Number(effectivePlan.slice(1))),
}));
vi.mock('../tenant/tenantPlanSnapshot', () => ({
  limitsInputOf: (row: { plan: string }) => ({ effectivePlan: row.plan, limitsEffectiveFrom: null }),
}));

const { isPurgeableHistoryWindow, tenantsByHistoryWindow } = await import('./planHistoryRetention');

const dbOf = (ids: number[]) => ({
  select: () => ({
    from: () => ({ where: () => ({ orderBy: () => ({ limit: async () => ids.map((id) => ({ id, plan: `t${id}` })) }) }) }),
  }),
}) as unknown as Db;

describe('regression: unlimited history retention is never purged', () => {
  it('skips -1 (unlimited), 0, negative, null and non-finite windows', async () => {
    windows.clear();
    windows.set(1, 90).set(2, -1).set(3, 0).set(4, null).set(5, -30).set(6, Number.NaN).set(7, 90).set(8, 365);
    const byDays = await tenantsByHistoryWindow(dbOf([1, 2, 3, 4, 5, 6, 7, 8]), new Date('2026-12-15T00:00:00Z'));
    expect(Object.fromEntries(byDays)).toEqual({ 90: [1, 7], 365: [8] });
  });

  it('isPurgeableHistoryWindow accepts only a positive finite day count', () => {
    expect([90, 1, 0.5].map(isPurgeableHistoryWindow)).toEqual([true, true, true]);
    expect([-1, 0, null, undefined, Number.POSITIVE_INFINITY, Number.NaN].map(isPurgeableHistoryWindow)).toEqual([false, false, false, false, false, false]);
  });
});
