import { afterEach, describe, expect, it, vi } from 'vitest';

// ---------------------------------------------------------------------------
// BYO Anthropic resolution — the "should have used my own account" P1 fix.
//
// Verifies (deterministically, no DB/network) that resolveAnthropicResolution:
//   • reports a PRECISE reason when a connected credential can't be used
//     (revoked / expired / undecryptable), so a shared-pool degrade is actionable;
//   • HARDENS against a transient refresh failure — it keeps using a still-valid
//     access token (within its real expiry, margin included) rather than dropping
//     the tenant onto the shared pool on a 5xx/network blip.
// Plus formatByoUnresolvedHeader's `provider:reason` encoding (incl. other-workspace).
// ---------------------------------------------------------------------------

// buildDatabase() → an in-memory fake of the drizzle-orm/neon-http builder chain
// the service uses, returning whatever rows the current test staged:
//   db.select(cols).from(t).where(w)[.limit(n) | .orderBy(...)] -> Promise<rows>
//   db.selectDistinct(cols).from(t).innerJoin(...).where(w)     -> Promise<rows>
//   db.insert(t).values(v).onConflictDoUpdate({target,set})     -> Promise<void>
//   db.update(t).set(s).where(w) / db.delete(t).where(w)        -> Promise<void>
// Rows are staged in DRIZZLE shape (camelCase columns) — the service maps them
// back to the snake_case row shape its internal callers read.
const rowsBox: { current: unknown[] } = { current: [] };
const upserts: Array<{ values: Record<string, unknown>; set: Record<string, unknown> }> = [];

/** A thenable that also answers the terminal builder steps (.limit/.orderBy). */
function rowsResult() {
  return Object.assign(Promise.resolve(rowsBox.current), {
    limit: () => Promise.resolve(rowsBox.current),
    orderBy: () => Promise.resolve(rowsBox.current),
    for: () => Promise.resolve(rowsBox.current),
  });
}

function fakeDb() {
  const reader = () => ({ from: () => ({ where: rowsResult, innerJoin: () => ({ where: rowsResult }) }) });
  return {
    // A rotation runs in one transaction: `tx.execute` sets its limits, `.for('update')` locks the row.
    transaction: (work: (tx: unknown) => Promise<unknown>): Promise<unknown> => work(fakeDb()),
    execute: () => Promise.resolve({ rows: [] }),
    select: reader,
    selectDistinct: reader,
    insert: () => ({
      values: (values: Record<string, unknown>) => ({
        onConflictDoUpdate: ({ set }: { set: Record<string, unknown> }) => {
          upserts.push({ values, set });
          return Promise.resolve();
        },
      }),
    }),
    update: () => ({ set: () => ({ where: () => Promise.resolve() }) }),
    delete: () => ({ where: () => Promise.resolve() }),
  };
}

vi.mock('../../infrastructure/database/connection', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../infrastructure/database/connection')>()),
  buildDatabase: () => fakeDb(),
}));

// Decrypt is swapped per test (valid blob / api key / throws for undecryptable).
const decryptBox: { current: (s: string) => string } = { current: (s) => s };
vi.mock('../../infrastructure/auth/MfaService', () => ({
  encryptSecretForStorage: async (s: string) => `enc:${s}`,
  decryptSecretFromStorage: async (s: string) => decryptBox.current(s),
}));

// Refresh is swapped per test (rotates ok / rejects with a status).
const refreshBox: { current: (t: string) => Promise<unknown> } = {
  current: async () => ({ access: 'A2', refresh: 'R2', expires: Date.now() + 3_600_000 }),
};
vi.mock('./anthropicOAuth', async (orig) => {
  const actual = (await orig()) as Record<string, unknown>;
  return { ...actual, refreshAnthropicToken: (t: string) => refreshBox.current(t) };
});

// Kimi's refresh, counted — the resolver must rotate AHEAD of expiry.
const kimiRefresh = vi.fn(async () => ({ access: 'KIMI-FRESH', refresh: 'KR2', expires: Date.now() + 900_000 }));
vi.mock('./kimiOAuth', async (orig) => ({ ...((await orig()) as Record<string, unknown>), refreshKimiOAuth: () => kimiRefresh() }));

import {
  resolveKimiOAuthResolution,
  resolveAnthropicResolution,
  formatByoUnresolvedHeader,
  PROVIDER_VENDOR_MAP,
  byoVendorPriorityOrder,
  type TenantLlmCredentials,
} from './tenantProviderKeyService';
import { OAUTH_SAFETY_MARGIN_MS } from './anthropicOAuth';

const env = { NEON_DATABASE_URL: 'x', JWT_SECRET: 's' } as never;

