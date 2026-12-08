import { describe, expect, it, vi } from 'vitest';
import { fakeDb } from '../../../test/fakeDb';
import type { Db } from '../../infrastructure/database/connection';

vi.mock('../security/sessionCounts', () => ({
  countActiveSessionsAndTokens: async () => ({
    sessionsByUser: new Map([['u1', 2]]),
    tokensByUser: new Map([['u1', 5]]),
  }),
}));

const { listTenantMemberSecurity } = await import('./adminMemberSecurity');

describe('listTenantMemberSecurity', () => {
  it('maps members with their session and token counts, defaulting to 0', async () => {
    const base = { email: 'e', username: 'n', displayName: 'D', mfaEnabled: true, mfaEnabledAt: null };
    const db = fakeDb([[{ userId: 'u1', ...base }, { userId: 'u2', ...base, mfaEnabled: false }]]);
    const out = await listTenantMemberSecurity(db as unknown as Db, 7);
    expect(out).toEqual([
      { id: 'u1', ...base, activeSessions: 2, activeTokens: 5 },
      { id: 'u2', ...base, mfaEnabled: false, activeSessions: 0, activeTokens: 0 },
    ]);
  });

  it('regression: the tenant view (includeMembership) shares the admin row shape and only adds psychometric/role/joinedAt', async () => {
    const base = { email: 'e', username: 'n', displayName: 'D', mfaEnabled: true, mfaEnabledAt: null };
    const joinedAt = new Date('2026-01-01T00:00:00Z');
    const rows = [{ userId: 'u1', ...base, psychometric: '{"type":"INTJ"}', role: 'manager', joinedAt }];
    const admin = await listTenantMemberSecurity(fakeDb([rows]) as unknown as Db, 7);
    const tenant = await listTenantMemberSecurity(fakeDb([rows]) as unknown as Db, 7, { includeMembership: true });
    expect(admin).toEqual([{ id: 'u1', ...base, activeSessions: 2, activeTokens: 5 }]);
    expect(tenant).toEqual([{ ...admin[0], psychometric: { type: 'INTJ' }, role: 'manager', joinedAt }]);
  });

  it('regression: a member without a stored psychometric yields null', async () => {
    const base = { email: 'e', username: 'n', displayName: 'D', mfaEnabled: false, mfaEnabledAt: null };
    const db = fakeDb([[{ userId: 'u2', ...base, psychometric: null, role: 'viewer', joinedAt: null }]]);
    const out = await listTenantMemberSecurity(db as unknown as Db, 42, { includeMembership: true });
    expect(out[0]).toMatchObject({ id: 'u2', psychometric: null, role: 'viewer', activeSessions: 0, activeTokens: 0 });
  });
});
