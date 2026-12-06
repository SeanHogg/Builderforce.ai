/**
 * The usage rows stamped with a gateway trace id (`llm_usage_log.trace_id`), narrowed to the
 * facts a credit charge is derived from plus the model that served the call. The per-turn
 * sibling of `executionUsageRows.ts`: a chat turn has a trace, not an execution.
 */
import { and, eq, inArray } from 'drizzle-orm';
import type { UsageSurface } from '@builderforce/spend-contract';
import type { Db } from '../../infrastructure/database/connection';
import { llmUsageLog } from '../../infrastructure/database/schema';
import { usageDatabaseOf } from './usageLedger';

export interface TraceUsageRow {
  traceId: string;
  model: string;
  costUsdMillicents: number;
  byo: boolean;
  surface: UsageSurface | null;
  /** Stamped at write time: Auto's free route served it. null on rows written before the stamp. */
  autoRouted: boolean | null;
}

/** Every usage row of these traces in this tenant, in ONE query. Empty input reads nothing. */
export async function readTraceUsageRows(db: Db, tenantId: number, traceIds: readonly string[]): Promise<TraceUsageRow[]> {
  if (traceIds.length === 0) return [];
  const rows = await usageDatabaseOf(db)
    .select({
      traceId: llmUsageLog.traceId,
      model: llmUsageLog.model,
      costUsdMillicents: llmUsageLog.costUsdMillicents,
      byo: llmUsageLog.byo,
      surface: llmUsageLog.surface,
      autoRouted: llmUsageLog.autoRouted,
    })
    .from(llmUsageLog)
    .where(and(eq(llmUsageLog.tenantId, tenantId), inArray(llmUsageLog.traceId, [...traceIds])));
  return rows.flatMap((row) => (row.traceId == null ? [] : [{
    traceId: row.traceId,
    model: row.model,
    costUsdMillicents: row.costUsdMillicents ?? 0,
    byo: row.byo === true,
    surface: (row.surface ?? null) as UsageSurface | null,
    autoRouted: row.autoRouted ?? null,
  }]));
}
