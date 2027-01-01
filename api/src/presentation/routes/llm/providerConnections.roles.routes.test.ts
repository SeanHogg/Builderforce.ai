/**
 * Changing the workspace's model-provider connections requires the Manager role, testing one the
 * Developer role, and neither is open to an API key limited by scopes or allowed origins; reading
 * them is open. Every write mounted under `/llm` is read off the MOUNTED routers, so a new one fails
 * here until it opens with `withRole`, or is named in `OPEN_WRITES` with the reason it is open.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Hono } from 'hono';
import { ROLE_ORDER, refusedRole } from '@builderforce/tenant-role';
import type { HonoEnv } from '../../../env';
import { TenantRole } from '../../../domain/shared/types';
import { errorHandler } from '../../middleware/errorHandler';

const mocks = vi.hoisted(() => {
  const writes: string[] = [];
  /** A stand-in for one stored write: it records its name and answers `result`. */
  const write = (name: string, result?: unknown) => async () => { writes.push(name); return result; };
  return {
    writes, write, role: 'viewer', access: {} as Record<string, unknown>,
    probeProvider: vi.fn(async (..._args: unknown[]) => ({ ok: true, status: 'ok' })),
    probeConnection: vi.fn(async (..._args: unknown[]) => ({ ok: true, status: 'ok' })),
    reportCaughtError: vi.fn(),
  };
});

vi.mock('../../../application/observability/caughtErrorReporter', async (original) => ({
  ...(await original<typeof import('../../../application/observability/caughtErrorReporter')>()),
  reportCaughtError: mocks.reportCaughtError,
}));
vi.mock('./access', async (original) => ({
  ...(await original<typeof import('./access')>()),
  accessOrRefusal: async () => ({ tenantId: 7, userId: 'u1', role: mocks.role, premiumOverride: true, effectivePlan: 'pro', ...mocks.access }),
}));
vi.mock('../../../application/llm/tenantProviderKeyService', async (original) => ({
  ...(await original<typeof import('../../../application/llm/tenantProviderKeyService')>()),
  listTenantProviderKeys: async () => [{ provider: 'qwen', authType: 'api_key', priority: null }],
  setTenantProviderKey: mocks.write('set key'),
  setTenantProviderOAuth: mocks.write('set oauth'),
  deleteTenantProviderKey: mocks.write('delete key'),
}));
vi.mock('../../../application/llm/openRouterConnectionService', async (original) => ({
  ...(await original<typeof import('../../../application/llm/openRouterConnectionService')>()),
  listOpenRouterConnections: async () => [],
  openRouterConnectionUsage: async () => ({}),
  upsertOpenRouterConnection: mocks.write('upsert connection', { ok: true, connection: { id: 1 } }),
  deleteOpenRouterConnection: mocks.write('delete connection', true),
}));
vi.mock('../../../application/llm/byoPrecedence', async (original) => ({
  ...(await original<typeof import('../../../application/llm/byoPrecedence')>()),
  listByoPrecedence: async () => [],
  setByoPrecedence: mocks.write('set precedence'),
}));
vi.mock('../../../application/llm/providerModelSelection', async (original) => ({
  ...(await original<typeof import('../../../application/llm/providerModelSelection')>()),
  listProviderModelSelections: async () => ({}),
  replaceProviderModelSelection: mocks.write('set models'),
}));
vi.mock('../../../application/llm/providerModelCatalog', async (original) => ({
  ...(await original<typeof import('../../../application/llm/providerModelCatalog')>()),
  listProviderModelChoices: async () => null,
}));
vi.mock('../../../application/llm/providerAuthAlerts', async (original) => ({
  ...(await original<typeof import('../../../application/llm/providerAuthAlerts')>()),
  loadProviderAuthAlert: async () => null,
  clearProviderAuthAlert: mocks.write('clear alert'),
  clearConnectionAuthAlert: mocks.write('clear alert'),
}));
vi.mock('../../../application/llm/gatewayUsageLog', async (original) => ({
  ...(await original<typeof import('../../../application/llm/gatewayUsageLog')>()),
  byoUsageByProvider: async () => new Map(),
}));
vi.mock('../../../application/llm/byoCredentialHealth', async (original) => ({
  ...(await original<typeof import('../../../application/llm/byoCredentialHealth')>()),
  probeByoProvider: mocks.probeProvider,
  probeOpenRouterConnection: mocks.probeConnection,
}));
vi.mock('../../../application/llm/anthropicOAuth', async (original) => ({
  ...(await original<typeof import('../../../application/llm/anthropicOAuth')>()),
  exchangeAnthropicCode: async () => ({ accessToken: 'a' }),
}));
vi.mock('../../../application/llm/localCredential', async (original) => ({
  ...(await original<typeof import('../../../application/llm/localCredential')>()),
  supportsLocalCredential: () => true,
  issueLocalCredential: mocks.write('issue credential', { kind: 'credential', body: { accessToken: 't' } }),
}));

