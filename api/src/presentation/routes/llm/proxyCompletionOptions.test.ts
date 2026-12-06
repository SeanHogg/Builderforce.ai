import { describe, expect, it, vi } from 'vitest';
import type { Context } from 'hono';
import type { HonoEnv } from '../../../env';
import type { TenantLlmCredentials } from '../../../application/llm/tenantProviderKeyService';
import type { TenantAccess } from './access';

const mocks = vi.hoisted(() => ({ funding: vi.fn(), overflow: vi.fn(), egress: vi.fn() }));
vi.mock('./requestFundingOrder', () => ({ requestFundingOrder: (...a: unknown[]) => mocks.funding(...a) }));
vi.mock('../../../application/llm/gatewayUsageLog', () => ({ isPaidOverflowExhausted: (...a: unknown[]) => mocks.overflow(...a) }));
vi.mock('../../../application/llm/hostEgress', () => ({ buildHostEgressForVendors: (...a: unknown[]) => mocks.egress(...a) }));
vi.mock('../../../application/llm/tenantProxy', () => ({ byoRoutingOptions: () => ({ byoVendorPriority: ['kimi'] }) }));

import { proxyCompletionOptions } from './proxyCompletionOptions';

const creds = {
  anthropicOAuthToken: 'oauth', openaiCodexAuth: { accessToken: 'c' }, xaiOAuthToken: 'xai',
  vendorKeys: { openai: 'sk' }, configuredProviders: ['openai'], unresolvedReasons: { kimi: 'expired' },
} as unknown as TenantLlmCredentials;

describe('proxyCompletionOptions', () => {
  it('regression: carries every credential and routing input the proxy reads, for ANY completion surface', async () => {
    mocks.overflow.mockResolvedValue(true);
    mocks.egress.mockResolvedValue({ egress: 'host' });
    mocks.funding.mockResolvedValue({ fundingOrder: 'byo_first' });
    const c = { env: {} } as unknown as Context<HonoEnv>;
    const access = { tenantId: 7 } as unknown as TenantAccess;

    const options = await proxyCompletionOptions(c, access, creds, new Set(['openai']), { source: 'x.ts', routingMode: 'auto' });

    expect(options).toMatchObject({
      disablePaidOverflow: true,
      anthropicOAuthToken: 'oauth',
      openaiCodexAuth: { accessToken: 'c' },
      xaiOAuthToken: 'xai',
      tenantVendorKeys: { openai: 'sk' },
      hostEgress: { egress: 'host' },
      byoRouting: { byoVendorPriority: ['kimi'] },
      fundingOrder: 'byo_first',
      byoDiagnostics: { configuredProviders: ['openai'], unresolvedReasons: { kimi: 'expired' } },
    });
    expect(mocks.funding).toHaveBeenCalledWith(c, access, { requested: 'auto', byoConfigured: true, source: 'x.ts' });
  });

  it('omits the requested routing mode when the turn did not choose one', async () => {
    mocks.funding.mockClear();
    await proxyCompletionOptions({ env: {} } as never, { tenantId: 1 } as never, creds, new Set(), { source: 'y.ts' });
    expect(mocks.funding).toHaveBeenCalledWith(expect.anything(), expect.anything(), { byoConfigured: true, source: 'y.ts' });
  });
});
