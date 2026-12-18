/**
 * SEC-G022: the key loader reads the admin-issued marker off the key row itself and carries it in the
 * cached envelope. It no longer joins `users` for the creator's standing — that is read live per request.
 */
import { describe, expect, it } from 'vitest';
import { fakeDb } from '../../../test/fakeDb';
import type { Db } from '../../infrastructure/database/connection';
import { tenantApiKeys } from '../../infrastructure/database/schema';
import { loadTenantApiKey } from './gatewayTenantApiKeyLoader';

const ROW = {
  id: 'key-1', tenantId: 3, revokedAt: null, allowedOrigins: null, scopesJson: null,
  createdByUserId: 'admin-1', client: null, defaultBaseline: null, monthlyBudgetCents: null, rpm: null, expiresAt: null,
};

describe('loadTenantApiKey — adminIssued', () => {
  it('regression: selects adminIssued from the key row, with no join', async () => {
    const db = fakeDb([[{ ...ROW, adminIssued: true }]]);
    await loadTenantApiKey(db as unknown as Db, { id: 'key-1' });

    const select = db.calls[0]!;
    expect(select.kind).toBe('select');
    expect((select.args[0] as Record<string, unknown>).adminIssued).toBe(tenantApiKeys.adminIssued);
    expect(select.chain).not.toContain('innerJoin');
    expect(select.chain).not.toContain('leftJoin');
    expect(db.calls).toHaveLength(1);
  });

  it('regression: maps adminIssued into the cached envelope (true only when the row says true)', async () => {
    const marked = await loadTenantApiKey(fakeDb([[{ ...ROW, adminIssued: true }]]) as unknown as Db, { id: 'key-1' });
    const plain = await loadTenantApiKey(fakeDb([[{ ...ROW, adminIssued: false }]]) as unknown as Db, { id: 'key-1' });
    const missing = await loadTenantApiKey(fakeDb([[{ ...ROW }]]) as unknown as Db, { id: 'key-1' });

    expect(marked).toMatchObject({ ok: true, payload: { adminIssued: true, createdByUserId: 'admin-1' } });
    expect(plain).toMatchObject({ ok: true, payload: { adminIssued: false } });
    expect(missing).toMatchObject({ ok: true, payload: { adminIssued: false } });
  });
});
