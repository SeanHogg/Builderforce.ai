/**
 * THE rule for how many reply tokens a spend hold assumes for a turn. The kernel (its turn hold) and a host that admits work before
 * a run exists (the workforce's first-turn admission) both ask here, so an admitted run is held at the size it was admitted on.
 *
 * Only the model policy's own cap (`ModelDecision.maxTokens`) is ever SENT as `max_tokens`; every other answer below only sizes a
 * hold (a default cap on the request would truncate a large tool-call reply).
 */
import type { ModelTransport, RunPolicy } from "./contract.js";
import type { ModelDecision } from "./policy/hooks.js";
import { turnDecision } from "./policy/model/index.js";
import { initialModelState } from "./runState.js";

/**
 * The reply a turn's hold is sized to: the model policy's cap, else the serving model's known output ceiling
 * (`ModelTransport.maxOutput`), else the surface's declared default (`budgets.replyTokens`), else the reply reserve
 * (`budgets.reserveTokens`); `undefined` ⇒ the ledger's own expected reply. `pinnedModel` names the model when no policy spoke.
 */
export function replyTokensFor(
  decision: Pick<ModelDecision, "model" | "maxTokens"> | void,
  transport: Pick<ModelTransport, "maxOutput">,
  budgets: Pick<RunPolicy["budgets"], "replyTokens" | "reserveTokens">,
  pinnedModel?: string,
): number | undefined {
  const model = askedModelOf(decision, pinnedModel);
  const known = model ? transport.maxOutput?.(model) : undefined;
  return decision?.maxTokens ?? known ?? budgets.replyTokens ?? budgets.reserveTokens;
}

/**
 * What the FIRST turn of a run under `policy` will be held at: the model policy's own decision for a fresh run (its role cap
 * included), through {@link replyTokensFor}. `hasTools`: whether the run advertises tools (a turn without is asked as `chat`).
 *
 * It is the kernel's own path with the same inputs a run has before turn 1: the same `turnDecision` over the same initial model
 * state (`initialModelState`), the same transport ceilings and budgets. It differs from a live turn in exactly two ways, neither of
 * which a workforce agent can hit: (1) a run with `modelHandoff` asks `replyAsk(ctx)`, which reads the incoming model's window and
 * so needs a live run; here it answers "no cap" (what `replyAsk` returns until a window forces one). Workforce agents declare no
 * `modelHandoff`. (2) A fresh run's guards may seed a weaker START MODEL (D1/D2); that moves the model, not the role, so the
 * role cap is unchanged, and the model's known ceiling is only a fallback behind that cap.
 */
export function firstTurnReplyTokens(policy: RunPolicy, transport: Pick<ModelTransport, "maxOutput">, hasTools: boolean): number | undefined {
  return firstTurnReply(policy, transport, hasTools).maxOutputTokens;
}

/** The model a turn is asked of: the policy's pick, else (only when no policy spoke) the pin. The ONE reading of a decision's model. */
export function askedModelOf(decision: Pick<ModelDecision, "model"> | void, pinnedModel?: string): string | undefined {
  return decision ? decision.model : pinnedModel;
}

/** The first turn's reply AND the model it is asked of: what a hold is sized and priced by (`firstTurnReplyTokens` is the reply alone). */
export function firstTurnReply(policy: RunPolicy, transport: Pick<ModelTransport, "maxOutput">, hasTools: boolean): { maxOutputTokens: number | undefined; model: string | undefined } {
  const decision = turnDecision(policy, initialModelState(policy), hasTools, () => undefined);
  return { maxOutputTokens: replyTokensFor(decision, transport, policy.budgets, policy.pinnedModel), model: askedModelOf(decision, policy.pinnedModel) };
}
