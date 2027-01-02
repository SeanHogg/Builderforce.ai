import { consumptionApi, type ConsumptionSnapshot, type PlanFeatureKey } from '@/lib/builderforceApi';
import { createSharedResource } from '@/lib/useSharedResource';

/**
 * Shared month-to-date consumption snapshot hook (DRY) — the single fetch behind
 * every plan/usage surface (the sidebar <UsageMeter/>, the dashboard AI-usage
 * tile, the insights header, the Brain header's <PlanBadge/>), so none of them
 * re-implements the gating/fetch and all read the SAME snapshot. Returns null
 * until there's a tenant session and a successful fetch (the endpoint is
 * all-members, so no role gate here — capping is on processing, not visibility).
 *
 * Several of these surfaces mount together (sidebar meter + dashboard tile + a Brain
 * drawer), and the plan changes on a billing event rather than per render — so
 * without the shared resource, one page load fired N identical requests. The TTL mirrors
 * the server's own 60s cache on `GET /api/consumption`, and invalidation is simply
 * expiry plus the explicit {@link invalidateConsumption} after an upgrade click.
 */
const consumption = createSharedResource<ConsumptionSnapshot>({
  cacheKey: 'consumption:snapshot',
  ttlMs: 60_000,
  fetcher: () => consumptionApi.get(),
});

/**
 * Imperative read of the shared snapshot, for non-render callers (e.g. building a
 * diagnostics report on a button click). Same cache + coalescing as the hook, so
 * a click usually costs no request at all and can never disagree with what the
 * rendered surfaces show.
 */
export const fetchConsumptionSnapshot = consumption.fetchShared;

/** Drop the cached snapshot so the next read re-fetches — call after an upgrade
 *  click, since the user may come back on a different tier or allowance. */
export const invalidateConsumption = consumption.invalidate;

export const useConsumption = (): ConsumptionSnapshot | null => consumption.use().data;

/**
 * The SERVER's verdict on one plan feature: true, false, or null while the snapshot
 * is still loading (or unavailable). Callers treat null as "don't decide yet", so a
 * slow read neither locks a paid feature nor flashes an upsell at a paying tenant.
 * Read from the shared snapshot, so it costs no extra request.
 */
export function usePlanFeature(feature: PlanFeatureKey): boolean | null {
  return useConsumption()?.features?.entitled?.[feature] ?? null;
}
