/**
 * The per-attempt side effects every dispatch path shares — cooldown writes, vendor-health
 * clears, and the mid-cascade cooldown re-check. Carved out of `proxyDispatcher`.
 */
import { reportCaughtError, reportedFallback } from '../observability/caughtErrorReporter';
import type { DispatchAttempt, VendorId } from './vendors';
import { loadCooledModelsForVendor, recordFailures } from '../../infrastructure/auth/cooldownStore';
import { isTenantCooled, recordByoCooldown } from './byoCooldown';
import { recordVendorUpstreamFaults, recordVendorUpstreamSuccess } from './vendors/vendorHealth';
import type { ProxyConfig } from './proxyConfig';
import type { ProxyFunding } from './proxyFunding';

export class DispatchAttemptEffects {
  private readonly cfg: ProxyConfig;
  private readonly funding: ProxyFunding;

  constructor(cfg: ProxyConfig, funding: ProxyFunding) {
    this.cfg = cfg;
    this.funding = funding;
  }

  /**
   * Record cooldowns for every failed attempt. Classification (5 min for
   * transient, 30 min for auth) lives in `cooldownStore.classifyFailure`.
   *
   * Awaited (not fire-and-forget): on Cloudflare Workers a `void` promise can
   * be aborted when the request lifecycle ends, leaving the cooldown unwritten.
   * KV writes are ~50–200ms in parallel — only on the failure path — so the
   * extra latency is acceptable in exchange for cooldowns that actually stick.
   */
  async applyCooldowns(
    attempts: ReadonlyArray<DispatchAttempt>,
    retryAfterByModel?: ReadonlyMap<string, number>,
  ): Promise<void> {
    if (attempts.length === 0) return;
    // An attempt that rode the tenant's OWN credential writes NO cooldown: the keyspace is
    // global, so one owner's expired token would bench that model for our shared key and
    // for every other tenant ({@link isOwnerServedVendor}). Their signal is the vendor-health
    // fault below (seed order) plus the per-tenant `providerAuthAlerts` record the gateway
    // route and the daily BYO probe both write.
    const coolable = attempts.filter((a) => !this.funding.isOwnerServedModel(a.model));
    // The OTHER half of the keyspace: an owner-served 429 / rate-limit failure is
    // recorded in the TENANT-scoped BYO store (`byoCooldown.ts`) — benched for THIS
    // tenant's account only, never the shared pool. Without this write the exemption
    // above left a BYO 429 recorded nowhere that outlives the request, so every turn
    // rebuilt the same chain with the throttled model first (chat #168571).
    const byoRateLimited = attempts.filter((a) =>
      this.funding.isOwnerServedModel(a.model) && (a.status === 429 || a.kind === 'rate_limit'));
    // BOTH writes are now GROUPED BY VENDOR rather than issued per attempt. A failed
    // cascade used to fan out 2N parallel KV operations — one `recordFailure` (itself
    // a read + a write) and one vendor-fault read-modify-write per attempt — on a
    // request that had already spent its subrequest budget failing. Grouped, an
    // N-attempt cascade costs one read + one write per distinct vendor.
    await Promise.all([
      recordFailures(this.cfg.env, coolable.map((a) => ({
        vendor: a.vendor, model: a.model, status: a.status, ...(a.error ? { hint: a.error } : {}),
      }))),
      // Independent of the cooldown above: extend the 5xx streak that governs BYO
      // SEED ORDER. Non-5xx statuses are ignored inside, so handing it every attempt
      // is safe — a 429 or an auth failure must not demote a vendor, those are the
      // cooldown store's business. See `vendorHealth` for why the two signals are
      // deliberately separate.
      recordVendorUpstreamFaults(this.cfg.env, attempts.map((a) => ({ vendorId: a.vendor, status: a.status }))),
      // Tenant-scoped benches, one per throttled owner-served model, honouring the
      // provider's own Retry-After hint when it sent one. Never throws (advisory).
      ...byoRateLimited.map((a) => recordByoCooldown(
        this.cfg.env, this.cfg.tenantId, a.vendor, a.model,
        retryAfterByModel?.get(a.model) ?? null,
      )),
    ]);
  }

  /**
   * A mid-cascade cooldown re-check, memoized per DISPATCH.
   *
   * The chain was filtered when it was composed, but a cascade takes seconds — one
   * slow vendor timeout is 15s on its own — and a concurrent request can cool a
   * candidate this one has not reached yet. Without a re-check, the cascade walks
   * into it, spends the timeout, and cools it again.
   *
   * The cost is bounded by the memo, not by the chain length: the store is keyed by
   * vendor now (one composite blob per vendor), and each vendor is read at most once
   * per dispatch. So a 10-candidate cascade across two vendors costs two reads on the
   * failing path and zero on the happy path (the check never fires before the first
   * failure). Owner-served models are re-checked against the TENANT-scoped BYO store
   * instead (`isTenantCooled`) — the global keyspace cannot speak for one tenant's
   * own credential.
   */
  midCascadeCooldownCheck(): (vendor: VendorId, model: string) => Promise<boolean> {
    const seen = new Map<VendorId, Promise<Set<string>>>();
    return async (vendor, model) => {
      // Owner-served models answer to the TENANT-scoped store, through the ONE
      // `isTenantCooled` reader (the same one the seed demotion uses) — never the
      // global keyspace, which cannot speak for one tenant's own credential.
      if (this.funding.isOwnerServedModel(model)) {
        return isTenantCooled(this.cfg.env, this.cfg.tenantId, vendor, model);
      }
      let cooled = seen.get(vendor);
      if (!cooled) {
        // The whole vendor's cooled set in one read — the composite key scheme makes
        // "everything cooled on this vendor" exactly as cheap as "is this one model".
        cooled = loadCooledModelsForVendor(this.cfg.env, vendor).catch(reportedFallback(new Set<string>(), { source: 'application/llm/proxyDispatcher.ts', operation: 'loadCooledModelsForVendor', context: { vendor } }));
        seen.set(vendor, cooled);
      }
      return (await cooled).has(model);
    };
  }

  /**
   * Clear a served vendor's 5xx streak so a recovered account reclaims its lead
   * position on the NEXT request rather than waiting out the health TTL. Cheap: a
   * vendor with no streak recorded exits after one cached read and writes nothing,
   * which is the state of essentially every successful call.
   *
   * Only the vendor that actually SERVED the request is cleared — vendors that
   * failed on the way to it were just recorded as faults by `applyCooldowns`.
   */
  async clearVendorHealth(vendor: VendorId): Promise<void> {
    await recordVendorUpstreamSuccess(this.cfg.env, vendor).catch((error) => { /* advisory */
      reportCaughtError(error, { source: "application/llm/LlmProxyService.ts", operation: "clearVendorHealth" });
    });
  }
}
