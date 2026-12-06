/**
 * backlogDispositionSweep — the scheduled entry for PRD 23's backlog pass. DRY-RUN ONLY:
 * it refreshes the pending `ticket_dispositions` proposals for every workspace that has a
 * manager config and never calls the apply step (that is superadmin-triggered, see
 * `presentation/routes/backlogDispositionRoutes.ts`).
 */
import { sql } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import { projectManagerConfigs } from '../../infrastructure/database/schema';
import { eachRow } from '../operations/eachRow';
import { BATCH_SIZES } from '../operations/batchSizes';
import { runBacklogDispositionPass } from './backlogDispositionPass';

export interface BacklogSweepResult {
  tenants: number;
  considered: number;
  written: number;
  /** Workspaces beyond the batch, left for the next run (they sort after the ones refreshed). */
  pending: number;
}

/** `opts.batchSize`: workspaces refreshed per run; the rest are reported as `pending`. */
export async function runBacklogDispositionSweep(
  db: Db,
  opts: { batchSize?: number } = {},
): Promise<BacklogSweepResult> {
  const batchSize = opts.batchSize ?? BATCH_SIZES['backlog-disposition'];
  const out: BacklogSweepResult = { tenants: 0, considered: 0, written: 0, pending: 0 };
  // One row past the batch tells us whether the bound truncated, without a second query when it did not.
  const found = await db.selectDistinct({ tenantId: projectManagerConfigs.tenantId }).from(projectManagerConfigs)
    .orderBy(sql`${projectManagerConfigs.tenantId}`).limit(batchSize + 1);
  const tenants = found.slice(0, batchSize);
  if (found.length > batchSize) {
    const [total] = await db
      .select({ n: sql<number>`count(distinct ${projectManagerConfigs.tenantId})::int` })
      .from(projectManagerConfigs);
    out.pending = Math.max(0, (total?.n ?? found.length) - batchSize);
  }
  await eachRow(
    tenants,
    {
      source: 'application/manager/backlogDispositionSweep.ts',
      operation: 'runBacklogDispositionSweep',
      describe: ({ tenantId }) => ({ tenantId }),
    },
    async ({ tenantId }) => {
      const r = await runBacklogDispositionPass(db, { tenantId });
      out.tenants++;
      out.considered += r.considered;
      out.written += r.written;
    },
  );
  return out;
}
