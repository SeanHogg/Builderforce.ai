/**
 * What a turn's request carries after the transcript besides the context pack: the memory brief and the sections riding the
 * volatile tail (the surface's own, the assigned work, the spec validation, a forced menu's). Made ONCE per step, in `beforeTurn`
 * (so the spend hold is sized to the request that will really be sent, tail included), and read by `completeTurn` from the
 * step's selection; a turn that was not prepared by the kernel hooks makes them there.
 */
import type { ContextPack, RunPorts, RunState } from "./contract.js";
import { defaultEstimateTokens } from "./policy/compaction/pack.js";
import type { PolicyContext, PolicyHooks } from "./policy/index.js";
import type { RunAgentInput } from "./runContext.js";
import { improvementSection } from "./policy/verify/improvement.js";
import { specValidationSection } from "./policy/verify/specValidation.js";
import { turnContextBlock, type RenderedTail } from "./turnContext.js";
import { assignedWorkSection } from "./workPlan.js";

function validationSection(state: RunState) {
  const spec = specValidationSection(state);
  return state.improvement ? [spec, improvementSection(state)].filter(Boolean).join("\n") : spec;
}

export interface TurnExtras {
  brief: string | null;
  sections: readonly string[];
  /**
   * The tail rendered from THIS pack, brief and sections, once for the turn (`prepareTurn`): the hold, the request and the hand-off
   * figure reuse it. Absent where nothing prepared the turn (a host's admission, the closing turn, an unprepared `completeTurn`),
   * which render it themselves.
   */
  rendered?: RenderedTail;
}

/** The sections riding a turn's volatile tail: the surface's own, the assigned work, the spec validation, then a forced menu's. ONE assembly for the kernel's turn and for a host's admission of its first turn. */
export function tailSections(ports: RunPorts, state: RunState, menuTail: readonly string[] = []): string[] {
  const work = assignedWorkSection(state.work ?? []);
  const validation = validationSection(state);
  return [...(ports.context.turnSections?.() ?? []), ...(work ? [`### Assigned work\n${work}`] : []), ...(validation ? [validation] : []), ...menuTail];
}

export async function turnExtras(input: RunAgentInput, state: RunState, hooks: PolicyHooks, pctx: PolicyContext, menuTail: readonly string[] = []): Promise<TurnExtras> {
  const brief = await hooks.memory.brief(pctx);
  return { brief: brief ?? null, sections: tailSections(input.ports, state, menuTail) };
}

/** The sections the forced closing turn's tail carries: the surface's own and the spec validation (no brief, no assigned work). */
export function closingSections(input: RunAgentInput, state: RunState): string[] {
  const validation = validationSection(state);
  return [...(input.ports.context.turnSections?.() ?? []), ...(validation ? [validation] : [])];
}

/** The tokens the volatile tail (context pack, brief, sections) adds to a request, by the compaction's own estimator: the turn's own render when it was made. */
export function tailTokens(pack: ContextPack, extras: TurnExtras): number {
  if (extras.rendered) return extras.rendered.blockTokens;
  const block = turnContextBlock(pack, extras.brief, extras.sections);
  return block ? defaultEstimateTokens(block) : 0;
}
