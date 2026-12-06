/**
 * `llm_usage_log.cost_source` — HOW a row's `cost_usd_millicents` was arrived at (COM-G032).
 *
 *   'estimated' — priced from the catalog at write time (the ordinary case).
 *   'unpriced'  — no price resolved for a platform-funded model that is not free, so the
 *                 recorded 0 means "unknown", not "free" (a catalog outage, an unknown id).
 *
 * Section 8.4 of `docs/specs/zero-cost-platform.md` adds `'billed'` (the provider's own
 * invoiced figure) to this same column; nothing branches on it before then.
 */
import { isFreeModelId } from '@builderforce/model-catalog';
import { tierForModel, vendorForModel, vendorRunsOnDevice } from './vendors';

export type CostSource = 'estimated' | 'unpriced';

/** A model that legitimately costs nothing: a free-tier catalog entry or one on the tenant's own hardware. */
function isFreeToServe(model: string): boolean {
  return isFreeModelId(model) || tierForModel(model) === 'FREE' || vendorRunsOnDevice(vendorForModel(model));
}

/**
 * The source stamped on a row, or `null` when none applies (a BYO row carries no platform
 * token cost, so there is nothing to price). `priced` = a price resolved for the model.
 * PURE.
 */
export function costSourceOf(row: { model: string; byo?: boolean | null }, priced: boolean): CostSource | null {
  if (row.byo) return null;
  return priced || isFreeToServe(row.model) ? 'estimated' : 'unpriced';
}
