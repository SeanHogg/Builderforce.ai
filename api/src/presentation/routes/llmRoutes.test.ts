import { describe, expect, it, vi, beforeEach } from 'vitest';
import { createCacheIdempotencyStore } from '../../application/shared/idempotentReplay';
import type { Context } from 'hono';
import type { HonoEnv } from '../../env';
import type { LlmProvider, TenantLlmCredentials } from '../../application/llm/tenantProviderKeyService';
import { vendorFlagship } from '../../application/llm/vendors';
/** The CURRENT Anthropic flagships, read from the catalog — never a version literal, so a
 *  model release is a catalog edit and these tests follow it. */
const SONNET_FLAGSHIP = vendorFlagship('anthropic', false)!;

// Hoisted mocks — vi.mock must declare the spies via vi.hoisted so the
// factory closures see them.
const mocks = vi.hoisted(() => ({
  hashSecret: vi.fn(),
  verifyJwt:  vi.fn(),
  signJwt:    vi.fn(),
  buildDatabase: vi.fn(),
  llmProxyForPlan: vi.fn(),
  /** Tenant ids the membership resolver was asked about, in call order. */
  membershipTenants: [] as number[],
  resolveTenantLlmCredentials: vi.fn<() => Promise<TenantLlmCredentials>>(async () => ({
    anthropicOAuthToken: null,
    openaiCodexAuth: null,
    xaiOAuthToken: null,
    vendorKeys: {},
    configuredProviders: [],
    unresolvedReasons: {},
    vendorPriority: [],
  })),
  // GAP-B2/B4: the /v1/messages BYO gate reads the full resolution (auth + WHY it
  // was unusable), so the fail-closed tests drive it directly.
  resolveAnthropicResolution: vi.fn(async () => ({ auth: null }) as { auth: unknown; reason?: string }),
}));

vi.mock('../../infrastructure/auth/HashService', () => ({
  hashSecret: mocks.hashSecret,
  generateApiKey: vi.fn(() => 'bfk_test'),
}));
vi.mock('../../infrastructure/auth/JwtService', () => ({
  verifyJwt: mocks.verifyJwt,
  signJwt: mocks.signJwt,
}));
vi.mock('../../infrastructure/database/connection', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../infrastructure/database/connection')>()),
  buildDatabase: mocks.buildDatabase,
  buildTransactionalDatabase: (...args: unknown[]) => mocks.buildDatabase(...args),
}));
// Partial mock — keep every real LlmProxyService export (ChatCompletionRequest,
// reorderPoolByShape, modelPoolForPlan, …) and override only the network call.
vi.mock('../../application/llm/LlmProxyService', async (orig) => ({
  ...(await orig<typeof import('../../application/llm/LlmProxyService')>()),
  llmProxyForPlan: mocks.llmProxyForPlan,
}));
// Partial mock — keep the real provider-key exports and only stub the OAuth
// resolver (its Drizzle read isn't covered by the db mock) so the completion
// path reaches proxyForCompletion.
vi.mock('../../application/llm/tenantProviderKeyService', async (orig) => ({
  ...(await orig<typeof import('../../application/llm/tenantProviderKeyService')>()),
  resolveAnthropicOAuthToken: async () => null,
  resolveTenantLlmCredentials: mocks.resolveTenantLlmCredentials,
  resolveAnthropicResolution: mocks.resolveAnthropicResolution,
}));

// Spy on the membership resolver (delegating to the real one) so a test can prove WHICH
// tenant the gateway looked the key's creator up in.
vi.mock('../../application/auth/tenantMembership', async (orig) => {
  const real = await orig<typeof import('../../application/auth/tenantMembership')>();
  return {
    ...real,
    resolveTenantMembership: ((...args: Parameters<typeof real.resolveTenantMembership>) => {
      mocks.membershipTenants.push(args[2]);
      return real.resolveTenantMembership(...args);
    }) as typeof real.resolveTenantMembership,
  };
});

// The credit gate's wallet / Auto-window / price-book reads are injected (see
// `creditGate.test.ts` for the rules themselves): these route tests fund every tenant,
// so a paid plan keeps its paid routes and Free is still Auto-only by policy.
vi.mock('./llm/creditGate', async (orig) => ({
  ...(await orig<typeof import('./llm/creditGate')>()),
  creditGateDeps: () => ({
    balance: async () => 1_000_000,
    admitAuto: async () => ({ allowed: true, used: 0, limit: 1_000 }),
    pricing: async () => undefined,
    placeHold: async () => ({ ok: true as const, holdId: 'hold-test', held: 1 }),
    releaseHold: async () => true,
  }),
}));

// The settled bfk_ answer prices its x-builderforce-* headers from the OpenRouter catalog
// (apiAnswerHeaders -> pricingOfCall -> loadPriceBook -> getCatalogCached). Unmocked, that is a
// live network fetch, which made the trace-id test time out in CI. An empty catalog is the
// documented "catalog unreachable" answer (the call is simply unpriced). Route tests stay hermetic.
vi.mock('../../application/llm/modelCatalog', async (orig) => ({
  ...(await orig<typeof import('../../application/llm/modelCatalog')>()),
  getCatalogCached: async () => [],
}));

// Imports must follow the vi.mock calls above so the mocks are in place.
const { requireTenantAccess, resolveBearerTenantId } = await import('./llmRoutes');
// `byoModelsFor` lives in the application layer (byoModelRouting) so the model picker,
// the credential probe and the daily sweep share ONE projection — an application-layer
// probe importing it from a route module would have been a layering inversion.
const { byoModelsFor } = await import('../../application/llm/byoModelRouting');
const { vendorForModel } = await import('../../application/llm/vendors');
const { sanitizeToolName, restoreToolName, sanitizeToolCallId, sanitizeRequestToolCalls, restoreResponseToolNames, StreamingToolNameRestorer } =
  await import('../../application/llm/toolNameSanitizer');

beforeEach(() => {
  mocks.resolveTenantLlmCredentials.mockResolvedValue({
    anthropicOAuthToken: null,
    openaiCodexAuth: null,
    xaiOAuthToken: null,
    vendorKeys: {},
    configuredProviders: [],
    unresolvedReasons: {},
    vendorPriority: [],
  });
});

/** A connected-provider row as `listTenantProviderKeys` returns it. */
const connected = (provider: LlmProvider, authType: 'api_key' | 'oauth' = 'api_key') =>
  ({ provider, authType, priority: null });

