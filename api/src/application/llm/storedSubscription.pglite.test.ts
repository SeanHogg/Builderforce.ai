/** A refresh token is presented once: callers that find the same token expired share one rotation. */
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const box = vi.hoisted(() => ({ db: null as unknown, report: vi.fn(), invalidate: vi.fn(async () => undefined) }));
vi.mock('../../infrastructure/database/connection', async (original) => ({
  ...(await original<typeof import('../../infrastructure/database/connection')>()),
  buildDatabase: () => box.db,
}));
vi.mock('../../infrastructure/auth/MfaService', () => ({
  encryptSecretForStorage: async (plain: string) => `enc:${plain}`,
  decryptSecretFromStorage: async (stored: string) => stored.slice(4),
}));
vi.mock('../observability/caughtErrorReporter', async (original) => ({
  ...(await original<typeof import('../observability/caughtErrorReporter')>()),
  reportCaughtError: box.report,
}));
vi.mock('./providerModelCacheKeys', async (original) => ({
  ...(await original<typeof import('./providerModelCacheKeys')>()),
  invalidateProviderModelCaches: box.invalidate,
}));
vi.setConfig({ hookTimeout: 60_000, testTimeout: 60_000 });

import { __clearL1CacheForTests } from '../../infrastructure/cache/readThroughCache';
import { resolveStoredSubscription, type SubscriptionRules } from './storedSubscription';
import type { KimiOAuthTokens } from './kimiOAuth';

const env = { JWT_SECRET: 's' } as never;
const HOUR = 3_600_000;
let pg: PGlite;

/** The provider: it honours each refresh token once, and answers the next pair. */
let live: string;
const presented: string[] = [];
const rules: SubscriptionRules<KimiOAuthTokens> = {
  usable: (held) => Date.now() < held.expires,
  refresh: async (token) => {
    presented.push(token);
    await new Promise((resolve) => setTimeout(resolve, 20));
    if (token !== live) throw Object.assign(new Error('invalid_grant'), { status: 400 });
    live = `R${presented.length + 1}`;
    return { access: `A${presented.length + 1}`, refresh: live, expires: Date.now() + HOUR };
  },
};
const resolve = (over: Partial<SubscriptionRules<KimiOAuthTokens>> = {}) =>
  resolveStoredSubscription(env, 7, 'kimi', { ...rules, ...over });
const stored = async () => {
  const { rows } = await pg.query<{ key_enc: string; auth_type: string }>('SELECT key_enc, auth_type FROM tenant_llm_provider_keys WHERE tenant_id = 7');
  return rows[0];
};
const store = async (tokens: object, authType = 'oauth') => {
  await pg.query(
    `INSERT INTO tenant_llm_provider_keys (tenant_id, provider, key_enc, auth_type, created_by_user_id) VALUES (7, 'kimi', $1, $2, 'u1')
     ON CONFLICT (tenant_id, provider) DO UPDATE SET key_enc = excluded.key_enc, auth_type = excluded.auth_type`,
    [`enc:${JSON.stringify(tokens)}`, authType],
  );
};

beforeAll(async () => {
  pg = new PGlite();
  await pg.exec(`
    CREATE TABLE tenant_llm_provider_keys (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id integer NOT NULL, provider text NOT NULL, key_enc text,
      auth_type text DEFAULT 'api_key', priority integer, created_by_user_id text,
      created_at timestamp DEFAULT now(), updated_at timestamp DEFAULT now(), UNIQUE (tenant_id, provider)
    );
  `);
  box.db = drizzle(pg);
});
afterAll(async () => { await pg.close(); });
beforeEach(async () => {
  __clearL1CacheForTests();
  presented.length = 0;
  live = 'R1';
  box.report.mockClear();
  box.invalidate.mockReset();
  box.invalidate.mockResolvedValue(undefined);
  await pg.exec('TRUNCATE tenant_llm_provider_keys');
  await store({ access: 'A1', refresh: 'R1', expires: Date.now() - 1 });
});

