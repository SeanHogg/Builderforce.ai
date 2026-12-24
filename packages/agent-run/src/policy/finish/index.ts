/**
 * policy/finish — the placeholder, no-deliverable, CI-pending, source-quality,
 * review-verdict (sign-off) and honesty finish gates, and the @-reply verify pin.
 *
 * Owned by WS2d. Ports `api/src/application/runtime/cloudAgent/finishGates.ts` behind
 * the `FinishHook.gate` contract `policy/hooks.ts` names. The engine's repo/db couplings
 * (branch-CI polling, the placeholder scan, the structural completion-claim record,
 * live-child tracking) arrive as optional PORTS a surface binds with
 * {@link createFinishHook}; absent, that gate is an honest no-op rather than an invented
 * check.
 *
 * The sign-off requirement (`RunPolicy.signoff`) is satisfied only by a SUCCESSFUL
 * `builtin_kanban_signoff` call for the exact role/lane slot — the source's
 * `matchesRequiredReviewSignoff`. The gate reads that evidence from the run's own
 * transcript and records it in `RunState.finish.reviewVerdictRecorded`, so it survives a
 * later compaction and a step boundary.
 *
 * No `node:*` imports, no DOM: this file is compiled into the Worker, the browser and
 * Node.
 */

import { parseToolArgs } from "@builderforce/agent-loop";
import type { RunMessage, RunState } from "../../contract.js";
import type { FinishHook, PolicyContext } from "../hooks.js";
import { evaluateFinishGates, matchesRequiredReviewSignoff, missingReviewVerdictMessage, type FinishGatePorts, type RequiredReviewSignoff } from "./gates.js";
import { askCodeHealth, type CodeHealthPort, type CodeHealthStopInput } from "./codeHealth.js";
import { applyVerifyPhase } from "../verify/runEndMemory.js";
import { codeHealthPathsOf } from "../../runState.js";
import { applyWorkEvidence, MAX_OPEN_WORK_HOLDS, outstandingWork, type RunWorkPort, type WorkEvidence } from "../../workPlan.js";

/** Why the last finish attempt was refused, per run (the D1 cascade needs the NAMED verdict, not just the text). */
const lastReasons = new WeakMap<object, string | undefined>();
export function lastFinishReason(state: object): string | undefined {
  return lastReasons.get(state);
}
/** Forget the refused verdict at a tick boundary: it is not in the checkpoint, so a durable resume never has it either. */
export function forgetFinishReason(state: object): void {
  lastReasons.delete(state);
}

/** The optional engine ports a surface binds with {@link createFinishHook}. */
export interface FinishPorts extends FinishGatePorts {
  /** Read the scoped status of all assigned ids in one batch. */
  workEvidence?: (ids: readonly string[]) => Promise<readonly WorkEvidence[]>;
  /** Work whose proof is produced by host settlement, after the in-run gates pass. */
  settleWorkAfterRun?: true;
  /** The run belongs to a delegation tree (its owner or a child). Absent ⇒ only a child (`parentRunId`) is. */
  delegated?: boolean;
  /**
   * The block reason while work the run owns (its linked tickets) is still open, or null. Consulted only after every other gate
   * passed, so it holds the `finish` tool exactly as it holds a prose answer. Absent ⇒ never held.
   */
  openWork?: (ctx: PolicyContext) => Promise<string | null>;
  /**
   * A bounded repair prompt for new code-health findings on either finish path. The finish policy maps the run to the stop's
   * input (`codeHealth.ts`); a surface binds the stop itself.
   */
  codeHealth?: CodeHealthPort;
}

export type { CodeHealthPort, CodeHealthStopInput };

export function workFinishPorts(work: RunWorkPort): Pick<FinishPorts, "workEvidence" | "settleWorkAfterRun"> {
  return work.settleAfterRun ? { settleWorkAfterRun: true } : { workEvidence: (ids) => work.evidence(ids) };
}

/** The named verdict a finish refused for open linked work carries (`lastFinishReason`, the `finish.blocked` event). */
export const LINKED_WORK_OPEN = "linked_work_open";

/**
 * Read the run's written paths. `runAgent.ts` maintains `state.writtenPaths`; the @-reply
 * path carried its own set — both arrive here through the state, never by recomputing.
 */
function writtenPathsOf(ctx: PolicyContext): readonly string[] {
  return ctx.state.writtenPaths ?? [];
}

/** A tool row's result, as the transcript holds it (`JSON.stringify(result.data)`). */
function succeeded(row: RunMessage | undefined): boolean {
  if (!row) return false;
  try {
    const data = JSON.parse(row.content) as unknown;
    return !(data && typeof data === "object" && (data as { ok?: unknown }).ok === false);
  } catch {
    return row.content.trim().length > 0;
  }
}

/**
 * Did this run record the sign-off verdict its policy requires? A successful
 * `builtin_kanban_signoff` for the exact slot — a narrative summary is not evidence.
 */
