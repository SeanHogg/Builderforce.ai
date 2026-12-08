import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';

const mocks = vi.hoisted(() => ({ report: vi.fn() }));

vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: mocks.report }));
vi.mock('./metricEvaluators', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./metricEvaluators')>()),
  // Rule 1 throws, rule 2 fires.
  evaluateMetric: vi.fn(async (_db: unknown, _env: unknown, args: { projectId: number | null }) => {
    if (args.projectId === 1) throw new Error('evaluator blew up');
    return { value: 99 };
  }),
}));

const { runAlertSweep } = await import('./runAlertSweep');

const rule = (id: number, projectId: number | null) => ({
  id, tenantId: 4, name: `r${id}`, metric: 'dora_lead_time_hours', comparator: 'gt', threshold: 10,
  scopeKind: 'tenant', projectId, teamId: null, windowDays: 30, cooldownHours: 24,
  lastTriggeredAt: null, notifySlack: false, notifyEmail: false, enabled: true,
});

beforeEach(() => mocks.report.mockClear());

describe('runAlertSweep per-rule isolation', () => {
  it('regression: runAlertSweep isolates a throwing rule, reports it with alert + tenant, and still fires the rest', async () => {
    const writes: Array<{ op: string; payload: unknown }> = [];
    const db = {
      select: () => ({ from: () => ({ where: () => ({ orderBy: () => ({ limit: async () => [rule(1, 1), rule(2, null)] }) }) }) }),
      update: () => ({ set: (s: unknown) => ({ where: async () => { writes.push({ op: 'update', payload: s }); } }) }),
      insert: () => ({ values: async (v: unknown) => { writes.push({ op: 'insert', payload: v }); } }),
    } as unknown as Db;

    await runAlertSweep({} as Env, db);

    expect(mocks.report).toHaveBeenCalledTimes(1);
    expect(mocks.report.mock.calls[0]![1]).toMatchObject({
      source: 'application/alerts/runAlertSweep.ts',
      operation: 'runAlertSweep',
      context: { logMessage: 'alert=1 tenant=4 failed' },
    });
    // Only the healthy rule produced an event, and only it was stamped as evaluated.
    const insert = writes.find((w) => w.op === 'insert')!;
    expect(insert.payload).toHaveLength(1);
    expect((insert.payload as Array<{ alertId: number }>)[0]!.alertId).toBe(2);
  });
});
