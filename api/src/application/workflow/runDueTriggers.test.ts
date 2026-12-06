import { describe, it, expect, vi } from 'vitest';

vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: vi.fn() }));

const updates: Array<Record<string, unknown>> = [];
let dueRows: unknown[] = [];
let selects = 0;
vi.mock('../../infrastructure/database/connection', () => ({
  buildDatabase: () => ({
    select: () => {
      const c: Record<string, unknown> = {};
      for (const m of ['from', 'where', 'orderBy', 'limit']) c[m] = () => c;
      const rows = selects++ === 0 ? dueRows : []; // first = due rows, later = definition lookup (missing)
      c.then = (resolve: (v: unknown) => unknown) => resolve(rows);
      return c;
    },
    update: () => ({ set: (v: Record<string, unknown>) => { updates.push(v); return { where: async () => undefined }; } }),
  }),
}));

import { runDueTriggers } from './runDueTriggers';

function trigger(id: string, cron: string) {
  return {
    id, triggerType: 'schedule', enabled: true, nextRunAt: new Date(0), definitionId: 'd', tenantId: 1,
    segmentId: null, nodeId: 'n', runtime: 'cloud', cloudAgentRef: null, agentHostId: null,
    config: JSON.stringify({ cron }),
  };
}

describe('runDueTriggers', () => {
  it('regression: a malformed trigger cron is disarmed so it is not due on the next pass', async () => {
    dueRows = [trigger('t1', 'garbage'), trigger('t2', '0 9 * * *')];
    const res = await runDueTriggers({ NEON_DATABASE_URL: 'x' });
    expect(res.due).toBe(2);
    expect(updates[0]?.nextRunAt).toBeNull(); // null next_run_at is never selected as due
    expect(updates[0]?.lastStatus).toBe('error: invalid cron');
    expect(updates[1]?.nextRunAt).toBeInstanceOf(Date); // the valid row is still re-armed
  });

  it('regression: malformed trigger cron is not due on every pass', async () => {
    updates.length = 0;
    selects = 0;
    dueRows = [trigger('bad', 'definitely not cron')];
    const res = await runDueTriggers({ NEON_DATABASE_URL: 'x' });
    // The sweep finishes, and the row is written back with a NULL next run: the due query
    // requires a non-null next_run_at, so the row is not selected on the next pass.
    expect(res.errors).toBe(1);
    expect(updates).toHaveLength(1);
    expect(updates[0]).toMatchObject({ nextRunAt: null, lastStatus: 'error: invalid cron' });
    expect(updates[0]?.lastRunAt).toBeInstanceOf(Date);
  });
});
