/**
 * The model decision of one step, made ONCE. The spend hold is sized to the reply the decision caps (`replyTokensFor`) and the
 * request carries the same decision, so both read the one `hooks.model.resolve` answer: asking twice could size a hold to one
 * role's cap and send another's, and would run the policy's side effects twice. `beforeTurn` makes it (after the tool selection
 * and the compaction it depends on) and stores it on the step's selection; `completeTurn` reads it from there.
 */
import type { ToolSchema } from "@builderforce/agent-tools";
import type { ModelDecision, PolicyContext, PolicyHooks } from "./policy/hooks.js";

/** The model decision for a step, kept on the step's selection. `value` is absent when no policy spoke. */
export interface TurnDecision {
  value: ModelDecision | undefined;
  /** The ledger could pay only a shorter reply than the decision allows: the request is sent with exactly this `max_tokens` (the hold is its worst case). */
  replyCap?: number;
}

/** The step's decision, its reply clamped to what the spend ledger granted (`SpendReservation.maxOutputTokens`). Still the ONE decision of the step. */
export function clampReply(decision: TurnDecision, granted: number): TurnDecision {
  return { ...decision, replyCap: Math.min(granted, decision.replyCap ?? granted) };
}

/** The `max_tokens` the request carries: the model policy's own cap, tightened to the granted reply when the ledger clamped it. Nothing else is ever sent. */
export function sentMaxTokens(decision: TurnDecision | undefined): number | undefined {
  const caps = [decision?.value?.maxTokens, decision?.replyCap].filter((cap): cap is number => cap !== undefined);
  return caps.length > 0 ? Math.min(...caps) : undefined;
}

/**
 * THE role rule for a turn that advertises no tools (pipeline-bench D4), in one place for every surface: an ORDINARY turn with no
 * tools is conversation and asks for the `chat` role; a FINAL turn is the run's report, not conversation, so it keeps the run's
 * role and model (`PolicyContext.finalTurn`). Final, whoever made it so: A3's finish (`guards`), the guards' forced-ladder finish
 * passed through (`forced`), or a surface's own final menu (`surface`). Before, a surface's own final turn asked `chat` while
 * A3's kept the role, so the same closing turn was counted under two roles depending on who closed the run.
 */
export function modelContext(pctx: PolicyContext, tools: readonly ToolSchema[], finalBy: "guards" | "forced" | "surface" | undefined): PolicyContext {
  return { ...pctx, tools: [...tools], ...(finalBy !== undefined ? { finalTurn: true as const } : {}) };
}

/**
 * The context the forced closing synthesis (`runSynthesis.ts`) is decided in: it advertises no tools, and it is the run's final
 * report, so a run that had tools keeps its role (the same rule as {@link modelContext}'s final turn). A run that never had a tool
 * (a conversation) closes as the conversation it was, in the `chat` role. Before, the synthesis always asked `chat`: a tool run
 * that ended through it counted one `chat` turn where a run closed by A3's final turn counted its own role.
 */
export function closingModelContext(pctx: PolicyContext, offered: readonly ToolSchema[]): PolicyContext {
  return { ...pctx, tools: [], ...(offered.length > 0 ? { finalTurn: true as const } : {}) };
}

export async function decideModel(hooks: PolicyHooks, mctx: PolicyContext): Promise<TurnDecision> {
  return { value: (await hooks.model.resolve(mctx)) ?? undefined };
}
