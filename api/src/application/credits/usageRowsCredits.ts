/**
 * Credits the usage-row debit took, summed per caller-chosen key (an execution id, a turn's
 * trace id): the ONE place a set of `llm_usage_log` rows becomes `creditsCharged`.
 *
 * Each row goes through `creditsChargedFor`, the SAME pure rule the debit applies, one row at
 * a time (a debit rounds per row, so summing a cost first would disagree with the wallet). An
 * unmetered tenant (superadmin / unlimited override) was charged nothing, so it reads empty.
 */
import type { UsageSurface } from '@builderforce/spend-contract';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { effectivePlanOf, loadTenantPlanRow } from '../tenant/tenantPlanSnapshot';
import { creditsChargedFor, isOwnMachineSurface, tenantIsUnmetered } from './usageCreditDebit';

/** A usage row narrowed to what a charge is derived from, tagged with the key it sums under. */
export interface ChargeableUsageRow<K> {
  key: K;
  costUsdMillicents: number;
  byo: boolean;
  surface: UsageSurface | null;
  /** Served by Auto (free vendor tiers only): charged nothing whatever the recorded cost. */
  freeRoute?: boolean;
}

/** Credits charged per key (a key with no charged row is absent from the map). */
export async function creditsByKey<K>(
  env: Env | undefined,
  db: Db,
  tenantId: number,
  rows: readonly ChargeableUsageRow<K>[],
): Promise<Map<K, number>> {
  const charged = new Map<K, number>();
  // No worker env means no plan or superadmin read: say nothing rather than guess a figure.
  if (!env || rows.length === 0) return charged;

  const planRow = await loadTenantPlanRow(env, tenantId, db);
  if (await tenantIsUnmetered(db, env, tenantId, planRow?.tenantUsageOverride ?? null)) return charged;
  const plan = effectivePlanOf(planRow);

  for (const row of rows) {
    const credits = creditsChargedFor({
      plan,
      vendorCostMillicents: row.costUsdMillicents,
      byoFunded: row.byo,
      freeRoute: row.freeRoute === true,
      ownMachine: isOwnMachineSurface(row.surface),
    });
    if (credits > 0) charged.set(row.key, (charged.get(row.key) ?? 0) + credits);
  }
  return charged;
}