describe('byoModelsFor', () => {
  it('uses the bare direct-Anthropic ids, not the OpenRouter anthropic namespace', () => {
    const models = byoModelsFor([connected('anthropic')]);
    expect(models.map((m) => m.id)).toContain('claude-sonnet-5');
    expect(models.some((m) => m.id.startsWith('anthropic/'))).toBe(false);
    expect(models.every((m) => vendorForModel(m.id) === 'anthropic')).toBe(true);
  });

  it('projects bespoke and OpenAI-compatible providers onto tenant-keyed routes', () => {
    const cases = [
      { provider: 'google' as const, vendor: 'googleai', prefix: 'googleai/' },
      { provider: 'openai' as const, vendor: 'openai', prefix: 'direct/openai/' },
      { provider: 'meta' as const, vendor: 'meta', prefix: 'direct/meta/' },
      { provider: 'kimi' as const, vendor: 'kimi-code', prefix: 'direct/kimi-code/' },
      { provider: 'moonshot' as const, vendor: 'moonshot', prefix: 'direct/moonshot/' },
      { provider: 'xai' as const, vendor: 'xai', prefix: 'direct/xai/' },
    ];
    for (const { provider, vendor, prefix } of cases) {
      const models = byoModelsFor([connected(provider)]);
      expect(models.length).toBeGreaterThan(0);
      expect(models.every((m) => m.id.startsWith(prefix))).toBe(true);
      expect(models.every((m) => vendorForModel(m.id) === vendor)).toBe(true);
    }
  });

  it('a SUBSCRIPTION-connected provider lists its OAuth route, not the api-key one', () => {
    // The tenant has no OpenAI/xAI api key — offering `direct/openai/…` would hand the
    // picker (and the strict-pin gate) models their credential cannot dispatch.
    const codex = byoModelsFor([connected('openai', 'oauth')]);
    expect(codex.length).toBeGreaterThan(0);
    expect(codex.every((m) => m.id.startsWith('openai-codex/'))).toBe(true);

    const grok = byoModelsFor([connected('xai', 'oauth')]);
    expect(grok.length).toBeGreaterThan(0);
    expect(grok.every((m) => m.id.startsWith('xai-oauth/'))).toBe(true);
  });

  it('groups models in tenant provider-priority order', () => {
    const models = byoModelsFor([
      { ...connected('meta'), priority: 0 },
      { ...connected('anthropic'), priority: 1 },
    ]);
    const firstAnthropic = models.findIndex((model) => model.vendor === 'anthropic');
    const lastMeta = models.map((model) => model.vendor).lastIndexOf('meta');
    expect(lastMeta).toBeGreaterThanOrEqual(0);
    expect(firstAnthropic).toBeGreaterThan(lastMeta);
  });

  // A connected Kimi key has to be SELECTABLE, not merely dispatchable. Both pickers —
  // the web ModelSelect and the VSIX gateway — render `byo.models` from this one
  // projection, so a Kimi id missing here is a Kimi that cannot be chosen on either
  // surface no matter how well the vendor routes.
  it('offers a connected Kimi Code subscription as pinnable models', () => {
    const models = byoModelsFor([connected('kimi')]);
    expect(models.map((m) => m.id)).toContain('direct/kimi-code/kimi-for-coding');
    // The probe leads with the all-members model, and the picker shows the same set.
    expect(models[0]!.id).toBe('direct/kimi-code/kimi-for-coding');
    expect(models.every((m) => m.vendor === 'kimi-code')).toBe(true);
  });

  it('keeps Kimi Code and Moonshot as separate selectable sets', () => {
    // Non-interchangeable keys and different hosts. A tenant who connected only one
    // must never be offered the other's models — pinning one would dispatch on a
    // credential they do not have.
    const kimiOnly = byoModelsFor([connected('kimi')]).map((m) => m.id);
    const moonshotOnly = byoModelsFor([connected('moonshot')]).map((m) => m.id);
    expect(kimiOnly.some((id) => id.startsWith('direct/moonshot/'))).toBe(false);
    expect(moonshotOnly.some((id) => id.startsWith('direct/kimi-code/'))).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Tool-call sanitizer — one gateway-side pass that makes tool NAMES (reversible
// dot escape, restored on the response path) and tool-call IDs (deterministic
// rewrite, never restored) safe for vendors that reject dots / non-`[A-Za-z0-9_-]`
// ids (Anthropic).
// ---------------------------------------------------------------------------

describe('toolCallSanitizer', () => {
  it('escapes dots and restores them losslessly', () => {
    const cases = ['governance.snapshot', 'agile.kanban.list', 'no_dots', 'a.b.c.d'];
    for (const original of cases) {
      const sanitized = sanitizeToolName(original);
      expect(sanitized).not.toMatch(/\./);
      expect(restoreToolName(sanitized)).toBe(original);
    }
  });

  it('round-trips a name that already contains the sentinel', () => {
    const original = 'foo__DOT__bar.baz';
    expect(restoreToolName(sanitizeToolName(original))).toBe(original);
  });

  it('walks tools, tool_choice, message tool_calls, and tool messages on request', () => {
    const body = {
      tools: [{ type: 'function', function: { name: 'governance.snapshot' } }],
      tool_choice: { type: 'function', function: { name: 'agile.kanban.list' } },
      messages: [
        { role: 'user', content: 'hi' },
        {
          role: 'assistant',
          content: null,
          tool_calls: [{ id: 'c1', type: 'function', function: { name: 'governance.snapshot', arguments: '{}' } }],
        },
        { role: 'tool', name: 'governance.snapshot', tool_call_id: 'c1', content: '{}' },
      ],
    };
    const out = sanitizeRequestToolCalls(body) as typeof body;
    expect(out.tools[0]!.function.name).not.toMatch(/\./);
    expect((out.tool_choice.function as { name: string }).name).not.toMatch(/\./);
    expect((out.messages[1]!.tool_calls as Array<{ function: { name: string } }>)[0]!.function.name).not.toMatch(/\./);
    expect((out.messages[2] as { name: string }).name).not.toMatch(/\./);
  });

  it('rewrites foreign tool-call ids to Anthropic\'s charset, keeping use↔result paired', () => {
    // A non-Anthropic provider minted an id with ':' and '/'. When the cascade
    // later fails over into Anthropic, the id must already match ^[a-zA-Z0-9_-]+$
    // AND the assistant tool_call id must still equal the tool result's tool_call_id.
    const foreignId = 'call_abc:123/xyz';
    const body = {
      messages: [
        {
          role: 'assistant',
          content: null,
          tool_calls: [{ id: foreignId, type: 'function', function: { name: 'search', arguments: '{}' } }],
        },
        { role: 'tool', tool_call_id: foreignId, content: '{}' },
      ],
    };
    const out = sanitizeRequestToolCalls(body) as typeof body;
    const useId = (out.messages[0]!.tool_calls as Array<{ id: string }>)[0]!.id;
    const resultId = (out.messages[1] as { tool_call_id: string }).tool_call_id;
    expect(useId).toMatch(/^[a-zA-Z0-9_-]+$/);
    expect(resultId).toMatch(/^[a-zA-Z0-9_-]+$/);
    expect(useId).toBe(resultId); // deterministic → still paired
  });

  it('leaves already-valid tool-call ids untouched (idempotent across failover turns)', () => {
    for (const id of ['c1', 'toolu_01ABC', 'call-9_x']) {
      expect(sanitizeToolCallId(id)).toBe(id);
    }
    // Distinct foreign ids that collapse to the same characters do not collide.
    expect(sanitizeToolCallId('a:b')).not.toBe(sanitizeToolCallId('a/b'));
    // Deterministic: same input → same output (pairing guarantee).
    expect(sanitizeToolCallId('x.y:z')).toBe(sanitizeToolCallId('x.y:z'));
  });

  it('restores tool_calls names in the response', () => {
    const raw = {
      choices: [{
        message: {
          role: 'assistant',
          tool_calls: [{ id: 'c1', type: 'function', function: { name: 'governance__DOT__snapshot', arguments: '{}' } }],
        },
      }],
    };
    const restored = restoreResponseToolNames(raw) as typeof raw;
    expect(restored.choices[0]!.message.tool_calls[0]!.function.name).toBe('governance.snapshot');
  });

  describe('StreamingToolNameRestorer', () => {
    type Delta = {
      choices: Array<{
        index?: number;
        delta: { tool_calls?: Array<{ index: number; function?: { name?: string; arguments?: string } }> };
      }>;
    };
    // Feed the restorer a sequence of name fragments and reassemble the emitted tail.
    const drive = (fragments: string[]): string => {
      const r = new StreamingToolNameRestorer();
      let out = '';
      for (const frag of fragments) {
        const chunk: Delta = {
          choices: [{ index: 0, delta: { tool_calls: [{ index: 0, function: { name: frag } }] } }],
        };
        r.restoreChunk(chunk as unknown as Record<string, unknown>);
        out += chunk.choices[0]!.delta.tool_calls![0]!.function!.name ?? '';
      }
      return out;
    };

    it('restores a name delivered in a single delta', () => {
      expect(drive([sanitizeToolName('governance.snapshot')])).toBe('governance.snapshot');
    });

    it('restores a name fragmented across multiple deltas', () => {
      // 'agile.kanban.list' → 'agile__DOT__kanban__DOT__list', split mid-token.
      const sanitized = sanitizeToolName('agile.kanban.list');
      const fragments = [
        sanitized.slice(0, 4),
        sanitized.slice(4, 9),
        sanitized.slice(9, 18),
        sanitized.slice(18),
      ];
      expect(drive(fragments)).toBe('agile.kanban.list');
    });

    it('restores when a sentinel is split across the fragment boundary', () => {
      const sanitized = sanitizeToolName('a.b'); // a__DOT__b
      const cut = sanitized.indexOf('__DOT__') + 3; // split inside the sentinel
      expect(drive([sanitized.slice(0, cut), sanitized.slice(cut)])).toBe('a.b');
    });

    it('tracks two concurrent tool calls by index independently', () => {
      const r = new StreamingToolNameRestorer();
      const chunk = {
        choices: [{
          index: 0,
          delta: {
            tool_calls: [
              { index: 0, function: { name: sanitizeToolName('governance.snapshot') } },
              { index: 1, function: { name: sanitizeToolName('agile.kanban.list') } },
            ],
          },
        }],
      };
      r.restoreChunk(chunk as unknown as Record<string, unknown>);
      const tcs = chunk.choices[0]!.delta.tool_calls!;
      expect(tcs[0]!.function.name).toBe('governance.snapshot');
      expect(tcs[1]!.function.name).toBe('agile.kanban.list');
    });

    it('leaves argument-only deltas (no name) untouched', () => {
      const r = new StreamingToolNameRestorer();
      const chunk = {
        choices: [{ index: 0, delta: { tool_calls: [{ index: 0, function: { arguments: '{"x":1}' } }] } }],
      };
      r.restoreChunk(chunk as unknown as Record<string, unknown>);
      expect(chunk.choices[0]!.delta.tool_calls![0]!.function).toEqual({ arguments: '{"x":1}' });
    });
  });
});

// ---------------------------------------------------------------------------
// requireTenantAccess — bfk_* tenant API key path
// ---------------------------------------------------------------------------

type TenantApiKeyRow = {
  id: string;
  tenantId: number;
  revokedAt: Date | null;
  allowedOrigins?: string | null;
  /** The member who minted the key; their role is read by the membership resolver. */
  createdByUserId?: string | null;
  /** The key creator's superadmin flag as cached with the key (can be stale). */
  creatorIsSuperadmin?: boolean;
  /** The `scopes_json` scope list; absent = unrestricted. */
  scopesJson?: string[] | null;
  /** The device-flow app the key was issued to. */
  client?: string | null;
};
type TenantRow = {
  id: number;
  plan: 'free' | 'pro' | 'teams';
  billingStatus: string;
  tenantUsageOverride?: number | null;
  premiumOverride?: boolean;
};

function mockDb(opts: {
  keyRow?:    TenantApiKeyRow;
  /** The key creator's `tenant_members` row (the membership resolver's query), queued
   *  between the key row and the tenant row — the order the bfk_* path reads them in. */
  membershipRow?: { userId: string; role: string; isSuperadmin: boolean } | null;
  tenantRow?: TenantRow;
  /** Reply for the token-sum query (awaited directly on `.where()`). `used` feeds
   *  the single-window sum (sumTenantTextTokens); `day`/`month` feed the combined
   *  day+month scan (sumTenantTextTokensDayAndMonth) used when a monthly cap is
   *  active. */
  usageRow?:  { used?: bigint | number | null; day?: number; month?: number };
  /** Rows for the local-egress host lookup (a `selectDistinctOn`): each registrant's newest host.
   *  Default `[]` — no runtime connected, so vendors call out directly. */
  agentHostRows?: Array<{ id: number; connectedAt: Date; registeredBy: string; trusted: boolean }>;
}) {
  // Drizzle-style chainable selects: each terminal `.limit(1)` resolves
  // with `[row]`. Two distinct lookups happen in the bfk_* path: the key
  // row, then the tenant row. We hand back an iterator of canned results.
  const queue: unknown[][] = [];
  // A device-flow client key (`client` set) is an editor credential billed to the in-app credits
  // wallet; a hand-made key (no client) is an API key on the API wallet (apiKeyPolicyOf). These
  // route tests exercise the credit path, so a key row defaults to a device-flow client.
  if (opts.keyRow !== undefined) queue.push([{ client: 'vscode', ...opts.keyRow }]);
  // A key WITH a creator triggers the membership query; `null` = no active membership.
  if (opts.membershipRow !== undefined) queue.push(opts.membershipRow ? [opts.membershipRow] : []);
  if (opts.tenantRow !== undefined) queue.push([opts.tenantRow]);

  const usageRow = opts.usageRow;

  const select = vi.fn(() => ({
    from: () => {
      // `.where()` is awaited directly for the daily-token sum (no `.limit()`),
      // so it must be both thenable AND have a `.limit()` for key/tenant lookups
      // that chain `.limit(1)`. The bfk_* key lookup also `.leftJoin(users)`s to
      // carry the creator's superadmin flag, so the chain must support leftJoin.
      const where = () => ({
        limit: () => Promise.resolve(queue.shift() ?? []),
        orderBy: () => ({ limit: () => Promise.resolve([]) }),
        then:  (resolve: (v: unknown) => unknown) =>
          resolve(usageRow !== undefined ? [usageRow] : []),
      });
      // The membership resolver `.innerJoin(users)`s before its `.where()`.
      const chain = { leftJoin: () => chain, innerJoin: () => chain, where };
      return chain;
    },
  }));
  // The online-agent-host lookup (local egress) reads its own canned rows, not the key/tenant queue.
  const hostChain = { from: () => hostChain, where: () => hostChain, orderBy: () => Promise.resolve(opts.agentHostRows ?? []) };
  const selectDistinctOn = vi.fn(() => hostChain);
  const update = vi.fn(() => ({
    set:   () => ({
      where: () => ({
        catch: (_h: unknown) => Promise.resolve(),
        then:  (r: (v: unknown) => unknown) => Promise.resolve(r(undefined)),
      }),
    }),
  }));
  // Usage/trace writes (logUsage/logTrace) run inside ctx.waitUntil but their
  // promise argument is built eagerly, so `.insert(...).values(...)` must exist.
  const insert = vi.fn(() => ({
    values: () => ({
      catch:     (_h: unknown) => Promise.resolve(),
      then:      (r: (v: unknown) => unknown) => Promise.resolve(r(undefined)),
      returning: () => Promise.resolve([]),
    }),
  }));

  return { select, selectDistinctOn, update, insert } as unknown;
}

/** Minimal in-memory KVNamespace for the idempotency-replay cache [1232]. */
function makeKvMock() {
  const store = new Map<string, string>();
  return {
    store,
    get: async (k: string, fmt?: string) => {
      const v = store.get(k);
      if (v == null) return null;
      return fmt === 'json' ? JSON.parse(v) : v;
    },
    put: async (k: string, v: string) => { store.set(k, v); },
  };
}

function mockContext(token: string, db: unknown, extraHeaders: Record<string, string> = {}): Context<HonoEnv> {
  return {
    req: { header: (n: string) => (n === 'Authorization' ? `Bearer ${token}` : extraHeaders[n]) },
    env: { JWT_SECRET: 'test', NEON_DATABASE_URL: 'x' },
    executionCtx: { waitUntil: (_p: Promise<unknown>) => undefined },
    // resolveTenantPlan calls buildDatabase a second time; same mock works.
    get: () => undefined,
    set: () => undefined,
  } as unknown as Context<HonoEnv>;
}

describe('requireTenantAccess (bfk_* path)', () => {
  beforeEach(() => {
    mocks.hashSecret.mockReset();
    mocks.verifyJwt.mockReset();
    mocks.buildDatabase.mockReset();
  });

  it('regression: resolves a valid bfk_* key to the tenant + effective plan, as a read-only viewer when it has no creator', async () => {
    mocks.hashSecret.mockResolvedValue('hash_of_bfk_test');
    const db = mockDb({
      keyRow:    { id: 'kid', tenantId: 42, revokedAt: null },
      tenantRow: { id: 42, plan: 'pro', billingStatus: 'active' },
    });
    mocks.buildDatabase.mockReturnValue(db);

    const access = await requireTenantAccess(mockContext('bfk_abc123', db));

    expect(access.tenantId).toBe(42);
    expect(access.agentHostId).toBeNull();
    expect(access.agentHostTokenDailyLimit).toBeNull();
    expect(access.userId).toBeNull();
    expect(access.role).toBe('viewer');
    expect(access.isSuperadmin).toBe(false);
    expect(access.effectivePlan).toBe('pro');
  });

  // The key is the member's editor credential (device sign-in mints it for the
  // signed-in member), so the gateway acts AS that member — their id and their role.
  // Before this a workspace owner directing the agent from VS Code was answered
  // `403 manager role required` by a route the chat replayed on their behalf.
  it('acts as the key\'s creator: their user id and their membership role', async () => {
    mocks.hashSecret.mockResolvedValue('hash_of_bfk_test');
    const db = mockDb({
      keyRow:        { id: 'kid', tenantId: 42, revokedAt: null, createdByUserId: 'user-owner' },
      membershipRow: { userId: 'user-owner', role: 'owner', isSuperadmin: false },
      tenantRow:     { id: 42, plan: 'pro', billingStatus: 'active' },
    });
    mocks.buildDatabase.mockReturnValue(db);

    const access = await requireTenantAccess(mockContext('bfk_abc123', db));

    expect(access.userId).toBe('user-owner');
    expect(access.role).toBe('owner');
  });

  it('regression: an active creator with an unparseable role runs as viewer, never developer', async () => {
    mocks.hashSecret.mockResolvedValue('hash_of_bfk_badrole');
    const db = mockDb({
      keyRow:        { id: 'kid-badrole', tenantId: 42, revokedAt: null, createdByUserId: 'user-badrole' },
      membershipRow: { userId: 'user-badrole', role: 'not-a-role', isSuperadmin: false },
      tenantRow:     { id: 42, plan: 'pro', billingStatus: 'active' },
    });
    mocks.buildDatabase.mockReturnValue(db);

    const access = await requireTenantAccess(mockContext('bfk_badrole', db));

    expect(access.userId).toBe('user-badrole');
    expect(access.role).toBe('viewer');
  });

  it('regression: refuses a key whose creator is no longer an active member (no membership row), instead of the developer floor', async () => {
    mocks.hashSecret.mockResolvedValue('hash_of_bfk_test');
    const db = mockDb({
      keyRow:        { id: 'kid', tenantId: 42, revokedAt: null, createdByUserId: 'user-gone' },
      membershipRow: null,
      tenantRow:     { id: 42, plan: 'pro', billingStatus: 'active' },
    });
    mocks.buildDatabase.mockReturnValue(db);

    await expect(requireTenantAccess(mockContext('bfk_abc123', db))).rejects.toThrow(/no longer an active member/);
  });

  describe('x-builderforce-workspace header', () => {
    const WS = 'x-builderforce-workspace';
    // An unrestricted, server-only, device-flow (editor) key — the only kind that may re-scope.
    const keyRow: TenantApiKeyRow = { id: 'kid', tenantId: 42, revokedAt: null, createdByUserId: 'user-owner', client: 'vscode' };

    beforeEach(() => { mocks.membershipTenants.length = 0; });

    it('header equal to the key tenant keeps the key tenant', async () => {
      mocks.hashSecret.mockResolvedValue('hash_ws_same');
      const db = mockDb({
        keyRow,
        membershipRow: { userId: 'user-owner', role: 'owner', isSuperadmin: false },
        tenantRow:     { id: 42, plan: 'pro', billingStatus: 'active' },
      });
      mocks.buildDatabase.mockReturnValue(db);

      const access = await requireTenantAccess(mockContext('bfk_ws_same', db, { [WS]: '42' }));

      expect(access.tenantId).toBe(42);
      expect(access.role).toBe('owner');
    });

    it('acts in another workspace where the creator is a member, under their role there', async () => {
      mocks.hashSecret.mockResolvedValue('hash_ws_other');
      const db = mockDb({
        keyRow,
        membershipRow: { userId: 'user-owner', role: 'manager', isSuperadmin: false },
        tenantRow:     { id: 77, plan: 'teams', billingStatus: 'active' },
      });
      mocks.buildDatabase.mockReturnValue(db);

      const access = await requireTenantAccess(mockContext('bfk_ws_other', db, { [WS]: '77' }));

      expect(access.tenantId).toBe(77);
      expect(access.userId).toBe('user-owner');
      expect(access.role).toBe('manager');
      expect(access.tenantApiKeyId).toBe('kid');
      // The membership was read for the TARGET tenant (never the key's), and the plan
      // comes from the target's tenant row.
      expect(mocks.membershipTenants).toEqual([77]);
      expect(access.effectivePlan).toBe('teams');
    });

    it('isSuperadmin is the creator\'s LIVE flag, whatever the cached key flag says', async () => {
      const cases: Array<[boolean, boolean]> = [[true, false], [false, true]]; // [cached, live]
      for (const [cached, live] of cases) {
        mocks.hashSecret.mockResolvedValue(`hash_ws_sa_${cached}`);
        const db = mockDb({
          // A distinct user per case: the membership resolver caches (tenant, user) in-isolate.
          keyRow:        { ...keyRow, createdByUserId: `user-sa-${cached}`, creatorIsSuperadmin: cached },
          membershipRow: { userId: `user-sa-${cached}`, role: 'owner', isSuperadmin: live },
          tenantRow:     { id: 77, plan: 'pro', billingStatus: 'active' },
        });
        mocks.buildDatabase.mockReturnValue(db);

        const access = await requireTenantAccess(mockContext(`bfk_ws_sa_${cached}`, db, { [WS]: '77' }));

        expect(access.isSuperadmin).toBe(live);
      }
    });

    it('refuses a scoped key, an origin-allowlisted key and a non-device key', async () => {
      const refused: Array<[string, TenantApiKeyRow]> = [
        ['scoped', { ...keyRow, scopesJson: ['recordings:write'] }],
        ['origin-allowlisted', { ...keyRow, allowedOrigins: JSON.stringify(['https://app.example.com']) }],
        ['non-device', { ...keyRow, client: null }],
      ];
      for (const [name, row] of refused) {
        mocks.hashSecret.mockResolvedValue(`hash_ws_refused_${name}`);
        const db = mockDb({ keyRow: row, membershipRow: { userId: 'user-owner', role: 'owner', isSuperadmin: false } });
        mocks.buildDatabase.mockReturnValue(db);

        await expect(requireTenantAccess(mockContext(`bfk_ws_refused_${name}`, db, { [WS]: '77' })))
          .rejects.toMatchObject({ status: 403, code: 'editor_key_required' });
      }
    });

    it('resolveBearerTenantId honours a verified header and falls back to the key tenant on rejection', async () => {
      mocks.hashSecret.mockResolvedValue('hash_ws_bearer_ok');
      let db = mockDb({ keyRow, membershipRow: { userId: 'user-owner', role: 'owner', isSuperadmin: false } });
      mocks.buildDatabase.mockReturnValue(db);
      expect(await resolveBearerTenantId(mockContext('bfk_ws_bearer_ok', db, { [WS]: '77' }))).toBe(77);

      mocks.hashSecret.mockResolvedValue('hash_ws_bearer_no');
      db = mockDb({ keyRow, membershipRow: null });
      mocks.buildDatabase.mockReturnValue(db);
      expect(await resolveBearerTenantId(mockContext('bfk_ws_bearer_no', db, { [WS]: '99' }))).toBe(42);
    });

    it('resolveBearerTenantId makes no membership read without a workspace override', async () => {
      mocks.hashSecret.mockResolvedValue('hash_ws_bearer_plain');
      const db = mockDb({ keyRow });
      mocks.buildDatabase.mockReturnValue(db);
      expect(await resolveBearerTenantId(mockContext('bfk_ws_bearer_plain', db))).toBe(42);
      // A header naming the key's OWN tenant is no override either: still no membership read.
      expect(await resolveBearerTenantId(mockContext('bfk_ws_bearer_plain', db, { [WS]: '42' }))).toBe(42);
      expect(mocks.membershipTenants).toEqual([]);
    });

    it('rejects a workspace the creator is not a member of with 403 workspace_not_member', async () => {
      mocks.hashSecret.mockResolvedValue('hash_ws_nonmember');
      const db = mockDb({ keyRow, membershipRow: null });
      mocks.buildDatabase.mockReturnValue(db);

      await expect(requireTenantAccess(mockContext('bfk_ws_nonmember', db, { [WS]: '99' })))
        .rejects.toMatchObject({ status: 403, code: 'workspace_not_member' });
    });

    it('rejects a malformed header with 400 rather than falling back to the key tenant', async () => {
      mocks.hashSecret.mockResolvedValue('hash_ws_bad');
      const db = mockDb({ keyRow });
      mocks.buildDatabase.mockReturnValue(db);

      await expect(requireTenantAccess(mockContext('bfk_ws_bad', db, { [WS]: 'abc' })))
        .rejects.toMatchObject({ status: 400, code: 'workspace_invalid' });
    });

    it('rejects a key with no creator that names another workspace', async () => {
      mocks.hashSecret.mockResolvedValue('hash_ws_nocreator');
      const db = mockDb({ keyRow: { id: 'kid', tenantId: 42, revokedAt: null } });
      mocks.buildDatabase.mockReturnValue(db);

      await expect(requireTenantAccess(mockContext('bfk_ws_nocreator', db, { [WS]: '77' })))
        .rejects.toMatchObject({ status: 403, code: 'editor_key_required' });
    });
  });

  it('rejects a revoked bfk_* key with 401-shaped error', async () => {
    mocks.hashSecret.mockResolvedValue('hash_of_bfk_test');
    const db = mockDb({
      keyRow: { id: 'kid', tenantId: 42, revokedAt: new Date('2026-01-01') },
    });
    mocks.buildDatabase.mockReturnValue(db);

    await expect(requireTenantAccess(mockContext('bfk_revoked', db)))
      .rejects.toThrow(/Invalid or revoked tenant API key/);
  });

  it('rejects an unknown bfk_* key', async () => {
    mocks.hashSecret.mockResolvedValue('hash_of_bfk_test');
    const db = mockDb({});
    mocks.buildDatabase.mockReturnValue(db);

    await expect(requireTenantAccess(mockContext('bfk_unknown', db)))
      .rejects.toThrow(/Invalid or revoked tenant API key/);
  });
});

// ---------------------------------------------------------------------------
// POST /v1/chat/completions — modelStrict entitlement gate
// ---------------------------------------------------------------------------

const { createLlmRoutes } = await import('./llmRoutes');

function buildApp() {
  // The route module exports a Hono router factory; mount it on a parent app
  // so we can invoke via app.request(...) the same way prod does.
  const router = createLlmRoutes();
  return router;
}

function strictPinRequest(token = 'bfk_strict') {
  return new Request('http://test.local/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type':  'application/json',
    },
    body: JSON.stringify({
      model:       'cerebras/llama-3.3-70b',
      modelStrict: true,
      messages:    [{ role: 'user', content: 'hi' }],
    }),
  });
}

const baseEnv = {
  JWT_SECRET:       'test',
  NEON_DATABASE_URL: 'x',
  // Intentionally NO OPENROUTER_API_KEY — paid-plan acceptance tests stop at
  // the vendor-key check (503), proving the strict-pin gate didn't fire.
} as unknown;

// Hono's `app.request(input, init, env, executionCtx)` takes a 4th-arg
// ExecutionContext. The bfk_* auth path calls `c.executionCtx.waitUntil(...)`
// to bookkeep `lastUsedAt`; without this, the route throws and returns 401.
const fakeExecutionCtx = {
  waitUntil: (_p: Promise<unknown>) => undefined,
  passThroughOnException: () => undefined,
} as unknown as ExecutionContext;

describe('POST /provider-keys/:provider/test', () => {
  beforeEach(() => {
    mocks.hashSecret.mockResolvedValue('hash_of_bfk_test');
    mocks.buildDatabase.mockReturnValue(mockDb({
      // Testing a connection requires the Developer role, so the key belongs to a developer.
      keyRow: { id: 'kid', tenantId: 1, revokedAt: null, allowedOrigins: null, createdByUserId: 'user-dev' },
      membershipRow: { userId: 'user-dev', role: 'developer', isSuperadmin: false },
      tenantRow: { id: 1, plan: 'pro', billingStatus: 'active', tenantUsageOverride: null },
    }));
    mocks.resolveTenantLlmCredentials.mockResolvedValue({
      anthropicOAuthToken: null,
      openaiCodexAuth: null,
      xaiOAuthToken: null,
      vendorKeys: { anthropic: 'sk-ant-test' },
      configuredProviders: ['anthropic'],
      unresolvedReasons: {},
      vendorPriority: ['anthropic'],
    });
  });

  it('returns a handled 200 result when the upstream credential test fails', async () => {
    mocks.llmProxyForPlan.mockReturnValue({
      complete: vi.fn(async () => ({
        response: new Response(JSON.stringify({ error: { message: 'invalid x-api-key' } }), { status: 401 }),
        resolvedVendor: 'anthropic',
      })),
    });
    const req = new Request('http://test.local/provider-keys/anthropic/test', {
      method: 'POST',
      headers: { Authorization: 'Bearer bfk_test' },
    });

    const res = await buildApp().request(req, {}, baseEnv as Record<string, unknown>, fakeExecutionCtx);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      ok: false,
      status: 'needs_attention',
      code: 'provider_test_failed',
      error: 'anthropic connection test failed: invalid x-api-key',
      details: { provider: 'anthropic', model: SONNET_FLAGSHIP, upstreamStatus: 401 },
    });
  });

  it('returns a handled 200 result when the configured credential is unusable', async () => {
    mocks.resolveTenantLlmCredentials.mockResolvedValue({
      anthropicOAuthToken: null,
      openaiCodexAuth: null,
      xaiOAuthToken: null,
      vendorKeys: {},
      configuredProviders: ['anthropic'],
      unresolvedReasons: { anthropic: 'revoked' },
      vendorPriority: ['anthropic'],
    });
    const req = new Request('http://test.local/provider-keys/anthropic/test', {
      method: 'POST',
      headers: { Authorization: 'Bearer bfk_test' },
    });

    const res = await buildApp().request(req, {}, baseEnv as Record<string, unknown>, fakeExecutionCtx);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: false, status: 'revoked' });
  });

  // Kimi's hosted 403 is an EDGE rejection: the CDN refuses the Cloudflare Workers egress
  // before the API validates the key. Telling the operator to replace a working key is the
  // wrong instruction, so the copy branches on the transport's structured `edgeBlocked`
  // verdict — not on an HTML tag surviving into a truncated 240-char detail string.
  //
  // With no runtime connected the gateway no longer MAKES that doomed call: the candidate
  // is skipped and the strict pin answers `local_egress_required`. Nothing was sent, so
  // the verdict must say so — and must not raise an alert against a key never presented.
  it('answers a Kimi test with the connect-a-runtime remedy when nothing is online, without alerting the key', async () => {
    mocks.resolveTenantLlmCredentials.mockResolvedValue({
      anthropicOAuthToken: null,
      openaiCodexAuth: null,
      xaiOAuthToken: null,
      vendorKeys: { kimi: 'sk-kimi-code' },
      configuredProviders: ['kimi'],
      unresolvedReasons: {},
      vendorPriority: ['kimi'],
    });
    mocks.llmProxyForPlan.mockReturnValue({
      complete: vi.fn(async () => ({
        response: new Response(JSON.stringify({
          error: "Strict-pin: model 'direct/kimi-code/kimi-for-coding' is unavailable (local_egress_required).",
          code: 'model_unavailable',
          vendor: 'kimi-code',
          model: 'direct/kimi-code/kimi-for-coding',
          details: { requestedModel: 'direct/kimi-code/kimi-for-coding', reason: 'local_egress_required' },
        }), { status: 503, headers: { 'content-type': 'application/json' } }),
        resolvedModel: 'direct/kimi-code/kimi-for-coding',
        resolvedVendor: 'kimi-code',
        failovers: [],
      })),
    });

    const req = new Request('http://test.local/provider-keys/kimi/test', {
      method: 'POST',
      headers: { Authorization: 'Bearer bfk_test' },
    });
    const res = await buildApp().request(req, {}, baseEnv as Record<string, unknown>, fakeExecutionCtx);

    expect(res.status).toBe(200);
    const body = await res.json() as { ok: boolean; status: string; error: string; authAlert?: unknown };
    expect(body.ok).toBe(false);
    expect(body.status).toBe('local_egress_required');
    // The remedy that actually works, and an explicit acquittal of the credential.
    expect(body.error).toContain('Connect a Builderforce runtime');
    expect(body.error).toContain('says nothing about your key');
    // Nothing reached Kimi, so nothing may paint the card red: the route echoes the alert
    // the probe persisted, and there must be none to echo.
    expect(body.authAlert).toBeUndefined();
  });

  it('names the EDGE as the blocker on a Kimi hosted 403, and returns the redacted trace', async () => {
    mocks.resolveTenantLlmCredentials.mockResolvedValue({
      anthropicOAuthToken: null,
      openaiCodexAuth: null,
      xaiOAuthToken: null,
      vendorKeys: { kimi: 'sk-kimi-code' },
      configuredProviders: ['kimi'],
      unresolvedReasons: {},
      vendorPriority: ['kimi'],
    });
    const diagnostic = {
      endpoint: 'https://api.kimi.com/coding/v1/chat/completions',
      status: 403,
      headers: { 'cf-ray': 'ray-1', server: 'cloudflare' },
      edgeBlocked: true,
      observedAt: '2026-08-02T10:00:00.000Z',
    };
    mocks.llmProxyForPlan.mockReturnValue({
      complete: vi.fn(async () => ({
        response: new Response('<!doctype html><html>Forbidden</html>', { status: 403 }),
        resolvedModel: 'direct/kimi-code/kimi-for-coding',
        resolvedVendor: 'kimi-code',
        failovers: [{
          model: 'direct/kimi-code/kimi-for-coding',
          vendor: 'kimi-code',
          code: 403,
          // Deliberately WITHOUT an html tag: the old regex read this string, so a passing
          // assertion here proves the copy now rides the structured flag instead.
          detail: 'auth 403: Forbidden',
          diagnostic,
        }],
      })),
    });

    const req = new Request('http://test.local/provider-keys/kimi/test', {
      method: 'POST',
      headers: { Authorization: 'Bearer bfk_test' },
    });
    const res = await buildApp().request(req, {}, baseEnv as Record<string, unknown>, fakeExecutionCtx);

    expect(res.status).toBe(200);
    const body = await res.json() as { ok: boolean; error: string; diagnostic?: typeof diagnostic & { traceId: string } };
    expect(body.ok).toBe(false);
    expect(body.error).toContain("Kimi's edge refused this request");
    // The evidence an operator attaches to the partnership submission.
    expect(body.diagnostic).toMatchObject({ ...diagnostic, model: 'direct/kimi-code/kimi-for-coding' });
    expect(body.diagnostic?.traceId).toMatch(/^llm-/);
    // A 403 can now only come from a call that WAS made — i.e. from the tenant's runtime,
    // since the Worker never dispatches this vendor without one. So the remedy points at
    // that machine's network, and must never send them to connect a runtime they run.
    expect(body.error).toContain('your connected Builderforce runtime');
    expect(body.error).not.toContain('Connect a Builderforce runtime');
  });

  it('does NOT tell a tenant who already runs a runtime to connect one', async () => {
    // Same edge 403, opposite remedy: the call was already made from their machine, so
    // the problem is that machine's network — not a missing runtime and not the key.
    mocks.resolveTenantLlmCredentials.mockResolvedValue({
      anthropicOAuthToken: null, openaiCodexAuth: null, xaiOAuthToken: null,
      vendorKeys: { kimi: 'sk-kimi-code' }, configuredProviders: ['kimi'],
      unresolvedReasons: {}, vendorPriority: ['kimi'],
    });
    mocks.buildDatabase.mockReturnValue(mockDb({
      keyRow: { id: 'kid', tenantId: 1, revokedAt: null, allowedOrigins: null, createdByUserId: 'user-dev' },
      membershipRow: { userId: 'user-dev', role: 'developer', isSuperadmin: false },
      tenantRow: { id: 1, plan: 'pro', billingStatus: 'active', tenantUsageOverride: null },
      agentHostRows: [{ id: 7, connectedAt: new Date(), registeredBy: 'user-mgr', trusted: true }],
    }));
    mocks.llmProxyForPlan.mockReturnValue({
      complete: vi.fn(async () => ({
        response: new Response('<html>Forbidden</html>', { status: 403 }),
        resolvedModel: 'direct/kimi-code/kimi-for-coding',
        resolvedVendor: 'kimi-code',
        failovers: [{
          model: 'direct/kimi-code/kimi-for-coding', vendor: 'kimi-code', code: 403,
          detail: 'auth 403: Forbidden',
          diagnostic: {
            endpoint: 'https://api.kimi.com/coding/v1/chat/completions', status: 403,
            headers: {}, edgeBlocked: true, observedAt: '2026-08-02T10:00:00.000Z',
          },
        }],
      })),
    });

    const req = new Request('http://test.local/provider-keys/kimi/test', {
      method: 'POST', headers: { Authorization: 'Bearer bfk_test' },
    });
    const res = await buildApp().request(req, {}, baseEnv as Record<string, unknown>, fakeExecutionCtx);
    const body = await res.json() as { error: string };

    expect(body.error).toContain('your connected Builderforce runtime');
    expect(body.error).not.toContain('Connect a Builderforce runtime');
  });
});

