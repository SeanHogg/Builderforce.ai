import { reportedFallback } from '../observability/caughtErrorReporter';
import type { HonoEnv } from '../../env';
import {
  listOpenRouterConnections,
  resolveOpenRouterConnectionKeys,
  connectionModelRefs,
  demoteAlertedConnections,
  type OpenRouterConnection,
} from './openRouterConnectionService';
import { byoVendorIdFor } from './llmProviderCatalog';
import { loadAlertedByoVendors, loadAlertedConnectionIds } from './providerAuthAlerts';
import { loadLowHeadroomVendors } from './providerHeadroom';
import { listProviderModelSelections, type ProviderModelSelections } from './providerModelSelection';
import { byoSelectedModelRefs } from './byoModelRouting';
import {
  OAUTH_CAPABLE_PROVIDERS,
  byoVendorIdsFromSummaries,
  byoVendorPriorityOrder,
  providersFromCredentials,
} from './byoVendorDerivation';
import { resolveAnthropicResolution } from './resolveAnthropicCredential';
import {
  resolveOpenAICodexResolution,
  resolveXaiOAuthResolution,
  resolveKimiOAuthResolution,
} from './resolveSubscriptionOAuth';
import { resolveTenantVendorKeys } from './resolveTenantVendorKeys';
import { listTenantProviderKeys } from './listTenantProviderKeys';
import type {
  AnthropicResolution,
  KimiOAuthResolution,
  OpenAICodexResolution,
  TenantLlmCredentials,
  XaiOAuthResolution,
} from './tenantCredentialTypes';

type Env = HonoEnv['Bindings'];

/** The report details for a best-effort credential read that degrades to "nothing connected". */
const credentialFailure = (read: string, tenantId: number) => ({
  source: 'application/llm/tenantProviderKeyService.ts',
  operation: `resolveTenantLlmCredentials.${read}`,
  context: { tenantId },
});

/**
 * Resolve the Anthropic subscription token, the BYO api-keys, AND the set of
 * configured providers in ONE round-trip (the reads run in parallel). The single
 * entry point for the gateway + cloud completion paths so they don't each duplicate
 * the lookups. Credential decoding is best-effort, while failure to read the
 * authoritative configured-provider list is fatal: silently treating a DB outage as
 * "no BYO account" would spend from the operator pool without telling the tenant.
 * Each configured-but-unresolved provider still shows up in `configuredProviders` (with a
 * configured-but-unresolved provider still shows up in `configuredProviders` (with a
 * WHY in `unresolvedReasons`) so the degrade to the shared pool is never silent.
 */
