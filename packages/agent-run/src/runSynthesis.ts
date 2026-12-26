/**
 * The forced no-tools final synthesis (PRD 35 §6.2): a run that ended without an answer gets ONE bounded extra call, with the
 * stall policy's prompt and no tools, so the agent always speaks (`brain/agentReplyLoop.ts`). Split out of `runTurn.ts`, which
 * keeps the ordinary turn and the tool dispatch.
 */
import type { LoopResult } from "@builderforce/agent-loop";
import type { ToolSchema } from "@builderforce/agent-tools";
import { RUN_CANCELLED_REASON, type ContextPack, type ModelCompletion, type RunMessage, type RunState } from "./contract.js";
import { grantedReply, holdTurn, settleBudgetTurn } from "./kernelBudget.js";
import type { KernelRun } from "./kernelHooks.js";
import { turnSizeOf } from "./policy/compaction/rows.js";
import type { PolicyHooks } from "./policy/index.js";
import type { SynthesisWhy } from "./policy/hooks.js";
import type { UsdBudget } from "./policy/budget/usd.js";
import { renderTaskState } from "./policy/tools/taskState.js";
import { appendRows, currentView, emit, policyContext, type RunAgentInput } from "./runContext.js";
import { adoptServedModel, askFields, measureModelRequest } from "./runRequest.js";
import { isResumable } from "./runTurn.js";
import { tallyTurn, type RunTally } from "./telemetry/runTally.js";
import { withVolatileTail } from "./turnContext.js";
import { closingModelContext } from "./turnModel.js";
import { closingSections, tailTokens } from "./turnExtras.js";

/** The hard cap on the forced synthesis turn's answer — the source's bounded extra call. */
export const SYNTHESIS_MAX_TOKENS = 1_000;

/**
 * Whether the run gets the ONE forced no-tools turn before it settles (§6.2): its loop ended without an answer (a budget spent, a
 * breaker tripped, a finish with nothing to say), and nothing else settles it first (a Stop, an accepted blocker, a question).
 */
export function closingTurnDue(run: KernelRun, loop: LoopResult): boolean {
  if (run.stopped || loop.cancelled || run.input.signal?.aborted || run.blocker || loop.awaitingInput) return false;
  return loop.exhausted || (loop.finished && loop.ok && !loop.output.trim());
}

/** Make the closing turn ({@link closingTurnDue}). Returns how the run settles on it, or undefined when it keeps the outcome the loop left. */
export async function closingTurn(run: KernelRun, loop: LoopResult): Promise<{ kind: "finished" | "failed"; extra: { output?: string; reason?: string; cause?: unknown } } | undefined> {
  const { input, state, hooks, transcript, pack, tally, budget } = run;
  const { signal } = input;
  let output: string | null = null;
  // The forced turn is a model call like any other: it is held to the cap (and reserved on a shared ledger) first. A refused
  // one is never made - the run settles on the budget's own words, or on the exhausted reason.
  const why = loop.exhausted && loop.exhaustedBy === "failures" ? { failureStreak: loop.failureStreak } : {};
  // The hold is sized to the closing turn: the transcript plus its closing prompt, and the reply it is capped to.
  const closing = hooks.stall.synthesis?.(policyContext(input, state, currentView(transcript, []), state.step, 0), why);
  const held = budget
    ? await holdTurn(budget, turnSizeOf({
      transcript,
      extra: closing ?? undefined,
      extraTokens: tailTokens(pack, { brief: null, sections: closingSections(input, state) }),
      maxOutputTokens: SYNTHESIS_MAX_TOKENS,
      conservative: true,
    }), signal)
    : undefined;
  // Cancelled while waiting for room: nothing was held, nothing was asked.
  if (held === "cancelled") return { kind: "failed", extra: { reason: RUN_CANCELLED_REASON } };
  if (held?.kind === "contain") {
    // The same event the main loop emits when it contains a run, so a refused closing turn is as visible as a refused one.
    await emit(input.ports.events, { kind: "budget.contained", step: state.step, spentMc: held.spentMc, capMc: held.capMc, unpricedCalls: held.unpricedCalls, text: held.text, blocker: held.blocker });
    return loop.exhausted ? undefined : { kind: "finished", extra: { output: held.text } };
  }
  try {
    // A run the failure breaker stopped says so: the closing prompt names the streak (`StallStyle.failureSynthesis`).
    // A hold the ledger granted for a SHORTER reply is what the closing turn is capped to (the hold is that reply's worst case).
    output = await synthesizeFinal(input, state, hooks, transcript, pack, tally, closing, why, budget, Math.min(SYNTHESIS_MAX_TOKENS, grantedReply(held) ?? SYNTHESIS_MAX_TOKENS), run.offered);
  } catch (err) {
    // Whatever escaped the synthesis turn settles the run the way any other port exception does: the cause rides only when the
    // surface says it is resumable (`synthesizeFinal` rethrows only those); anything else fails the run terminal.
    if (signal?.aborted) budget?.forfeit();
    else budget?.release();
    return { kind: "failed", extra: { reason: err instanceof Error ? err.message : String(err), ...(isResumable(input, err) ? { cause: err } : {}) } };
  }
  // The forced turn IS charged: `synthesizeFinal` settles its usage on the run's meter (`settleBudgetTurn`), which drops the hold
  // it placed. What is left to do is a hold no usage settled (the call failed or said nothing): it goes back, unless an abort cut
  // the request off mid-flight (`synthesizeFinal` answers null for that): then the provider may bill it, so it is forfeited.
  if (signal?.aborted) budget?.forfeit();
  else budget?.release();
  return output ? { kind: "finished", extra: { output } } : undefined;
}

