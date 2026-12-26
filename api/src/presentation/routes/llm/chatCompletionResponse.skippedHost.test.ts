/** The skipped-provider header, for a turn another account of the workspace answered and for one none did. */
import { describe, expect, it } from 'vitest';
import { buildCompletionHeaders } from './chatCompletionResponse';

type HeaderInput = Parameters<typeof buildCompletionHeaders>[1];
const HEADER = 'x-builderforce-byo-unresolved';

const headers = (byoFunded: boolean, unresolvedReasons: Record<string, string>) => buildCompletionHeaders({ env: {} } as never, {
  access: { tenantId: 7, userId: 'u1', effectivePlan: 'pro' },
  result: { response: new Response('{}'), resolvedModel: 'm', resolvedVendor: 'v', retries: 0, attempts: [], failovers: [], byoFunded },
  traceId: 't', llmProduct: 'builderforce', byoVendors: new Set(['anthropic', 'kimi-code']),
  tenantCreds: {
    anthropicOAuthToken: 'token', openaiCodexAuth: null, xaiOAuthToken: null, vendorKeys: { kimi: 'token' },
    configuredProviders: ['anthropic', 'kimi', ...Object.keys(unresolvedReasons).filter((p) => p === 'openai')],
    unresolvedReasons, openRouterConnections: [],
  },
  body: {}, caps: { usageToday: 0, planDailyLimit: 0 },
} as unknown as HeaderInput);

describe('a provider skipped because no host may carry the call', () => {
  it('regression: is not named when another account of the workspace answered', async () => {
    const sent = await headers(true, { kimi: 'host_not_trusted' });
    expect(sent.get('x-builderforce-account')).toBe('own');
    expect(sent.has(HEADER)).toBe(false);
  });

  it('is named when none of them did', async () => {
    expect((await headers(false, { kimi: 'host_not_trusted' })).get(HEADER)).toBe('kimi:host_not_trusted');
  });

  it('a connection that needs repair is named either way', async () => {
    expect((await headers(true, { openai: 'expired', kimi: 'host_not_trusted' })).get(HEADER)).toBe('openai:expired');
  });
});
