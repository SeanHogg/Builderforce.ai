/**
 * The options every completion surface hands `proxyForCompletion`, built ONE way —
 * `/v1/chat/completions` and `/v1/messages` both call it, so a credential, egress or
 * funding-order input added for one can no longer be missed by the other.
 */
import type { Context } from 'hono';
import type { HonoEnv } from '../../../env';
import type { TenantLlmCredentials } from '../../../application/llm/tenantProviderKeyService';
import { untrustedHostReasons } from '../../../application/llm/egressHosts';
import { callingPerson } from '../../../application/llm/gatewayAccessTypes';
import { buildHostEgressForVendors } from '../../../application/llm/hostEgress';
import { byoRoutingOptions } from '../../../application/llm/tenantProxy';
import type { CreditPolicy } from '../../../application/credits/creditPolicy';
import type { TenantAccess } from './access';
import { requestFundingOrder } from './requestFundingOrder';

export async function proxyCompletionOptions(
  c: Context<HonoEnv>,
  access: TenantAccess,
  creds: TenantLlmCredentials,
  byoVendors: ReadonlySet<string>,
  opts: { source: string; routingMode?: 'auto' | 'byo_pool'; creditPolicy: CreditPolicy },
) {
  // The credit policy decides the route: Auto (free vendor tiers only) and no paid
  // overflow whenever the tenant cannot fund a paid call (Free, or a paid plan at zero
  // credits). Funded paid plans keep the paid fallback.
  // Local egress for a vendor whose upstream refuses OUR machine rather than our key
  // (Kimi Code); null when this tenant has no runtime connected that may carry this person's
  // call. When one is online but may not, the skipped provider says so in `unresolvedReasons`.
  const caller = callingPerson(access);
  const hostEgress = await buildHostEgressForVendors(c.env, access.tenantId, caller, byoVendors);
  const hostReasons = hostEgress ? {} : await untrustedHostReasons(c.env, access.tenantId, caller, byoVendors);
  // Free tier first, connected accounts first, or inferred — the ONE rule
  // (`fundingOrder.ts`), read the ONE way (`requestFundingOrder`).
  const fundingOrder = await requestFundingOrder(c, access, {
    ...(opts.routingMode ? { requested: opts.routingMode } : {}),
    byoConfigured: creds.configuredProviders.length > 0,
    source: opts.source,
  });
  return {
    disablePaidOverflow: opts.creditPolicy.disablePaidOverflow,
    autoOnly: opts.creditPolicy.autoOnly,
    anthropicOAuthToken: creds.anthropicOAuthToken,
    openaiCodexAuth: creds.openaiCodexAuth,
    xaiOAuthToken: creds.xaiOAuthToken,
    tenantVendorKeys: creds.vendorKeys,
    hostEgress,
    byoRouting: byoRoutingOptions(creds),
    ...fundingOrder,
    byoDiagnostics: {
      configuredProviders: creds.configuredProviders,
      unresolvedReasons: { ...creds.unresolvedReasons, ...hostReasons },
    },
  };
}
