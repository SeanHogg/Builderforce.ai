/** A person's gateway session: refused once the token, its login or the key behind it was ended. */
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { __clearL1CacheForTests } from '../../infrastructure/cache/readThroughCache';
import { revokeSessionTokens } from '../auth/sessionRevocation';
import { assertLiveSession } from './gatewaySession';
import { revokeTenantApiKey } from './tenantApiKeyLifecycle';

vi.setConfig({ hookTimeout: 60_000, testTimeout: 60_000 });

const env = {} as Env;
const KEY = '00000000-0000-4000-8000-000000000001';
let pg: PGlite;
let db: Db;
let queries = 0;

beforeAll(async () => {
  pg = new PGlite();
  await pg.exec(`
    CREATE TABLE auth_tokens (
      jti text PRIMARY KEY, user_id text, session_id text, tenant_id integer,
      last_seen_at timestamp, revoked_at timestamp, expires_at timestamp DEFAULT now() + interval '1 day'
    );
    CREATE TABLE auth_user_sessions (
      id text PRIMARY KEY, user_id text, is_active boolean DEFAULT true, revoked_at timestamp, last_seen_at timestamp
    );
    CREATE TABLE tenant_api_keys (
      id text PRIMARY KEY, tenant_id integer, key_hash text, created_by_user_id text, client text, admin_issued boolean DEFAULT false,
      allowed_origins jsonb, scopes_json jsonb, default_baseline text, monthly_budget_cents integer, rpm integer,
      expires_at timestamptz, revoked_at timestamp
    );
  `);
  db = drizzle(pg, { logger: { logQuery: () => { queries += 1; } } }) as unknown as Db;
});
afterAll(async () => { await pg.close(); });
beforeEach(async () => {
  __clearL1CacheForTests();
  await pg.exec(`
    TRUNCATE auth_tokens, auth_user_sessions, tenant_api_keys;
    INSERT INTO auth_user_sessions (id, user_id) VALUES ('s1', 'u1');
    INSERT INTO auth_tokens (jti, user_id, session_id) VALUES ('t1', 'u1', 's1'), ('t2', 'u1', NULL);
    INSERT INTO tenant_api_keys (id, tenant_id, key_hash, created_by_user_id) VALUES ('${KEY}', 7, 'hash', 'u1');
  `);
  queries = 0;
});

const check = (session: Partial<Parameters<typeof assertLiveSession>[2]> = {}) => assertLiveSession(env, db, { sub: 'u1', ...session });

describe('assertLiveSession', () => {
  it('accepts a live session and asks the database once per answer, not once per call', async () => {
    await check({ jti: 't1', kid: KEY });
    expect(queries).toBe(2);
    await check({ jti: 't1', kid: KEY });
    expect(queries).toBe(2);
  });

  it('reads nothing for a token with neither a jti nor a key', async () => {
    await check();
    expect(queries).toBe(0);
  });

  it('regression: refuses a token that was revoked, though an earlier call was accepted', async () => {
    await check({ jti: 't1' });
    await revokeSessionTokens(db, env, { userId: 'u1', jti: 't1' });
    await expect(check({ jti: 't1' })).rejects.toMatchObject({ status: 401, code: 'session_revoked' });
  });

  it('regression: refuses a token whose login session was ended', async () => {
    await pg.exec("UPDATE auth_user_sessions SET is_active = false WHERE id = 's1'");
    await expect(check({ jti: 't1' })).rejects.toMatchObject({ status: 401, code: 'session_revoked' });
  });

  it("refuses another person's token id, and one never recorded", async () => {
    await expect(check({ sub: 'u2', jti: 't1' })).rejects.toMatchObject({ status: 401, code: 'session_revoked' });
    await expect(check({ jti: 'unknown' })).rejects.toMatchObject({ status: 401, code: 'session_revoked' });
  });

  it('regression: refuses a session whose key was revoked, though an earlier call was accepted', async () => {
    await check({ jti: 't2', kid: KEY });
    expect(await revokeTenantApiKey(db, { tenantId: 7, keyId: KEY, env })).toBe(true);
    await expect(check({ jti: 't2', kid: KEY })).rejects.toMatchObject({ status: 401, code: 'invalid_api_key' });
  });

  it('refuses a key someone else made, and an unknown one', async () => {
    await pg.exec("UPDATE tenant_api_keys SET created_by_user_id = 'u2'");
    await expect(check({ jti: 't2', kid: KEY })).rejects.toMatchObject({ status: 401, code: 'invalid_api_key' });
    await expect(check({ jti: 't2', kid: 'unknown' })).rejects.toMatchObject({ status: 401, code: 'invalid_api_key' });
  });
});

it('regression: a cached key follows its expiry time', async () => {
  const now = Date.now();
  await pg.query('UPDATE tenant_api_keys SET expires_at = $1', [new Date(now + 15_000).toISOString()]);
  const clock = vi.spyOn(Date, 'now').mockReturnValue(now);
  try {
    await check({ kid: KEY });
    clock.mockReturnValue(now + 15_001);
    await expect(check({ kid: KEY })).rejects.toMatchObject({ status: 401, code: 'invalid_api_key' });
    expect(queries).toBe(1);
  } finally {
    clock.mockRestore();
  }
});
