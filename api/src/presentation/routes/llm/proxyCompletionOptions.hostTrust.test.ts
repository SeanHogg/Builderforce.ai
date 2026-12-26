/** A completion asks for a host as the person making it, and says why when no host online may carry the call. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TenantLlmCredentials } from '../../../application/llm/tenantProviderKeyService';
import type { CreditPolicy } from '../../../application/credits/creditPolicy';

const mocks = vi.hoisted(() => ({ egress: vi.fn(), reasons: vi.fn() }));
vi.mock('./requestFundingOrder', () => ({ requestFundingOrder: async () => ({}) }));
vi.mock('../../../application/llm/hostEgress', () => ({ buildHostEgressForVendors: mocks.egress }));
vi.mock('../../../application/llm/egressHosts', () => ({ untrustedHostReasons: mocks.reasons }));
vi.mock('../../../application/llm/tenantProxy', () => ({ byoRoutingOptions: () => ({}) }));

import { proxyCompletionOptions } from './proxyCompletionOptions';

const creds = { vendorKeys: {}, configuredProviders: ['kimi', 'openai'], unresolvedReasons: { openai: 'expired' } } as unknown as TenantLlmCredentials;
const vendors = new Set(['kimi-code']);
const env = {};
const run = (access: object) => proxyCompletionOptions(
  { env } as never, { tenantId: 7, ...access } as never, creds, vendors, { source: 'f.ts', creditPolicy: {} as CreditPolicy },
);

beforeEach(() => {
  vi.resetAllMocks();
  mocks.egress.mockResolvedValue(null);
  mocks.reasons.mockResolvedValue({ kimi: 'host_not_trusted' });
});

describe('the host a completion may use', () => {
  it('regression: is chosen for the signed-in person, and for nobody on a call with a hand-made API key', async () => {
    await run({ userId: 'u1', tenantApiKeyId: null });
    expect(mocks.egress).toHaveBeenLastCalledWith(env, 7, 'u1', vendors);
    await run({ userId: 'u1', tenantApiKeyId: 'k1', tenantApiKeyClient: null });
    expect(mocks.egress).toHaveBeenLastCalledWith(env, 7, null, vendors);
  });

  it("regression: is chosen for the person whose editor sent its own sign-in key", async () => {
    await run({ userId: 'u1', tenantApiKeyId: 'k1', tenantApiKeyClient: 'vscode' });
    expect(mocks.egress).toHaveBeenLastCalledWith(env, 7, 'u1', vendors);
  });

  it('regression: a provider skipped for want of a trusted host is reported beside the other skipped ones', async () => {
    expect((await run({ userId: 'u1' })).byoDiagnostics.unresolvedReasons).toEqual({ openai: 'expired', kimi: 'host_not_trusted' });
  });

  it('a host that may carry the call costs no second look', async () => {
    mocks.egress.mockResolvedValue({ egress: 'host' });
    expect((await run({ userId: 'u1' })).byoDiagnostics.unresolvedReasons).toEqual({ openai: 'expired' });
    expect(mocks.reasons).not.toHaveBeenCalled();
  });
});
