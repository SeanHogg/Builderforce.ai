import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SQL } from 'drizzle-orm';

// setTenantProviderKey and setTenantProviderOAuth now share one upsert. These pin what each
// writes: the auth type, the encrypted plaintext (the key vs the JSON tokens), the minted
// instance id on conflict, and the cache invalidation.

// buildDatabase() → a fake of `db.insert(t).values(v).onConflictDoUpdate({ target, set })`,
// the same shape tenantProviderKeyService.test.ts fakes.
const upserts: Array<{ values: Record<string, unknown>; target: unknown[]; set: Record<string, unknown> }> = [];
vi.mock('../../infrastructure/database/connection', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../infrastructure/database/connection')>()),
  buildDatabase: () => ({
    insert: () => ({
      values: (values: Record<string, unknown>) => ({
        onConflictDoUpdate: ({ target, set }: { target: unknown[]; set: Record<string, unknown> }) => {
          upserts.push({ values, target, set });
          return Promise.resolve();
        },
      }),
    }),
  }),
}));

const encryptCalls: Array<{ plaintext: string; secret: string; opts: unknown }> = [];
vi.mock('../../infrastructure/auth/MfaService', () => ({
  encryptSecretForStorage: async (plaintext: string, secret: string, opts: unknown) => {
    encryptCalls.push({ plaintext, secret, opts });
    return `enc:${plaintext}`;
  },
  decryptSecretFromStorage: async (s: string) => s,
}));

const modelCacheInvalidations: unknown[][] = [];
const rowInvalidations: unknown[][] = [];
vi.mock('./providerModelCacheKeys', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./providerModelCacheKeys')>()),
  invalidateProviderModelCaches: async (...a: unknown[]) => { modelCacheInvalidations.push(a); },
}));
vi.mock('./tenantProviderRows', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./tenantProviderRows')>()),
  invalidateTenantProviderRows: async (...a: unknown[]) => { rowInvalidations.push(a); },
}));

import { setTenantProviderKey, setTenantProviderOAuth } from './tenantProviderKeyStore';
import type { LlmProvider } from './llmProviderCatalog';
import type { SubscriptionOAuthTokens } from './tenantCredentialTypes';

const env = { NEON_DATABASE_URL: 'x', JWT_SECRET: 'jwt-secret' } as never;
const sqlText = (v: unknown): string =>
  (v as SQL).queryChunks.map((c) => (c as { value?: string[] }).value?.join('') ?? '').join('');

beforeEach(() => {
  upserts.length = 0;
  encryptCalls.length = 0;
  modelCacheInvalidations.length = 0;
  rowInvalidations.length = 0;
});

describe('setTenantProviderKey', () => {
  it('regression: writes authType api_key with the encrypted plaintext key', async () => {
    await setTenantProviderKey(env, 9, 'openai' as LlmProvider, 'sk-live-123', 'user-1');
    expect(encryptCalls).toEqual([{ plaintext: 'sk-live-123', secret: 'jwt-secret', opts: { tenantId: 9 } }]);
    expect(upserts).toHaveLength(1);
    expect(upserts[0]!.values).toEqual({ tenantId: 9, provider: 'openai', keyEnc: 'enc:sk-live-123', authType: 'api_key', createdByUserId: 'user-1' });
    expect(upserts[0]!.target).toHaveLength(2);
    expect(upserts[0]!.set).toMatchObject({ keyEnc: 'enc:sk-live-123', authType: 'api_key' });
  });

  it('regression: the conflict update mints a new instance id and stamps updatedAt', async () => {
    await setTenantProviderKey(env, 9, 'openai' as LlmProvider, 'sk', null);
    const { set, values } = upserts[0]!;
    expect(set.id).toBeInstanceOf(SQL);
    expect(sqlText(set.id)).toBe('gen_random_uuid()');
    expect(sqlText(set.updatedAt)).toBe('NOW()');
    expect(values.createdByUserId).toBeNull();
  });

  it('regression: invalidates the provider model caches and the tenant provider rows', async () => {
    await setTenantProviderKey(env, 9, 'openai' as LlmProvider, 'sk', null);
    expect(modelCacheInvalidations).toEqual([[env, 9, 'openai']]);
    expect(rowInvalidations).toEqual([[env, 9]]);
  });
});

describe('setTenantProviderOAuth', () => {
  const tokens = { access: 'A', refresh: 'R', expires: 123 } as unknown as SubscriptionOAuthTokens;

  it('regression: writes authType oauth with the encrypted JSON tokens', async () => {
    await setTenantProviderOAuth(env, 4, 'anthropic' as LlmProvider, tokens, 'user-2');
    expect(encryptCalls).toEqual([{ plaintext: JSON.stringify(tokens), secret: 'jwt-secret', opts: { tenantId: 4 } }]);
    expect(upserts[0]!.values).toEqual({ tenantId: 4, provider: 'anthropic', keyEnc: `enc:${JSON.stringify(tokens)}`, authType: 'oauth', createdByUserId: 'user-2' });
    expect(upserts[0]!.set).toMatchObject({ keyEnc: `enc:${JSON.stringify(tokens)}`, authType: 'oauth' });
  });

  it('regression: reconnecting mints a new instance id, like the key setter', async () => {
    await setTenantProviderOAuth(env, 4, 'anthropic' as LlmProvider, tokens, null);
    expect(sqlText(upserts[0]!.set.id)).toBe('gen_random_uuid()');
    expect(sqlText(upserts[0]!.set.updatedAt)).toBe('NOW()');
  });

  it('regression: invalidates the provider model caches and the tenant provider rows', async () => {
    await setTenantProviderOAuth(env, 4, 'anthropic' as LlmProvider, tokens, null);
    expect(modelCacheInvalidations).toEqual([[env, 4, 'anthropic']]);
    expect(rowInvalidations).toEqual([[env, 4]]);
  });
});
