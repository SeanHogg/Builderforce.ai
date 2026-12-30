/**
 * The lane auto-run and agent hand-off a Brain task write triggers. Extracted verbatim from
 * `builtinMcpService.ts`.
 */

import { reportCaughtError } from '../../observability/caughtErrorReporter';
import { type Env } from '../../../env';
import { routeLaneEntry, mutationCanTriggerLaneEntry, type LaneEntryInputs } from '../../swimlane/laneEntryTrigger';
import { evaluateTaskAutoRun } from '../../swimlane/evaluateAutoRun';
import { AUTO_RUN_REASON_TEXT, type AutoRunReason } from '../../swimlane/autoRunReasons';
import { buildRuntimeService } from '../../../buildRuntimeService';
import { ChatTicketService } from '../../brain/ChatTicketService';
import { type Task } from '../../../domain/task/Task';
import { type BuiltinCtx } from '../builtinToolContext';

/**
 * Fire the board's autonomous lane trigger for a Brain task write. This is the
 * SAME canonical {@link routeLaneEntry} the HTTP board path, RuntimeService
 * (agent hand-off) and qaRoutes all call — the single source of truth for "a ticket
 * entered a lane; run the lane's configured agent AS that agent". The decision and
 * dispatch logic live ONCE in that function; each status-write entry point only has
 * to invoke it from its own request context (a Worker needs `executionCtx.waitUntil`
 * to keep the dispatch alive past the response, and that is reachable only per
 * request — which is why it cannot be hoisted into TaskService construction).
 *
 * The Brain called {@link TaskService} directly and was the one status-writer that
 * never invoked the trigger, so a ticket the Brain moved into a staffed lane
 * silently never ran — the reported "even when the brain moves an item into the
 * swimlane the agent doesn't fire" bug.
 *
 * Crucially the run executes AS the LANE's agent (resolved inside the trigger from
 * `swimlane_agent_assignments`) and is independent of the ticket's own assignee —
 * a ticket assigned to a human or to another agent still gets worked by whoever
 * staffs the lane it enters, and its assignee is left untouched.
 *
 * Best-effort and off the tool's result path: backgrounded on the request's
 * `executionCtx` when present (so the run survives the tool returning), else awaited.
 * A no-env context (the service-stub unit tests) simply skips the trigger.
 */
/**
 * What the autonomy trigger decided for this write — returned to the MCP caller so
 * an agent knows whether its assignment/lane move actually started work.
 */
export interface McpAutoRunOutcome {
  /** True when autonomy dispatched (or is dispatching) a run for this ticket. */
  dispatched: boolean;
  reason: AutoRunReason;
  /** Human sentence for the reason — what to relay to the user verbatim. */
  detail: string;
  /** The agent the run was dispatched as (null when nothing ran). */
  agentRef: string | null;
  /** The agent a manual Run now WOULD use, when autonomy declined. */
  runNowCandidate?: string;
}

/**
 * The shared "evaluate, report, then dispatch" step behind both task triggers.
 *
 * The dispatch itself stays backgrounded (it can outlive the tool result), so the
 * caller can never learn its outcome from the returned promise. But the DECISION is
 * the cheap read-only {@link evaluateTaskAutoRun} — the same evaluator the trigger,
 * the board triage chip and Run-now all share — so running it inline gives the tool
 * result a truthful verdict without waiting on the run.
 */
