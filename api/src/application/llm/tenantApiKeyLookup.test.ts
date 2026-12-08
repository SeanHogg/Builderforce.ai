import { describe, expect, it, vi } from 'vitest';
import { findKeyRowForExchange, tenantApiKeyHashIs } from './tenantApiKeyLookup';

function fakeDb(rows: unknown[]) {
  const where = vi.fn(() => ({ limit: async () => rows }));
  const db = { select: () => ({ from: () => ({ where }) }) };
  return { db: db as never, where };
}

describe('tenantApiKeyHashIs', () => {
  it('builds a predicate on the key hash', () => {
    expect(tenantApiKeyHashIs('abc')).toBeDefined();
  });
});

describe('findKeyRowForExchange', () => {
  it('returns the row found by secret hash', async () => {
    const row = { id: 1, tenantId: 2, revokedAt: null, createdByUserId: 'u', client: null, scopesJson: null };
    const { db, where } = fakeDb([row]);
    await expect(findKeyRowForExchange(db, 'hash')).resolves.toBe(row);
    expect(where).toHaveBeenCalledTimes(1);
  });

  it('returns undefined for an unknown hash', async () => {
    const { db } = fakeDb([]);
    await expect(findKeyRowForExchange(db, 'nope')).resolves.toBeUndefined();
  });
});