import { createLlmRoutes } from '../llmRoutes';
import { createVideoRoutes } from '../videoRoutes';
import { withAccess } from './withAccess';

/**
 * Writes any role may call, and why. Each spends the workspace's allowance on the caller's own
 * work, and every member may work with models: chat is open to viewers.
 */
const OPEN_WRITES: Readonly<Record<string, string>> = {
  'POST /provider-keys/:provider/local-credential': "the member's own short-lived token, needed to chat from their machine",
  'POST /v1/chat/completions': 'a chat turn',
  'POST /v1/embeddings': 'an embedding call',
  'POST /v1/free/chat/completions': 'a chat turn on the free models only; it never uses a workspace account',
  'POST /v1/images/generations': 'an image call',
  'POST /v1/mcp/call': 'a tool call; each tool checks the role it needs',
  'POST /v1/messages': 'a chat turn, in the Anthropic shape',
  'POST /v1/responses': 'a chat turn, in the OpenAI Responses shape',
  'POST /v1/run-outcome': "the outcome of the caller's own run",
  'POST /v1/videos/generations': 'a video call',
  'POST /v1/videos/renders': 'a movie render',
};
/** The two connection tests: a call on the workspace's account. */
const TESTS = ['POST /openrouter-connections/:id/test', 'POST /provider-keys/:provider/test'];
const from = (role: TenantRole) => ROLE_ORDER.slice(ROLE_ORDER.indexOf(role));
const below = (role: TenantRole) => ROLE_ORDER.slice(0, ROLE_ORDER.indexOf(role));

const kv = { get: async () => '{"verifier":"v","challenge":"c"}', put: mocks.write('kv put'), delete: mocks.write('kv delete') };

async function call(role: string, router: Hono<HonoEnv>, route: string, body: unknown = {}, bindings: object = {}) {
  mocks.role = role;
  const [mounted, path] = route.split(' ') as [string, string];
  const method = mounted === 'ALL' ? 'POST' : mounted;
  const request = new Request(`http://gateway.test${path.replace(':provider', 'qwen').replace(':id', '1')}`, {
    method,
    ...(method === 'GET' ? {} : { body: JSON.stringify(body), headers: { 'content-type': 'application/json' } }),
  });
  const app = new Hono<HonoEnv>().route('/', router);
  app.onError(errorHandler);
  const res = await app.request(request, undefined, { AUTH_CACHE_KV: kv, ...bindings } as unknown as HonoEnv['Bindings']);
  return { status: res.status, headers: res.headers, body: await res.json() as { code?: string; details?: unknown }, request };
}

/** Every mounted route that is not a read. `router.all` serves writes too, so it counts as one. */
const mountedWrites = (router: Hono<HonoEnv>) => [...new Set(router.routes
  .filter((r) => r.method !== 'GET')
  .map((r) => `${r.method} ${r.path}`))].sort();

/** The mounted writes that do not refuse a viewer. */
async function openToViewer(router: Hono<HonoEnv>): Promise<string[]> {
  const open: string[] = [];
  for (const route of mountedWrites(router)) {
    const { status, body } = await call('viewer', router, route);
    if (refusedRole(status, body.code, body.details) === null) open.push(route);
  }
  return open;
}

/** Everything served under `/llm`, mounted as the app mounts it. */
const gateway = new Hono<HonoEnv>().route('/v1/videos', createVideoRoutes()).route('/', createLlmRoutes());
const managerWrites = mountedWrites(gateway).filter((route) => !(route in OPEN_WRITES) && !TESTS.includes(route));

/** Every managed write with a body it accepts, and what a permitted call stores. */
const STORED: ReadonlyArray<[route: string, body: unknown, stored: string]> = [
  ['PUT /provider-keys/priority', { order: ['anthropic'] }, 'set precedence'],
  ['PUT /provider-keys/:provider', { apiKey: 'k' }, 'set key'],
  ['DELETE /provider-keys/:provider', {}, 'delete key'],
  ['PUT /provider-keys/:provider/models', { models: ['qwen-max'] }, 'set models'],
  ['POST /provider-keys/anthropic/oauth/start', {}, 'kv put'],
  ['POST /provider-keys/anthropic/oauth/complete', { code: 'c#s' }, 'set oauth'],
  ['POST /openrouter-connections', { label: 'a', models: ['m'] }, 'upsert connection'],
  ['PUT /openrouter-connections/:id', { label: 'a', models: ['m'] }, 'upsert connection'],
  ['DELETE /openrouter-connections/:id', {}, 'delete connection'],
];

