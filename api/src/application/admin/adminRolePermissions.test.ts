import { describe, expect, it } from 'vitest';
import { fakeDb } from '../../../test/fakeDb';
import type { Db } from '../../infrastructure/database/connection';
import { upsertRolePermissionOverrides } from './adminRolePermissions';

describe('upsertRolePermissionOverrides', () => {
  it('writes the whole matrix edit as ONE multi-row upsert', async () => {
    const db = fakeDb();
    await upsertRolePermissionOverrides(db as unknown as Db, {
      role: 'manager', actorId: 'admin',
      overrides: [{ permission: 'p1', granted: true, reason: 'why' }, { permission: 'p2', granted: false }],
    });
    expect(db.calls).toHaveLength(1);
    expect(db.calls[0]!.chain).toContain('onConflictDoUpdate');
    expect(db.calls[0]!.payload).toEqual([
      { role: 'manager', permission: 'p1', granted: true, reason: 'why', createdBy: 'admin' },
      { role: 'manager', permission: 'p2', granted: false, reason: null, createdBy: 'admin' },
    ]);
  });

  it('issues no statement for an empty edit', async () => {
    const db = fakeDb();
    await upsertRolePermissionOverrides(db as unknown as Db, { role: 'viewer', actorId: 'a', overrides: [] });
    expect(db.calls).toHaveLength(0);
  });
});
