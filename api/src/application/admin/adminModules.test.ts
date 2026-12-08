import { describe, expect, it, vi } from 'vitest';
import { fakeDb } from '../../../test/fakeDb';
import type { Db } from '../../infrastructure/database/connection';

const invalidateMemberPermissions = vi.fn(async (..._a: unknown[]) => undefined);
vi.mock('../rbac/effectivePermissions', () => ({
  invalidateMemberPermissions: (...a: unknown[]) => invalidateMemberPermissions(...a),
}));

const {
  assignMemberModule, createPlatformModule, deletePlatformModule, listPlatformModules, moduleView, patchPlatformModule, removeMemberModule,
} = await import('./adminModules');
const asDb = (d: unknown) => d as Db;
const env = {} as never;

describe('adminModules', () => {
  it('moduleView coerces permissions to a string array', () => {
    expect(moduleView({ permissions: '["a"]' }).permissions).toEqual(expect.any(Array));
    expect(moduleView({ permissions: ['a', 'b'] }).permissions).toEqual(['a', 'b']);
  });

  it('listPlatformModules serialises timestamps', async () => {
    const at = new Date('2026-01-01T00:00:00.000Z');
    const [row] = await listPlatformModules(asDb(fakeDb([[{ id: 'm', permissions: ['x'], createdAt: at, updatedAt: null }]])));
    expect(row).toMatchObject({ createdAt: at.toISOString(), updatedAt: null, permissions: ['x'] });
  });

  it('createPlatformModule derives a slug and stores permissions as an array', async () => {
    const db = fakeDb([[{ id: 'm1' }]]);
    await createPlatformModule(asDb(db), { name: '  My Module! ', permissions: null }, 'admin');
    expect(db.calls[0]!.payload).toMatchObject({
      name: 'My Module!', slug: 'my-module', permissions: [], isBuiltin: false, createdBy: 'admin', description: null,
    });
  });

  it('createPlatformModule prefers an explicit slug', async () => {
    const db = fakeDb([[{ id: 'm1' }]]);
    await createPlatformModule(asDb(db), { name: 'A', slug: ' custom ', description: ' d ' }, 'admin');
    expect(db.calls[0]!.payload).toMatchObject({ slug: 'custom', description: 'd' });
  });

  it('patchPlatformModule returns null for an unknown id and only sets given fields', async () => {
    const db = fakeDb([[]]);
    expect(await patchPlatformModule(asDb(db), 'x', { name: ' N ' })).toBeNull();
    const set = db.calls[0]!.payload as Record<string, unknown>;
    expect(set.name).toBe('N');
    expect('description' in set).toBe(false);
    expect(set.updatedAt).toBeInstanceOf(Date);
  });

  it('deletePlatformModule refuses missing and built-in modules without deleting', async () => {
    const missing = fakeDb([[]]);
    expect(await deletePlatformModule(asDb(missing), 'x')).toEqual({ ok: false, reason: 'not_found' });
    const builtin = fakeDb([[{ isBuiltin: true, name: 'B' }]]);
    expect(await deletePlatformModule(asDb(builtin), 'x')).toEqual({ ok: false, reason: 'builtin' });
    expect(builtin.calls.map((c) => c.kind)).toEqual(['select']);
  });

  it('deletePlatformModule deletes a custom module and reports its name', async () => {
    const db = fakeDb([[{ isBuiltin: false, name: 'C' }]]);
    expect(await deletePlatformModule(asDb(db), 'x')).toEqual({ ok: true, name: 'C' });
    expect(db.calls.map((c) => c.kind)).toEqual(['select', 'delete']);
  });

  it('assign and remove drop the member permission cache', async () => {
    const db = fakeDb();
    await assignMemberModule(asDb(db), env, { tenantId: 1, userId: 'u', moduleId: 'm', grantedBy: 'a' });
    expect(db.calls[0]!.chain).toContain('onConflictDoNothing');
    await removeMemberModule(asDb(db), env, { tenantId: 1, userId: 'u', moduleId: 'm' });
    expect(db.calls[1]!.kind).toBe('delete');
    expect(invalidateMemberPermissions).toHaveBeenCalledTimes(2);
    expect(invalidateMemberPermissions).toHaveBeenLastCalledWith(env, 1, 'u');
  });
});
