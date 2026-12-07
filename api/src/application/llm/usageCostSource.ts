/**
 * `llm_usage_log.cost_source` — HOW a row's `cost_usd_millicents` was arrived at (COM-G032).
 *
 *   'billed'    — the vendor's own invoiced figure for the call (OpenRouter `usage.cost`, requested
 *                 with `usage: { include: true }`), read from the response. What we actually pay.
 *   'estimated' — priced from the catalog at write time (a vendor that reports no cost).
 *   'unpriced'  — no price resolved for a platform-funded model that is not free, so the
 *                 recorded 0 means "unknown", not "free" (a catalog outage, an unknown id).
 *
 * The API wallet (`apiWallet/`) debits from this recorded cost, so `billed` is what a pass-through
 * call's price is built on.
 */
import { isFreeModelId } from '@builderforce/model-catalog';
import { MILLICENTS_PER_USD } from '@builderforce/spend-contract';
import { tierForModel, vendorForModel, vendorRunsOnDevice } from './vendors';

type CostSource = 'billed' | 'estimated' | 'unpriced';

/** A model that legitimately costs nothing: a free-tier catalog entry or one on the tenant's own hardware. */
function isFreeToServe(model: string): boolean {
  return isFreeModelId(model) || tierForModel(model) === 'FREE' || vendorRunsOnDevice(vendorForModel(model));
}

/**
 * The vendor-billed cost of a call in millicents, or `null` when the vendor reported none (or the
 * tenant's own key paid, so there is no platform cost to record). USD from the wire, rounded to a
 * whole millicent. PURE.
 */
export function billedCostMillicents(usage: { billedCostUsd?: number | null }, byo: boolean): number | null {
  if (byo) return null;
  const usd = usage.billedCostUsd;
  if (typeof usd !== 'number' || !Number.isFinite(usd) || usd < 0) return null;
  return Math.round(usd * MILLICENTS_PER_USD);
}

/**
 * The source stamped on a row, or `null` when none applies (a BYO row carries no platform
 * token cost, so there is nothing to price). `priced` = a price resolved for the model;
 * `billed` = the cost came from the vendor's own figure. PURE.
 */
export function costSourceOf(row: { model: string; byo?: boolean | null }, priced: boolean, billed = false): CostSource | null {
  if (row.byo) return null;
  if (billed) return 'billed';
  return priced || isFreeToServe(row.model) ? 'estimated' : 'unpriced';
}
