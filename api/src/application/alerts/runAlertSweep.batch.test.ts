import { describe, expect, it, vi } from 'vitest';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';

vi.mock('./metricEvaluators', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./metricEvaluators')>()),
  evaluateMetric: vi.fn(async (_db: unknown, _env: unknown, args: { windowDays: number }) => ({ value: args.windowDays === 7 ? null : 99 })),
}));

const { runAlertSweep } = await import('./runAlertSweep');
const { BATCH_SIZES } = await import('../operations/batchSizes');

const rule = (id: number, windowDays = 30) => ({
  id, tenantId: 1, name: `r${id}`, metric: 'dora_lead_time_hours', comparator: 'gt', threshold: 10,
  scopeKind: 'tenant', projectId: null, teamId: null, windowDays, cooldownHours: 24,
  lastTriggeredAt: null, notifySlack: false, notifyEmail: false, enabled: true,
});

/** Counts statements: the sweep used to issue 2-3 writes per rule. */
function makeDb(rules: ReturnType<typeof rule>[]) {
  const writes: Array<{ op: string; payload: unknown }> = [];
  const pageLimits: number[] = [];
  let cursor = 0;
  const db = {
    // The rule read is keyset-paged: `.where().orderBy().limit(n)`, served in order from `rules`.
    select: () => ({
      from: () => ({
        where: () => ({
          orderBy: () => ({
            limit: async (n: number) => {
              pageLimits.push(n);
              const page = rules.slice(cursor, cursor + n);
              cursor += n;
              return page;
            },
          }),
        }),
      }),
    }),
    update: () => ({ set: (s: unknown) => ({ where: async () => { writes.push({ op: 'update', payload: s }); } }) }),
    insert: () => ({ values: async (v: unknown) => { writes.push({ op: 'insert', payload: v }); } }),
  } as unknown as Db;
  return { db, writes, pageLimits };
}

describe('runAlertSweep write batching', () => {
  it('stamps the cooldown of each fired rule first, then batches the evaluated stamp and the events', async () => {
    const { db, writes } = makeDb([rule(1), rule(2), rule(3, 7)]);
    await runAlertSweep({} as Env, db);

    // rule 3 is uncomputable (null) → evaluated but never fires.
    // Cooldown stamp per fired rule BEFORE notifying (2 rules fired), then one batched
    // lastEvaluatedAt update and one batched event insert.
    expect(writes.map((w) => w.op)).toEqual(['update', 'update', 'update', 'insert']);
    expect(writes[0]!.payload).toHaveProperty('lastTriggeredAt');
    expect(writes[2]!.payload).toHaveProperty('lastEvaluatedAt');
    expect(writes[3]!.payload).toHaveLength(2);
  });

  it('regression: the rule read is bounded (.limit per page) and every rule is still evaluated across pages', async () => {
    const total = BATCH_SIZES.SWEEP_PAGE_ROWS + 100;
    const { db, writes, pageLimits } = makeDb(Array.from({ length: total }, (_, i) => rule(i + 1)));
    await runAlertSweep({} as Env, db);

    expect(pageLimits).toEqual([BATCH_SIZES.SWEEP_PAGE_ROWS, BATCH_SIZES.SWEEP_PAGE_ROWS]);
    const stamp = writes.find((w) => (w.payload as Record<string, unknown>).lastEvaluatedAt !== undefined);
    expect(stamp).toBeDefined();
    const insert = writes.find((w) => w.op === 'insert')!;
    expect(insert.payload).toHaveLength(total);
  });

  it('writes nothing when there are no rules', async () => {
    const { db, writes } = makeDb([]);
    await runAlertSweep({} as Env, db);
    expect(writes).toHaveLength(0);
  });
});