describe('PUT /provider-keys/<local runtime>', () => {
  beforeEach(() => {
    mocks.hashSecret.mockResolvedValue('hash_of_bfk_test');
    mocks.buildDatabase.mockReturnValue(mockDb({
      // Storing a connection requires the Manager role, so the key belongs to a manager.
      keyRow: { id: 'kid', tenantId: 1, revokedAt: null, allowedOrigins: null, createdByUserId: 'user-mgr' },
      membershipRow: { userId: 'user-mgr', role: 'manager', isSuperadmin: false },
      tenantRow: { id: 1, plan: 'pro', billingStatus: 'active', tenantUsageOverride: null },
    }));
  });

  const put = (body: unknown, provider = 'ollama-local') => buildApp().request(
    new Request(`http://test.local/provider-keys/${provider}`, {
      method: 'PUT',
      headers: { Authorization: 'Bearer bfk_test', 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
    {}, baseEnv as Record<string, unknown>, fakeExecutionCtx,
  );

  it('rejects a missing baseUrl', async () => {
    const res = await put({ model: 'llama3.1:8b' });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: 'baseUrl is required' });
  });

  it('rejects a missing model', async () => {
    const res = await put({ baseUrl: 'http://127.0.0.1:11434' });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: 'model is required' });
  });

  it('rejects a malformed baseUrl', async () => {
    const res = await put({ baseUrl: 'not-a-url', model: 'llama3.1:8b' });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: 'baseUrl must be a valid URL' });
  });

  it('rejects a non-http(s) baseUrl scheme', async () => {
    const res = await put({ baseUrl: 'ftp://127.0.0.1:11434', model: 'llama3.1:8b' });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: 'baseUrl must be http or https' });
  });

  it('rejects a field containing the "::" sentinel separator', async () => {
    const res = await put({ baseUrl: 'http://127.0.0.1:11434', model: 'weird::model' });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: 'baseUrl, model, and apiKey may not contain "::"' });
  });

  it('composes the <apiKey>::<baseUrl>::<model> sentinel and stores it, with apiKey empty when omitted', async () => {
    const realModule = await import('../../application/llm/tenantProviderKeyService');
    const spy = vi.spyOn(realModule, 'setTenantProviderKey').mockResolvedValue(undefined);
    const clearSpy = vi.spyOn(
      await import('../../application/llm/providerAuthAlerts'),
      'clearProviderAuthAlert',
    ).mockResolvedValue(undefined);

    const res = await put({ baseUrl: 'http://127.0.0.1:11434/v1', model: 'llama3.1:8b' });

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, provider: 'ollama-local' });
    expect(spy).toHaveBeenCalledWith(
      expect.anything(), 1, 'ollama-local', '::http://127.0.0.1:11434/v1::llama3.1:8b', 'user-mgr',
    );
    expect(clearSpy).toHaveBeenCalledWith(expect.anything(), 1, 'ollama-local');

    spy.mockRestore();
    clearSpy.mockRestore();
  });

  it('includes a non-empty apiKey in the composed sentinel', async () => {
    const realModule = await import('../../application/llm/tenantProviderKeyService');
    const spy = vi.spyOn(realModule, 'setTenantProviderKey').mockResolvedValue(undefined);
    vi.spyOn(await import('../../application/llm/providerAuthAlerts'), 'clearProviderAuthAlert')
      .mockResolvedValue(undefined);

    const res = await put({ baseUrl: 'http://127.0.0.1:11434', model: 'llama3.1:8b', apiKey: 'proxy-token' });

    expect(res.status).toBe(200);
    expect(spy).toHaveBeenCalledWith(
      expect.anything(), 1, 'ollama-local', 'proxy-token::http://127.0.0.1:11434::llama3.1:8b', 'user-mgr',
    );
    spy.mockRestore();
  });

  // FreeToken used to fall through to the bare-key branch and store a value its vendor
  // could not split — every `local_runtime` provider takes the same composed shape.
  it('composes the same sentinel for FreeToken', async () => {
    const realModule = await import('../../application/llm/tenantProviderKeyService');
    const spy = vi.spyOn(realModule, 'setTenantProviderKey').mockResolvedValue(undefined);
    vi.spyOn(await import('../../application/llm/providerAuthAlerts'), 'clearProviderAuthAlert')
      .mockResolvedValue(undefined);

    const res = await put({ baseUrl: 'http://127.0.0.1:1919', model: 'qwen3:8b' }, 'freetoken');

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, provider: 'freetoken' });
    expect(spy).toHaveBeenCalledWith(
      expect.anything(), 1, 'freetoken', '::http://127.0.0.1:1919::qwen3:8b', 'user-mgr',
    );
    spy.mockRestore();
  });

  it('refuses FreeToken without a baseUrl rather than storing a bare key', async () => {
    const res = await put({ apiKey: 'sk-anything' }, 'freetoken');
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: 'baseUrl is required' });
  });
});

