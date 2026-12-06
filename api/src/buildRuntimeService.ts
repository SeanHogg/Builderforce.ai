import { reportCaughtError } from './application/observability/caughtErrorReporter';
/**
 * Composition-root factory for {@link RuntimeService}.
 *
 * RuntimeService.update is the ONE canonical execution-status transition: it moves
 * the `executions` row AND fans out every side-effect a status change owns — the
 * task-lane sync, ticket metrics ({@link syncExecutionTaskLifecycle}), the
 * autonomous next-lane trigger ({@link routeLaneEntry}), the audit event,
 * and the terminal-failure telemetry sink. Wiring it in one place means every
 * entry point that drives executions — the Worker request handler ({@link index})
 * and the durable cloud runner ({@link CloudRunnerDO}) — shares the IDENTICAL
 * behavior instead of each open-coding its own `db.update(executions)` (which is
 * how the durable surface silently skipped the board move + chaining, and the
 * container surface skipped the RUNNING transition entirely).
 */
import type { Env } from './env';
import type { Db } from './infrastructure/database/connection';
import { TaskRepository } from './infrastructure/repositories/TaskRepository';
import { AuditRepository } from './infrastructure/repositories/AuditRepository';
import { RuntimeService } from './application/runtime/RuntimeService';
import { recordRunFailureEvent } from './application/runtime/recordRunFailureEvent';
import { loadCloudRunForSelfHeal, selfHealCloudRun } from './application/runtime/cloudSelfHeal';
import { signalCloudRunnerConcluded } from './application/runtime/cloudRunnerStub';
import { buildExecutionRepository } from './buildExecutionRepository';
import { wireExecutionEventSinks } from './application/runtime/wireExecutionEventSinks';
import { syncExecutionTaskLifecycle } from './application/task/taskLifecycle';
import { routeLaneEntry } from './application/swimlane/laneEntryTrigger';
import { resolveNextTaskStatus, resolveRunningTaskStatus } from './application/swimlane/nextLane';
import { ChatTicketService } from './application/brain/ChatTicketService';
import { attributeRunToManifest } from './application/kanban/attributeRunToManifest';
import { triggerOperation } from './application/operations/triggerOperation';
import { coordinateCompletedStage } from './application/manager/coordinateTicket';
import { findCanonicalBoard } from './application/swimlane/canonicalBoard';
import { resolvePolicyGates } from './application/governance/policyPackService';
import { agentRegistrations } from './infrastructure/database/schema';
import { readAgentExecutionEnabled } from './application/runtime/agentExecutionGate';
import { and, eq } from 'drizzle-orm';