describe('rotating a stored subscription', () => {
  it('regression: parallel callers present the refresh token once and all get the new token', async () => {
    const results = await Promise.all([resolve(), resolve(), resolve()]);
    expect(presented).toEqual(['R1']);
    expect(results.map((r) => r.tokens?.access)).toEqual(['A2', 'A2', 'A2']);
    expect(JSON.parse((await stored())!.key_enc.slice(4))).toMatchObject({ access: 'A2', refresh: 'R2' });
  });

  it('regression: a holder that fails releases the lock, and the next caller rotates', async () => {
    let failures = 1;
    const refresh: typeof rules.refresh = async (token) => {
      if (failures-- > 0) throw Object.assign(new Error('upstream'), { status: 503 });
      return rules.refresh(token);
    };
    const [first, second] = await Promise.all([resolve({ refresh }), resolve({ refresh })]);
    // The held token is still inside its safety margin, so the failure costs the first caller nothing.
    expect([first.tokens?.access, second.tokens?.access].sort()).toEqual(['A1', 'A2']);
    expect(presented).toEqual(['R1']);
    expect(box.report).toHaveBeenCalledWith(expect.objectContaining({ message: 'upstream' }), expect.objectContaining({ operation: 'rotate' }), expect.anything());
  });

  it('a refused refresh token reads as revoked and leaves the stored credential alone', async () => {
    live = 'elsewhere';
    expect(await resolve()).toEqual({ tokens: null, reason: 'revoked' });
    expect(JSON.parse((await stored())!.key_enc.slice(4))).toMatchObject({ refresh: 'R1' });
  });

  it('regression: a credential replaced by an API key while waiting is neither rotated nor overwritten', async () => {
    let first = true;
    // The replacement lands after this caller read the row and before it takes the lock.
    const usable: typeof rules.usable = (held) => rules.usable(held);
    const db = box.db as { transaction: (work: never) => Promise<unknown> };
    const run = db.transaction.bind(db);
    const spy = vi.spyOn(db, 'transaction').mockImplementation(async (work) => {
      if (first) { first = false; await store({ key: 'k' }, 'api_key'); }
      return run(work);
    });
    expect(await resolve({ usable })).toEqual({ tokens: null });
    spy.mockRestore();
    expect(presented).toEqual([]);
    expect((await stored())!.auth_type).toBe('api_key');
  });

  describe('when the transaction fails after the provider answered', () => {
    /** Run the work, then lose the transaction before it commits; `meanwhile` lands after it. */
    const loseCommit = (meanwhile: () => Promise<unknown> = async () => undefined) => {
      const db = box.db as { transaction: (work: (tx: unknown) => Promise<unknown>) => Promise<unknown> };
      const run = db.transaction.bind(db);
      return vi.spyOn(db, 'transaction').mockImplementationOnce(async (work) => {
        await run(async (tx) => { await work(tx); throw new Error('commit lost'); }).catch(async (error: unknown) => {
          await meanwhile();
          throw error;
        });
      });
    };

    it('regression: the new tokens are saved once and used, and the failure is reported', async () => {
      loseCommit();
      expect((await resolve()).tokens).toMatchObject({ access: 'A2', refresh: 'R2' });
      expect(JSON.parse((await stored())!.key_enc.slice(4))).toMatchObject({ access: 'A2', refresh: 'R2' });
      expect(box.report).toHaveBeenCalledWith(expect.objectContaining({ message: 'commit lost' }), expect.objectContaining({ operation: 'storeRotated' }), expect.anything());
      expect((await resolve()).tokens?.access).toBe('A2');
      expect(presented).toEqual(['R1']);
    });

    it('regression: a credential changed meanwhile is not overwritten', async () => {
      loseCommit(() => store({ access: 'B1', refresh: 'S1', expires: Date.now() + HOUR }));
      expect((await resolve()).tokens?.access).toBe('A2');
      expect(JSON.parse((await stored())!.key_enc.slice(4))).toMatchObject({ access: 'B1', refresh: 'S1' });
    });

    it('a second failed save is reported too, and this caller still gets the token', async () => {
      loseCommit(() => pg.exec('ALTER TABLE tenant_llm_provider_keys RENAME TO away'));
      try {
        expect((await resolve()).tokens?.access).toBe('A2');
      } finally { await pg.exec('ALTER TABLE away RENAME TO tenant_llm_provider_keys'); }
      expect(box.report).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ operation: 'keepIssuedTokens' }), expect.anything());
    });
  });

  it('a cache that cannot be dropped after the rotation is reported and does not lose the new token', async () => {
    box.invalidate.mockRejectedValue(new Error('kv down'));
    expect((await resolve()).tokens?.access).toBe('A2');
    expect(box.report).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ operation: 'invalidateAfterRotation' }), expect.anything());
  });
});
