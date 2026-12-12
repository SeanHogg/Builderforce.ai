/**
 * projectFileChangeFeed — "what are the agents changing in this PROJECT", for the code
 * visualizer's Changes sheet on a 100%-cloud canvas (no local checkout to diff).
 *
 * The project-wide sibling of `taskFileChangeFeed`: the same two halves (the durable
 * `task_file_changes` rows a host writes, and the changed-file list a browser/cloud
 * dispatch reports on its result) but read for every task of one project in ONE query
 * each — never a per-task loop — folded to the LATEST change per (task, path).
 *
 * `running` reuses the active-runs definition (`activeRuns.loadActiveRuns`): a live,
 * top-level execution in pending / submitted / running. It is a third constant-cost
 * query, so the whole read is three statements however many tasks the project has.
 */
import { and, desc, eq, inArray } from 'drizzle-orm';
import { agentDispatches, executions, taskFileChanges, tasks } from '../../infrastructure/database/schema';
import type { Db } from '../../infrastructure/database/connection';
import { liveExecution } from '../rehearsal/executionMode';
import { parseDispatchChangedFiles, type FileChangeKind } from './taskFileChangeFeed';

export const PROJECT_FILE_CHANGES_DEFAULT_LIMIT = 300;
/** How long a canvas sees a stale project feed — the route's cache window. */
export const PROJECT_FILE_CHANGES_TTL_MS = 10_000;
/** Dispatch rows scanned for changed files — each carries a whole result, so keep it small. */
const DISPATCH_SCAN_LIMIT = 100;
/** Statuses `activeRuns.loadActiveRuns` treats as "a run is in flight". */
const IN_FLIGHT_STATUSES = ['pending', 'submitted', 'running'] as const;

export interface ProjectFileChange {
  taskId: number;
  path: string;
  change: FileChangeKind;
  agent: string;
  createdAt: Date;
}

export interface ProjectFileChangeFeed {
  changes: ProjectFileChange[];
  running: boolean;
}

/**
 * Fold rows to the newest change per (taskId, path), newest first, capped. Pure — the
 * merge of the two halves, exported for unit tests.
 */
export function latestChangePerTaskPath(rows: readonly ProjectFileChange[], limit: number): ProjectFileChange[] {
  const newest = new Map<string, ProjectFileChange>();
  for (const row of rows) {
    const key = `${row.taskId}\u0000${row.path}`;
    const seen = newest.get(key);
    if (!seen || new Date(row.createdAt).getTime() > new Date(seen.createdAt).getTime()) newest.set(key, row);
  }
  return [...newest.values()]
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, limit);
}

export async function readProjectFileChanges(
  db: Db,
  tenantId: number,
  projectId: number,
  opts: { limit?: number } = {},
): Promise<ProjectFileChangeFeed> {
  const limit = Math.max(1, Math.min(opts.limit ?? PROJECT_FILE_CHANGES_DEFAULT_LIMIT, 1000));

  const [tableRows, dispatchRows, running] = await Promise.all([
    // Host half: newest row per (task, path) in the database, so the cap is on distinct files.
    db
      .selectDistinctOn([taskFileChanges.taskId, taskFileChanges.path], {
        taskId: taskFileChanges.taskId,
        path: taskFileChanges.path,
        change: taskFileChanges.change,
        agent: taskFileChanges.agent,
        createdAt: taskFileChanges.createdAt,
      })
      .from(taskFileChanges)
      .innerJoin(tasks, eq(tasks.id, taskFileChanges.taskId))
      .where(and(eq(taskFileChanges.tenantId, tenantId), eq(tasks.tenantId, tenantId), eq(tasks.projectId, projectId)))
      .orderBy(taskFileChanges.taskId, taskFileChanges.path, desc(taskFileChanges.createdAt))
      .limit(limit * 3),
    // Dispatch half: the recent completed browser/cloud dispatches of the project's tasks.
    db
      .select({
        taskId: agentDispatches.taskId,
        role: agentDispatches.role,
        output: agentDispatches.output,
        updatedAt: agentDispatches.updatedAt,
      })
      .from(agentDispatches)
      .innerJoin(tasks, eq(tasks.id, agentDispatches.taskId))
      .where(and(
        eq(agentDispatches.tenantId, tenantId),
        eq(agentDispatches.status, 'completed'),
        eq(tasks.tenantId, tenantId),
        eq(tasks.projectId, projectId),
      ))
      .orderBy(desc(agentDispatches.updatedAt))
      .limit(DISPATCH_SCAN_LIMIT),
    // Same predicate as the active-runs board: live (not a rehearsal), top-level, non-terminal.
    db
      .select({ id: executions.id })
      .from(executions)
      .innerJoin(tasks, eq(tasks.id, executions.taskId))
      .where(and(
        eq(executions.tenantId, tenantId),
        eq(tasks.projectId, projectId),
        inArray(executions.status, [...IN_FLIGHT_STATUSES]),
        liveExecution(),
      ))
      .limit(1),
  ]);

  const rows: ProjectFileChange[] = tableRows.map((r) => ({
    taskId: r.taskId,
    path: r.path,
    change: r.change as FileChangeKind,
    agent: r.agent,
    createdAt: r.createdAt,
  }));
  for (const d of dispatchRows) {
    if (d.taskId == null) continue;
    for (const { path, change } of parseDispatchChangedFiles(d.output)) {
      rows.push({ taskId: d.taskId, path, change, agent: d.role, createdAt: d.updatedAt });
    }
  }
  return { changes: latestChangePerTaskPath(rows, limit), running: running.length > 0 };
}