describe('BYO provider routing map', () => {
  it('maps Kimi Code, Moonshot, Qwen, and MiniMax to their direct gateway vendors', () => {
    expect(PROVIDER_VENDOR_MAP.kimi).toMatchObject({ vendorId: 'kimi-code', envKey: 'KIMI_CODE_API_KEY' });
    expect(PROVIDER_VENDOR_MAP.moonshot).toMatchObject({ vendorId: 'moonshot', envKey: 'MOONSHOT_API_KEY' });
    expect(PROVIDER_VENDOR_MAP.qwen).toMatchObject({ vendorId: 'qwen', envKey: 'QWEN_API_KEY' });
    expect(PROVIDER_VENDOR_MAP.minimax).toMatchObject({ vendorId: 'minimax', envKey: 'MINIMAX_API_KEY' });
    expect(PROVIDER_VENDOR_MAP.xai).toMatchObject({ vendorId: 'xai', envKey: 'XAI_API_KEY' });
  });

  it('maps OpenAI OAuth priority to the Codex subscription vendor', () => {
    expect(byoVendorPriorityOrder([{ provider: 'openai', authType: 'oauth', priority: 0 }])).toEqual(['openai-codex']);
    expect(byoVendorPriorityOrder([{ provider: 'openai', authType: 'api_key', priority: 0 }])).toEqual(['openai']);
  });

  it('maps xAI OAuth priority to the SuperGrok Responses vendor', () => {
    expect(byoVendorPriorityOrder([{ provider: 'xai', authType: 'oauth', priority: 0 }])).toEqual(['xai-oauth']);
    expect(byoVendorPriorityOrder([{ provider: 'xai', authType: 'api_key', priority: 0 }])).toEqual(['xai']);
  });

  it('keeps default-priority (unranked) providers AFTER the ranked ones', () => {
    // The tenant ranked their Grok #1 and left Kimi at the default. The order is
    // "Grok, then Kimi" — both stay IN the precedence; dropping the unranked Kimi
    // would make the seed fall back to catalog TIER, where Kimi's ULTRA flagship
    // outranks Grok's and leads auto-select (the "always Kimi" bug).
    expect(
      byoVendorPriorityOrder([
        { provider: 'xai', authType: 'api_key', priority: 0 },
        { provider: 'kimi', authType: 'api_key', priority: null },
      ]),
    ).toEqual(['xai', 'kimi-code']);
  });
});

/** Stage an oauth row whose decrypted token blob has the given absolute `expires`. */
function stageOAuth(expires: number, access = 'A1') {
  rowsBox.current = [{ id: 'k1', provider: 'anthropic', keyEnc: 'enc', authType: 'oauth' }];
  decryptBox.current = () => JSON.stringify({ access, refresh: 'R1', expires });
}

afterEach(() => {
  rowsBox.current = [];
  upserts.length = 0;
  decryptBox.current = (s) => s;
  refreshBox.current = async () => ({ access: 'A2', refresh: 'R2', expires: Date.now() + 3_600_000 });
});

describe('resolveAnthropicResolution — reason reporting', () => {
  it('nothing connected → null, no reason (not a failure)', async () => {
    rowsBox.current = [];
    expect(await resolveAnthropicResolution(env, 1)).toEqual({ auth: null });
  });

  it('a valid subscription token resolves with no reason', async () => {
    stageOAuth(Date.now() + 10 * 60_000, 'GOOD');
    const r = await resolveAnthropicResolution(env, 1);
    expect(r.reason).toBeUndefined();
    expect(r.auth).toEqual({ mode: 'oauth', accessToken: 'GOOD' });
  });

  it('an api key resolves with no reason', async () => {
    rowsBox.current = [{ id: 'k1', provider: 'anthropic', keyEnc: 'enc', authType: 'api_key' }];
    decryptBox.current = () => 'sk-ant-123';
    const r = await resolveAnthropicResolution(env, 1);
    expect(r.reason).toBeUndefined();
    expect(r.auth).toEqual({ mode: 'api_key', key: 'sk-ant-123' });
  });

  it('an undecryptable blob → reason "undecryptable"', async () => {
    rowsBox.current = [{ id: 'k1', provider: 'anthropic', keyEnc: 'enc', authType: 'oauth' }];
    decryptBox.current = () => { throw new Error('bad key'); };
    expect(await resolveAnthropicResolution(env, 1)).toEqual({ auth: null, reason: 'undecryptable' });
  });

  it('expired token + successful refresh → new token, no reason', async () => {
    stageOAuth(Date.now() - 10 * 60_000); // past real expiry
    refreshBox.current = async () => ({ access: 'FRESH', refresh: 'R2', expires: Date.now() + 3_600_000 });
    const r = await resolveAnthropicResolution(env, 1);
    expect(r.reason).toBeUndefined();
    expect(r.auth).toEqual({ mode: 'oauth', accessToken: 'FRESH' });
  });

  it('persists the rotated tokens as an oauth upsert (auth_type discriminator preserved)', async () => {
    stageOAuth(Date.now() - 10 * 60_000);
    refreshBox.current = async () => ({ access: 'FRESH', refresh: 'R2', expires: Date.now() + 3_600_000 });
    await resolveAnthropicResolution(env, 1);
    expect(upserts).toHaveLength(1);
    expect(upserts[0]!.values).toMatchObject({ tenantId: 1, provider: 'anthropic', authType: 'oauth' });
    expect(upserts[0]!.set).toMatchObject({ authType: 'oauth' });
    // The stored blob goes through encryptSecretForStorage (`enc:` prefix in this
    // fake) — the plaintext token JSON is never written straight to the column.
    const keyEnc = upserts[0]!.values.keyEnc as string;
    expect(keyEnc.startsWith('enc:')).toBe(true);
    expect(JSON.parse(keyEnc.slice(4))).toMatchObject({ access: 'FRESH', refresh: 'R2' });
  });

  it('expired token + refresh 401 → reason "revoked" (reconnect required)', async () => {
    stageOAuth(Date.now() - 10 * 60_000);
    refreshBox.current = async () => { throw Object.assign(new Error('nope'), { status: 401 }); };
    expect(await resolveAnthropicResolution(env, 1)).toEqual({ auth: null, reason: 'revoked' });
  });

  it('HARDENING: just-expired + transient refresh 500, still within real validity → reuse existing token', async () => {
    // Expired by the safety margin only (real expiry = expires + margin is still ahead),
    // so a transient refresh failure must NOT drop the tenant onto the shared pool.
    stageOAuth(Date.now() - OAUTH_SAFETY_MARGIN_MS / 2, 'STILL_GOOD');
    refreshBox.current = async () => { throw Object.assign(new Error('boom'), { status: 500 }); };
    const r = await resolveAnthropicResolution(env, 1);
    expect(r.reason).toBeUndefined();
    expect(r.auth).toEqual({ mode: 'oauth', accessToken: 'STILL_GOOD' });
  });

  it('past real expiry + transient refresh 500 → reason "expired" (retryable)', async () => {
    stageOAuth(Date.now() - 2 * OAUTH_SAFETY_MARGIN_MS); // real expiry also passed
    refreshBox.current = async () => { throw Object.assign(new Error('boom'), { status: 503 }); };
    expect(await resolveAnthropicResolution(env, 1)).toEqual({ auth: null, reason: 'expired' });
  });
});

