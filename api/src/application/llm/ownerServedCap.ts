/**
 * The per-vendor attempt cap for OWNER-SERVED models in a candidate chain — split out of
 * `proxySeed.ts`, which composes the chain this bounds.
 */
import { vendorForModel, type VendorId } from './vendors';

/**
 * The most models ONE owner-served vendor contributes to a chain, strict BYO or not.
 *
 * Owner-served models are exempt from the cooldown keyspace (`isOwnerServedVendor`) and
 * from the free cap (`OWNER_SERVED_TIER`), so nothing else bounds them: a connected vendor
 * that is DOWN (an Ollama Cloud outage, a revoked key) would otherwise be walked model by
 * model — every one of its pool models a doomed attempt, each spending a subrequest and a
 * timeout — before the chain reached anything that could answer. Three is enough to ride
 * out one model being unavailable on a healthy account and short enough that a dead
 * account costs three attempts, not the whole catalog. Earlier positions win: the cap
 * keeps the vendor's FIRST models in chain order (the tenant's own ranking / the pin).
 */
export const OWNER_SERVED_VENDOR_ATTEMPT_CAP = 3;

/** Keep at most {@link OWNER_SERVED_VENDOR_ATTEMPT_CAP} owner-served models per vendor,
 *  in chain order. Models the operator funds are untouched (their cooldowns bound them). */
export function capOwnerServedPerVendor(chain: readonly string[], ownerServed: (model: string) => boolean): string[] {
  const used = new Map<VendorId, number>();
  return chain.filter((model) => {
    if (!ownerServed(model)) return true;
    const vendor = vendorForModel(model);
    const n = used.get(vendor) ?? 0;
    if (n >= OWNER_SERVED_VENDOR_ATTEMPT_CAP) return false;
    used.set(vendor, n + 1);
    return true;
  });
}
