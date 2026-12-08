/**
 * Use case: post a lifecycle milestone for an execution whose row is written DIRECTLY — bypassing
 * `update`'s milestone emission: the ask_human pause + resume in `CloudRunnerDO`, `cancel`, and the
 * orphan reap. Best-effort — never throws (chat narration must never break the run's terminal write).
 */
import { reportCaughtError } from '../observability/caughtErrorReporter';
import type { Execution } from '../../domain/execution/Execution';
import { asExecutionId, asTaskId } from '../../domain/shared/types';
import { isSubagentRun } from './cloudChildRuns';
import { ticketKindForTaskType } from '../brain/ChatTicketService';
import type { RuntimeDeps } from './runtimeDeps';

export type LifecycleMilestonePhase = 'paused' | 'resumed' | 'cancelled' | 'failed';

export interface LifecycleMilestoneOptions {
  errorMessage?: string | null;
  questionText?: string | null;
  eventNonce?: string | null;
}

/**
 * Resolves the ticket + project the same way `update` does, then fans out via
 * {@link RuntimePorts.onRunMilestone}.
 */
export async function postLifecycleMilestone(
  deps: RuntimeDeps,
  execution: Execution,
  phase: LifecycleMilestonePhase,
  opts?: LifecycleMilestoneOptions,
): Promise<void> {
  // A sub-agent speaks to the chat through its own report, never as a run milestone.
  if (isSubagentRun(execution.payload)) return;
  try {
    const task = await deps.tasks.findById(asTaskId(execution.taskId));
    if (!task) return;
    const plain = task.toPlain() as { projectId?: number; taskType?: string };
    await deps.ports.onRunMilestone?.({
      tenantId: execution.tenantId, taskId: Number(execution.taskId),
      projectId: plain.projectId ?? 0, taskType: ticketKindForTaskType(plain.taskType),
      agentRef: execution.cloudAgentRef, executionId: Number(execution.id), phase,
      errorMessage: opts?.errorMessage ?? null,
      questionText: opts?.questionText ?? null,
      eventNonce: opts?.eventNonce ?? null,
    });
  } catch (error) {
    reportCaughtError(error, { source: "application/runtime/lifecycleMilestones.ts", operation: "postLifecycleMilestone", context: { logMessage: '[runtime-milestone] lifecycle milestone failed', details: {
      executionId: Number(execution.id),
      tenantId: Number(execution.tenantId),
      phase,
      error: error instanceof Error ? `${error.name}: ${error.message}` : String(error),
    } } });
  }
}

/**
 * {@link postLifecycleMilestone} addressed by execution id — for direct-write
 * sites that hold only the id (the durable runner's pause/resume endpoints).
 * Loads the row WITHOUT the orphan-reap read path (narrating must never trigger
 * a repair write). Best-effort — never throws.
 */
export async function postLifecycleMilestoneById(
  deps: RuntimeDeps,
  executionId: number,
  phase: LifecycleMilestonePhase,
  opts?: LifecycleMilestoneOptions,
): Promise<void> {
  try {
    const e = await deps.executions.findById(asExecutionId(executionId));
    if (e) await postLifecycleMilestone(deps, e, phase, opts);
  } catch (error) {
    reportCaughtError(error, { source: "application/runtime/lifecycleMilestones.ts", operation: "postLifecycleMilestoneById", context: { logMessage: '[runtime-milestone] lifecycle milestone lookup failed', details: {
      executionId,
      phase,
      error: error instanceof Error ? `${error.name}: ${error.message}` : String(error),
    } } });
  }
}
