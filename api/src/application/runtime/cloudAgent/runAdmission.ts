/**
 * The stored facts a cloud run is admitted on: its `executions` row and its ticket's, read in ONE statement when the host
 * opens. The write scope, the submitter's usage-limit exemption, the run's token cap and the ticket's action type each need
 * one column of these two rows, so the host reads them once and hands the row to each.
 */
import { ticketRepoColumns, type TicketRepoRow } from '../../repos/resolveDefaultRepo';
import { scopedToTenant } from '../../../infrastructure/database/tenantScope';
import { and, eq, sql } from 'drizzle-orm';
import { runBindingQuery, type RunBinding } from '../../agentIdentity/agentRunIdentity';
import type { Db } from '../../../infrastructure/database/connection';
import { executions, tasks } from '../../../infrastructure/database/schema';

export interface RunAdmission {
  tenantId: number;
  executionId: number;
  /** Tenant-scoped database snapshot for this tick only. Never restored from a checkpoint. */
  binding: RunBinding | null;
  /** The dispatch payload (write paths, containment limits). */
  payload: string | null;
  /** Who dispatched the run: `user:<id>`, or a machine label. */
  submittedBy: string | null;
  /** `tasks.write_paths`: the ticket's own write scope. */
  taskWritePaths: unknown;
  /** `tasks.action_type`: null until the ticket is classified. */
  taskActionType: string | null;
  ticket: TicketRepoRow | null;
}

/** Throws when the execution row is missing: a run whose scope cannot be read must not start unscoped. */
export async function loadRunAdmission(db: Db, tenantId: number, executionId: number): Promise<RunAdmission> {
  const [row] = await db
    .select({
      payload: executions.payload, submittedBy: executions.submittedBy, taskWritePaths: tasks.writePaths,
      taskActionType: tasks.actionType, ticket: ticketRepoColumns,
      binding: sql<RunBinding | null>`(${runBindingQuery(db, tenantId, executionId)})`,
    })
    .from(executions)
    .leftJoin(tasks, scopedToTenant(tasks, tenantId, eq(tasks.id, executions.taskId)))
    .where(and(eq(executions.id, executionId), eq(executions.tenantId, tenantId)))
    .limit(1);
  if (!row) throw new Error(`Cannot resolve the write scope: execution ${executionId} not found in tenant ${tenantId}`);
  return { tenantId, executionId, ...row };
}
