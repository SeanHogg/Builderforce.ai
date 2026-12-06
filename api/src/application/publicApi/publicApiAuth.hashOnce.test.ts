import { beforeEach, describe, expect, it, vi } from 'vitest';

const hashSecret = vi.fn(async (raw: string) => `hash(${raw})`);
const resolveTenantApiKey = vi.fn();

vi.mock('../../infrastructure/auth/HashService', () => ({ hashSecret: (raw: string) => hashSecret(raw) }));
vi.mock('../../infrastructure/cache/readThroughCache', () => ({
  // Always a miss: run the loader, which is where the second hash used to happen.
  getOrSetCached: async (_env: unknown, _key: string, loader: () => Promise<unknown>) => loader(),
}));
vi.mock('../llm/tenantApiKeyService', () => ({
  originAllowed: () => true,
  resolveTenantApiKey: (...args: unknown[]) => resolveTenantApiKey(...args),
}));

import { requirePublicApiKeyCached } from './publicApiAuth';

beforeEach(() => {
  hashSecret.mockClear();
  resolveTenantApiKey.mockReset();
  resolveTenantApiKey.mockResolvedValue({ keyId: 'k1', tenantId: 7, scopes: [], allowedOrigins: [] });
});

describe('requirePublicApiKeyCached', () => {
  it('regression: hashes the key ONCE per request and hands that hash to the resolver', async () => {
    const auth = await requirePublicApiKeyCached({} as never, {} as never, 'Bearer bfk_secret', null, 'insights:read' as never);

    expect(auth).toMatchObject({ ok: true, keyId: 'k1', tenantId: 7 });
    expect(hashSecret).toHaveBeenCalledTimes(1);
    expect(resolveTenantApiKey).toHaveBeenCalledWith(expect.anything(), 'bfk_secret', 'insights:read', 'hash(bfk_secret)');
  });

  it('rejects a blank bearer without hashing at all', async () => {
    const auth = await requirePublicApiKeyCached({} as never, {} as never, 'Bearer    ', null, 'insights:read' as never);
    expect(auth).toMatchObject({ ok: false, status: 401 });
    expect(hashSecret).not.toHaveBeenCalled();
  });
});