describe('POST /v1/chat/completions strict-pin gate', () => {
  beforeEach(() => {
    mocks.hashSecret.mockReset();
    mocks.verifyJwt.mockReset();
    mocks.signJwt.mockReset();
    mocks.buildDatabase.mockReset();
  });

  it('rejects free tenant without override with 402 plan_feature_unavailable (the strict pin needs a paid plan)', async () => {
    mocks.hashSecret.mockResolvedValue('hash_of_bfk_test');
    const db = mockDb({
      keyRow:    { id: 'kid', tenantId: 1, revokedAt: null, allowedOrigins: null },
      tenantRow: { id: 1, plan: 'free', billingStatus: 'none', tenantUsageOverride: null },
    });
    mocks.buildDatabase.mockReturnValue(db);

    const app = buildApp();
    const res = await app.request(strictPinRequest(), {}, baseEnv as Record<string, unknown>, fakeExecutionCtx);

    expect(res.status).toBe(402);
    const body = await res.json() as { code?: string };
    expect(body.code).toBe('plan_feature_unavailable');
  });

  it('allows free tenant WITH override past the strict gate', async () => {
    mocks.hashSecret.mockResolvedValue('hash_of_bfk_test');
    const db = mockDb({
      keyRow:    { id: 'kid', tenantId: 1, revokedAt: null, allowedOrigins: null },
      // tenantUsageOverride === -1 (unlimited via superadmin) → strict allowed
      tenantRow: { id: 1, plan: 'free', billingStatus: 'none', tenantUsageOverride: -1 },
      usageRow:  { used: 0 },
    });
    mocks.buildDatabase.mockReturnValue(db);

    const app = buildApp();
    const res = await app.request(strictPinRequest(), {}, baseEnv as Record<string, unknown>, fakeExecutionCtx);

    // We don't reach 402 strict_pin_not_allowed; the request progresses past
    // the gate to the vendor-key check, which returns 503 (no OPENROUTER_API_KEY
    // in baseEnv). Proves the gate did not fire.
    expect(res.status).not.toBe(402);
    expect(res.status).toBe(503);
  });

  // Selecting Kimi in the VSIX or Cloud Chat sends a strict pin on `direct/kimi-code/…`.
  // A Kimi Code subscription is billed by Kimi, not by us, so the "one bad model drains
  // the free budget" reasoning behind the paid-plan gate does not apply — and if this
  // 402'd, a FREE tenant could see Kimi in the picker and be refused on send, which is
  // the worst of both worlds.
  it('lets a FREE tenant pin their connected Kimi Code account', async () => {
    mocks.hashSecret.mockResolvedValue('hash_of_bfk_test');
    mocks.buildDatabase.mockReturnValue(mockDb({
      keyRow:    { id: 'kid', tenantId: 1, revokedAt: null, allowedOrigins: null },
      tenantRow: { id: 1, plan: 'free', billingStatus: 'none', tenantUsageOverride: null },
      usageRow:  { used: 0 },
    }));
    mocks.resolveTenantLlmCredentials.mockResolvedValue({
      anthropicOAuthToken: null, openaiCodexAuth: null, xaiOAuthToken: null,
      vendorKeys: { kimi: 'sk-kimi-code' }, configuredProviders: ['kimi'],
      unresolvedReasons: {}, vendorPriority: ['kimi'],
    });
    mocks.llmProxyForPlan.mockReturnValue({
      complete: vi.fn(async () => ({
        response: new Response(JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'ok' } }] }), {
          status: 200, headers: { 'content-type': 'application/json' },
        }),
        resolvedModel: 'direct/kimi-code/kimi-for-coding',
        resolvedVendor: 'kimi-code',
        failovers: [],
        retries: 0,
      })),
    });

    const req = new Request('http://test.local/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: 'Bearer bfk_test', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'direct/kimi-code/kimi-for-coding',
        modelStrict: true,
        messages: [{ role: 'user', content: 'hi' }],
      }),
    });
    const res = await buildApp().request(req, {}, baseEnv as Record<string, unknown>, fakeExecutionCtx);

    expect(res.status).not.toBe(402);
    expect(res.status).toBe(200);
  });

  it('does not claim "proxy not configured" to a tenant funding the turn themselves', async () => {
    // The pre-flight 503 asks whether the request can be served AT ALL, not whether
    // WE can serve it. It exempted OpenRouter connections but not direct BYO keys, so
    // a tenant whose only connected account is Kimi could be told our proxy is
    // unconfigured while holding a perfectly good key. `baseEnv` deliberately carries
    // no OPENROUTER_API_KEY, which is exactly that situation.
    mocks.hashSecret.mockResolvedValue('hash_of_bfk_test');
    mocks.buildDatabase.mockReturnValue(mockDb({
      keyRow:    { id: 'kid', tenantId: 1, revokedAt: null, allowedOrigins: null },
      tenantRow: { id: 1, plan: 'free', billingStatus: 'none', tenantUsageOverride: null },
      usageRow:  { used: 0 },
    }));
    mocks.resolveTenantLlmCredentials.mockResolvedValue({
      anthropicOAuthToken: null, openaiCodexAuth: null, xaiOAuthToken: null,
      vendorKeys: { kimi: 'sk-kimi-code' }, configuredProviders: ['kimi'],
      unresolvedReasons: {}, vendorPriority: ['kimi'],
    });
    mocks.llmProxyForPlan.mockReturnValue({
      complete: vi.fn(async () => ({
        response: new Response(JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'ok' } }] }), {
          status: 200, headers: { 'content-type': 'application/json' },
        }),
        resolvedModel: 'direct/kimi-code/kimi-for-coding',
        resolvedVendor: 'kimi-code', failovers: [], retries: 0,
      })),
    });

    const req = new Request('http://test.local/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: 'Bearer bfk_test', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'direct/kimi-code/kimi-for-coding',
        modelStrict: true,
        messages: [{ role: 'user', content: 'hi' }],
      }),
    });
    const res = await buildApp().request(req, {}, baseEnv as Record<string, unknown>, fakeExecutionCtx);

    expect(res.status).not.toBe(503);
    expect(res.status).toBe(200);
  });

  it('still 503s a tenant with NO credential of their own and no operator key', async () => {
    // The exemption is "the tenant can self-fund", not "skip the check".
    mocks.hashSecret.mockResolvedValue('hash_of_bfk_test');
    mocks.buildDatabase.mockReturnValue(mockDb({
      keyRow:    { id: 'kid', tenantId: 1, revokedAt: null, allowedOrigins: null },
      tenantRow: { id: 1, plan: 'pro', billingStatus: 'active', tenantUsageOverride: null },
      usageRow:  { used: 0 },
    }));
    mocks.resolveTenantLlmCredentials.mockResolvedValue({
      anthropicOAuthToken: null, openaiCodexAuth: null, xaiOAuthToken: null,
      vendorKeys: {}, configuredProviders: [], unresolvedReasons: {}, vendorPriority: [],
    });

    const res = await buildApp().request(
      strictPinRequest(), {}, baseEnv as Record<string, unknown>, fakeExecutionCtx);
    expect(res.status).toBe(503);
  });

  it('still refuses a Kimi pin from a tenant who has NOT connected Kimi', async () => {
    // The gate opens for a vendor the tenant's OWN credentials cover — not for the
    // model id. Otherwise any free tenant could pin Kimi and route on operator keys.
    mocks.hashSecret.mockResolvedValue('hash_of_bfk_test');
    mocks.buildDatabase.mockReturnValue(mockDb({
      keyRow:    { id: 'kid', tenantId: 1, revokedAt: null, allowedOrigins: null },
      tenantRow: { id: 1, plan: 'free', billingStatus: 'none', tenantUsageOverride: null },
    }));
    mocks.resolveTenantLlmCredentials.mockResolvedValue({
      anthropicOAuthToken: null, openaiCodexAuth: null, xaiOAuthToken: null,
      vendorKeys: {}, configuredProviders: [], unresolvedReasons: {}, vendorPriority: [],
    });

    const req = new Request('http://test.local/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: 'Bearer bfk_test', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'direct/kimi-code/kimi-for-coding',
        modelStrict: true,
        messages: [{ role: 'user', content: 'hi' }],
      }),
    });
    const res = await buildApp().request(req, {}, baseEnv as Record<string, unknown>, fakeExecutionCtx);

    expect(res.status).toBe(402);
    expect((await res.json() as { code?: string }).code).toBe('plan_feature_unavailable');
  });

  it('allows paid tenant past the strict gate', async () => {
    mocks.hashSecret.mockResolvedValue('hash_of_bfk_test');
    const db = mockDb({
      keyRow:    { id: 'kid', tenantId: 1, revokedAt: null, allowedOrigins: null },
      tenantRow: { id: 1, plan: 'pro', billingStatus: 'active', tenantUsageOverride: null },
      usageRow:  { used: 0 },
    });
    mocks.buildDatabase.mockReturnValue(db);

    const app = buildApp();
    const res = await app.request(strictPinRequest(), {}, baseEnv as Record<string, unknown>, fakeExecutionCtx);

    expect(res.status).not.toBe(402);
    expect(res.status).toBe(503); // missing OPENROUTER_API_KEY_PRO
  });

  it('gates the public `strict: true` alias the same as `modelStrict`', async () => {
    mocks.hashSecret.mockResolvedValue('hash_of_bfk_test');
    const db = mockDb({
      keyRow:    { id: 'kid', tenantId: 1, revokedAt: null, allowedOrigins: null },
      tenantRow: { id: 1, plan: 'free', billingStatus: 'none', tenantUsageOverride: null },
    });
    mocks.buildDatabase.mockReturnValue(db);

    // Public alias `strict: true` (no `modelStrict`) — free tenant still rejected.
    const req = new Request('http://test.local/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: 'Bearer bfk_strict', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model:    'cerebras/llama-3.3-70b',
        strict:   true,
        messages: [{ role: 'user', content: 'hi' }],
      }),
    });
    const app = buildApp();
    const res = await app.request(req, {}, baseEnv as Record<string, unknown>, fakeExecutionCtx);

    expect(res.status).toBe(402);
    const body = await res.json() as { code?: string };
    expect(body.code).toBe('plan_feature_unavailable');
  });

  it('honours `?strict=true` query param for the entitlement gate', async () => {
    mocks.hashSecret.mockResolvedValue('hash_of_bfk_test');
    const db = mockDb({
      keyRow:    { id: 'kid', tenantId: 1, revokedAt: null, allowedOrigins: null },
      tenantRow: { id: 1, plan: 'free', billingStatus: 'none', tenantUsageOverride: null },
    });
    mocks.buildDatabase.mockReturnValue(db);

    const req = new Request('http://test.local/v1/chat/completions?strict=true', {
      method: 'POST',
      headers: { Authorization: 'Bearer bfk_strict', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model:    'cerebras/llama-3.3-70b',
        messages: [{ role: 'user', content: 'hi' }],
      }),
    });
    const app = buildApp();
    const res = await app.request(req, {}, baseEnv as Record<string, unknown>, fakeExecutionCtx);

    expect(res.status).toBe(402);
    const body = await res.json() as { code?: string };
    expect(body.code).toBe('plan_feature_unavailable');
  });
});

