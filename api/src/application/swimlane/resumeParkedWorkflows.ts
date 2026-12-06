import { reportCaughtError } from '../observability/caughtErrorReporter';
/**
 * Parked-workflow resume sweep — the back-edge that makes a `run_workflow` lane
 * action genuinely GATE on its downstream workflow.
 *
 * A ticket whose lane action is `run_workflow` parks at lifecycle
 * 'awaiting_workflow' (recording the spawned workflow id) instead of advancing.
 * This sweep finds every parked ticket whose awaited workflow has reached a
 * terminal status and resumes it via {@link SwimlaneCoordinator.onSpawnedWorkflowSettled}
 * (success → advance; failure → needs_attention). It is poll-based on purpose so
 * it works regardless of whether the spawned workflow ran on the cloud executor
 * or a self-hosted agentHost — neither completion path needs to know about the
 * ticket. Invoked from the Worker `scheduled()` handler on the frequent tick,
 * alongside the trigger sweep. Cheap on an idle tick (one indexed query).
 */

import { and, eq, isNotNull, inArray } from 'drizzle-orm';
import { buildDatabase } from '../../infrastructure/database/connection';
import { workerEnv } from '../shared/workerEnv';
import { ticketRuns, workflows } from '../../infrastructure/database/schema';
import { makeSwimlaneCoordinator } from './makeCoordinator';
import type { AgentHostRelayNamespace } from './agentHostStageDispatcher';
import type { WorkflowStatus } from './transitions';
import type { Env } from '../../env';
import { EXECUTION_TERMINAL_STATUSES } from '../../domain/shared/terminalStatus';

export interface ResumeParkedEnv {
  NEON_DATABASE_URL: string;
  AGENT_HOST_RELAY?: AgentHostRelayNamespace;
}

export interface ResumeParkedResult {
  parked: number;
  resumed: number;
  errors: number;
}

const TERMINAL = [...EXECUTION_TERMINAL_STATUSES] as string[] as WorkflowStatus[];

/** Resume every ticket parked on a now-settled run_workflow. Safe per cron tick. */
export async function runParkedWorkflowSweep(env: ResumeParkedEnv): Promise<ResumeParkedResult> {
  const db = buildDatabase(workerEnv(env));

  // Parked tickets joined to their awaited workflow's status, terminal only.
  const rows = await db
    .select({
      workflowId: ticketRuns.awaitingWorkflowId,
      status: workflows.status,
    })
    .from(ticketRuns)
    .innerJoin(workflows, eq(workflows.id, ticketRuns.awaitingWorkflowId))
    .where(
      and(
        eq(ticketRuns.lifecycle, 'awaiting_workflow'),
        isNotNull(ticketRuns.awaitingWorkflowId),
        inArray(workflows.status, TERMINAL),
      ),
    );

  const result: ResumeParkedResult = { parked: rows.length, resumed: 0, errors: 0 };
  if (rows.length === 0) return result;

  const coordinator = makeSwimlaneCoordinator(db, env);

  for (const row of rows) {
    if (!row.workflowId) continue;
    try {
      const updated = await coordinator.onSpawnedWorkflowSettled(row.workflowId, row.status as WorkflowStatus);
      if (updated) result.resumed++;
    } catch (e) {
      result.errors++;
      reportCaughtError(e, { source: "application/swimlane/resumeParkedWorkflows.ts", operation: "runParkedWorkflowSweep", context: { logMessage: `[cron:wf-gate] resume for workflow ${row.workflowId} failed`, details: e } });
    }
  }

  console.log(`[cron:wf-gate] parked=${result.parked} resumed=${result.resumed} errors=${result.errors}`);
  return result;
}
