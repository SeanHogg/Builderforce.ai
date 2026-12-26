/**
 * The row shapes the stale-execution reaper passes between its steps, and the two
 * pure helpers that read them.
 */
import type { ReapedExecutionRow } from '../../infrastructure/repositories/ExecutionRepository';
import type { LandedRun } from './executionLandedEffects';
import { parseCloudAgentRef } from './cloudDispatch';

/** The snake_case row a reap UPDATE returns - the telemetry mirror, the lifecycle fan-out and the self-heal re-dispatch read these keys. */
export type ReapedRow = ReapedExecutionRow;

/** A stale cloud run + the task context the durable executor needs to resume it. */
export interface CloudCandidateRow extends ReapedRow {
  started_at: Date | null;
  created_at: Date | null;
  updated_at: Date | null;
  task_id: number;
  task_title: string;
  task_description: string | null;
  project_id: number;
  cloud_agent_ref: string | null;
  open_pr_count: number | string;
}

/** A stranded self-hosted run + the task context the failover re-dispatch relays. */
export interface HostCandidateRow extends ReapedRow {
  task_title: string | null;
  /** Who submitted the run; decides which other host may take it over. */
  submitted_by: string;
}

/**
 * A reaped row as the shared fan-out reads it. A run with no ticket has no lane, metrics or chat to
 * notify, so it yields nothing. A cloud run's agent attribution lives in its payload, not a column.
 */
export function reapedRunOf(row: ReapedRow): Array<LandedRun & { errorMessage: string | null }> {
  if (row.task_id == null) return [];
  return [{
    id: row.id, tenantId: row.tenant_id, taskId: Number(row.task_id), payload: row.payload,
    cloudAgentRef: row.cloud_agent_ref ?? parseCloudAgentRef(row.payload ?? undefined) ?? null,
    agentHostId: row.agent_host_id, errorMessage: row.error_message,
  }];
}

/** Parse a timestamp column (ISO string or null) to epoch ms, or null when absent
 *  / unparseable — so the reason picker falls back to the serverless message. */
export function tsToMs(ts: Date | string | null | undefined): number | null {
  if (!ts) return null;
  const ms = ts instanceof Date ? ts.getTime() : Date.parse(ts);
  return Number.isFinite(ms) ? ms : null;
}