export async function resolveTenantLlmCredentials(env: Env, tenantId: number): Promise<TenantLlmCredentials> {
  const [anthropicRes, openaiRes, xaiRes, kimiRes, vendorKeys, configured, openRouterConnections, modelSelections] = await Promise.all([
    resolveAnthropicResolution(env, tenantId).catch(reportedFallback({ auth: null } as AnthropicResolution, credentialFailure('anthropic', tenantId))),
    resolveOpenAICodexResolution(env, tenantId).catch(reportedFallback({ auth: null } as OpenAICodexResolution, credentialFailure('openai-codex', tenantId))),
    resolveXaiOAuthResolution(env, tenantId).catch(reportedFallback({ token: null } as XaiOAuthResolution, credentialFailure('xai-oauth', tenantId))),
    resolveKimiOAuthResolution(env, tenantId).catch(reportedFallback({ token: null } as KimiOAuthResolution, credentialFailure('kimi-oauth', tenantId))),
    resolveTenantVendorKeys(env, tenantId),
    listTenantProviderKeys(env, tenantId),
    listOpenRouterConnections(env, tenantId).catch(reportedFallback([] as OpenRouterConnection[], credentialFailure('openrouter-connections', tenantId))),
    // Cached, and advisory: an unreadable selection degrades to each provider's default
    // flagship — the routing that existed before selections did — never to a failed call.
    listProviderModelSelections(env, tenantId).catch(reportedFallback({} as ProviderModelSelections, credentialFailure('model-selections', tenantId))),
  ]);
  // A connected Kimi SUBSCRIPTION becomes the `kimi` vendor key. Kimi's OAuth access
  // token is a plain Bearer against the same endpoint an api key would have used, so
  // delivering it here — rather than as another threaded field — is what lets every
  // downstream consumer (dispatch, the local-egress relay, the health probe) treat the
  // two connection styles identically. `resolveTenantVendorKeys` only reads api-key rows,
  // so there is nothing to overwrite: a tenant has one or the other, never both.
  if (kimiRes.token) vendorKeys.kimi = kimiRes.token;
  // Decrypt the connections' OWN OpenRouter keys only when the (cached) metadata says at least
  // one exists — a tenant with no keyed connection never pays for that read, and neither does
  // one with no connections at all.
  const openRouterModelKeys = openRouterConnections.some((c) => c.hasKey)
    ? await resolveOpenRouterConnectionKeys(env, tenantId).catch(reportedFallback({}, credentialFailure('openrouter-connection-keys', tenantId)))
    : {};
  const anthropicOAuthToken = anthropicRes.auth?.mode === 'oauth' ? anthropicRes.auth.accessToken : null;
  const creds: TenantLlmCredentials = {
    openRouterConnections,
    openRouterModelKeys,
    anthropicOAuthToken,
    openaiCodexAuth: openaiRes.auth,
    xaiOAuthToken: xaiRes.token,
    vendorKeys,
    // `configured` is already ordered by tenant-set precedence (listTenantProviderKeys),
    // so both the provider list and the vendor-priority order read straight off it.
    configuredProviders: configured.map((p) => p.provider),
    unresolvedReasons: {},
    vendorPriority: byoVendorPriorityOrder(configured),
    // Filled in below — the alert read needs the vendor ids this object derives.
    alertedVendors: [],
    providerPriorities: configured.map((p) => ({
      vendor: byoVendorIdFor(p.provider, p.authType),
      priority: p.priority,
    })),
  };
  // Attach a reason to each configured-but-unusable provider: Anthropic gets the precise
  // reason from its resolver; an api-key provider that's configured but decrypted to
  // nothing is `undecryptable` (the only api-key failure mode `resolveTenantVendorKeys`
  // can hit). Computed against the resolved (usable) set so a working provider is skipped.
  const usable = new Set(providersFromCredentials(creds));
  // Each provider's SELECTED models (1165) as tenant-keyed refs by dispatch vendor. They join
  // the OpenRouter refs as REGISTERED models: a deliberate pick on the tenant's own list is a
  // valid explicit pin even when the curated catalog never listed it.
  creds.byoSelectedModels = byoSelectedModelRefs(configured, modelSelections);
  creds.registeredModels = [
    ...connectionModelRefs(openRouterConnections),
    ...Object.values(creds.byoSelectedModels).flat(),
  ];
  // Which of the tenant's OWN vendors are known-broken right now. Resolved HERE, where
  // `tenantId` is already in scope and every consumer of `vendorPriority` picks it up
  // for free, rather than at each of the five seams that thread routing options — the
  // cycle that used to block this is gone (the provider catalog is a leaf now).
  // Degrades to "none alerted": failing to read a warning must never demote a working
  // account, which would be a worse failure than the one this prevents.
  // An account that is about to run out is demoted the same way (`providerHeadroom.ts`):
  // its own headers said it is past 90% of a window, so it stops leading until the window
  // resets instead of leading until it refuses a turn.
  const byoVendorIds = byoVendorIdsFromSummaries(configured);
  // The same for OpenRouter connections: one the gateway has seen refused (401/403, or a
  // key that will not apply) moves behind every healthy account instead of leading each
  // request with a dead attempt (VS Code chat #6: ~1,770 such attempts in one night).
  const [alerted, lowHeadroom, alertedConnections] = await Promise.all([
    loadAlertedByoVendors(env, tenantId, byoVendorIds).catch(reportedFallback(new Set<string>(), credentialFailure('alerted-vendors', tenantId))),
    loadLowHeadroomVendors(env, tenantId, byoVendorIds),
    loadAlertedConnectionIds(env, tenantId, openRouterConnections.map((c) => c.id)),
  ]);
  creds.alertedVendors = [...new Set([...alerted, ...lowHeadroom])];
  if (alertedConnections.size) creds.openRouterConnections = demoteAlertedConnections(openRouterConnections, alertedConnections);
  const usableProviderRanks = configured
    .filter((p) => usable.has(p.provider))
    .map((p) => p.priority ?? Number.POSITIVE_INFINITY);
  const leadingConnection = openRouterConnections.find((c) => !alertedConnections.has(c.id));
  const connectionRank = leadingConnection?.priority ?? Number.POSITIVE_INFINITY;
  const providerRank = usableProviderRanks.length
    ? Math.min(...usableProviderRanks)
    : Number.POSITIVE_INFINITY;
  if (leadingConnection && (usableProviderRanks.length === 0 || connectionRank < providerRank)) {
    creds.preferredOpenRouterModel = connectionModelRefs([leadingConnection])[0];
  }
  const storedAuthTypes = new Map(configured.map((p) => [p.provider, p.authType]));
  for (const p of creds.configuredProviders) {
    if (usable.has(p)) continue;
    // A row stored as a SUBSCRIPTION for a provider with no OAuth resolver is skipped by
    // `resolveTenantVendorKeys` (api-key rows only) and has no resolver to report a reason,
    // so the old catch-all blamed the ciphertext. It reads fine — the auth TYPE is wrong.
    if (storedAuthTypes.get(p) === 'oauth' && !OAUTH_CAPABLE_PROVIDERS.has(p)) {
      creds.unresolvedReasons[p] = 'unsupported-auth';
      continue;
    }
    creds.unresolvedReasons[p] = p === 'anthropic'
      ? (anthropicRes.reason ?? 'undecryptable')
      : p === 'openai' ? (openaiRes.reason ?? 'undecryptable')
      : p === 'xai' ? (xaiRes.reason ?? 'undecryptable') : 'undecryptable';
  }
  return creds;
}
