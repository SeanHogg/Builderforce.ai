/**
 * The turn's tool selection, made once per step in `beforeTurn` and measured under the `kernel` stage (`tool_selection`): the guards'
 * forced-turn ladder, the surface's own menu, A3's final turn and the tools policy's ranked set. Split out of `kernelHooks.ts`, which
 * only orders the hooks. The turn is counted here, when its preparation begins (`tallyTurnAsked`): every per-turn operation of the
 * step (this selection, its compaction, its decision, its request) is held to that count, including a turn contained before its request.
 */
import type { TurnContext } from "@builderforce/agent-loop";
import type { ToolSchema } from "@builderforce/agent-tools";
import type { RunMessage } from "./contract.js";
import { finalSource } from "./kernelHelpers.js";
import type { KernelRun } from "./kernelHooks.js";
import { blocksChildSpawn } from "./policy/subagents/child.js";
import { currentView, policyContext } from "./runContext.js";
import { measureKernelOperation } from "./runRequest.js";
import type { TurnSelection } from "./runTurn.js";
import { tallyTurnAsked } from "./telemetry/runTally.js";

export function selectTurn(run: KernelRun, ctx: TurnContext<RunMessage>): Promise<TurnSelection> {
  // The turn is begun: counted once, before anything of it is measured (`completeTurn` counts only a turn no kernel hook prepared).
  if (run.state.telemetry) tallyTurnAsked(run.state.telemetry);
  return measureKernelOperation(run.input, ctx.step, "tool_selection", () => selectTools(run, ctx));
}

async function selectTools(run: KernelRun, ctx: TurnContext<RunMessage>): Promise<TurnSelection> {
  const { input, state, hooks, transcript, offered } = run;
  const ports = input.ports;
  // Compaction charges the schemas the model will be SHOWN, not every tool the surface
  // could run: a board with hundreds of tools advertises a fixed, ranked set.
  const base = currentView(transcript, offered);
  const selectNow = async (): Promise<readonly ToolSchema[] | void> => hooks.tools.select(policyContext(input, state, base, ctx.step, ctx.stepInCall), offered);
  // The guards' forced-turn ladder (a surface that binds it) decides first, BEFORE the tools are selected: the plan budget's
  // hand-off turn moves the policy to the coding role, which the selection then reads. A provider failure the model policy
  // re-asks takes the SAME forced turn again: a retry never spends what the ladder had decided.
  const retry = state.retryForced ?? (run.selection?.retried ? run.selection.forced : undefined);
  delete state.retryForced;
  const forced = retry ?? await hooks.guards.forcedTurn?.(policyContext(input, state, base, ctx.step, ctx.stepInCall), { select: async () => (await selectNow()) ?? offered, cache: run.cache });
  // The surface may shape the turn (force it, add to the menu); it is asked once per step, and the policy's selection is its input.
  const surfaceMenu = await ports.platform?.turn?.({
    step: ctx.step,
    select: async () => (forced ? forced.selected : (await selectNow()) ?? offered),
    progress: { rungs: state.stall?.rungs ?? {} },
    cache: run.cache,
    ...(forced?.menu ? { forced: forced.menu } : {}),
  });
  const menu = surfaceMenu ?? forced?.menu;
  // A3's `finish` (the guards' `finalTurn`): the run's change is made and verified, so this turn offers NO tools — the model writes
  // its final report and the run ends. An empty menu is a decision the turn honours, and a forced tool choice cannot apply to it.
  // A turn the SURFACE already forced (its own required call) wins this step: the finish is not dropped — it stays pending in the
  // guards' state and takes the next step. It is only spent in `afterTurn`, once the final turn was actually answered, so a run
  // evicted between the snapshot and the answer still owes it.
  // The SURFACE may mark its own menu final (`TurnMenu.final`: a finishing run's last, empty menu): it is judged as A3's final turn
  // is: it advertises no tools (the turn is judged against that empty menu) and takes no tool choice. It spends nothing of the
  // guards' pending finish.
  const carriedFinal = run.facts.finalContinue;
  run.facts.finalContinue = undefined;
  const finalBy = finalSource(menu, () => hooks.guards.finalTurn?.(policyContext(input, state, base, ctx.step, ctx.stepInCall)) === true, forced?.menu) ?? carriedFinal;
  const finalTurn = finalBy !== undefined;
  const advertised = finalTurn ? [] : (menu?.tools ?? forced?.selected ?? (await selectNow()))
    ?.filter((schema) => !blocksChildSpawn(input.task.dispatch, schema.function.name));
  return {
    tools: advertised,
    ...(forced ? { forced } : {}),
    ...(menu?.toolChoice && !finalTurn ? { toolChoice: menu.toolChoice } : {}),
    ...(menu?.tail && menu.tail.length > 0 ? { tail: menu.tail } : {}),
    ...(finalBy ? { final: true as const, finalBy } : {}),
  };
}
