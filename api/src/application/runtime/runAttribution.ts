/**
 * Who a dispatched run is attributed to, and which repo it targets — the two ticket/row writes
 * `startDispatchedExecution` makes before a run starts: the run-time repo pin, and the executing
 * agent's claim on an unowned ticket plus its stamp on the execution row.
 */
import { and, eq } from 'drizzle-orm';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { recordCloudToolEvent } from './cloudToolEvents';
import type { resolveCloudAgent } from './cloudAgent/agent';
import { UNATTRIBUTED_RUN_MESSAGE, type resolveDefaultCloudAgentRef } from './defaultCloudAgent';
import { parseRepoId } from './cloudDispatch';
import { executions, projectRepositories, tasks } from '../../infrastructure/database/schema';
import type { Db } from '../../infrastructure/database/connection';
import type { ExecutionTaskRow, SubmittedExecution } from './submittedExecution';

/**
 * Run-time repo selection: a caller can pin which of the project's repos this run
 * (and its sticky finalize/CI/PRD) targets. Persist it on the task BEFORE we
 * resolve the repo so resolveDefaultRepoForTask honors the pin; '' clears it
 * (Auto). Pin only a repo that actually belongs to this task's project — the
 * picker is project-scoped; this guards a stale/cross-project id.
 */
export async function pinTaskRepoSelection(
  db: Db,
  tenantId: number,
  taskRow: ExecutionTaskRow,
  dispatchedPayload: string | undefined,
): Promise<void> {
  const repoIdSel = parseRepoId(dispatchedPayload);
  if (repoIdSel === undefined) return;
  const repoId = repoIdSel || null;
  const valid = repoId == null
    || (await db.select({ id: projectRepositories.id }).from(projectRepositories)
          .where(and(eq(projectRepositories.id, repoId), eq(projectRepositories.projectId, taskRow.projectId), eq(projectRepositories.tenantId, tenantId)))
          .limit(1)).length > 0;
  if (valid) {
    await db.update(tasks).set({ explicitRepoId: repoId, updatedAt: new Date() })
      .where(eq(tasks.id, taskRow.id)).catch((error) => reportCaughtError(error, { source: "application/runtime/runAttribution.ts", operation: "pinTaskRepoSelection", context: { logMessage: '[runtime-dispatch] task repo pin update failed', details: { tenantId, taskId: taskRow.id, error } } }));
  }
}

/**
 * The EXECUTING agent vs the ticket's OWNER are distinct roles. The swimlane's
 * agent works whatever stage (lane) the ticket is in — it executes AS itself
 * (resolved into `agent.ref` from the lane assignment / payload) and that run is
 * attributed to it via `executions.cloud_agent_ref`. But it must NOT seize
 * OWNERSHIP of the ticket: a ticket assigned to "bob" (an agent) during planning,
 * or to a human, stays assigned to them when a different lane agent runs a stage.
 * Self-assignment is therefore a CLAIM, only for a ticket that has no owner yet —
 * so the board shows who is working an otherwise-unowned ticket. Previously this
 * unconditionally overwrote `tasks.assignedAgentRef` with the executing agent,
 * clobbering the planned assignee every time a lane agent picked the ticket up.
 */
export async function attributeRunToAgent(
  db: Db,
  tenantId: number,
  taskRow: ExecutionTaskRow,
  execution: SubmittedExecution,
  agent: Awaited<ReturnType<typeof resolveCloudAgent>>,
  defaultAgent: Awaited<ReturnType<typeof resolveDefaultCloudAgentRef>> | null,
): Promise<void> {
  if (agent.ref) {
    const unowned = !taskRow.assignedAgentRef && taskRow.assignedAgentHostId == null && !taskRow.assignedUserId;
    await Promise.all([
      unowned
        ? db.update(tasks).set({ assignedAgentRef: agent.ref, updatedAt: new Date() })
            .where(eq(tasks.id, taskRow.id)).catch((error) => reportCaughtError(error, { source: "application/runtime/runAttribution.ts", operation: "attributeRunToAgent", context: { logMessage: '[runtime-dispatch] unowned task claim failed', details: { tenantId, taskId: taskRow.id, agentRef: agent.ref, error } } }))
        : Promise.resolve(),
      // Always stamp the EXECUTION with the agent that ran it, so its logs/telemetry
      // stay scoped to THIS run even when ownership stays with someone else.
      db.update(executions).set({ cloudAgentRef: agent.ref })
        .where(eq(executions.id, execution.id)).catch((error) => reportCaughtError(error, { source: "application/runtime/runAttribution.ts", operation: "attributeRunToAgent", context: { logMessage: '[runtime-dispatch] execution attribution update failed', details: { tenantId, executionId: execution.id, agentRef: agent.ref, error } } })),
    ]);
  } else if (defaultAgent && defaultAgent.ref == null) {
    // NOBODY could be resolved. The run still executes — refusing it would strand a
    // ticket over a roster gap — but it must not do so silently: an unattributed run is
    // indistinguishable from a lost one on the board, which is the failure mode this
    // whole resolution exists to end. Record the typed reason on the run's own timeline
    // so "who worked this ticket?" has an answer even when the answer is "nobody could
    // be named, and here is why".
    await recordCloudToolEvent(db, {
      tenantId, cloudAgentRef: undefined, executionId: execution.id,
      toolName: 'runtime.identity', category: 'governance',
      detail: { reason: defaultAgent.reason, roleKey: defaultAgent.roleKey, taskId: taskRow.id },
      result: UNATTRIBUTED_RUN_MESSAGE[defaultAgent.reason],
    }).catch((error) => reportCaughtError(error, { source: "application/runtime/runAttribution.ts", operation: "attributeRunToAgent", context: { logMessage: '[runtime-dispatch] unattributed-run reason telemetry failed', details: { tenantId, executionId: execution.id, reason: defaultAgent.reason, error } } }));
  }
}
