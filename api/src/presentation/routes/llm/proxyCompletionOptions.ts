/**
 * The options every completion surface hands `proxyForCompletion`, built ONE way —
 * `/v1/chat/completions` and `/v1/messages` both call it, so a credential, egress or
 * funding-order input added for one can no longer be missed by the other.
 */
import type { Context } from 'hono';
import type { HonoEnv } from '../../../env';
import type { TenantLlmCredentials } from '../../../application/llm/tenantProviderKeyService';
import { buildHostEgressForVendors } from '../../../application/llm/hostEgress';
import { byoRoutingOptions } from '../../../application/llm/tenantProxy';
import { isPaidOverflowExhausted } from '../../../application/llm/gatewayUsageLog';
import type { TenantAccess } from './access';
import { requestFundingOrder } from './requestFundingOrder';

export async function proxyCompletionOptions(
  c: Context<HonoEnv>,
  access: TenantAccess,
  creds: TenantLlmCredentials,
  byoVendors: ReadonlySet<string>,
  opts: { source: string; routingMode?: 'auto' | 'byo_pool' },
) {
  // Close the funded overflow path once the tenant has hit its daily overflow $ cap —
  // the primary pool still runs, only the paid fallback/backstop is disabled.
  const disablePaidOverflow = await isPaidOverflowExhausted(c.env, access);
  // Local egress for a vendor whose upstream refuses OUR machine rather than our key
  // (Kimi Code); null when this tenant has no runtime connected.
  const hostEgress = await buildHostEgressForVendors(c.env, access.tenantId, byoVendors as Set<string>);
  // Free tier first, connected accounts first, or inferred — the ONE rule
  // (`fundingOrder.ts`), read the ONE way (`requestFundingOrder`).
  const fundingOrder = await requestFundingOrder(c, access, {
    ...(opts.routingMode ? { requested: opts.routingMode } : {}),
    byoConfigured: creds.configuredProviders.length > 0,
    source: opts.source,
  });
  return {
    disablePaidOverflow,
    anthropicOAuthToken: creds.anthropicOAuthToken,
    openaiCodexAuth: creds.openaiCodexAuth,
    xaiOAuthToken: creds.xaiOAuthToken,
    tenantVendorKeys: creds.vendorKeys,
    hostEgress,
    byoRouting: byoRoutingOptions(creds),
    ...fundingOrder,
    byoDiagnostics: {
      configuredProviders: creds.configuredProviders,
      unresolvedReasons: creds.unresolvedReasons as Record<string, string>,
    },
  };
}
