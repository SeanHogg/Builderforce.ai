import { beforeEach, describe, expect, it, vi } from 'vitest';

const projectInTenantCached = vi.fn();
const requireSessionRole = vi.fn();
vi.mock('../project/projectOwnership', () => ({ projectInTenantCached: (...a: unknown[]) => projectInTenantCached(...a) }));
vi.mock('../creation/sessionAccess', () => ({ requireSessionRole: (...a: unknown[]) => requireSessionRole(...a) }));

import { workforceScopeAccess } from './workforceScopeAccess';

const db = {} as never;
const env = {} as never;
const access = workforceScopeAccess(db);
const caller = (role: string) => ({ tenantId: 7, userId: 'u-1', role });

/** A board where the caller holds `held`: the real gate answers access only when the held role ranks at least the minimum. */
const RANK: Record<string, number> = { viewer: 0, commenter: 1, editor: 2, runner: 3, owner: 4 };
function boardRole(held: string | null) {
  requireSessionRole.mockImplementation(async (_db, _s, _t, _u, minimum: string) => (held !== null && RANK[held]! >= RANK[minimum]! ? { role: held } : null));
}

beforeEach(() => {
  projectInTenantCached.mockReset().mockResolvedValue(true);
  requireSessionRole.mockReset();
});

describe('workforceScopeAccess — project scope', () => {
  it('reads: any tenant role on a project of the tenant (cached check)', async () => {
    expect(await access(env, caller('viewer'), '42', 'read')).toBe(true);
    expect(projectInTenantCached).toHaveBeenCalledWith(env, db, 7, 42);
    projectInTenantCached.mockResolvedValue(false);
    expect(await access(env, caller('viewer'), '43', 'read')).toBe(false);
    expect(requireSessionRole).not.toHaveBeenCalled();
  });

  it('regression: a project write without the developer role is refused before the project is even looked up', async () => {
    for (const role of ['viewer', 'contributor']) expect(await access(env, caller(role), '42', 'write')).toBe(false);
    expect(projectInTenantCached).not.toHaveBeenCalled();
    for (const role of ['developer', 'manager', 'owner']) expect(await access(env, caller(role), '42', 'write')).toBe(true);
  });
});

describe('workforceScopeAccess — creation session scope', () => {
  it('regression: a viewer (or guest join) reads but cannot write or delete', async () => {
    boardRole('viewer');
    expect(await access(env, caller('viewer'), 'sess-abc', 'read')).toBe(true);
    expect(await access(env, caller('viewer'), 'sess-abc', 'write')).toBe(false);
    expect(requireSessionRole).toHaveBeenLastCalledWith(db, 'sess-abc', 7, 'u-1', 'runner', env);
  });

  it('regression: an editor cannot write either; a runner and an owner can', async () => {
    boardRole('editor');
    expect(await access(env, caller('contributor'), 'sess-abc', 'write')).toBe(false);
    boardRole('runner');
    expect(await access(env, caller('contributor'), 'sess-abc', 'write')).toBe(true);
    boardRole('owner');
    expect(await access(env, caller('contributor'), 'sess-abc', 'write')).toBe(true);
  });

  it('a stranger to the board is refused for both intents', async () => {
    boardRole(null);
    expect(await access(env, caller('viewer'), 'sess-other', 'read')).toBe(false);
    expect(await access(env, caller('viewer'), 'sess-other', 'write')).toBe(false);
  });

  it('an id that merely starts with digits or is zero is not a project', async () => {
    boardRole(null);
    expect(await access(env, caller('owner'), '0', 'read')).toBe(false);
    expect(await access(env, caller('owner'), '12abc', 'read')).toBe(false);
    expect(projectInTenantCached).not.toHaveBeenCalled();
  });
});
