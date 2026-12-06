import { describe, expect, it, vi } from 'vitest';
import type { Db } from '../../infrastructure/database/connection';
import { queryDatabaseSize } from './databaseSize';

const dbReturning = (rows: unknown[]) => ({ execute: vi.fn(async () => ({ rows })) }) as unknown as Db & { execute: ReturnType<typeof vi.fn> };

describe('queryDatabaseSize — the one size query', () => {
  it('returns the database name and the size as a number (the driver hands bigint back as a string)', async () => {
    const db = dbReturning([{ databaseName: 'neondb', totalBytes: '123456789' }]);
    expect(await queryDatabaseSize(db)).toEqual({ databaseName: 'neondb', totalBytes: 123_456_789 });
    expect(db.execute).toHaveBeenCalledTimes(1);
  });

  it('reads an empty answer as an unnamed zero-byte database rather than throwing', async () => {
    expect(await queryDatabaseSize(dbReturning([]))).toEqual({ databaseName: null, totalBytes: 0 });
  });

  it('regression: an unreachable endpoint rejects, so each caller reports it as its own error row', async () => {
    const db = { execute: async () => { throw new Error('connection refused'); } } as unknown as Db;
    await expect(queryDatabaseSize(db)).rejects.toThrow('connection refused');
  });
});
