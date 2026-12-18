import { describe, it, expect } from 'vitest';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { SQL } from 'drizzle-orm';
import { bulkUpdateById, bulkUpdateByIdCount, type BulkUpdateSpec } from './bulkUpdate';

const dialect = new PgDialect();

const spec: BulkUpdateSpec<string> = {
  table: 'sync_records',
  idColumn: { name: 'id', sqlType: 'uuid' },
  columns: [{ name: 'payload', sqlType: 'jsonb' }],
  guards: [{ name: 'version', sqlType: 'integer' }],
  rows: [
    { id: 'a', set: { payload: '{}' }, guard: { version: 3 } },
    { id: 'b', set: { payload: '{}' }, guard: { version: 5 } },
  ],
};

function executor(result: unknown) {
  const seen: Array<{ sql: string; params: unknown[] }> = [];
  return { seen, db: { execute: async (q: SQL) => { seen.push(dialect.sqlToQuery(q)); return result; } } };
}

describe('bulkUpdateByIdCount', () => {
  it('resolves to the rows the driver reports updated (rowCount, else affectedRows, else 0)', async () => {
    expect(await bulkUpdateByIdCount(executor({ rowCount: 2 }).db, spec)).toBe(2);
    expect(await bulkUpdateByIdCount(executor({ affectedRows: 1 }).db, spec)).toBe(1);
    expect(await bulkUpdateByIdCount(executor(undefined).db, spec)).toBe(0);
  });

  it('is 0 without a statement for an empty row set', async () => {
    const { seen, db } = executor({ rowCount: 9 });
    expect(await bulkUpdateByIdCount(db, { ...spec, rows: [] })).toBe(0);
    expect(seen).toHaveLength(0);
  });

  it('compares every guard column on the target and never assigns it', async () => {
    const { seen, db } = executor({ rowCount: 1 });
    await bulkUpdateByIdCount(db, spec);
    expect(seen[0]!.sql).toContain('AND t."version" = v."version__guard"');
    expect(seen[0]!.sql).not.toContain('"version" = CASE');
    expect(seen[0]!.params).toEqual(['a', true, '{}', 3, 'b', true, '{}', 5]);
  });

  it('regression: bulkUpdateById builds the same ONE statement and resolves to nothing', async () => {
    const counted = executor({ rowCount: 2 });
    const plain = executor({ rowCount: 2 });
    await bulkUpdateByIdCount(counted.db, spec);
    expect(await bulkUpdateById(plain.db, spec)).toBeUndefined();
    expect(plain.seen).toEqual(counted.seen);
  });
});
