/**
 * `inSavepointIfTransaction` against REAL Postgres (PGlite), round 7 M8.
 *
 * Proves: inside an `inTransaction` handle it issues a SAVEPOINT, so a failed statement
 * (a unique-key race) is rolled back to it and the transaction carries on; outside one it
 * runs the work plainly, with no savepoint; and a transaction is recognised by the mark
 * `inTransaction` / `inSavepoint` put on their handles, never by the shape of the object.
 */
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../application/observability/caughtErrorReporter', () => ({ reportCaughtError: vi.fn() }));
vi.setConfig({ hookTimeout: 60_000, testTimeout: 60_000 });

import { inSavepoint, inSavepointIfTransaction, inTransaction, isTransactionHandle, type Db, type Tx } from './connection';

let pg: PGlite;
let db: Db;
const queries: string[] = [];

beforeAll(async () => {
  pg = new PGlite();
  await pg.exec('CREATE TABLE t (id integer PRIMARY KEY)');
  db = drizzle(pg, { logger: { logQuery: (query: string) => { queries.push(query); } } }) as unknown as Db;
});
afterAll(async () => { await pg.close(); });

beforeEach(async () => {
  await pg.exec('TRUNCATE t');
  queries.length = 0;
});

const insertRow = async (handle: Db | Tx, id: number) => handle.execute(sql`INSERT INTO t (id) VALUES (${id})`);
const ids = async (): Promise<number[]> => (await pg.query<{ id: number }>('SELECT id FROM t ORDER BY id')).rows.map((r) => r.id);
const savepoints = (): string[] => queries.filter((q) => /savepoint/i.test(q));

describe('inSavepointIfTransaction', () => {
  it('regression: inside an inTransaction handle it issues a SAVEPOINT, so a failed statement does not abort the transaction', async () => {
    await inTransaction(db, async (tx) => {
      expect(isTransactionHandle(tx)).toBe(true);
      await insertRow(tx, 1);
      // The duplicate key fails — and is rolled back to its own savepoint, not the whole transaction.
      await expect(inSavepointIfTransaction(tx, () => insertRow(tx, 1))).rejects.toThrow();
      await insertRow(tx, 2);
    });
    expect(await ids()).toEqual([1, 2]);
    expect(savepoints().some((q) => /^savepoint /i.test(q.trim()))).toBe(true);
    expect(savepoints().some((q) => /^rollback to savepoint /i.test(q.trim()))).toBe(true);
  });

  it('without the savepoint the same failure aborts the transaction (what the savepoint is for)', async () => {
    await expect(inTransaction(db, async (tx) => {
      await insertRow(tx, 1);
      await expect(insertRow(tx, 1)).rejects.toMatchObject({ cause: { code: '23505' } });
      await insertRow(tx, 2);
    })).rejects.toMatchObject({ cause: { code: '25P02' } });
    expect(await ids()).toEqual([]);
  });

  it('regression: outside a transaction it runs the work plainly, with no savepoint', async () => {
    const transaction = vi.spyOn(db as unknown as { transaction: (...a: unknown[]) => unknown }, 'transaction');
    expect(isTransactionHandle(db)).toBe(false);
    await inSavepointIfTransaction(db, () => insertRow(db, 3));
    expect(transaction).not.toHaveBeenCalled();
    expect(savepoints()).toEqual([]);
    expect(await ids()).toEqual([3]);
    transaction.mockRestore();
  });

  it('regression: a handle that merely has a rollback method is not taken for a transaction', async () => {
    const lookalike = { rollback: () => undefined, transaction: vi.fn() } as unknown as Db;
    const work = vi.fn(async () => 'ran');
    await expect(inSavepointIfTransaction(lookalike, work)).resolves.toBe('ran');
    expect(work).toHaveBeenCalledTimes(1);
    expect((lookalike as unknown as { transaction: ReturnType<typeof vi.fn> }).transaction).not.toHaveBeenCalled();
  });

  it('regression: a savepoint handle is itself a transaction handle, so a nested call savepoints again', async () => {
    await inTransaction(db, async (tx) => {
      await inSavepoint(tx, async (savepoint) => {
        expect(isTransactionHandle(savepoint)).toBe(true);
        await insertRow(savepoint, 5);
        await expect(inSavepointIfTransaction(savepoint, () => insertRow(savepoint, 5))).rejects.toThrow();
        await insertRow(savepoint, 6);
      });
    });
    expect(await ids()).toEqual([5, 6]);
  });
});
