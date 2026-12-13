import { beforeEach, describe, expect, it, vi } from 'vitest';

const projectInTenantCached = vi.fn();
const resolveSessionAccess = vi.fn();
vi.mock('../project/projectOwnership', () => ({ projectInTenantCached: (...a: unknown[]) => projectInTenantCached(...a) }));
vi.mock('../creation/sessionAccess', () => ({ resolveSessionAccess: (...a: unknown[]) => resolveSessionAccess(...a) }));

import { workforceScopeAccess } from './workforceScopeAccess';

const db = {} as never;
const env = {} as never;
const access = workforceScopeAccess(db);

beforeEach(() => {
  projectInTenantCached.mockReset().mockResolvedValue(true);
  resolveSessionAccess.mockReset().mockResolvedValue({ role: 'editor' });
});

describe('workforceScopeAccess', () => {
  it('a numeric scope is a project that must belong to the caller\'s tenant (cached check)', async () => {
    expect(await access(env, 7, 'u-1', '42')).toBe(true);
    expect(projectInTenantCached).toHaveBeenCalledWith(env, db, 7, 42);
    projectInTenantCached.mockResolvedValue(false);
    expect(await access(env, 7, 'u-1', '43')).toBe(false);
    expect(resolveSessionAccess).not.toHaveBeenCalled();
  });

  it('any other scope is a creation session the caller holds a role on', async () => {
    expect(await access(env, 7, 'u-1', 'sess-abc')).toBe(true);
    expect(resolveSessionAccess).toHaveBeenCalledWith(db, 'sess-abc', 7, 'u-1', env);
    resolveSessionAccess.mockResolvedValue(null);
    expect(await access(env, 7, 'u-1', 'sess-other')).toBe(false);
  });

  it('regression: an id that merely starts with digits or is zero is not a project', async () => {
    resolveSessionAccess.mockResolvedValue(null);
    expect(await access(env, 7, 'u-1', '0')).toBe(false);
    expect(await access(env, 7, 'u-1', '12abc')).toBe(false);
    expect(projectInTenantCached).not.toHaveBeenCalled();
  });
});
