/**
 * The reaper's two candidate pulls: stale self-hosted runs (offered fleet failover) and
 * stale cloud runs (offered the durable self-heal), each with the task context its
 * follow-up step needs.
 */
import { and, asc, eq, sql, type SQL } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import { executions, pullRequests, tasks } from '../../infrastructure/database/schema';
import { cloudPastCeiling } from './staleExecutionDeadlines';
import { REAP_BATCH_LIMIT } from './staleExecutionProbe';
import type { CloudCandidateRow, HostCandidateRow } from './reaperRows';

/** Hung HOST runs: a real long-lived process that went silent (crash / dropped
 *  connection). Cloud runs (agent_host_id IS NULL) are handled on a much tighter
 *  deadline, so this is scoped to host runs only. */
export function pullHostCandidates(db: Db, hostRunning: SQL): Promise<HostCandidateRow[]> {
  return db
    .select({
      id: executions.id,
      tenant_id: executions.tenantId,
      agent_host_id: executions.agentHostId,
      cloud_agent_ref: executions.cloudAgentRef,
      payload: executions.payload,
      error_message: executions.errorMessage,
      task_id: tasks.id,
      task_title: tasks.title,
      submitted_by: executions.submittedBy,
    })
    .from(executions)
    .innerJoin(tasks, eq(tasks.id, executions.taskId))
    .where(hostRunning)
    .limit(REAP_BATCH_LIMIT);
}

/** Hung CLOUD runs, with task context the DO `/start` needs. Oldest-silent first +
 *  bounded: the runs past their ceiling are the oldest, so a crowd of live durable runs
 *  inside the 90s floor can never crowd them out of the batch. */
export function pullCloudCandidates(db: Db, cloudRunning: SQL, nowMs: number): Promise<CloudCandidateRow[]> {
  return db
    .select({
      id: executions.id,
      tenant_id: executions.tenantId,
      agent_host_id: executions.agentHostId,
      payload: executions.payload,
      error_message: executions.errorMessage,
      started_at: executions.startedAt,
      created_at: executions.createdAt,
      updated_at: executions.updatedAt,
      task_id: tasks.id,
      task_title: tasks.title,
      task_description: tasks.description,
      project_id: tasks.projectId,
      cloud_agent_ref: executions.cloudAgentRef,
      // The outer-row reference interpolates the TABLE, not the column: Drizzle drops
      // the table qualifier on an interpolated Column in a single-table select, which
      // would let the correlated `pr.task_id = "id"` bind to pull_requests' own column.
      open_pr_count: sql<number | string>`(select count(*) from ${pullRequests} pr
              where pr.task_id = ${tasks}.id and pr.status <> 'merged' and pr.status <> 'closed')`,
    })
    .from(executions)
    .innerJoin(tasks, eq(tasks.id, executions.taskId))
    .where(and(cloudRunning, cloudPastCeiling(nowMs)))
    .orderBy(asc(sql`coalesce(${executions.updatedAt}, ${executions.createdAt})`))
    .limit(REAP_BATCH_LIMIT);
}
