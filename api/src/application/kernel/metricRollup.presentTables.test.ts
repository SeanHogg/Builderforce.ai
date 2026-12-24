/** `presentTables` reads the catalogue through THE `rowsOf` (infrastructure/database/resultRows), whichever shape the driver answered. */
import { describe, expect, it } from 'vitest';
import type { Db } from '../../infrastructure/database/connection';
import { presentTables } from './metricRollup';

const dbAnswering = (result: unknown) => ({ execute: async () => result }) as unknown as Db;

describe('presentTables', () => {
  it('regression: reads the catalogue from `{ rows }` and from a bare array, and nothing from a result without rows', async () => {
    expect([...await presentTables(dbAnswering({ rows: [{ table_name: 'tasks' }, { table_name: '' }] }))]).toEqual(['tasks']);
    expect([...await presentTables(dbAnswering([{ table_name: 'objects' }]))]).toEqual(['objects']);
    expect([...await presentTables(dbAnswering({ rowCount: 0 }))]).toEqual([]);
  });
});