const nothingHappened = () => {
  expect(mocks.writes).toEqual([]);
  expect(mocks.probeProvider).not.toHaveBeenCalled();
  expect(mocks.probeConnection).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
};

beforeEach(() => {
  mocks.writes.length = 0;
  mocks.access = {};
  vi.clearAllMocks();
  vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('no network in this test'); }));
});

describe('gateway writes require a role', () => {
  it('regression: every mounted write refuses a viewer, except the ones named open with a reason', async () => {
    expect(await openToViewer(gateway)).toEqual(Object.keys(OPEN_WRITES).sort());
    expect(managerWrites).toEqual(expect.arrayContaining(STORED.map(([route]) => route)));
  });

  it('regression: the walk reports a write mounted without a role, whatever its path or method', async () => {
    const router = new Hono<HonoEnv>();
    router.patch('/provider-keys/:provider/label', withAccess(async (c) => c.json({ ok: true })));
    router.all('/provider-keys/:provider/anything', withAccess(async (c) => c.json({ ok: true })));
    router.post('/v1/elsewhere', withAccess(async (c) => c.json({ ok: true })));
    expect(await openToViewer(router)).toEqual([
      'ALL /provider-keys/:provider/anything', 'PATCH /provider-keys/:provider/label', 'POST /v1/elsewhere',
    ]);
  });

  describe.each(below(TenantRole.MANAGER))('%s', (role) => {
    it.each(managerWrites)('regression: %s is refused with the role contract and stores nothing', async (route) => {
      const accepted = STORED.find(([stored]) => stored === route)?.[1];
      const { status, body, request } = await call(role, gateway, route, accepted);
      expect(status).toBe(403);
      expect(body).toEqual({
        error: `Requires at least 'manager' role, caller has '${role}'`,
        code: 'role_required',
        details: { requiredRole: 'manager' },
      });
      expect(request.bodyUsed).toBe(false);
      nothingHappened();
    });

    it.each(['GET /provider-keys', 'GET /provider-keys/:provider/models', 'GET /byo-precedence', 'GET /openrouter-connections'])(
      'still reads %s', async (route) => {
        expect((await call(role, gateway, route)).status).toBe(200);
      });
  });

  describe.each(from(TenantRole.MANAGER))('%s', (role) => {
    it.each(managerWrites)('%s is not refused for the role', async (route) => {
      expect((await call(role, gateway, route)).status).not.toBe(403);
    });

    it.each(STORED)('%s stores the change', async (route, body, stored) => {
      expect((await call(role, gateway, route, body)).status).toBeLessThan(300);
      expect(mocks.writes).toContain(stored);
    });
  });
});

describe('testing a connection requires the Developer role', () => {
  it.each(below(TenantRole.DEVELOPER).flatMap((role) => TESTS.map((route) => [role, route] as const)))(
    'regression: a %s is refused %s and nothing is sent', async (role, route) => {
      const { status, body } = await call(role, gateway, route);
      expect(status).toBe(403);
      expect(body).toMatchObject({ code: 'role_required', details: { requiredRole: 'developer' } });
      nothingHappened();
    });

  it.each(from(TenantRole.DEVELOPER).flatMap((role) => TESTS.map((route) => [role, route] as const)))(
    'a %s may run %s', async (role, route) => {
      expect((await call(role, gateway, route)).status).toBe(200);
    });

  it('regression: a provider test names the person running it, also from their editor, and a hand-made key names nobody', async () => {
    const key = { tenantApiKeyId: 'k1', tenantApiKeyScopes: null, tenantApiKeyAllowedOrigins: null };
    const caller = async (access: Record<string, unknown>) => {
      mocks.access = access;
      await call('developer', gateway, 'POST /provider-keys/:provider/test');
      return mocks.probeProvider.mock.lastCall?.slice(1);
    };
    expect(await caller({})).toEqual([7, 'qwen', { callerUserId: 'u1' }]);
    expect(await caller({ ...key, tenantApiKeyClient: 'vscode' })).toEqual([7, 'qwen', { callerUserId: 'u1' }]);
    expect(await caller({ ...key, tenantApiKeyClient: null })).toEqual([7, 'qwen', { callerUserId: null }]);
  });
});

