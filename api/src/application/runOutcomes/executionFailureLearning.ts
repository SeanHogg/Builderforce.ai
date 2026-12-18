/**
 * MEM-08 — execution failures feed the learning review queue, once they are REMEDIATED.
 *
 * A fresh failure is unresolved and teaches nothing yet (so this never hooks the terminal
 * failure itself). It becomes a lesson when a later run of the SAME task completes VERIFIED:
 * after MEM-07 learns that verified completion (`outcomeLearningSeams.ts`), the task's FAILED
 * executions since its previous COMPLETED one are the failures that run remediated. Each is
 * queued as ONE candidate keyed on the failed execution (`executionFailureLearningMemoryKey`):
 * its redacted error message, with the verified run as the remediation, through the same
 * failure-closure rules an incident goes through (`domain/incident/failureLearning.ts`).
 *
 *   - Tenant-scoped and bounded: at most {@link MAX_REMEDIATED_FAILURES} live, top-level
 *     failures of one task in one tenant.
 *   - Replay-safe: a failed execution's key finds its candidate (or its published fact), and
 *     MEM-07 only calls this when it LEARNED — a replayed completion is a duplicate and never
 *     gets here.
 */
import { desc, eq, gt, lt, type SQL } from 'drizzle-orm';
import { executions } from '../../infrastructure/database/schema';
import { scopedToTenant } from '../../infrastructure/database/tenantScope';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { ExecutionStatus } from '../../domain/shared/types';
import type { FailureClosure } from '../../domain/incident/failureLearning';
import { liveExecution } from '../rehearsal/executionMode';
import { learningQueueFor, queueFailureLearning, type LearningQueuePort } from '../llm/evermindLearningQueue';

/** Failures one verified run is credited with remediating. */
export const MAX_REMEDIATED_FAILURES = 5;

/** A failed execution of the task, as the queue reads it. */
export interface FailedExecution {
  id: number;
  errorMessage: string | null;
}

export interface ExecutionFailureLearningDeps {
  /** The task's failed executions after its previous COMPLETED one and before `verifiedExecutionId`, newest first, bounded. */
  failuresRemediatedBy(tenantId: number, taskId: number, verifiedExecutionId: number): Promise<FailedExecution[]>;
  /** The queue for one tenant's project. */
  queueFor(tenantId: number, projectId: number): LearningQueuePort;
}

/** The task's failures since its previous completion, read tenant-scoped. */
async function failuresRemediatedBy(db: Db, tenantId: number, taskId: number, verifiedExecutionId: number): Promise<FailedExecution[]> {
  const ofTask = (...conds: Array<SQL | undefined>) =>
    scopedToTenant(executions, tenantId, eq(executions.taskId, taskId), lt(executions.id, verifiedExecutionId), liveExecution(), ...conds);
  const [previous] = await db.select({ id: executions.id }).from(executions)
    .where(ofTask(eq(executions.status, ExecutionStatus.COMPLETED)))
    .orderBy(desc(executions.id))
    .limit(1);
  return db.select({ id: executions.id, errorMessage: executions.errorMessage }).from(executions)
    .where(ofTask(eq(executions.status, ExecutionStatus.FAILED), previous ? gt(executions.id, previous.id) : undefined))
    .orderBy(desc(executions.id))
    .limit(MAX_REMEDIATED_FAILURES);
}

/** The production deps. */
export function executionFailureLearningDeps(env: Env, db: Db): ExecutionFailureLearningDeps {
  return {
    failuresRemediatedBy: (tenantId, taskId, verifiedExecutionId) => failuresRemediatedBy(db, tenantId, taskId, verifiedExecutionId),
    queueFor: (tenantId, projectId) => learningQueueFor(env, db, tenantId, projectId, 'execution-failure'),
  };
}

/** The verified run that remediated the task's failures. */
export interface VerifiedRemediation {
  tenantId: number;
  projectId: number;
  taskId: number;
  taskTitle: string;
  verifiedExecutionId: number;
}

/** Queue each failure the verified run remediated; the number queued. Throws only on a store failure. */
export async function queueRemediatedFailures(deps: ExecutionFailureLearningDeps, run: VerifiedRemediation): Promise<number> {
  const failures = await deps.failuresRemediatedBy(run.tenantId, run.taskId, run.verifiedExecutionId);
  if (failures.length === 0) return 0;
  const queue = deps.queueFor(run.tenantId, run.projectId);
  let queued = 0;
  for (const failure of failures) {
    const closure: FailureClosure = {
      kind: 'execution-failure',
      failureId: String(failure.id),
      status: 'resolved',
      title: run.taskTitle,
      rootCause: failure.errorMessage,
      remediationExecutionId: run.verifiedExecutionId,
    };
    if ((await queueFailureLearning(queue, closure)).queued) queued += 1;
  }
  return queued;
}
