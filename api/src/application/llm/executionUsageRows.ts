/**
 * The usage rows stamped with an execution id, narrowed to the facts a credit charge is
 * derived from (cost, BYO, surface). The ledger owns these reads (`usageQuery.ts` is the
 * aggregate half); this is the per-row half, so a caller can apply the SAME per-row charge
 * rule the debit applies instead of summing a cost and rounding once.
 */
import { and, eq, inArray } from 'drizzle-orm';
import type { UsageSurface } from '@builderforce/spend-contract';
import type { Db } from '../../infrastructure/database/connection';
import { llmUsageLog } from '../../infrastructure/database/schema';
import { usageDatabaseOf } from './usageLedger';

export interface ExecutionUsageRow {
  executionId: number;
  costUsdMillicents: number;
  byo: boolean;
  surface: UsageSurface | null;
}

/** Every usage row of these executions in this tenant. Empty input reads nothing. */
export async function readExecutionUsageRows(db: Db, tenantId: number, executionIds: readonly number[]): Promise<ExecutionUsageRow[]> {
  const ids = executionIds.filter((id) => Number.isFinite(id));
  if (ids.length === 0) return [];
  const rows = await usageDatabaseOf(db)
    .select({
      executionId: llmUsageLog.executionId,
      costUsdMillicents: llmUsageLog.costUsdMillicents,
      byo: llmUsageLog.byo,
      surface: llmUsageLog.surface,
    })
    .from(llmUsageLog)
    .where(and(eq(llmUsageLog.tenantId, tenantId), inArray(llmUsageLog.executionId, [...ids])));
  return rows.flatMap((row) => (row.executionId == null ? [] : [{
    executionId: row.executionId,
    costUsdMillicents: row.costUsdMillicents ?? 0,
    byo: row.byo === true,
    surface: (row.surface ?? null) as UsageSurface | null,
  }]));
}
