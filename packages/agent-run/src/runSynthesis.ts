/**
 * The forced no-tools final synthesis (PRD 35 §6.2): a run that ended without an answer gets ONE bounded extra call, with the
 * stall policy's prompt and no tools, so the agent always speaks (`brain/agentReplyLoop.ts`). Split out of `runTurn.ts`, which
 * keeps the ordinary turn and the tool dispatch.
 */
import type { ToolSchema } from "@builderforce/agent-tools";
import type { ContextPack, ModelCompletion, RunMessage, RunState } from "./contract.js";
import { settleBudgetTurn } from "./kernelBudget.js";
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
import { closingSections } from "./turnExtras.js";

/** The hard cap on the forced synthesis turn's answer — the source's bounded extra call. */
export const SYNTHESIS_MAX_TOKENS = 1_000;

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
  const fields = hooks.model.turnFields?.(pctx);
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