export function signoffRecorded(messages: readonly RunMessage[], required: RequiredReviewSignoff | undefined): boolean {
  if (!required) return false;
  const results = new Map<string, RunMessage>();
  for (const row of messages) if (row.role === "tool" && row.toolCallId) results.set(row.toolCallId, row);
  return messages.some((row) =>
    row.role === "assistant" &&
    (row.toolCalls ?? []).some((call) =>
      matchesRequiredReviewSignoff(required, call.name, parseToolArgs(call.arguments).args, succeeded(results.get(call.id))),
    ),
  );
}

/**
 * Record the sign-off verdict once the transcript holds it, so it survives a later
 * compaction and a step boundary. True when the run's required verdict is recorded.
 */
function noteSignoff(ctx: PolicyContext): boolean {
  if (ctx.state.finish.reviewVerdictRecorded) return true;
  if (!signoffRecorded(ctx.messages, ctx.policy.signoff)) return false;
  ctx.state.finish = { ...ctx.state.finish, reviewVerdictRecorded: true };
  return true;
}

/**
 * The sign-off hold on a PROSE answer: a reviewer run owes its `builtin_kanban_signoff`
 * verdict whether it ends through the `finish` tool or in prose — the cloud loop held
 * both. Null when no sign-off is owed or it is recorded.
 */
export function signoffSettleBlock(ctx: PolicyContext): string | null {
  const required = ctx.policy.signoff;
  if (!required || noteSignoff(ctx)) return null;
  return missingReviewVerdictMessage(required);
}

/**
 * The finish hook for a surface's engine couplings. `ctx.content` is the finish summary.
 * An adapter binds its ports with `composePolicyHooks({ finish: createFinishHook(ports) })`.
 */
export function createFinishHook(ports: FinishPorts = {}): FinishHook {
  const delegated = (ctx: PolicyContext): boolean => ports.delegated ?? ctx.task.dispatch.parentRunId !== undefined;
  const unfinishedWork = (state: RunState): string | null =>
    ports.settleWorkAfterRun ? null : outstandingWork(state.work ?? []);
  const openWork = async (ctx: PolicyContext): Promise<string | null> => {
    if (ctx.state.work?.length && !ports.settleWorkAfterRun) {
      if (ports.workEvidence) {
        const evidence = await ports.workEvidence(ctx.state.work.map((item) => item.id));
        ctx.state.work = applyWorkEvidence(ctx.state.work, evidence);
      }
      const unresolved = unfinishedWork(ctx.state);
      if (unresolved) {
        const holds = (ctx.state.workHolds ?? 0) + 1;
        ctx.state.workHolds = holds;
        if (holds > MAX_OPEN_WORK_HOLDS) throw new Error(unresolved);
        return unresolved;
      }
    }
    return ports.openWork ? ports.openWork(ctx) : null;
  };
  // Explicit finish and prose completion must check the same obligations in the same order.
  const review = async (ctx: PolicyContext) => {
    const owed = await openWork(ctx);
    if (owed) return { block: owed, reason: LINKED_WORK_OPEN };
    const repair = ports.codeHealth && await askCodeHealth(ports.codeHealth, ctx, codeHealthPathsOf(ctx.state));
    return { block: repair ?? null, reason: repair ? 'code_health' as const : undefined };
  };
  return {
    settleBlock: signoffSettleBlock,
    unfinishedWork,
    // An owner never ends with children still working — on `finish` (below) or in prose.
    liveChildren: async (ctx: PolicyContext): Promise<string | null> => {
      if (!delegated(ctx) || !ports.liveChildren) return null;
      const block = await ports.liveChildren();
      if (!block && ports.absorbChildWrites) {
        ports.beginAttempt?.();
        const paths = new Set(writtenPathsOf(ctx));
        await ports.absorbChildWrites(paths);
        ctx.state.writtenPaths = [...paths];
      }
      return block;
    },
    // A run never ends while the tickets it owns are open — on `finish` (below, after every other gate) or in prose (the kernel).
    openWork: async (ctx) => (await review(ctx)).block,
    async gate(ctx: PolicyContext): Promise<string | null> {
      noteSignoff(ctx);
      const verdict = await evaluateFinishGates({
        writtenPaths: writtenPathsOf(ctx),
        requiredSignoff: ctx.policy.signoff,
        delegated: delegated(ctx),
        summary: typeof ctx.content === "string" ? ctx.content : "",
        output: "",
        gates: ctx.state.finish,
        enterVerify: () => {
          if (ctx.policy.skipVerifyStage) return;
          ctx.state.model = applyVerifyPhase(ctx.state.model);
        },
        ports,
      });
      // The descendants' writes the gates folded in are the run's own from here on.
      if (verdict.writtenPaths) ctx.state.writtenPaths = [...verdict.writtenPaths];
      if (verdict.block) {
        ctx.state.finish = { ...ctx.state.finish, finishBlockedOnce: true };
        lastReasons.set(ctx.state, verdict.reason);
        return verdict.block;
      }
      // Every gate passed: the run's own open tickets still hold it, exactly as they hold a prose answer.
      const { block, reason } = await review(ctx);
      lastReasons.set(ctx.state, reason ?? verdict.reason);
      return block;
    },
  };
}

/** The finish hook with no engine couplings: sign-off, no-deliverable and honesty still gate. */
export const finishHook: FinishHook = createFinishHook();
