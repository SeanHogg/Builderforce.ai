import { reportCaughtError } from '../observability/caughtErrorReporter';
/**
 * Read-side use cases over the BYO auth-alert store that routing and the usage ledger call:
 * which of a tenant's accounts are known-broken (to demote), and clearing a stale warning
 * after a real success. Carved out of `providerAuthAlerts`.
 */
import { isSupportedProvider, type LlmProvider } from './llmProviderCatalog';
import { providerForVendor } from './providerAuthAlertClassifier';
import {
  clearProviderAuthAlert,
  loadConnectionAuthAlert,
  loadProviderAuthAlert,
  type ProviderAuthAlertEnv,
} from './providerAuthAlertStore';

/**
 * Clear a stale provider warning after a real BYO completion succeeds.
 *
 * Capacity limits are normally temporary (MiniMax's rolling session allowance is a
 * representative case). The cooldown store already opens a half-open retry window; once
 * that retry succeeds, keeping the old "usage depleted" alert until tomorrow's health
 * sweep would report the opposite of what routing just observed. Usage recording is the
 * canonical successful-completion path, so it calls this helper with the resolved vendor.
 * Unknown/operator vendors deliberately no-op.
 */
export async function clearProviderAuthAlertAfterByoSuccess(
  env: ProviderAuthAlertEnv,
  tenantId: number,
  vendorId: string,
): Promise<void> {
  // The ledger normally passes its already-normalized `byoProvider` (for example
  // `google`, not gateway vendor `googleai`); direct callers may pass either shape.
  const provider = isSupportedProvider(vendorId) ? vendorId : providerForVendor(vendorId);
  if (provider) await clearProviderAuthAlert(env, tenantId, provider);
}

/**
 * The tenant's OpenRouter connections currently KNOWN-BROKEN — the connection twin of
 * {@link loadAlertedByoVendors}, read for the same reason: so a dead connection stops
 * leading the seed. Same contract: cached per connection, demote never remove, and an
 * unreadable alert degrades to "healthy".
 */
export async function loadAlertedConnectionIds(
  env: ProviderAuthAlertEnv,
  tenantId: number,
  connectionIds: Iterable<number>,
): Promise<Set<number>> {
  const ids = [...new Set(connectionIds)];
  if (ids.length === 0) return new Set();
  const alerted = await Promise.all(ids.map(async (id) => {
    try {
      return (await loadConnectionAuthAlert(env, tenantId, id)) ? [id] : [];
    } catch (error) {
      reportCaughtError(error, { source: 'application/llm/providerAuthAlerts.ts', operation: 'loadAlertedConnectionIds' });
      return [];
    }
  }));
  return new Set(alerted.flat());
}

/**
 * The gateway vendor ids a tenant's OWN accounts are currently KNOWN-BROKEN on.
 *
 * This is the read that closes the "a dead account still leads the seed" gap. A
 * workspace with two connected providers, one of which returned 401 an hour ago,
 * otherwise leads every single request with the dead one, burns an upstream
 * attempt, and fails over to the healthy one — for as long as the owner takes to
 * notice. Routing already has a slot for exactly this shape (`byoAutoSeedModels`'s
 * `demotedVendors`), but the store behind it is keyed by VENDOR ALONE and so cannot
 * speak for one owner's account; these alerts are keyed per tenant + provider and
 * can.
 *
 * DEMOTE, NEVER REMOVE — which is why this returns a set for the demotion sort
 * rather than a filter. A `capacity` alert self-heals the moment the account's
 * billing period rolls over, and dropping the vendor outright would silently move
 * the funding source from the tenant's own account to the shared pool.
 *
 * Reads are per-provider and cached (`loadProviderAuthAlert` → `getOrSetCached`,
 * 60s), so the common healthy case is one L1 hit per provider and the whole call
 * collapses to nothing measurable. An unreadable alert degrades to "healthy":
 * failing to read a warning must never remove a working vendor from the seed.
 */
export async function loadAlertedByoVendors(
  env: ProviderAuthAlertEnv,
  tenantId: number,
  vendorIds: Iterable<string>,
): Promise<Set<string>> {
  const vendors = [...new Set(vendorIds)];
  if (vendors.length === 0) return new Set();
  // One read PER PROVIDER, not per vendor: `openai` and `openai-codex` are two
  // dispatch vendors for one connected account and share a single alert key.
  const byProvider = new Map<LlmProvider, string[]>();
  for (const vendorId of vendors) {
    const provider = providerForVendor(vendorId);
    if (!provider) continue; // operator-pool vendor — no tenant owns it
    byProvider.set(provider, [...(byProvider.get(provider) ?? []), vendorId]);
  }
  if (byProvider.size === 0) return new Set();

  const alerted = await Promise.all(
    [...byProvider].map(async ([provider, ids]) => {
      const alert = await loadProviderAuthAlert(env, tenantId, provider).catch(() => null);
      return alert ? ids : [];
    }),
  );
  return new Set(alerted.flat());
}
