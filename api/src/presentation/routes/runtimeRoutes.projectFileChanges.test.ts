import { beforeEach, describe, expect, it, vi } from 'vitest';

const CALLER_TENANT = 5;

vi.mock('../middleware/authMiddleware', () => ({
  authMiddleware: async (c: any, next: any) => {
    c.set('userId', 'user-abc');
    c.set('tenantId', CALLER_TENANT);
    c.set('role', 'developer');
    await next();
  },
  requireRole: () => async (_c: any, next: any) => next(),
}));

const projectInTenantCached = vi.fn();
vi.mock('../../application/project/projectOwnership', () => ({
  projectInTenant: async () => true,
  projectInTenantCached: (...args: unknown[]) => projectInTenantCached(...args),
}));

const readProjectFileChanges = vi.fn();
vi.mock('../../application/task/projectFileChangeFeed', () => ({
  PROJECT_FILE_CHANGES_TTL_MS: 10_000,
  readProjectFileChanges: (...args: unknown[]) => readProjectFileChanges(...args),
}));

// Pass-through cache: the loader runs, and the key is recorded.
const cacheKeys: string[] = [];
vi.mock('../../infrastructure/cache/readThroughCache', () => ({
  getOrSetCached: async (_env: unknown, key: string, loader: () => Promise<unknown>) => { cacheKeys.push(key); return loader(); },
  invalidateCached: async () => undefined,
  peekCached: async () => null,
  setCached: async () => undefined,
}));

import { createRuntimeRoutes } from './runtimeRoutes';

const FEED = { changes: [{ taskId: 4, path: 'src/a.ts', change: 'modified', agent: 'coder', createdAt: '2026-01-01T00:00:00.000Z' }], running: true };

function app() {
  return createRuntimeRoutes({} as any, {} as any);
}

describe('GET /projects/:projectId/file-changes', () => {
  beforeEach(() => {
    projectInTenantCached.mockReset();
    readProjectFileChanges.mockReset();
    cacheKeys.length = 0;
  });

  it('returns the feed for a project in the caller\'s tenant, scoped by tenant in the cache key', async () => {
    projectInTenantCached.mockResolvedValue(true);
    readProjectFileChanges.mockResolvedValue(FEED);
    const res = await app().request('/projects/9/file-changes');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(FEED);
    expect(readProjectFileChanges).toHaveBeenCalledWith(expect.anything(), CALLER_TENANT, 9);
    expect(projectInTenantCached.mock.calls[0]?.slice(2)).toEqual([CALLER_TENANT, 9]);
    expect(cacheKeys[0]).toContain(`project-file-changes:${CALLER_TENANT}:9:`);
  });

  it('404s for another tenant\'s project without reading anything', async () => {
    projectInTenantCached.mockResolvedValue(false);
    const res = await app().request('/projects/9/file-changes');
    expect(res.status).toBe(404);
    expect(readProjectFileChanges).not.toHaveBeenCalled();
  });

  it('404s for a non-numeric project id', async () => {
    const res = await app().request('/projects/abc/file-changes');
    expect(res.status).toBe(404);
    expect(readProjectFileChanges).not.toHaveBeenCalled();
  });
});