describe('POST /v1/chat/completions agentic-turn capability floor', () => {
  beforeEach(() => {
    mocks.hashSecret.mockReset();
    mocks.buildDatabase.mockReset();
    mocks.llmProxyForPlan.mockReset();
  });

  function fakeProxyService() {
    return {
      complete: vi.fn(async () => ({
        response: new Response('data: [DONE]\n\n', { headers: { 'content-type': 'text/event-stream' } }),
        resolvedModel: 'x', resolvedVendor: 'v', retries: 0, failovers: [], paidOverflow: false,
      })),
    };
  }

  function chatRequest(body: Record<string, unknown>, token = 'bfk_tool') {
    return new Request('http://test.local/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  }

  const toolEnv = { ...(baseEnv as Record<string, unknown>), OPENROUTER_API_KEY: 'x' };

  async function freeRequest(overrides: Record<string, unknown>) {
    mocks.hashSecret.mockResolvedValue('hash_of_bfk_test');
    mocks.resolveTenantLlmCredentials.mockClear();
    mocks.buildDatabase.mockReturnValue(mockDb({
      keyRow: { id: 'kid', tenantId: 1, revokedAt: null, allowedOrigins: null },
      tenantRow: { id: 1, plan: 'pro', billingStatus: 'active', tenantUsageOverride: null },
      usageRow: { used: 0, day: 0, month: 0 },
    }));
    mocks.llmProxyForPlan.mockReturnValue(fakeProxyService());
    const req = chatRequest({ messages: [{ role: 'user', content: 'fix' }], stream: true, ...overrides });
    return buildApp().request(new Request('http://test.local/v1/free/chat/completions', req), {}, toolEnv, fakeExecutionCtx);
  }

  it('free escalation for a funded tenant never resolves BYO keys and confirms its funding', async () => {
    const res = await freeRequest({ model: '' });
    expect(res.status).toBe(200);
    expect(res.headers.get('x-builderforce-funding')).toBe('free-only');
    expect(mocks.resolveTenantLlmCredentials).not.toHaveBeenCalled();
    expect(mocks.llmProxyForPlan).toHaveBeenCalledWith(expect.anything(), 'free', false, {
      operatorFreeOnly: true, autoOnly: true, codingOnly: false, disablePaidOverflow: true,
    });
  });

  it.each([{ model: 'premium' }, { routingMode: 'byo_pool' }, { strict: true }, { provider: 'x' }])(
    'free escalation rejects conflicting selectors %j before dispatch', async (selector) => {
      const res = await freeRequest(selector);
      expect(res.status).toBe(400);
      expect(res.headers.get('x-builderforce-funding')).toBeNull();
      expect(mocks.resolveTenantLlmCredentials).not.toHaveBeenCalled();
      expect(mocks.llmProxyForPlan).not.toHaveBeenCalled();
    },
  );

  async function routeArgsFor(body: Record<string, unknown>) {
    mocks.hashSecret.mockResolvedValue('hash_of_bfk_test');
    mocks.buildDatabase.mockReturnValue(mockDb({
      keyRow:    { id: 'kid', tenantId: 1, revokedAt: null, allowedOrigins: null },
      tenantRow: { id: 1, plan: 'free', billingStatus: 'none', tenantUsageOverride: null },
      usageRow:  { used: 0, day: 0, month: 0 },
    }));
    mocks.llmProxyForPlan.mockReturnValue(fakeProxyService());
    await buildApp().request(chatRequest(body), {}, toolEnv, fakeExecutionCtx);
    // 4th positional arg to llmProxyForPlan is the routing options object.
    return mocks.llmProxyForPlan.mock.calls.at(-1)?.[3] as
      | { codingOnly?: boolean; backstopModels?: readonly string[] } | undefined;
  }

  it('floors an agentic (tools) turn onto the coder pool + paid coding backstop', async () => {
    const { CODING_BACKSTOP_MODELS } = await import('../../application/llm/LlmProxyService');
    const opts = await routeArgsFor({
      messages: [{ role: 'user', content: 'edit the roadmap' }],
      stream: true,
      tools: [{ type: 'function', function: { name: 'write_file', parameters: { type: 'object' } } }],
    });
    expect(opts?.codingOnly).toBe(true);
    expect(opts?.backstopModels).toEqual(CODING_BACKSTOP_MODELS);
  });

  it('keeps the general pool for a plain (no-tools) chat turn', async () => {
    const opts = await routeArgsFor({
      messages: [{ role: 'user', content: 'hello' }],
      stream: true,
    });
    expect(opts?.codingOnly).toBeUndefined();
    expect(opts?.backstopModels).toBeUndefined();
  });
});

describe('POST /v1/chat/completions daily burst cap (the monthly token cap is gone)', () => {
  beforeEach(() => {
    mocks.hashSecret.mockReset();
    mocks.verifyJwt.mockReset();
    mocks.signJwt.mockReset();
    mocks.buildDatabase.mockReset();
  });

  function plainRequest(token = 'bfk_plain') {
    return new Request('http://test.local/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'cerebras/llama-3.3-70b', messages: [{ role: 'user', content: 'hi' }] }),
    });
  }

  it('regression: refusals are 402 not 429 — a free tenant over the daily burst cap gets daily_token_limit_reached', async () => {
    mocks.hashSecret.mockResolvedValue('hash_of_bfk_test');
    const db = mockDb({
      keyRow:    { id: 'kid', tenantId: 1, revokedAt: null, allowedOrigins: null },
      tenantRow: { id: 1, plan: 'free', billingStatus: 'none', tenantUsageOverride: null },
      // Over the free daily burst cap (10K).
      usageRow:  { day: 12_000, month: 12_000 },
    });
    mocks.buildDatabase.mockReturnValue(db);

    const res = await buildApp().request(plainRequest(), {}, baseEnv as Record<string, unknown>, fakeExecutionCtx);

    expect(res.status).toBe(402);
    const body = await res.json() as { code?: string; unit?: string; limit?: number; used?: number; resetsAt?: string };
    expect(body).toMatchObject({ code: 'daily_token_limit_reached', unit: 'tokens', limit: 10_000, used: 12_000 });
    expect(body.resetsAt).toBeTruthy();
  });

  it('regression: a month of usage no longer blocks a free tenant — there is no monthly token cap', async () => {
    mocks.hashSecret.mockResolvedValue('hash_of_bfk_test');
    const db = mockDb({
      keyRow:    { id: 'kid', tenantId: 1, revokedAt: null, allowedOrigins: null },
      tenantRow: { id: 1, plan: 'free', billingStatus: 'none', tenantUsageOverride: null },
      usageRow:  { day: 100, month: 60_000 },
    });
    mocks.buildDatabase.mockReturnValue(db);

    const res = await buildApp().request(plainRequest(), {}, baseEnv as Record<string, unknown>, fakeExecutionCtx);

    expect(res.status).not.toBe(402);
    expect(res.status).not.toBe(429);
  });

  it('lets a free tenant under both caps through to the vendor-key check', async () => {
    mocks.hashSecret.mockResolvedValue('hash_of_bfk_test');
    const db = mockDb({
      keyRow:    { id: 'kid', tenantId: 1, revokedAt: null, allowedOrigins: null },
      tenantRow: { id: 1, plan: 'free', billingStatus: 'none', tenantUsageOverride: null },
      usageRow:  { day: 100, month: 100 },
    });
    mocks.buildDatabase.mockReturnValue(db);

    const res = await buildApp().request(plainRequest(), {}, baseEnv as Record<string, unknown>, fakeExecutionCtx);

    // Past both caps → stops at the missing-OPENROUTER_API_KEY check (503).
    expect(res.status).not.toBe(429);
    expect(res.status).toBe(503);
  });

  it('does not apply a monthly cap to teams (unlimited allowance)', async () => {
    mocks.hashSecret.mockResolvedValue('hash_of_bfk_test');
    const db = mockDb({
      keyRow:    { id: 'kid', tenantId: 1, revokedAt: null, allowedOrigins: null },
      tenantRow: { id: 1, plan: 'teams', billingStatus: 'active', tenantUsageOverride: null },
      // Huge usage — teams monthly is -1 (unlimited), so this must NOT block.
      usageRow:  { day: 100, month: 99_000_000 },
    });
    mocks.buildDatabase.mockReturnValue(db);

    const res = await buildApp().request(plainRequest(), {}, baseEnv as Record<string, unknown>, fakeExecutionCtx);

    expect(res.status).not.toBe(429);
  });
});

// ---------------------------------------------------------------------------
// The unpinned free-plan turn — end to end through the real route.
//
// A free tenant's VSIX chat used to 402 on EVERY turn: the client filled in a
// hardcoded `openai/gpt-4o-mini` whenever the user hadn't picked a model, and
// that is a PAID OpenRouter model, so the premium gate refused a model the user
// never chose ("Premium models … require a validated card on file"). The client
// fix was to OMIT `model` entirely and let the gateway route the plan's pool.
//
// The pure-function half of that contract is covered in
// LlmProxyService.unpinnedFreePlan.test.ts. THIS drives the actual Hono handler,
// so the assertion is about the route's real gate order rather than a helper in
// isolation — the closest thing to the live run short of credentials.
// ---------------------------------------------------------------------------
describe('POST /v1/chat/completions unpinned free-plan turn', () => {
  beforeEach(() => {
    mocks.hashSecret.mockReset();
    mocks.buildDatabase.mockReset();
  });

  /** A free tenant, comfortably under both token caps. */
  function freeTenantDb() {
    return mockDb({
      keyRow:    { id: 'kid', tenantId: 1, revokedAt: null, allowedOrigins: null },
      tenantRow: { id: 1, plan: 'free', billingStatus: 'none', tenantUsageOverride: null },
      usageRow:  { day: 100, month: 100 },
    });
  }

  function chatRequest(body: Record<string, unknown>) {
    return new Request('http://test.local/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: 'Bearer bfk_plain', 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  }

  it('does NOT 402 when the body carries no model at all', async () => {
    mocks.hashSecret.mockResolvedValue('hash_of_bfk_test');
    mocks.buildDatabase.mockReturnValue(freeTenantDb());

    const res = await buildApp().request(
      chatRequest({ messages: [{ role: 'user', content: 'hi' }] }),
      {}, baseEnv as Record<string, unknown>, fakeExecutionCtx,
    );

    // Past the premium gate AND the strict-pin gate (both 402) → stops only at
    // the missing-OPENROUTER_API_KEY check.
    expect(res.status).not.toBe(402);
    expect(res.status).toBe(503);
  });

  it('REGRESSION: the same turn WITH the old hardcoded fallback is refused 402', async () => {
    mocks.hashSecret.mockResolvedValue('hash_of_bfk_test');
    mocks.buildDatabase.mockReturnValue(freeTenantDb());

    const res = await buildApp().request(
      chatRequest({ model: 'openai/gpt-4o-mini', messages: [{ role: 'user', content: 'hi' }] }),
      {}, baseEnv as Record<string, unknown>, fakeExecutionCtx,
    );

    // This is the exact failure the user reported, reproduced through the route.
    // If it ever stops being a 402 the client fix's rationale needs revisiting.
    expect(res.status).toBe(402);
    const body = await res.json() as { code?: string; unlock?: string; requiredPlan?: string };
    expect(body.code).toBe('premium_model_not_allowed');
    // A Free account is sent to billing/card setup, never an upgrade wall.
    expect(body.unlock).toBe('validate_card');
    expect(body.requiredPlan).toBe('free');
  });

  it('does not 402 an unpinned turn that also asks for tools (the IDE chat shape)', async () => {
    mocks.hashSecret.mockResolvedValue('hash_of_bfk_test');
    mocks.buildDatabase.mockReturnValue(freeTenantDb());

    // The VSIX always sends tools; that switches the gateway to the CODING pool,
    // which is a different pool lookup and therefore worth its own assertion.
    const res = await buildApp().request(
      chatRequest({
        messages: [{ role: 'user', content: 'hi' }],
        tools: [{ type: 'function', function: { name: 'read_file', parameters: { type: 'object', properties: {} } } }],
      }),
      {}, baseEnv as Record<string, unknown>, fakeExecutionCtx,
    );

    expect(res.status).not.toBe(402);
    expect(res.status).toBe(503);
  });
});

// ---------------------------------------------------------------------------
// Server-side / caller-side boundary [1300]: the response envelope echoes the
// trace id (so a consumer can quote it for a superadmin lookup) but must NEVER
// serialize the builder-side per-attempt detail (attempts[].error, requestBody,
// responseBody) — those live only in the llm_traces row.
// ---------------------------------------------------------------------------
describe('POST /v1/chat/completions trace-id leak boundary [1300]', () => {
  beforeEach(() => {
    mocks.hashSecret.mockReset();
    mocks.buildDatabase.mockReset();
    mocks.llmProxyForPlan.mockReset();
  });

  it('echoes the trace id but does NOT leak attempts/requestBody/responseBody', async () => {
    mocks.hashSecret.mockResolvedValue('hash_of_bfk_test');
    mocks.buildDatabase.mockReturnValue(mockDb({
      keyRow:    { id: 'kid', tenantId: 1, revokedAt: null, allowedOrigins: null },
      tenantRow: { id: 1, plan: 'pro', billingStatus: 'active', tenantUsageOverride: null },
      usageRow:  { used: 0 },
    }));
    // Proxy returns a success — but with rich SERVER-SIDE diagnostics (attempts
    // carrying raw upstream error text). The route must keep all of it off the wire.
    mocks.llmProxyForPlan.mockReturnValue({
      complete: async () => ({
        response: new Response(
          JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'ok' } }] }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
        resolvedModel: 'cerebras/llama-3.3-70b',
        resolvedVendor: 'cerebras',
        retries: 0,
        failovers: [],
        usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2 },
        attempts: [{ model: 'x', vendor: 'cerebras', status: 500, error: 'RAW_UPSTREAM_SECRET_PAYLOAD', durationMs: 1 }],
      }),
    });

    const req = new Request('http://test.local/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: 'Bearer bfk_trace', 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'cerebras/llama-3.3-70b', messages: [{ role: 'user', content: 'hi' }] }),
    });
    const env = { ...(baseEnv as Record<string, unknown>), OPENROUTER_API_KEY: 'x' };
    const res = await buildApp().request(req, {}, env, fakeExecutionCtx);

    expect(res.status).toBe(200);
    const text = await res.text();
    const body = JSON.parse(text) as { _builderforce?: { traceId?: string } };

    // (a) trace id IS surfaced to the caller in the response envelope
    //     (non-streaming carries it in `_builderforce.traceId`; the streaming
    //     path additionally sets the `x-builderforce-trace-id` header).
    expect(body._builderforce?.traceId).toBeTruthy();
    // (b) builder-side detail is NOT serialized back
    expect(text).not.toContain('attempts');
    expect(text).not.toContain('requestBody');
    expect(text).not.toContain('responseBody');
    expect(text).not.toContain('RAW_UPSTREAM_SECRET_PAYLOAD');
  });

  // Production api_error_log, 2026-10-03..10: ~80 "Cannot create property 'details' on
  // string 'Strict-pin: …'" 500s — the strict-pin envelope's `error` is a string.
  it('keeps a strict-pin 503 a 503 and stamps the trace id on the top-level details', async () => {
    mocks.hashSecret.mockResolvedValue('hash_of_bfk_test');
    mocks.buildDatabase.mockReturnValue(mockDb({
      keyRow:    { id: 'kid', tenantId: 1, revokedAt: null, allowedOrigins: null },
      tenantRow: { id: 1, plan: 'pro', billingStatus: 'active', tenantUsageOverride: null },
      usageRow:  { used: 0 },
    }));
    mocks.llmProxyForPlan.mockReturnValue({
      complete: async () => ({
        response: new Response(JSON.stringify({
          error: "Strict-pin: model 'claude-opus-5-5' is unavailable (cooldown).",
          code: 'model_unavailable',
          details: { requestedModel: 'claude-opus-5-5', reason: 'cooldown' },
        }), { status: 503, headers: { 'content-type': 'application/json' } }),
        resolvedModel: 'claude-opus-5-5',
        resolvedVendor: 'anthropic',
        retries: 0,
        failovers: [],
      }),
    });

    const req = new Request('http://test.local/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: 'Bearer bfk_trace', 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'claude-opus-5-5', messages: [{ role: 'user', content: 'hi' }] }),
    });
    const env = { ...(baseEnv as Record<string, unknown>), OPENROUTER_API_KEY: 'x' };
    const res = await buildApp().request(req, {}, env, fakeExecutionCtx);

    expect(res.status).toBe(503);
    const body = await res.json() as { error?: unknown; details?: { reason?: string; traceId?: string } };
    expect(body.error).toMatch(/^Strict-pin:/);
    expect(body.details?.reason).toBe('cooldown');
    expect(body.details?.traceId).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// Idempotency-Key REPLAY [1232]: a repeated key with a cached original body
// replays it (200 + replay header) and must NOT re-dispatch to the proxy.
// ---------------------------------------------------------------------------
describe('POST /v1/chat/completions idempotency replay [1232]', () => {
  beforeEach(() => {
    mocks.hashSecret.mockReset();
    mocks.buildDatabase.mockReset();
    mocks.llmProxyForPlan.mockReset();
  });

  it('replays the cached body and does NOT call the proxy on a repeated key', async () => {
    mocks.hashSecret.mockResolvedValue('hash_of_bfk_test');
    mocks.buildDatabase.mockReturnValue(mockDb({
      keyRow:    { id: 'kid', tenantId: 1, revokedAt: null, allowedOrigins: null },
      tenantRow: { id: 1, plan: 'pro', billingStatus: 'active', tenantUsageOverride: null },
      usageRow:  { used: 0 },
    }));
    // If replay short-circuits correctly, the proxy is never invoked.
    mocks.llmProxyForPlan.mockReturnValue({
      complete: async () => { throw new Error('proxy must NOT be called on idempotent replay'); },
    });
    const kv = makeKvMock();
    // Seeded through the shared idempotency store — the same port the handler reads.
    await createCacheIdempotencyStore({ AUTH_CACHE_KV: kv } as never).put(1, 'abc', {
      fingerprint: 'POST /v1/chat/completions',
      status: 200,
      body: JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'cached' } }], _builderforce: { traceId: 'llm-original' } }),
      contentType: 'application/json',
    });

    const req = new Request('http://test.local/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: 'Bearer bfk_idem', 'Content-Type': 'application/json', 'Idempotency-Key': 'abc' },
      body: JSON.stringify({ model: 'cerebras/llama-3.3-70b', messages: [{ role: 'user', content: 'hi' }] }),
    });
    const env = { ...(baseEnv as Record<string, unknown>), OPENROUTER_API_KEY: 'x', AUTH_CACHE_KV: kv };
    const res = await buildApp().request(req, {}, env, fakeExecutionCtx);

    expect(res.status).toBe(200);
    expect(res.headers.get('x-builderforce-idempotent-replay')).toBe('true');
    const body = await res.json() as { _builderforce?: { traceId?: string }; choices?: unknown };
    expect(body._builderforce?.traceId).toBe('llm-original'); // the ORIGINAL response, replayed
  });
});

