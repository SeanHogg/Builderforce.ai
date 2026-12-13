import { and, eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NotFoundError } from '../../domain/shared/errors';
import { replayRecordings } from '../../infrastructure/database/schema';
import { findInSite, loadRecordingRow, type SiteScopedTable } from './findInSite';

// `eq` still builds the real predicate; the spy only records which column was compared with which value.
vi.mock('drizzle-orm', async (importOriginal) => {
  const actual = await importOriginal<typeof import('drizzle-orm')>();
  return { ...actual, eq: vi.fn(actual.eq), and: vi.fn(actual.and) };
});

const ID = '123e4567-e89b-42d3-a456-426614174000';
const scope = { tenantId: 1, siteId: '123e4567-e89b-42d3-a456-426614174001' } as never;
const table = { id: { name: 'id' }, siteId: { name: 'site_id' } } as unknown as SiteScopedTable;

const dbReturning = (rows: unknown[]) => {
  const limit = vi.fn().mockResolvedValue(rows);
  const where = vi.fn((_predicate: unknown) => ({ limit }));
  const from = vi.fn(() => ({ where }));
  return { db: { select: () => ({ from }) } as never, where };
};

describe('findInSite', () => {
  it('returns the row found in scope', async () => {
    const { db } = dbReturning([{ id: ID }]);
    await expect(findInSite(db, table, 'Capture', scope, ID)).resolves.toEqual({ id: ID });
  });

  it('regression: a non-uuid id is a NotFoundError carrying the caller label, with no query', async () => {
    const { db, where } = dbReturning([]);
    await expect(findInSite(db, table, 'Recording', scope, 'nope')).rejects.toBeInstanceOf(NotFoundError);
    expect(where).not.toHaveBeenCalled();
  });

  it('regression: no row in scope is a NotFoundError (recordings, captures and prescriptions keep their messages)', async () => {
    const { db } = dbReturning([]);
    await expect(findInSite(db, table, 'Prescription', scope, ID)).rejects.toThrow(new NotFoundError('Prescription', ID).message);
  });

  describe('regression: the tenant predicate', () => {
    beforeEach(() => {
      vi.mocked(eq).mockClear();
      vi.mocked(and).mockClear();
    });

    it('the where argument is the and(...) holding the tenant eq result, so the predicate reaches the query', async () => {
      const { db, where } = dbReturning([{ id: ID }]);
      await loadRecordingRow(db, scope, ID);
      const tenantEqIndex = vi.mocked(eq).mock.calls.findIndex(([column]) => column === replayRecordings.tenantId);
      expect(tenantEqIndex).toBeGreaterThanOrEqual(0);
      const tenantEq = vi.mocked(eq).mock.results[tenantEqIndex]!.value;
      expect(and).toHaveBeenCalledTimes(1);
      expect(vi.mocked(and).mock.calls[0]).toContain(tenantEq);
      expect(vi.mocked(where).mock.calls[0]![0]).toBe(vi.mocked(and).mock.results[0]!.value);
    });

    it('loadRecordingRow compares replayRecordings.tenantId with the scope tenant, alongside the site and the id', async () => {
      const { db, where } = dbReturning([{ id: ID }]);
      await loadRecordingRow(db, scope, ID);
      expect(where).toHaveBeenCalledTimes(1);
      const compared = vi.mocked(eq).mock.calls.map(([column, value]) => [column, value]);
      expect(compared).toContainEqual([replayRecordings.tenantId, 1]);
      expect(compared).toContainEqual([replayRecordings.siteId, '123e4567-e89b-42d3-a456-426614174001']);
      expect(compared).toContainEqual([replayRecordings.id, ID]);
    });

    it('a findInSite call without a tenantColumn has no tenant term, only the site and the id', async () => {
      const { db } = dbReturning([{ id: ID }]);
      await findInSite(db, table, 'Capture', scope, ID);
      const compared = vi.mocked(eq).mock.calls;
      expect(compared).toHaveLength(2);
      expect(compared.map(([column]) => column)).toEqual([table.siteId, table.id]);
      expect(compared.some(([, value]) => value === 1)).toBe(false);
    });
  });
});