/**
 * The answer is shaped by the stall policy's `settle` and recorded in the transcript. Returns null when the policy has no prompt,
 * the transport fails, or the model still says nothing — the caller keeps the outcome it had. `closing` is the prompt the caller
 * already asked the stall policy for (the one its spend hold was sized to), never asked for again here.
 */
export async function synthesizeFinal(
  input: RunAgentInput,
  state: RunState,
  hooks: PolicyHooks,
  transcript: RunMessage[],
  pack: ContextPack,
  tally: RunTally,
  /** The closing prompt (`hooks.stall.synthesis`), already made by the caller. */
  closing: string | null | void,
  /** What stopped the run (a failure streak), so a transport can record the turn as the forced closing one. */
  why: SynthesisWhy = {},
  /** The run's USD budget: the closing turn's cost counts toward the run's own cap like any other turn's. */
  budget?: UsdBudget,
  /** The reply the turn's hold was priced for (the granted one when the ledger clamped it): the request carries exactly this. */
  maxTokens: number = SYNTHESIS_MAX_TOKENS,
  /** The run's catalog: a run that had tools closes in its own role, a conversation in `chat` (`closingModelContext`). */
  offered: readonly ToolSchema[] = [],
): Promise<string | null> {
  if (input.signal?.aborted) return null;
  if (!closing) return null;
  // The closing turn is the run's final report: decided by the ONE final-turn role rule (`turnModel.ts`), never as conversation.
  const pctx = closingModelContext(policyContext(input, state, currentView(transcript, []), state.step, 0), offered);

  const decision = await hooks.model.resolve(pctx);
  // As in `completeTurn`: the policy's pick (absent on purpose after a pin was released),
  // else - only when no policy spoke - the pin.
  const model = decision ? decision.model : input.policy.pinnedModel;
  const fields = hooks.model.turnFields?.(pctx, decision);
  const ask: RunMessage = { role: "user", content: closing };
  let completion: ModelCompletion;
  try {
    completion = await measureModelRequest(input, state.step,
      {
        messages: [...withVolatileTail(transcript, pack, null, closingSections(input, state)), ask],
        ...(model ? { model, strict: decision?.strict ?? false } : {}),
        maxTokens,
        // A transport records this turn as the run's forced closing one (and what stopped the run), never an ordinary turn.
        ...(why.failureStreak !== undefined ? { forcedFinish: why } : {}),
        ...askFields(fields),
        // The closing turn's sampling: the decision's, made once for the turn (the role it keeps samples as that role).
        ...(decision?.sampling ? { sampling: decision.sampling } : {}),
        ...(renderTaskState(state.taskState) ? { progress: renderTaskState(state.taskState) } : {}),
      },
      "model_synthesis",
    );
  } catch (err) {
    // A resumable interruption (an eviction) is not "the model said nothing": it ends this tick and the host re-arms the run.
    if (isResumable(input, err)) throw err;
    return null;
  }
  adoptServedModel(input.policy, state, completion.model);
  tallyTurn(tally, completion.model, completion.usage);
  await settleBudgetTurn(budget, input.ports.events, state.step, completion.usage, completion.model);
  await emit(input.ports.events, {
    kind: "model.completed",
    step: state.step,
    ...(completion.model ? { model: completion.model } : {}),
    ...(completion.usage ? { usage: completion.usage } : {}),
  });

  const raw = completion.content ?? "";
  // A closing turn that said nothing is NO answer: the surface's `settle` shaping must not turn silence into a filler reply
  // (the Brain's `accept` answers an empty text "No response."), or the run would finish instead of failing on the breaker.
  if (!raw.trim()) return null;
  const output = hooks.stall.settle ? hooks.stall.settle(pctx, raw) : raw.trim();
  if (!output) return null;
  appendRows(input, transcript, ask, { role: "assistant", content: output });
  return output;
}
