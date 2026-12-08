import { describe, expect, it, vi } from 'vitest';
import { fakeDb } from '../../../test/fakeDb';
import type { Db } from '../../infrastructure/database/connection';

const invalidateMemberPermissions = vi.fn(async (..._a: unknown[]) => undefined);
const permissionBreakdownFor = vi.fn(async (..._a: unknown[]) => ({
  rolePermissions: ['a'], modulePermissions: ['b'], userGrants: ['c'], userRevocations: [], effective: ['a', 'b', 'c'],
}));
vi.mock('../rbac/effectivePermissions', () => ({
  invalidateMemberPermissions: (...a: unknown[]) => invalidateMemberPermissions(...a),
  permissionBreakdownFor: (...a: unknown[]) => permissionBreakdownFor(...a),
}));

const { loadUserEffectivePermissions, saveUserPermissionOverrides } = await import('./adminUserPermissions');
const env = {} as never;

describe('adminUserPermissions', () => {
  it('saveUserPermissionOverrides upserts once and drops the member cache', async () => {
    const db = fakeDb();
    await saveUserPermissionOverrides(db as unknown as Db, env, {
      tenantId: 1, userId: 'u', actorId: 'admin',
      overrides: [{ permission: 'p1', granted: true, expiresAt: '2026-01-01T00:00:00.000Z' }, { permission: 'p2', granted: false }],
    });
    expect(db.calls).toHaveLength(1);
    expect(db.calls[0]!.chain).toContain('onConflictDoUpdate');
    const rows = db.calls[0]!.payload as Array<{ expiresAt: Date | null; createdBy: string }>;
    expect(rows[0]!.expiresAt).toEqual(new Date('2026-01-01T00:00:00.000Z'));
    expect(rows[1]!.expiresAt).toBeNull();
    expect(rows[0]!.createdBy).toBe('admin');
    expect(invalidateMemberPermissions).toHaveBeenCalledWith(env, 1, 'u');
  });

  it('saveUserPermissionOverrides skips the write for an empty list but still invalidates', async () => {
    invalidateMemberPermissions.mockClear();
    const db = fakeDb();
    await saveUserPermissionOverrides(db as unknown as Db, env, { tenantId: 1, userId: 'u', actorId: 'a', overrides: [] });
    expect(db.calls).toHaveLength(0);
    expect(invalidateMemberPermissions).toHaveBeenCalledTimes(1);
  });

  it('loadUserEffectivePermissions is null without a membership', async () => {
    expect(await loadUserEffectivePermissions(fakeDb([[]]) as unknown as Db, 1, 'u')).toBeNull();
  });

  it('loadUserEffectivePermissions merges the role with the breakdown', async () => {
    const res = await loadUserEffectivePermissions(fakeDb([[{ role: 'manager' }]]) as unknown as Db, 1, 'u');
    expect(res).toMatchObject({ role: 'manager', effective: ['a', 'b', 'c'], modulePermissions: ['b'] });
    expect(permissionBreakdownFor.mock.calls[0]!.slice(1, 4)).toEqual([1, 'u', 'manager']);
  });
});
