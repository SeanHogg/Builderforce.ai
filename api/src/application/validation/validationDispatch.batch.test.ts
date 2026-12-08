import { describe, expect, it } from 'vitest';
import { buildDatabase, type Db } from '../../infrastructure/database/connection';
import { dueReviewTaskIdsByTenant } from './validationDispatch';

const realDb = buildDatabase({ NEON_DATABASE_URL: 'postgresql://user:pw@localhost/db' } as Parameters<typeof buildDatabase>[0]);

/**
 * The first `select` builds the (never-awaited) ranked sub-query for real; the second is the one
 * statement that runs, and answers `rows`. `executed` counts the statements that actually ran.
 */
function fakeDb(rows: Array<{ id: number; tenantId: number }>) {
  const state = { selects: 0, executed: 0 };
  const db = Object.assign(Object.create(realDb) as Db, {
    select: (fields: Parameters<Db['select']>[0]) => {
      state.selects++;
      if (state.selects === 1) return realDb.select(fields);
      return { from: () => ({ where: () => ({ orderBy: async () => { state.executed++; return rows; } }) }) };
    },
  });
  return { db, state };
}

describe('dueReviewTaskIdsByTenant', () => {
  it('regression: N validator tenants are served by ONE executed statement, grouped per tenant in rank order', async () => {
    const { db, state } = fakeDb([
      { id: 5, tenantId: 1 }, { id: 6, tenantId: 1 }, { id: 9, tenantId: 2 }, { id: 11, tenantId: 3 },
    ]);
    const due = await dueReviewTaskIdsByTenant(db, [1, 2, 3, 4], new Date('2026-12-08T00:00:00Z'), 15);
    expect(state.executed).toBe(1);
    expect(Object.fromEntries(due)).toEqual({ 1: [5, 6], 2: [9], 3: [11] });
    // A tenant with nothing due is absent, never an empty entry.
    expect(due.has(4)).toBe(false);
  });

  it('issues no statement when there are no tenants', async () => {
    const { db, state } = fakeDb([]);
    expect((await dueReviewTaskIdsByTenant(db, [], new Date(), 15)).size).toBe(0);
    expect(state.selects).toBe(0);
  });
});
