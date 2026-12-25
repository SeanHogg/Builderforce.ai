/**
 * What a step prepares once its tool selection is made and before its spend hold is placed: the compaction of the transcript (charged
 * the schemas the model will be SHOWN), the step's ONE model decision, and the turn's tail (brief, sections, and its one render). Split out of
 * `kernelHooks.ts`, which only orders the hooks; the results ride on the step's selection for the hold and for the request alike.
 * Each half is measured once per turn under the `kernel` stage (`turn_compaction`, `turn_decision`).
 */
import type { ToolSchema } from "@builderforce/agent-tools";
import { emitCompacted } from "./kernelHelpers.js";
import { paidCall } from "./kernelBudget.js";
import type { KernelRun } from "./kernelHooks.js";
import { applyCompaction, currentView, policyContext } from "./runContext.js";
import { measureKernelOperation } from "./runRequest.js";
import type { TurnSelection } from "./runTurn.js";
import { renderTurnTail } from "./turnContext.js";
import { turnExtras } from "./turnExtras.js";
import { decideModel, modelContext } from "./turnModel.js";

export async function prepareTurn(
  run: KernelRun,
  selection: TurnSelection,
  advertised: readonly ToolSchema[] | void,
  at: { step: number; stepInCall: number },
): Promise<void> {
  const { input, state, hooks, transcript, offered } = run;
  const base = currentView(transcript, offered);
  const view = advertised ? { ...base, tools: [...advertised] } : base;
  // The compaction's summary is a paid model call: it rides the same budget path as a turn (held, refused, charged).
  await measureKernelOperation(input, at.step, "turn_compaction", async () => {
    const compacted = await hooks.compaction.compact({ ...policyContext(input, state, view, at.step, at.stepInCall), paid: paidCall(run, at.step) });
    if (compacted) {
      if (!compacted.budgetExceeded) applyCompaction(state, view, compacted, at.step);
      await emitCompacted(input.ports.events, at.step, compacted);
    }
  });
  // The model decision and the turn's tail (brief, sections) are made once, here, for the request and for the hold alike.
  await measureKernelOperation(input, at.step, "turn_decision", async () => {
    selection.decision = await decideModel(hooks, modelContext(policyContext(input, state, currentView(transcript, offered), at.step, at.stepInCall), advertised ?? offered, selection.finalBy));
    const extras = await turnExtras(input, state, hooks, policyContext(input, state, view, at.step, at.stepInCall), selection.tail);
    // The volatile tail is rendered ONCE for the turn: the hold (`tailTokens`), the request and the hand-off figure reuse it.
    selection.extras = { ...extras, rendered: renderTurnTail(run.pack, extras.brief, extras.sections) };
  });
}