// ---------------------------------------------------------------------------
// POST /v1/embed-session — retired: the Brain is never embedded in external sites
// ---------------------------------------------------------------------------

describe('POST /v1/embed-session (removed)', () => {
  it('regression: the embed-session mint is no longer routed (404)', async () => {
    const req = new Request('http://test.local/v1/embed-session', {
      method: 'POST',
      headers: { Authorization: 'Bearer bfk_embed', 'Content-Type': 'application/json' },
    });
    const res = await buildApp().request(req, {}, baseEnv as Record<string, unknown>, fakeExecutionCtx);

    expect(res.status).toBe(404);
  });
});

// ---------------------------------------------------------------------------
// POST /v1/messages — cloud-agent BYO fail-closed gate (GAP-B2 / GAP-B4)
//
// A cloud agent run reaches the gateway through `ANTHROPIC_BASE_URL=<api>/llm`
// and executes on the WORKSPACE's own Anthropic credential by contract. Before
// this gate, a missing or undecryptable key fell straight through to the
// Messages⇄OpenAI translation and the turn was served — and billed — from the
// platform pool. That is correct for ordinary gateway traffic and a billing leak
// for a cloud run, so the rule is scoped to requests that DECLARE themselves a
// cloud execution.
// ---------------------------------------------------------------------------
describe('POST /v1/messages cloud-agent BYO gate', () => {
  const CLOUD_HEADERS = {
    'x-builderforce-surface': 'cloud',
    'x-builderforce-execution-id': '4242',
  };

  function messagesRequest(extraHeaders: Record<string, string> = {}) {
    return new Request('http://test.local/v1/messages', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer bfk_test',
        'Content-Type': 'application/json',
        ...extraHeaders,
      },
      body: JSON.stringify({ model: 'claude-sonnet-5', messages: [{ role: 'user', content: 'hi' }] }),
    });
  }

  function seedTenant() {
    mocks.hashSecret.mockResolvedValue('hash_of_bfk_test');
    mocks.buildDatabase.mockReturnValue(mockDb({
      keyRow:    { id: 'kid', tenantId: 1, revokedAt: null, allowedOrigins: null },
      tenantRow: { id: 1, plan: 'pro', billingStatus: 'active', tenantUsageOverride: null },
      usageRow:  { used: 0 },
    }));
  }

  beforeEach(() => {
    mocks.hashSecret.mockReset();
    mocks.buildDatabase.mockReset();
    mocks.llmProxyForPlan.mockReset();
    mocks.resolveAnthropicResolution.mockReset();
  });

  it('BYO PRESENT → the run passes through on the tenant key (never the platform pool)', async () => {
    seedTenant();
    mocks.resolveAnthropicResolution.mockResolvedValue({ auth: { mode: 'api_key', key: 'sk-ant-tenant' } });
    const upstream = vi.fn(async () => new Response(
      JSON.stringify({ content: [], usage: { input_tokens: 5, output_tokens: 2 } }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    ));
    const realFetch = globalThis.fetch;
    globalThis.fetch = upstream as unknown as typeof fetch;
    try {
      const res = await buildApp().request(messagesRequest(CLOUD_HEADERS), {}, baseEnv as Record<string, unknown>, fakeExecutionCtx);
      expect(res.status).toBe(200);
      // Real Anthropic, with the TENANT's key — and our pool was never consulted.
      const [url, init] = upstream.mock.calls[0] as unknown as [string, RequestInit];
      expect(url).toBe('https://api.anthropic.com/v1/messages');
      expect((init.headers as Record<string, string>)['x-api-key']).toBe('sk-ant-tenant');
      expect(mocks.llmProxyForPlan).not.toHaveBeenCalled();
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  it('BYO MISSING on a cloud run → typed byo_key_missing, and NO platform-key fallback', async () => {
    seedTenant();
    mocks.resolveAnthropicResolution.mockResolvedValue({ auth: null });   // nothing connected

    const res = await buildApp().request(messagesRequest(CLOUD_HEADERS), {}, baseEnv as Record<string, unknown>, fakeExecutionCtx);

    expect(res.status).toBe(402);
    const body = await res.json() as { code?: string; provider?: string; error?: string };
    expect(body.code).toBe('byo_key_missing');
    expect(body.provider).toBe('anthropic');
    // The whole point: the platform-billed pool was never reached.
    expect(mocks.llmProxyForPlan).not.toHaveBeenCalled();
  });

  it('DECRYPT FAILURE on a cloud run → typed byo_key_error carrying the reason', async () => {
    seedTenant();
    mocks.resolveAnthropicResolution.mockResolvedValue({ auth: null, reason: 'undecryptable' });

    const res = await buildApp().request(messagesRequest(CLOUD_HEADERS), {}, baseEnv as Record<string, unknown>, fakeExecutionCtx);

    expect(res.status).toBe(402);
    const body = await res.json() as { code?: string; reason?: string };
    expect(body.code).toBe('byo_key_error');
    expect(body.reason).toBe('undecryptable');
    expect(mocks.llmProxyForPlan).not.toHaveBeenCalled();
  });

  it('a REVOKED subscription on a cloud run is a byo_key_error, not a raw provider error', async () => {
    seedTenant();
    mocks.resolveAnthropicResolution.mockResolvedValue({ auth: null, reason: 'revoked' });

    const res = await buildApp().request(messagesRequest(CLOUD_HEADERS), {}, baseEnv as Record<string, unknown>, fakeExecutionCtx);

    const body = await res.json() as { code?: string; reason?: string };
    expect(res.status).toBe(402);
    expect(body).toMatchObject({ code: 'byo_key_error', reason: 'revoked' });
  });

  it('ordinary gateway traffic with NO BYO key is untouched — it still uses the platform pool', async () => {
    seedTenant();
    mocks.resolveAnthropicResolution.mockResolvedValue({ auth: null });

    // No cloud-execution headers → this is a normal /llm caller (web chat, VSIX,
    // an on-prem host). It must NOT be fail-closed; it falls through to the
    // Messages⇄OpenAI translation, which stops at the missing pool key (503).
    const res = await buildApp().request(messagesRequest(), {}, baseEnv as Record<string, unknown>, fakeExecutionCtx);

    expect(res.status).not.toBe(402);
    expect(res.status).toBe(503);
  });

  it('a surface hint WITHOUT an execution id does not trigger the rule (attribution ≠ policy)', async () => {
    seedTenant();
    mocks.resolveAnthropicResolution.mockResolvedValue({ auth: null });

    const res = await buildApp().request(
      messagesRequest({ 'x-builderforce-surface': 'cloud' }),
      {}, baseEnv as Record<string, unknown>, fakeExecutionCtx,
    );

    expect(res.status).not.toBe(402);
  });
});
