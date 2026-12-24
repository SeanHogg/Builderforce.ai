/**
 * The workforce resolve cache is keyed by the tenant's tenant-model and artifact version tokens
 * (L5): re-pointing a tenant model bumps its token, so the next resolve reads the new model at
 * once instead of serving the cached one for the TTL.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const cache = vi.hoisted(() => ({
  versions: new Map<string, string>(),
  getOrSetCached: vi.fn(async (_env: unknown, _key: string, load: () => Promise<unknown>) => load()),
}));
vi.mock('../../infrastructure/cache/readThroughCache', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../infrastructure/cache/readThroughCache')>()),
  getCacheVersion: vi.fn(async (_env: unknown, key: string) => cache.versions.get(key) ?? 'v0'),
  getOrSetCached: cache.getOrSetCached,
}));
const chain = { select: () => chain, from: () => chain, leftJoin: () => chain, where: () => chain, limit: async () => [] };
vi.mock('../../infrastructure/database/connection', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../infrastructure/database/connection')>()),
  buildDatabase: () => chain,
}));

const { loadWorkforceAgentBase, workforceResolveCacheKey } = await import('./agentPrompt');
const { tenantModelsVersionKey } = await import('../llm/tenantModelService');
const { artifactsVersionKey } = await import('../modelArtifacts/artifactReads');

const TENANT = 7;
const keyUsed = () => cache.getOrSetCached.mock.calls.at(-1)?.[1];

beforeEach(() => {
  cache.versions.clear();
  cache.getOrSetCached.mockClear();
});

describe('workforceResolveCacheKey', () => {
  it('carries both version tokens', () => {
    expect(workforceResolveCacheKey(TENANT, 'A1', 'm1', 'a1')).toBe('workforce_model:resolve:v2:7:A1:mm1:aa1');
    expect(workforceResolveCacheKey(TENANT, 'A1', 'm2', 'a1')).not.toBe(workforceResolveCacheKey(TENANT, 'A1', 'm1', 'a1'));
    expect(workforceResolveCacheKey(TENANT, 'A1', 'm1', 'a2')).not.toBe(workforceResolveCacheKey(TENANT, 'A1', 'm1', 'a1'));
  });
});

describe('loadWorkforceAgentBase', () => {
  it('regression: a tenant-model re-point (its version bumped) resolves under a new key at once', async () => {
    await loadWorkforceAgentBase({} as never, TENANT, 'A1');
    const before = keyUsed();
    cache.versions.set(tenantModelsVersionKey(TENANT), 'bumped');
    await loadWorkforceAgentBase({} as never, TENANT, 'A1');
    expect(keyUsed()).not.toBe(before);
    expect(keyUsed()).toContain(':mbumped:');
  });

  it('regression: a newly stored artifact (its version bumped) resolves under a new key at once', async () => {
    await loadWorkforceAgentBase({} as never, TENANT, 'A1');
    const before = keyUsed();
    cache.versions.set(artifactsVersionKey(TENANT), 'bumped');
    await loadWorkforceAgentBase({} as never, TENANT, 'A1');
    expect(keyUsed()).not.toBe(before);
    expect(keyUsed()).toContain(':abumped');
  });
});