export async function evaluateAndDispatch(
  ctx: BuiltinCtx,
  env: Env,
  plain: { id: number; projectId: number; status: string },
  submittedBy: string,
): Promise<McpAutoRunOutcome> {
  const runtimeService = buildRuntimeService(env, ctx.db);
  const evaln = await evaluateTaskAutoRun(ctx.db, runtimeService, {
    tenantId: ctx.tenantId,
    projectId: plain.projectId,
    taskId: plain.id,
    status: plain.status,
    env,
  });
  // Always run the full trigger: beyond dispatching, it applies the lane requirement
  // gate (which can itself dispatch a reviewer round-trip) and emits the
  // `auto_run_skipped` / `auto_run_error` Observability events. Short-circuiting on
  // the evaluation above would silently drop both.
  const run = routeLaneEntry(env, ctx.db, runtimeService, {
    tenantId: ctx.tenantId,
    projectId: plain.projectId,
    taskId: plain.id,
    status: plain.status,
    submittedBy,
  });
  if (ctx.executionCtx) ctx.executionCtx.waitUntil(run);
  else await run;

  return {
    dispatched: evaln.canRunNow,
    reason: evaln.reason,
    detail: AUTO_RUN_REASON_TEXT[evaln.reason],
    agentRef: evaln.canRunNow ? evaln.decision.agentRef ?? evaln.assignedAgentRef : null,
    ...(!evaln.canRunNow && evaln.candidate ? { runNowCandidate: evaln.candidate.agentRef } : {}),
  };
}

export async function fireLaneAutoRun(ctx: BuiltinCtx, task: Task, before?: LaneEntryInputs): Promise<McpAutoRunOutcome | null> {
  const env = ctx.env;
  if (!env) return null; // dispatch needs the worker env (credentials + runtime bindings)
  const plain = task.toPlain();
  // ONE decision for the whole write, by the shared rule: a lane change or a NEW
  // owner agent can start work; a title/priority edit must not re-fire the lane's
  // agent. An update that changed both used to evaluate twice (once per trigger). A
  // create has no `before`, so it always evaluates the lane it was created into.
  if (!mutationCanTriggerLaneEntry(before, plain)) return null;
  const systemLabel = before && before.status === plain.status ? 'system:agent-assign' : 'system:lane-auto';
  return evaluateAndDispatch(ctx, env, plain, ctx.userId ?? systemLabel);
}

/** Kind used on chat↔ticket links for a task-tier row (epic | gap | task). */
export function taskLinkKind(task: Task): string {
  const t = (task.toPlain() as { taskType?: unknown }).taskType;
  return t === 'epic' || t === 'gap' ? t : 'task';
}

/**
 * Assignment → work handoff for a Brain task write. When a ticket's cloud-agent OWNER
 * changes to a new non-null ref, (1) fire the lane auto-run so the agent actually STARTS
 * working (idempotent, so safe alongside a lane-change {@link fireLaneAutoRun}), and
 * (2) bring the agent INTO every chat the ticket is linked to, with a "starting work"
 * notice — via {@link ChatTicketService.onTicketAgentAssigned}. This ports the HTTP PATCH
 * route's reassignment branch (taskRoutes) onto the MCP path — the one the Brain uses,
 * which previously did nothing on reassignment: assigning a dev agent left the ticket
 * inert and never joined the agent to the conversation. `previousAgentRef` omitted (a
 * create) treats any owner as newly assigned. Best-effort + backgrounded on the request's
 * executionCtx so it survives the tool returning; a no-env context simply skips it.
 */
export async function fireAgentAssignmentHandoff(ctx: BuiltinCtx, task: Task, previousAgentRef?: string | null): Promise<void> {
  const env = ctx.env;
  if (!env) return;
  const plain = task.toPlain() as { id: number; projectId: number; status: string; assignedAgentRef?: string | null };
  const newRef = plain.assignedAgentRef ?? null;
  if (!newRef || newRef === (previousAgentRef ?? null)) return;
  // The run half is {@link fireLaneAutoRun}'s single decision for the write; this
  // half only brings the new owner into the ticket's chats.
  const joinChats = new ChatTicketService(ctx.db, env)
    .onTicketAgentAssigned(ctx.tenantId, taskLinkKind(task), String(plain.id), newRef)
    .catch((error) => {
      reportCaughtError(error, { source: "application/llm/builtinMcpService.ts", operation: "joinChats" });
    });
  if (ctx.executionCtx) ctx.executionCtx.waitUntil(joinChats);
  else await joinChats;
}