export function buildRuntimeService(env: Env, db: Db): RuntimeService {
  // Live execution events are published from whichever isolate drives the run — a
  // request, a cron sweep, the durable executor — and the sink registry is per-isolate.
  // Registering here, in the factory they ALL go through, is what stops an event
  // emitted off the request path from reaching nobody. Idempotent (replace, not append).
  wireExecutionEventSinks(env, db);

  // eslint-disable-next-line prefer-const -- the lane-auto callback closes over the
  // instance it belongs to; it is only ever invoked after construction completes.
  let runtimeService: RuntimeService;
  runtimeService = new RuntimeService({
    executions: buildExecutionRepository(db),
    tasks: new TaskRepository(db),
    audit: new AuditRepository(db, env),
    onTerminalFailure: (e) => recordRunFailureEvent(db, e),
    onTaskStatusSync: (info) => syncExecutionTaskLifecycle(env, db, info),
    onCloudOrphan: async (e) => {
      // Read-path self-heal: re-queue a stale cloud run once on the durable executor
      // before it is failed (shares the cron's logic via cloudSelfHeal).
      const input = await loadCloudRunForSelfHeal(db, e.id);
      if (!input) return 'failed';
      return (await selfHealCloudRun(env, db, input)) === 'requeued' ? 'requeued' : 'failed';
    },
    // A cancelled cloud run's durable runner caches "still running" between row reads;
    // tell it now so it stops mid-step. Host runs are cancelled over the host relay.
    onCancelled: (e) => (e.agentHostId == null ? signalCloudRunnerConcluded(env, Number(e.id)) : Promise.resolve()),
    // Autonomous chaining: when an agent advances its ticket into the next lane,
    // start that lane's configured agent via the SAME trigger a human board-drag
    // uses — so a multi-stage board (BA → Dev → QA …) flows without a human nudging
    // each handoff. routeLaneEntry (the one door: coordinator for a staged lane, else the
    // one-agent trigger) awaits the executor kickoff internally (the new agent's heavy loop
    // then runs in its own DO/container), so awaiting it here outlives setup without
    // depending on a request `executionCtx`. No `onManagedBoard`: a managed board's runs
    // advance through onManagedRunStatus, never through this chaining.
    onLaneEntry: async (info) => {
      await routeLaneEntry(env, db, runtimeService, { ...info, submittedBy: 'system:lane-auto' });
    },
    // Config-driven completion advance: move the ticket into the board's next
    // swimlane by position (not a hardcoded in_review), so a custom lane sequence
    // flows correctly. Null → the default in_review applies (non-board task).
    resolveNextStatus: (info) => resolveNextTaskStatus(db, info.projectId, info.fromStatus),
    // Run milestones → linked Brain chats: narrate a cloud-agent run's progress
    // (started ▸ completed ▸ failed) back into every chat the ticket is linked to, so
    // "the devs provide updates as they work" is visible in the conversation that spawned
    // the work. Runtime chat-awareness. Best-effort (postRunMilestone swallows its own
    // errors + dedupes per execution+phase); the extra guard keeps a construction/throw
    // from ever bubbling into RuntimeService.update.
    onRunMilestone: (info) => new ChatTicketService(db, env).postRunMilestone(info.tenantId, {
      kind: info.taskType, ref: String(info.taskId), agentRef: info.agentRef,
      phase: info.phase, executionId: info.executionId,
      toStatus: info.toStatus, resultText: info.resultText, errorMessage: info.errorMessage,
      questionText: info.questionText, eventNonce: info.eventNonce,
    }).catch((error) => {
      reportCaughtError(error, { source: "buildRuntimeService.ts", operation: "buildRuntimeService" });
    }),
    // Coordinated Role Participation attribution: a terminal run records that the role
    // it ran AS participated on the ticket's manifest (linked to the execution), then
    // attests what that finished run MEANS — producer credit written to the sign-off
    // ledger, or a reviewer's non-answer counted toward escalation. Best-effort.
    // A run settling frees dispatch capacity and may leave work behind: the event half of `auto-exec` and `deferred-dispatch`.
    onRunFinalized: async (info) => {
      await attributeRunToManifest(env, db, info);
      void triggerOperation(env, undefined, ['auto-exec', 'deferred-dispatch']);
    },
    onManagedRunStatus: async (info) => {
      const board = await findCanonicalBoard(db, info.projectId, info.tenantId);
      if (!board?.lifecycleManaged) return { managed: false, toStatus: info.fromStatus };

      // Attribution must precede verification: the Coordinator evaluates the
      // manifest produced by this exact execution, then and only then may advance.
      if (info.status === 'completed' || info.status === 'failed') {
        await attributeRunToManifest(env, db, {
          tenantId: info.tenantId, taskId: info.taskId, projectId: info.projectId,
          executionId: info.executionId, status: info.status,
          actAsRole: info.actAsRole, laneServed: info.laneServed,
        });
      }
      if (info.status !== 'completed') return { managed: true, toStatus: info.fromStatus };
      const result = await coordinateCompletedStage(env, db, runtimeService, {
        tenantId: info.tenantId, projectId: info.projectId, taskId: info.taskId,
        fromStatus: info.laneServed ?? info.fromStatus,
      });
      return { managed: result.managed, toStatus: result.toStatus };
    },
    // Governance: resolve the tenant's effective policy gates for the run being
    // submitted. This is what closes the loop between an authored policy pack
    // (migration 0348) and `evaluatePolicyGate` at the engine's tool seam — the
    // enforcement machinery already existed but never received gates. Cached
    // read-through, invalidated on every pack/gate write.
    resolvePolicyGates: (scope) => resolvePolicyGates(env, db, scope),
    resolveAgentRegistration: async (id, tenantId) => {
      const [row] = await db.select({ status: agentRegistrations.status })
        .from(agentRegistrations)
        .where(and(eq(agentRegistrations.id, id), eq(agentRegistrations.tenantId, tenantId)))
        .limit(1);
      return row ? { active: row.status === 'active' } : null;
    },
    // PRD 39 §3 push 1: a NUMERIC agent id is the folded legacy_agent_id; the uuid
    // resolver above cannot match it, so it resolves through legacy_agent_id instead.
    resolveLegacyAgent: async (legacyId, tenantId) => {
      const [row] = await db.select({ status: agentRegistrations.status })
        .from(agentRegistrations)
        .where(and(eq(agentRegistrations.legacyAgentId, legacyId), eq(agentRegistrations.tenantId, tenantId)))
        .limit(1);
      return row ? { active: row.status === 'active' } : null;
    },
    // The AUTHORITATIVE, uncached read — see agentExecutionGate.ts for why submit must
    // never enforce the emergency stop from a cache.
    isAgentExecutionEnabled: (tenantId) => readAgentExecutionEnabled(env, db, tenantId),
    // Config-driven RUNNING advance: the lane the run was dispatched for, resolved by
    // the board's own lanes rather than the `in_progress` constant. On a board with no
    // such lane the ticket now stays where it is instead of being written to a status
    // that renders in no column. See `swimlane/nextLane.resolveRunningLaneKey`.
    resolveRunningStatus: (info) => resolveRunningTaskStatus(db, info.projectId, info.fromStatus, info.dispatchedLaneKey),
  });
  return runtimeService;
}
