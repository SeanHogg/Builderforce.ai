/**
 * MK-09-W6 — whether an opened pull request merges cleanly against its base.
 * Recorded on the execution payload (`prMergeability`) when finalize opens or adopts a PR.
 */
import { eq, isNull } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import { executions } from '../../infrastructure/database/schema';
import { scopedToTenant } from '../../infrastructure/database/tenantScope';
import { reportCaughtError } from '../observability/caughtErrorReporter';

export interface PrMergeabilityRecord {
  mergeable: boolean | null;
  mergeableState: string | null;
  /** True only when the provider says the head merges against the base. Unknown is not clean. */
  mergesCleanly: boolean;
}

const CONFLICTED = new Set(['dirty', 'conflicted', 'conflicting']);

export function mergeabilityRecord(detail: {
  mergeable: boolean | null;
  mergeableState: string | null;
}): PrMergeabilityRecord {
  const state = detail.mergeableState;
  const mergesCleanly = detail.mergeable === true && !(state != null && CONFLICTED.has(state));
  return { mergeable: detail.mergeable, mergeableState: state, mergesCleanly };
}

export function withPrMergeability(payload: string | null | undefined, record: PrMergeabilityRecord): string {
  let obj: Record<string, unknown> = {};
  if (payload) {
    try {
      const parsed = JSON.parse(payload) as unknown;
      if (parsed && typeof parsed === 'object') obj = parsed as Record<string, unknown>;
    } catch (error) {
      // A non-JSON payload is replaced by the stamp — reported, since it means the run's payload was already corrupt.
      reportCaughtError(error, { source: 'application/runtime/prMergeability.ts', operation: 'withPrMergeability', level: 'warning' });
    }
  }
  obj.prMergeability = record;
  return JSON.stringify(obj);
}

export function parsePrMergeability(payload: string | null | undefined): PrMergeabilityRecord | null {
  if (!payload) return null;
  try {
    const raw = (JSON.parse(payload) as { prMergeability?: PrMergeabilityRecord }).prMergeability;
    if (!raw || typeof raw !== 'object') return null;
    return mergeabilityRecord({
      mergeable: typeof raw.mergeable === 'boolean' ? raw.mergeable : null,
      mergeableState: typeof raw.mergeableState === 'string' ? raw.mergeableState : null,
    });
  } catch {
    return null;
  }
}

/** Persist the advisory stamp without overwriting a simultaneous payload update. */
export async function stampExecutionPrMergeability(
  db: Db, tenantId: number, executionId: number, record: PrMergeabilityRecord,
): Promise<void> {
  const run = scopedToTenant(executions, tenantId, eq(executions.id, executionId));
  for (let attempt = 0; attempt < 3; attempt++) {
    const [row] = await db.select({ payload: executions.payload }).from(executions).where(run).limit(1);
    if (!row) return;
    const [updated] = await db.update(executions).set({ payload: withPrMergeability(row.payload, record) })
      .where(scopedToTenant(executions, tenantId, eq(executions.id, executionId),
        row.payload == null ? isNull(executions.payload) : eq(executions.payload, row.payload)))
      .returning({ id: executions.id });
    if (updated) return;
  }
  throw new Error('Execution payload changed during the pull request mergeability update');
}
