/** Each reader of "may a host carry this call" asks for its own caller and gives the reason when none may. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../../env';
import type { TenantLlmCredentials } from './tenantProviderKeyService';

const mocks = vi.hoisted(() => ({
  host: vi.fn(async (..._args: unknown[]): Promise<number | null> => null),
  untrusted: vi.fn(async (..._args: unknown[]) => true),
  credentials: vi.fn(),
}));
vi.mock('./egressHosts', async (original) => ({
  ...(await original<typeof import('./egressHosts')>()),
  onlineAgentHostId: mocks.host,
  onlyUntrustedHostsOnline: mocks.untrusted,
}));
vi.mock('./tenantProviderKeyService', async (original) => ({
  ...(await original<typeof import('./tenantProviderKeyService')>()),
  resolveTenantLlmCredentials: mocks.credentials,
}));
vi.mock('./routingInputsVersion', async (original) => ({
  ...(await original<typeof import('./routingInputsVersion')>()),
  routingInputsVersion: async () => 'v1',
}));

import { __clearL1CacheForTests } from '../../infrastructure/cache/readThroughCache';
import { loadByoRoleOrder } from './byoRoleOrder';
import { formatByoUnresolvedHeader } from './byoUnresolvedHeader';
import { resolveProviderKeyHealth } from './providerKeyHealth';
import { callingPerson } from './gatewayAccessTypes';

const creds = {
  anthropicOAuthToken: null, openaiCodexAuth: null, xaiOAuthToken: null, vendorKeys: { kimi: 'token' },
  configuredProviders: ['kimi'], unresolvedReasons: {}, vendorPriority: ['kimi-code'],
  providerPriorities: [{ vendor: 'kimi-code', priority: null }], openRouterConnections: [], byoSelectedModels: {},
} as unknown as TenantLlmCredentials;
const env = { AGENT_HOST_RELAY: { idFromName: (n: string) => n, get: () => ({}) } } as unknown as Env;

beforeEach(() => {
  vi.clearAllMocks();
  __clearL1CacheForTests();
  mocks.host.mockResolvedValue(null);
  mocks.untrusted.mockResolvedValue(true);
  mocks.credentials.mockResolvedValue(creds);
});

describe('the connected-account order', () => {
  it("regression: the shared cached order answers each caller by their own host", async () => {
    mocks.host.mockImplementation(async (_env, _tenant, caller) => (caller === 'u1' ? 5 : null));
    const order = (caller: string | null) => loadByoRoleOrder(env, {} as never, 7, caller, { agentic: true });
    const mine = await order('u1');
    const theirs = await order('u2');
    expect(mine.models.length).toBeGreaterThan(0);
    expect(mine.models.every((m) => m.callableByGateway)).toBe(true);
    expect(theirs.models.every((m) => !m.callableByGateway)).toBe(true);
    expect((await order(null)).models).toEqual(theirs.models);
    expect(mocks.credentials).toHaveBeenCalledTimes(1);
  });
});

describe('the provider status', () => {
  const status = async () => (await resolveProviderKeyHealth(env, 7, 'kimi', {
    details: [{ provider: 'kimi', authType: 'api_key', priority: null }] as never, creds, authAlert: null, callerUserId: 'u1',
  })).status;

  it('regression: says a host is online but not trusted, and asks for the caller', async () => {
    expect(await status()).toBe('host_not_trusted');
    expect(mocks.host).toHaveBeenCalledWith(env, 7, 'u1');
  });

  it('keeps "no host is online" and "ready" apart from it', async () => {
    mocks.untrusted.mockResolvedValue(false);
    expect(await status()).toBe('local_egress_required');
    mocks.host.mockResolvedValue(5);
    expect(await status()).toBe('ready');
  });
});

it('regression: the skipped-provider header names a provider whose credential is fine but whose host is not trusted', () => {
  expect(formatByoUnresolvedHeader({ ...creds, unresolvedReasons: { kimi: 'host_not_trusted' } })).toBe('kimi:host_not_trusted');
});

describe('the person a call names', () => {
  const session = { tenantApiKeyId: null, tenantApiKeyScopes: null };
  const deviceKey = { userId: 'u1', tenantApiKeyId: 'k1', tenantApiKeyScopes: null, tenantApiKeyAllowedOrigins: null, tenantApiKeyClient: 'vscode' };

  it('a signed-in call has one, a call with no user has none', () => {
    expect(callingPerson({ ...session, userId: 'u1' })).toBe('u1');
    expect(callingPerson({ ...session, userId: null })).toBeNull();
  });

  it.each(['vscode', 'chrome'])('regression: the key %s got by device sign-in names the person who signed in', (client) => {
    expect(callingPerson({ ...deviceKey, tenantApiKeyClient: client })).toBe('u1');
  });

  it.each([
    ['made by hand', { tenantApiKeyClient: null }],
    ['issued by something that is not a device client', { tenantApiKeyClient: 'schedule' }],
    ['limited by scopes', { tenantApiKeyScopes: ['read:canvas'] }],
    ['limited to an origin', { tenantApiKeyAllowedOrigins: ['https://app.example.com'] }],
    ['whose creator is not an active member', { userId: null }],
  ])('a key %s names nobody', (_what, change) => {
    expect(callingPerson({ ...deviceKey, ...change })).toBeNull();
  });
});