describe('formatByoUnresolvedHeader — provider:reason encoding', () => {
  const base: TenantLlmCredentials = {
    anthropicOAuthToken: null,
    vendorKeys: {},
    configuredProviders: ['anthropic'],
    unresolvedReasons: { anthropic: 'revoked' },
    vendorPriority: [],
  };

  it('encodes a same-tenant unresolved provider with its reason', () => {
    expect(formatByoUnresolvedHeader(base)).toBe('anthropic:revoked');
  });

  it('appends a cross-workspace provider as other-workspace', () => {
    expect(formatByoUnresolvedHeader(base, ['openai'])).toBe('anthropic:revoked,openai:other-workspace');
  });

  it('is empty when everything resolved and nothing is connected elsewhere', () => {
    const ok: TenantLlmCredentials = { anthropicOAuthToken: 'tok', vendorKeys: {}, configuredProviders: ['anthropic'], unresolvedReasons: {}, vendorPriority: [] };
    expect(formatByoUnresolvedHeader(ok)).toBe('');
  });
});

// The Kimi access token is handed to a client's machine, which runs a whole turn on it: one
// handed out with seconds left died mid-turn ("The API Key appears to be invalid or may have
// expired"). The resolver rotates inside the safety margin instead.
describe('resolveKimiOAuthResolution — refresh ahead of expiry', () => {
  const stageKimi = (expires: number) => {
    rowsBox.current = [{ id: 'k1', provider: 'kimi', keyEnc: 'enc', authType: 'oauth' }];
    decryptBox.current = () => JSON.stringify({ access: 'KIMI-OLD', refresh: 'KR1', expires });
  };
  afterEach(() => kimiRefresh.mockClear());

  it('hands out the held token while it has more than the margin left', async () => {
    stageKimi(Date.now() + OAUTH_SAFETY_MARGIN_MS + 60_000);
    expect((await resolveKimiOAuthResolution(env, 1)).token).toBe('KIMI-OLD');
    expect(kimiRefresh).not.toHaveBeenCalled();
  });

  // A second sign-in on the same account revokes a token early; the client reports it.
  it('rotates a live token the client reports refused, and only that token', async () => {
    stageKimi(Date.now() + OAUTH_SAFETY_MARGIN_MS + 60_000);
    expect((await resolveKimiOAuthResolution(env, 1, false, 'SOMETHING-ELSE')).token).toBe('KIMI-OLD');
    expect(kimiRefresh).not.toHaveBeenCalled();
    expect((await resolveKimiOAuthResolution(env, 1, false, 'KIMI-OLD')).token).toBe('KIMI-FRESH');
    expect(kimiRefresh).toHaveBeenCalledTimes(1);
  });

  it('rotates a token that expires inside the margin, before it reaches a client', async () => {
    stageKimi(Date.now() + 60_000);
    expect((await resolveKimiOAuthResolution(env, 1)).token).toBe('KIMI-FRESH');
    expect(kimiRefresh).toHaveBeenCalledTimes(1);
  });
});
