/**
 * SEC-G022: the admin-issued marker is written ONCE, at mint, into the key row — the only key a
 * non-member creator may vouch for. Every other mint writes `false`, never leaves it to a default.
 */
import { describe, expect, it } from 'vitest';
import { fakeDb } from '../../../test/fakeDb';
import type { Db } from '../../infrastructure/database/connection';
import { tenantApiKeys } from '../../infrastructure/database/schema';
import { mintTenantApiKey } from './mintTenantApiKey';

const RETURNED = {
  id: 'key-1', name: 'k', allowedOrigins: null, scopesJson: null, createdAt: new Date('2026-12-18T00:00:00Z'),
  defaultBaseline: null, monthlyBudgetCents: null, rpm: null, keyPrefix: 'bfk_abcd',
};

async function mintPayload(extra: { adminIssued?: boolean }): Promise<Record<string, unknown>> {
  const db = fakeDb([[RETURNED]]);
  await mintTenantApiKey(db as unknown as Db, { tenantId: 3, name: 'k', createdByUserId: 'admin-1', ...extra });
  expect(db.calls[0]).toMatchObject({ kind: 'insert', args: [tenantApiKeys] });
  return db.calls[0]!.payload as Record<string, unknown>;
}

describe('mintTenantApiKey — adminIssued', () => {
  it('regression: an admin-console mint writes adminIssued = true into the insert', async () => {
    expect((await mintPayload({ adminIssued: true })).adminIssued).toBe(true);
  });

  it('regression: any other mint writes adminIssued = false', async () => {
    expect((await mintPayload({})).adminIssued).toBe(false);
    expect((await mintPayload({ adminIssued: false })).adminIssued).toBe(false);
  });
});
