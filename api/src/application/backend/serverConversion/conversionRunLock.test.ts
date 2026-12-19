import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { SQL } from 'drizzle-orm';

const OLD = new Date(Date.now() - 60 * 60_000);

const h = vi.hoisted(() => ({
  rows: [] as Array<{ id: number; createdAt: Date }>,
  live: new Set<number>(),
  where: [] as unknown[],
  statements: [] as string[],
  /** The transactions run one after another, like two holders of one advisory lock. */
  queue: Promise.resolve() as Promise<unknown>,
}));

vi.mock('../../../infrastructure/database/connection', () => ({
  inTransaction: (db: unknown, work: (tx: unknown) => Promise<unknown>) => {
    const run = h.queue.then(() => work(db));
    h.queue = run.catch(() => undefined);
    return run;
  },
}));

import { claimConversionTask, CONVERSION_WRITE_PATHS } from './conversionRunLock';
import { PROPOSALS_DIR } from './types';

const db = {
  execute: async (q: unknown) => { h.statements.push(new PgDialect().sqlToQuery(q as SQL).sql); return { rows: [] }; },
  select: () => {
    const chain = {
      from: () => chain,
      where: (w: unknown) => { h.where.push(w); return chain; },
      orderBy: () => chain,
      // Filtering now happens inside the single SQL query. PGlite covers its predicates.
      limit: async (n: number) => h.rows.filter(row => h.live.has(row.id) || row.createdAt > OLD).slice(0, n),
    };
    return chain;
  },
} as never;

const whereSql = (): string => new PgDialect().sqlToQuery(h.where[0] as SQL).sql;

beforeEach(() => {
  h.rows = [];
  h.live = new Set();
  h.where = [];
  h.statements = [];
  h.queue = Promise.resolve();
});

describe('conversion run lock', () => {
  it('the conversion write scope is the proposals directory', () => {
    expect(CONVERSION_WRITE_PATHS).toEqual([PROPOSALS_DIR]);
  });

  // The open-run check, observed through the public claim: a refusal names the open ticket.
  const claim = () => claimConversionTask(db, 3, 7, async () => 99);

  it('has no open run when the project has no open conversion ticket', async () => {
    await expect(claim()).resolves.toEqual({ ok: true, taskId: 99 });
  });

  it('regression: the lock is found from the ticket row (write_paths), not from a workspace file (round 4, M2)', async () => {
    h.rows = [{ id: 41, createdAt: OLD }];
    h.live.add(41);
    await expect(claim()).resolves.toEqual({ ok: false, open: 41 });
    expect(whereSql()).toContain('"write_paths" @>');
    expect(whereSql()).toContain('"archived"');
  });

  it('regression: an older open ticket with no live run is a stale lock', async () => {
    h.rows = [{ id: 41, createdAt: OLD }];
    await expect(claim()).resolves.toEqual({ ok: true, taskId: 99 });
  });

  it('regression: a ticket created moments ago holds the lock while its run is still being started (round 5, L1)', async () => {
    h.rows = [{ id: 44, createdAt: new Date() }];
    await expect(claim()).resolves.toEqual({ ok: false, open: 44 });
  });

  it('finds the live one among several open tickets', async () => {
    h.rows = [{ id: 43, createdAt: OLD }, { id: 42, createdAt: OLD }];
    h.live.add(42);
    await expect(claim()).resolves.toEqual({ ok: false, open: 42 });
  });
});

describe('claimConversionTask (round 5, L1)', () => {
  /** Creating the ticket inserts its row, as the real insert would. */
  const create = (id: number) => vi.fn(async () => { h.rows.unshift({ id, createdAt: new Date() }); return id; });

  it('regression: takes the per-project advisory lock before it checks', async () => {
    await claimConversionTask(db, 3, 7, create(50));
    expect(h.statements[0]).toContain('pg_advisory_xact_lock');
  });

  it('regression: two launches at once create ONE ticket; the second is refused with it', async () => {
    const first = create(50);
    const second = create(51);
    const [a, b] = await Promise.all([claimConversionTask(db, 3, 7, first), claimConversionTask(db, 3, 7, second)]);
    expect(a).toEqual({ ok: true, taskId: 50 });
    expect(b).toEqual({ ok: false, open: 50 });
    expect(second).not.toHaveBeenCalled();
  });

  it('regression: a create that leaves the transaction aborted rejects the claim, never ok for an uncommitted ticket (round 7, L5)', async () => {
    const aborted = {
      ...(db as object),
      execute: async (q: unknown) => {
        const text = new PgDialect().sqlToQuery(q as SQL).sql;
        h.statements.push(text);
        // Postgres refuses every statement after a failed one in the same transaction.
        if (h.statements.length > 1) throw new Error('current transaction is aborted, commands ignored until end of transaction block');
        return { rows: [] };
      },
    } as never;
    // `create` swallowed its own failed statement (as a best-effort hook does) and returned the id.
    await expect(claimConversionTask(aborted, 3, 7, async () => 50)).rejects.toThrow(/aborted/);
    expect(h.statements.at(-1)).toBe('SELECT 1');
  });

  it('regression: a healthy create is followed by one probe inside the transaction and claims (round 7, L5)', async () => {
    await expect(claimConversionTask(db, 3, 7, create(50))).resolves.toEqual({ ok: true, taskId: 50 });
    expect(h.statements).toEqual([expect.stringContaining('pg_advisory_xact_lock'), 'SELECT 1']);
  });

  it('refuses without creating while a live run holds the lock', async () => {
    h.rows = [{ id: 41, createdAt: OLD }];
    h.live.add(41);
    const make = create(50);
    await expect(claimConversionTask(db, 3, 7, make)).resolves.toEqual({ ok: false, open: 41 });
    expect(make).not.toHaveBeenCalled();
  });
});
