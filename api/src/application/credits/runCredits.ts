/**
 * What runs have charged so far, in AI credits (`creditsCharged`): the credits the usage-row
 * debit took for the rows stamped with each execution id (the per-row rule is `creditsByKey`).
 */
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { readExecutionUsageRows } from '../llm/executionUsageRows';
import { creditsByKey } from './usageRowsCredits';

/** Credits charged per execution id (an execution with no charged row is absent from the map). */
export async function executionCreditsCharged(
  env: Env | undefined,
  db: Db,
  tenantId: number,
  executionIds: readonly number[],
): Promise<Map<number, number>> {
  if (!env || executionIds.length === 0) return new Map();
  const rows = await readExecutionUsageRows(db, tenantId, executionIds);
  return creditsByKey(env, db, tenantId, rows.map((row) => ({
    key: row.executionId,
    costUsdMillicents: row.costUsdMillicents,
    byo: row.byo,
    surface: row.surface,
  })));
}