describe('a connection is tested once per cooldown', () => {
  /** The limiter, in memory: one admission per named bucket. As the real one does, it counts in
   *  whole seconds, so `resetAt` is always the next second and only `freesAt` says when a unit ages out. */
  const limiter = () => {
    const taken = new Map<string, number>();
    return {
      taken,
      TENANT_RATE_LIMITER: {
        idFromName: (name: string) => name,
        get: (name: string) => ({
          fetch: async (request: Request) => {
            const { windowMs } = await request.json<{ windowMs: number }>();
            const second = Math.floor(Date.now() / 1000);
            const allowed = !taken.has(name);
            if (allowed) taken.set(name, second);
            const iso = (at: number) => new Date(at * 1000).toISOString();
            return Response.json({
              allowed, current: 1, limit: 1, resetAt: iso(second + 1), freesAt: iso(taken.get(name)! + windowMs / 1000),
            });
          },
        }),
      },
    };
  };

  it.each(TESTS)('regression: a second %s at once is told when to retry, and sends nothing', async (route) => {
    const { TENANT_RATE_LIMITER } = limiter();
    expect((await call('developer', gateway, route, {}, { TENANT_RATE_LIMITER })).status).toBe(200);
    vi.clearAllMocks();
    const second = await call('owner', gateway, route, {}, { TENANT_RATE_LIMITER });
    expect(second.status).toBe(429);
    expect(second.body.code).toBe('connection_test_cooldown');
    const wait = Number(second.headers.get('Retry-After'));
    expect(wait).toBeGreaterThan(5);
    expect(wait).toBeLessThanOrEqual(10);
    nothingHappened();
  });

  it('another connection, and another workspace, have their own cooldown', async () => {
    const { TENANT_RATE_LIMITER, taken } = limiter();
    for (const route of TESTS) expect((await call('developer', gateway, route, {}, { TENANT_RATE_LIMITER })).status).toBe(200);
    mocks.access = { tenantId: 8 };
    expect((await call('developer', gateway, TESTS[1]!, {}, { TENANT_RATE_LIMITER })).status).toBe(200);
    expect(taken.size).toBe(3);
  });

  it('an unreachable limiter allows the test and is reported', async () => {
    const TENANT_RATE_LIMITER = { idFromName: (n: string) => n, get: () => ({ fetch: async () => { throw new Error('limiter down'); } }) };
    expect((await call('developer', gateway, TESTS[1]!, {}, { TENANT_RATE_LIMITER })).status).toBe(200);
    expect(mocks.reportCaughtError).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ operation: 'claimWindow' }));
  });
});

describe('an API key limited by scopes or allowed origins does not act as its creator', () => {
  const LIMITED = {
    scoped: { tenantApiKeyId: 'k1', tenantApiKeyScopes: ['read:canvas'], tenantApiKeyAllowedOrigins: null },
    browser: { tenantApiKeyId: 'k1', tenantApiKeyScopes: null, tenantApiKeyAllowedOrigins: ['https://app.example.com'] },
  };
  const LOCAL_CREDENTIAL = 'POST /provider-keys/:provider/local-credential';
  const memberWrites = [...managerWrites, ...TESTS, LOCAL_CREDENTIAL];

  it.each(Object.entries(LIMITED).flatMap(([name, key]) => memberWrites.map((route) => [name, route, key] as const)))(
    'regression: a %s key of an owner is refused %s', async (_name, route, key) => {
      mocks.access = key;
      const { status, body } = await call('owner', gateway, route, STORED.find(([stored]) => stored === route)?.[1]);
      expect(status).toBe(403);
      expect(body.code).toBe('restricted_api_key');
      nothingHappened();
    });

  it('an unrestricted key of a manager keeps working', async () => {
    mocks.access = { tenantApiKeyId: 'k1', tenantApiKeyScopes: null, tenantApiKeyAllowedOrigins: null };
    for (const [route, body, stored] of STORED) {
      expect((await call('manager', gateway, route, body)).status, route).toBeLessThan(300);
      expect(mocks.writes).toContain(stored);
    }
    expect((await call('manager', gateway, LOCAL_CREDENTIAL)).status).toBe(200);
  });

  it.each(Object.entries(LIMITED))('a %s key still reads and still reaches every write that is not the member acting', async (_name, key) => {
    mocks.access = key;
    expect((await call('viewer', gateway, 'GET /provider-keys')).status).toBe(200);
    for (const route of Object.keys(OPEN_WRITES).filter((open) => open !== LOCAL_CREDENTIAL)) {
      expect((await call('viewer', gateway, route)).body.code, route).not.toBe('restricted_api_key');
    }
  });

  it('a viewer signed in still gets their own local credential', async () => {
    expect((await call('viewer', gateway, LOCAL_CREDENTIAL)).status).toBe(200);
  });
});
