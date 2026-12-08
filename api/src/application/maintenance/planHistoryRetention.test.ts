import { describe, expect, it } from 'vitest';
import { buildDatabase, type Db } from '../../infrastructure/database/connection';
import { DAY_MS } from '../../domain/shared/time';
import { PLAN_LIMITS } from '../../domain/tenant/planLimitTable';
import { TenantPlan } from '../../domain/shared/types';
import type { PurgeStatement } from './boundedPurge';
import {
  PLAN_HISTORY_TENANT_CHUNK,
  planHistoryStatements,
  runPlanHistoryRetention,
  tenantsByHistoryWindow,
} from './planHistoryRetention';

const realDb = buildDatabase({ NEON_DATABASE_URL: 'postgresql://user:pw@localhost/db' } as Parameters<typeof buildDatabase>[0]);
const toSQL = (s: PurgeStatement) => (s as unknown as { toSQL(): { sql: string; params: unknown[] } }).toSQL();
const NOW = new Date('2026-12-15T12:00:00.000Z');
const cutoffIso = (days: number) => new Date(NOW.getTime() - days * DAY_MS).toISOString();

/** `Db` that builds real statements but answers the tenant read and records batches. */
function fakeDb(tenantRows: unknown[]) {
  const batches: unknown[][] = [];
  const pageLimits: number[] = [];
  let cursor = 0;
  const db = Object.assign(Object.create(realDb) as Db, {
    // The tenant read is `.from(tenants).where(..).orderBy(..).limit(n)` (keyset pages, served in order from
    // `tenantRows`); the delete statements build `.from(...).where(...)` sub-selects, which must stay real.
    select: (fields: Parameters<Db['select']>[0]) => ({
      from: (table: Parameters<ReturnType<Db['select']>['from']>[0]) => ({
        where: (condition: Parameters<ReturnType<ReturnType<Db['select']>['from']>['where']>[0]) =>
          Object.assign(realDb.select(fields).from(table).where(condition), {
            orderBy: () => ({
              limit: async (n: number) => {
                pageLimits.push(n);
                const page = tenantRows.slice(cursor, cursor + n);
                cursor += n;
                return page;
              },
            }),
          }),
      }),
    }),
    batch: async (items: unknown[]) => { batches.push(items); return []; },
  });
  return { db, batches, pageLimits };
}

describe('tenantsByHistoryWindow', () => {
  it('groups tenants by the retention window of their EFFECTIVE plan', async () => {
    const { db } = fakeDb([
      { id: 1, plan: 'free', billingStatus: 'none', trialEndsAt: null },
      { id: 2, plan: 'pro', billingStatus: 'active', trialEndsAt: null },
      { id: 3, plan: 'teams', billingStatus: 'active', trialEndsAt: null },
      // A lapsed subscription is Free again, so it gets the Free window.
      { id: 4, plan: 'pro', billingStatus: 'cancelled', trialEndsAt: null },
    ]);
    const byDays = await tenantsByHistoryWindow(db, NOW);
    expect(Object.fromEntries(byDays)).toEqual({
      [PLAN_LIMITS[TenantPlan.FREE].historyRetentionDays]: [1, 4],
      [PLAN_LIMITS[TenantPlan.PRO].historyRetentionDays]: [2],
      [PLAN_LIMITS[TenantPlan.TEAMS].historyRetentionDays]: [3],
    });
  });
});

describe('tenantsByHistoryWindow paging', () => {
  it('regression: the tenant read is bounded (.limit per page) and every tenant is still covered across pages', async () => {
    const rows = Array.from({ length: 5 }, (_, i) => ({ id: i + 1, plan: 'free', billingStatus: 'none', trialEndsAt: null }));
    const { db, pageLimits } = fakeDb(rows);
    const byDays = await tenantsByHistoryWindow(db, NOW, 2);
    // 5 tenants at 2 per page: pages of 2, 2, 1 (the short page ends the loop).
    expect(pageLimits).toEqual([2, 2, 2]);
    expect(Object.fromEntries(byDays)).toEqual({ [PLAN_LIMITS[TenantPlan.FREE].historyRetentionDays]: [1, 2, 3, 4, 5] });
  });
});

