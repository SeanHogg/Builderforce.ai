import type { LlmProvider } from './llmProviderCatalog';
import type { ByoUnresolvedReason, TenantLlmCredentials } from './tenantCredentialTypes';
import { unresolvedProviders } from './byoVendorDerivation';

/**
 * The `x-builderforce-byo-unresolved` header value: each unresolved provider as
 * `provider:reason` (e.g. `anthropic:revoked`), comma-separated. Merges any
 * cross-workspace hits (a provider the SAME user connected under a DIFFERENT tenant —
 * reason `other-workspace`) the caller resolved separately. Empty string when nothing
 * is unresolved. The SINGLE encoder both the gateway and its clients agree on.
 */
export function formatByoUnresolvedHeader(
  creds: TenantLlmCredentials,
  otherWorkspace: LlmProvider[] = [],
): string {
  const parts = new Map<string, ByoUnresolvedReason>();
  for (const p of unresolvedProviders(creds)) parts.set(p, creds.unresolvedReasons[p] ?? 'undecryptable');
  // The one reason a provider carries although its credential resolved.
  for (const [p, reason] of Object.entries(creds.unresolvedReasons)) if (reason === 'host_not_trusted') parts.set(p, reason);
  // A provider connected in ANOTHER workspace isn't configured here, so it isn't in
  // `unresolvedProviders`; add it (don't overwrite a same-tenant reason if both apply).
  for (const p of otherWorkspace) if (!parts.has(p)) parts.set(p, 'other-workspace');
  return [...parts].map(([p, reason]) => `${p}:${reason}`).join(',');
}
