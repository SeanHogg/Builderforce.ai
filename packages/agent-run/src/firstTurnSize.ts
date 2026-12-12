/**
 * How big a turn's spend hold is, in ONE place. The kernel sizes every turn's hold with {@link turnHoldSize} (the live transcript,
 * the advertised tools, the volatile tail, the reply the step's decision allows), and a host that admits work BEFORE a run exists
 * sizes the run's first turn with {@link firstTurnSize}, which is the same function over what the kernel will have at turn 1: the
 * opening rows (governance, persona, the task) the kernel seeds its transcript with, the tools it will offer, the pack its context
 * port builds, and the reply the model policy's first decision allows. So an admitted run is held at the size it was admitted on.
 *
 * The tools are the ones the run's tools policy advertises on turn 1 (asked of the same hook, over a fresh state), the sections are
 * the kernel's own (`tailSections`). What only a live run knows is not counted here, and is the only way the two can differ: the
 * memory brief and the recall lines a context policy adds, a surface's own turn menu or the guards' forced turn, and a fresh-run
 * model seed that moves the model (its role cap, the same either way, is unaffected).
 */
import type { ToolSchema } from "@builderforce/agent-tools";
import type { ContextPack, RunMessage, RunPolicy, RunPorts, RunTask, TurnSize } from "./contract.js";
import { turnSizeOf } from "./policy/compaction/rows.js";
import { blocksChildSpawn } from "./policy/subagents/child.js";
import { firstTurnReply } from "./replySize.js";
import { offeredSchemas } from "./runCatalog.js";
import { EMPTY_PACK, openingRows } from "./turnContext.js";
import { composePolicyHooks, type PolicyModules } from "./policy/index.js";
import { policyContext } from "./runContext.js";
import { freshState } from "./runState.js";
import { planSpecValidation } from "./policy/verify/specValidation.js";
import { tailSections, tailTokens, type TurnExtras } from "./turnExtras.js";
import { planWork } from "./workPlan.js";

export interface TurnHoldInput {
  transcript: readonly RunMessage[];
  tools: readonly ToolSchema[];
  /** The volatile tail the request carries after the transcript: the context pack, the memory brief and the sections. */
  tail?: { pack: ContextPack; extras: TurnExtras } | undefined;
  /** The reply the hold assumes (`replyTokensFor`). */
  maxOutputTokens: number | undefined;
  /** The model the turn is asked of (`askedModelOf`), when one is named. */
  model?: string | undefined;
}

/** The size a turn's hold is placed at: the request's input (transcript, tool schemas, tail; padded, `HOLD_INPUT_SAFETY`) and the reply it may run to. */
export function turnHoldSize(input: TurnHoldInput): TurnSize {
  return turnSizeOf({
    transcript: input.transcript,
    tools: input.tools,
    ...(input.tail ? { extraTokens: tailTokens(input.tail.pack, input.tail.extras) } : {}),
    maxOutputTokens: input.maxOutputTokens,
    model: input.model,
    conservative: true,
  });
}

/**
 * The first turn of a run of `task` under `policy` and `ports`, sized before the run exists. The context pack is read when the port
 * answers at once (a port that answers later is counted as empty: admission is a synchronous decision).
 */
export function firstTurnSize(task: RunTask, policy: RunPolicy, ports: RunPorts, modules?: Partial<PolicyModules>): TurnSize {
  const offered = offeredSchemas(ports).filter((schema) => !blocksChildSpawn(task.dispatch, schema.function.name));
  const packed = ports.context.pack(task);
  const pack = packed instanceof Promise ? EMPTY_PACK : packed;
  const transcript = openingRows(task, policy.approvalGates);
  // The state a fresh run starts from (its assigned work and spec validation ride the tail), and the tools its policy ADVERTISES on
  // turn 1 (the catalog strategy adds the meta tools and trims to the turn's set), asked of the same hook the kernel asks.
  const state = freshState(policy);
  if (task.assignedWork?.length) state.work = planWork(task.assignedWork);
  const validation = planSpecValidation(task);
  if (validation) state.specValidation = validation;
  const hooks = composePolicyHooks(modules);
  const selected = hooks.tools.select(policyContext({ task, policy, ports }, state, { messages: transcript, tools: offered }, 0, 0), offered);
  // A selection that answers later is counted as the whole offer (admission is a synchronous decision, as for the pack).
  const tools = selected && !(selected instanceof Promise) ? [...selected] : offered;
  const reply = firstTurnReply(policy, ports.model, tools.length > 0);
  return turnHoldSize({
    transcript,
    tools,
    tail: { pack, extras: { brief: null, sections: tailSections(ports, state) } },
    maxOutputTokens: reply.maxOutputTokens,
    model: reply.model,
  });
}