describe('planHistoryStatements', () => {
  const byDays = new Map([[90, [1, 4]], [365, [2]], [730, [3]]]);

  it('regression: retention honours historyRetentionDays per plan (one cutoff per window, per relation)', () => {
    const { primary, transactional } = planHistoryStatements(realDb, realDb, byDays, NOW);
    for (const days of [90, 365, 730]) {
      const messages = primary.find((p) => p.name.startsWith('brain_chat_messages') && p.name.includes(`${days}d`));
      const events = primary.find((p) => p.name.startsWith('creation_session_events') && p.name.includes(`${days}d`));
      const recordings = transactional.find((p) => p.name.startsWith('replay_recordings') && p.name.includes(`${days}d`));
      for (const found of [messages, events, recordings]) {
        expect(found, `${days}d`).toBeDefined();
        expect(toSQL(found!.statement).params, `${days}d`).toContain(cutoffIso(days));
      }
    }
  });

  it('joins chat messages and canvas events to their PARENT\'s tenant, and recordings to their own', () => {
    const { primary, transactional } = planHistoryStatements(realDb, realDb, new Map([[90, [11, 12]]]), NOW);
    const messages = toSQL(primary.find((p) => p.name.startsWith('brain_chat_messages'))!.statement);
    expect(messages.sql).toContain('"chat_id" in (select "id" from "brain_chats" where "brain_chats"."tenant_id" in');
    expect(messages.params).toEqual(expect.arrayContaining([11, 12]));
    const events = toSQL(primary.find((p) => p.name.startsWith('creation_session_events'))!.statement);
    expect(events.sql).toContain('"session_id" in (select "id" from "creation_sessions" where "creation_sessions"."tenant_id" in');
    const recordings = toSQL(transactional[0]!.statement);
    expect(recordings.sql).toContain('"replay_recordings"."tenant_id" in');
  });

  it('never touches brain_chat_steps: steps stay telemetry on their own 30-day window', () => {
    const { primary, transactional } = planHistoryStatements(realDb, realDb, byDays, NOW);
    expect([...primary, ...transactional].some((p) => p.name.includes('brain_chat_steps'))).toBe(false);
  });

  it('bounds every delete and splits a big plan group into tenant chunks', () => {
    const ids = Array.from({ length: PLAN_HISTORY_TENANT_CHUNK * 2 + 1 }, (_, i) => i + 1);
    const { primary, transactional } = planHistoryStatements(realDb, realDb, new Map([[90, ids]]), NOW);
    expect(primary).toHaveLength(6);
    expect(transactional).toHaveLength(3);
    for (const { statement } of [...primary, ...transactional]) {
      const { sql: text } = toSQL(statement);
      expect(text).toContain('ctid');
      expect(text).toContain('limit');
    }
  });
});

describe('runPlanHistoryRetention', () => {
  it('sends each endpoint\'s deletes in one batched round trip', async () => {
    const { db, batches } = fakeDb([
      { id: 1, plan: 'free', billingStatus: 'none', trialEndsAt: null },
      { id: 2, plan: 'pro', billingStatus: 'active', trialEndsAt: null },
    ]);
    const failures: string[] = [];
    const result = await runPlanHistoryRetention({} as never, NOW, (name) => failures.push(name), db);
    expect(failures).toEqual([]);
    expect(result).toEqual({ windows: 2, statements: 6 });
    // No sibling endpoint is bound here, so both endpoints resolve to the same handle: one batch each.
    expect(batches).toHaveLength(2);
    expect(batches[0]).toHaveLength(4);
    expect(batches[1]).toHaveLength(2);
  });
});
