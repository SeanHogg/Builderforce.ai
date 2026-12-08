import { describe, expect, it } from 'vitest';
import { fakeDb } from '../../../test/fakeDb';
import type { Db } from '../../infrastructure/database/connection';
import { effectivePermissionsFor, permissionBreakdownFor } from './effectivePermissions';

const queue = () => [
  [],                                        // role overrides
  [{ permissions: ['mod:perm'] }],           // module grants
  [{ permission: 'user:grant', granted: true }, { permission: 'user:revoke', granted: false }], // per-user overrides
];

describe('permissionBreakdownFor', () => {
  it('exposes every layer and the folded result', async () => {
    const b = await permissionBreakdownFor(fakeDb(queue()) as unknown as Db, 1, 'u', 'viewer');
    expect(b.modulePermissions).toEqual(['mod:perm']);
    expect(b.userGrants).toEqual(['user:grant']);
    expect(b.userRevocations).toEqual(['user:revoke']);
    expect(b.effective).toContain('mod:perm');
    expect(b.effective).toContain('user:grant');
    expect(b.effective).not.toContain('user:revoke');
  });

  it('regression: effectivePermissionsFor still returns the breakdown fold, in the same three queries', async () => {
    const db = fakeDb(queue());
    const eff = await effectivePermissionsFor(db as unknown as Db, 1, 'u', 'viewer');
    const b = await permissionBreakdownFor(fakeDb(queue()) as unknown as Db, 1, 'u', 'viewer');
    expect(eff).toEqual(b.effective);
    expect(db.calls).toHaveLength(3);
  });
});
