import { describe, expect, it, vi } from 'vitest';
import { fakeDb } from '../../../test/fakeDb';
import type { Db } from '../../infrastructure/database/connection';

const revokeSessionTokens = vi.fn(async (..._a: unknown[]) => ({ revokedJtis: [] as string[] }));
const invalidateSessionVersion = vi.fn(async (..._a: unknown[]) => undefined);
vi.mock('../auth/sessionRevocation', () => ({
  revokeSessionTokens: (...a: unknown[]) => revokeSessionTokens(...a),
  invalidateSessionVersion: (...a: unknown[]) => invalidateSessionVersion(...a),
}));
const sendTransactionalEmail = vi.fn(async (..._a: unknown[]) => 'sent');
vi.mock('../email/sendEmail', () => ({ sendTransactionalEmail: (...a: unknown[]) => sendTransactionalEmail(...a) }));
vi.mock('../../infrastructure/email/EmailService', () => ({ sendAdminPasswordResetEmail: vi.fn() }));

const {
  forceLogoutUser, listAdminAccessSessions, listTenantMembersForAdmin, listUserWorkspaces, setUserSuspended, startAdminPasswordReset,
} = await import('./adminUserManagement');

const env = { APP_URL: 'https://app.test/' } as never;
const asDb = (d: unknown) => d as Db;

describe('adminUserManagement', () => {
  it('listTenantMembersForAdmin returns the raw rows of the one query', async () => {
    const db = fakeDb([{ rows: [{ id: 'u1' }] } as never]);
    // execute resolves to the queued entry; the use case returns its `.rows`
    expect(await listTenantMembersForAdmin(asDb(db), 7)).toEqual([{ id: 'u1' }]);
    expect(db.calls[0]!.kind).toBe('execute');
  });

  it('forceLogoutUser bumps the version, drops the cache, then revokes tokens', async () => {
    const db = fakeDb();
    await forceLogoutUser(asDb(db), env, 'u1');
    expect(db.calls.map((c) => c.kind)).toEqual(['update']);
    expect(invalidateSessionVersion).toHaveBeenCalledWith(env, 'u1');
    expect(revokeSessionTokens).toHaveBeenCalledWith(db, env, { userId: 'u1' });
  });

  it('setUserSuspended revokes sessions only when suspending', async () => {
    revokeSessionTokens.mockClear();
    await setUserSuspended(asDb(fakeDb()), env, 'u1', false);
    expect(revokeSessionTokens).not.toHaveBeenCalled();
    await setUserSuspended(asDb(fakeDb()), env, 'u1', true);
    expect(revokeSessionTokens).toHaveBeenCalledTimes(1);
  });

  it('startAdminPasswordReset returns null for an unknown user without writing', async () => {
    const db = fakeDb([[]]);
    expect(await startAdminPasswordReset(asDb(db), env, 'nope')).toBeNull();
    expect(db.calls.map((c) => c.kind)).toEqual(['select']);
  });

  it('startAdminPasswordReset retires old links, mints one and starts the mail', async () => {
    const db = fakeDb([[{ email: 'a@b.c' }]]);
    const res = await startAdminPasswordReset(asDb(db), env, 'u1');
    expect(res?.email).toBe('a@b.c');
    expect(db.calls.map((c) => c.kind)).toEqual(['select', 'update', 'insert']);
    expect(sendTransactionalEmail).toHaveBeenCalledTimes(1);
    expect(sendTransactionalEmail.mock.calls[0]![3]).toBeTypeOf('function');
    expect(sendTransactionalEmail.mock.calls[0]![4]).toMatchObject({ deliveryType: 'admin:password-reset' });
    await expect(res!.delivery).resolves.toBe('sent');
  });

  it('listUserWorkspaces serialises joinedAt to ISO', async () => {
    const joined = new Date('2026-01-02T03:04:05.000Z');
    const db = fakeDb([[{ tenantId: 1, name: 'A', slug: 'a', role: 'owner', joinedAt: joined }]]);
    expect(await listUserWorkspaces(asDb(db), 'u1')).toEqual([
      { tenantId: 1, name: 'A', slug: 'a', role: 'owner', joinedAt: '2026-01-02T03:04:05.000Z' },
    ]);
  });

  it('listAdminAccessSessions computes duration and ISO dates', async () => {
    const startedAt = new Date('2026-01-01T00:00:00.000Z');
    const endedAt = new Date('2026-01-01T00:01:30.000Z');
    const db = fakeDb([[{ id: 's1', adminUserId: 'a', tenantId: 1, roleOverride: null, startedAt, endedAt, expiresAt: null, endReason: null }]]);
    const [row] = await listAdminAccessSessions(asDb(db), 'u1');
    expect(row).toMatchObject({ startedAt: startedAt.toISOString(), endedAt: endedAt.toISOString(), expiresAt: null, durationSeconds: 90 });
  });
});
