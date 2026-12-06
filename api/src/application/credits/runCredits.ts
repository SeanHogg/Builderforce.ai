/**
 * What runs have charged so far, in AI credits (`creditsCharged`): the credits the usage-row
 * debit took for the rows stamped with each execution id.
 *
 * Each row goes through `creditsChargedFor`, the SAME pure rule the debit applies, one row at
 * a time (a debit rounds per row, so summing a cost first would disagree with the wallet). An
 * unmetered tenant (superadmin / unlimited override) was charged nothing, so it reads 0.
 */
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { effectivePlanOf, loadTenantPlanRow } from '../tenant/tenantPlanSnapshot';
import { readExecutionUsageRows } from '../llm/executionUsageRows';
import { creditsChargedFor, isOwnMachineSurface, tenantIsUnmetered } from './usageCreditDebit';

/** Credits charged per execution id (an execution with no charged row is absent from the map). */
export async function executionCreditsCharged(
  env: Env | undefined,
  db: Db,
  tenantId: number,
  executionIds: readonly number[],
): Promise<Map<number, number>> {
  const charged = new Map<number, number>();
  // No worker env means no plan or superadmin read: say nothing rather than guess a figure.
  if (!env || executionIds.length === 0) return charged;
  const rows = await readExecutionUsageRows(db, tenantId, executionIds);
  if (rows.length === 0) return charged;

  const planRow = await loadTenantPlanRow(env, tenantId, db);
  if (await tenantIsUnmetered(db, env, tenantId, planRow?.tenantUsageOverride ?? null)) return charged;
  const plan = effectivePlanOf(planRow);

  for (const row of rows) {
    const credits = creditsChargedFor({
      plan,
      vendorCostMillicents: row.costUsdMillicents,
      byoFunded: row.byo,
      freeRoute: false,
      ownMachine: isOwnMachineSurface(row.surface),
    });
    if (credits > 0) charged.set(row.executionId, (charged.get(row.executionId) ?? 0) + credits);
  }
  return charged;
}
