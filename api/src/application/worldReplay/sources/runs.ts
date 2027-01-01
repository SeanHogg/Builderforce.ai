/**
 * World replay — agents' runs on the project's tickets: each one starts, and each one ends. Rehearsals and sub-agents'
 * slices are not runs of their own (`liveExecution`).
 *
 * Access: any workspace member who may read the project may list its runs; what ticket a run was for needs the ticket read,
 * and a security ticket's runs are left out entirely unless the viewer may see that ticket.
 */
import { and, asc, eq, isNotNull, ne, sql, type SQL } from 'drizzle-orm';
import { executions, tasks } from '../../../infrastructure/database/schema';
import { scopedToTenant } from '../../../infrastructure/database/tenantScope';
import { DAY_MS } from '../../../domain/shared/time';
import { ExecutionStatus, TaskType } from '../../../domain/shared/types';
import { liveExecution } from '../../rehearsal/executionMode';
import { runActor } from '../replayActors';
import { inWindow, instantOf, instantSql, msOf, timestampSql } from '../replayKeyset';
import type { ReplayAccess, ReplayContext, ReplayLane, ReplayRecord } from '../replayModel';

/** How many runs already going are shown at work when a range begins. */
export const REPLAY_OPENING_LIMIT = 200;
/** A run that started longer ago than this and never recorded an end was abandoned, not at work. */
const OPENING_REACH_MS = DAY_MS;

/** The tickets whose work this viewer may see: the project's, without the security ones they may not open. */
export function readableTaskSql(access: ReplayAccess): SQL | undefined {
  return and(
    eq(tasks.projectId, access.projectId ?? -1),
    access.canReadSecurityTickets ? undefined : ne(tasks.taskType, TaskType.SECURITY),
  );
}

const runColumns = {
  id: executions.id,
  cloudAgentRef: executions.cloudAgentRef,
  agentHostId: executions.agentHostId,
  title: tasks.title,
};
type RunRow = { id: number; at: string; cloudAgentRef: string | null; agentHostId: number | null; title: string };

const readRuns = (context: ReplayContext, at: typeof executions.startedAt | typeof executions.completedAt, where: SQL | undefined, limit: number) =>
  context.db
    .select({ ...runColumns, at: instantSql(at), status: executions.status })
    .from(executions)
    .innerJoin(tasks, eq(tasks.id, executions.taskId))
    .where(scopedToTenant(executions, context.access.tenantId, liveExecution(), readableTaskSql(context.access), where))
    .orderBy(asc(at), asc(executions.id))
    .limit(limit);

const started = (access: ReplayAccess, run: RunRow, at = run.at): ReplayRecord => ({
  at, id: String(run.id), actor: runActor(run),
  bodies: (agentId) => [{ type: 'agent.status', agentId, state: 'executing', newRun: true, ...(access.canReadTasks ? { task: run.title } : {}) }],
});

const open = (access: ReplayAccess): boolean => access.projectId !== null;

export const runsStarted: ReplayLane = {
  source: 'runs', idType: 'integer', open,
  async read(context, window) {
    const rows = await readRuns(context, executions.startedAt, inWindow(executions.startedAt, executions.id, 'integer', window), window.limit);
    return { records: rows.map((run) => started(context.access, run)) };
  },
  async opening(context, from) {
    const rows = await readRuns(context, executions.startedAt, and(
      sql`${executions.startedAt} < ${timestampSql(from)}`,
      sql`${executions.startedAt} >= ${timestampSql(instantOf(msOf(from) - OPENING_REACH_MS))}`,
      sql`(${executions.completedAt} IS NULL OR ${executions.completedAt} >= ${timestampSql(from)})`,
    ), REPLAY_OPENING_LIMIT);
    return rows.map((run) => started(context.access, run, from));
  },
};

export const runsEnded: ReplayLane = {
  source: 'runs', idType: 'integer', open,
  async read(context, window) {
    const rows = await readRuns(context, executions.completedAt, and(isNotNull(executions.startedAt), inWindow(executions.completedAt, executions.id, 'integer', window)), window.limit);
    return {
      records: rows.map((run) => ({
        at: run.at, id: String(run.id), actor: runActor(run),
        bodies: (agentId) => [{ type: 'agent.status', agentId, state: run.status === ExecutionStatus.FAILED ? 'failed' : 'idle', settled: true }],
      })),
    };
  },
};
