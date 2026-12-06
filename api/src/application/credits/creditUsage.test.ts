import { describe, expect, it } from 'vitest';
import { dailyTenantCreditSpend } from './creditUsage';
import { dailyTenantContainerMinutes } from './containerMinutesUsage';
import { dailyLedgerSpend } from '../kernel/dailyLedgerSpend';
import { AI_CREDITS, CONTAINER_MINUTES } from '../kernel/denominations';
import { workspaceAccount } from '../kernel/ledgerAccount';
import { ledgerEntries } from '../../infrastructure/database/schema';
import type { Db } from '../../infrastructure/database/connection';

/** A drizzle double: the grouped select resolves to `rows`; the from table and where clause are captured. */
function fakeDb(rows: Array<{ day: string; spent: string | null }>) {
  const captured: { where?: unknown; table?: unknown } = {};
  const chain = {
    from: (table: unknown) => { captured.table = table; return chain; },
    where: (clause: unknown) => { captured.where = clause; return chain; },
    groupBy: () => chain,
    orderBy: async () => rows,
  };
  return { db: { select: () => chain } as unknown as Db, captured };
}

/** The bound parameter values of a drizzle where clause (`Param` nodes carry `.value`). */
function boundValues(node: unknown, out: unknown[] = [], seen = new Set<unknown>()): unknown[] {
  if (node === null || typeof node !== 'object' || seen.has(node)) return out;
  seen.add(node);
  const record = node as Record<string, unknown>;
  if ('encoder' in record && 'value' in record) out.push(record.value);
  for (const [key, child] of Object.entries(record)) {
    // The column objects point back at their table: stay inside the clause.
    if (key !== 'table' && key !== 'columns') boundValues(child, out, seen);
  }
  return out;
}

describe('dailyLedgerSpend', () => {
  it('returns one positive whole-number bucket per day, from the negative spend sums', async () => {
    const built = fakeDb([{ day: '2026-12-01', spent: '12' }, { day: '2026-12-03', spent: '4.4' }, { day: '2026-12-04', spent: null }]);
    const result = await dailyLedgerSpend(built.db, {
      tenantId: 1, account: workspaceAccount(1), denomination: CONTAINER_MINUTES, since: new Date('2026-12-01'),
    });
    expect(result).toEqual([{ day: '2026-12-01', value: 12 }, { day: '2026-12-03', value: 4 }, { day: '2026-12-04', value: 0 }]);
    expect(built.captured.table).toBe(ledgerEntries);
  });
});

describe('meter accountants', () => {
  it('credits: the tenant account in the ai_credits denomination, spends only', async () => {
    const built = fakeDb([{ day: '2026-12-02', spent: '30' }]);
    expect(await dailyTenantCreditSpend(built.db, 9, new Date('2026-12-01'))).toEqual([{ day: '2026-12-02', value: 30 }]);
    expect(boundValues(built.captured.where)).toEqual(expect.arrayContaining([9, 'tenant', '9', AI_CREDITS, 'spend']));
  });

  it('container minutes: the workspace account in the container_minutes denomination, spends only', async () => {
    const built = fakeDb([{ day: '2026-12-02', spent: '45' }]);
    expect(await dailyTenantContainerMinutes(built.db, 9, new Date('2026-12-01'))).toEqual([{ day: '2026-12-02', value: 45 }]);
    expect(boundValues(built.captured.where)).toEqual(expect.arrayContaining([9, 'tenant', 'tenant:9', CONTAINER_MINUTES, 'spend']));
  });
});
