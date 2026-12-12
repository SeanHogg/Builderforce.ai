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
 * The context the model policy is asked in: the step's context with the tools this turn ADVERTISES (a turn with none is
 * conversation and asks for the `chat` role), and A3's final-turn flag when the guards (or the ladder's finish) made the turn
 * final: that turn keeps the run's role and model. A surface's own final menu routes as it always asked (a no-tool turn).
 */
export function modelContext(pctx: PolicyContext, tools: readonly ToolSchema[], finalBy: "guards" | "forced" | "surface" | undefined): PolicyContext {
  return { ...pctx, tools: [...tools], ...(finalBy === "guards" || finalBy === "forced" ? { finalTurn: true as const } : {}) };
}

export async function decideModel(hooks: PolicyHooks, mctx: PolicyContext): Promise<TurnDecision> {
  return { value: (await hooks.model.resolve(mctx)) ?? undefined };
}
