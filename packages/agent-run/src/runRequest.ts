/**
 * What every model request of a run shares, whoever asks: the measured call to the transport, the ONE write of the served
 * model, and the turn's ask folded onto the request. `runTurn.ts` (an ordinary turn) and `runSynthesis.ts` (the forced closing
 * turn) both build on these.
 */
import type { ModelCompletion, ModelRequest, RunPolicy, RunState } from "./contract.js";
import type { TurnAsk } from "./policy/model/handoff.js";
import type { RunAgentInput } from "./runContext.js";
import { computeCounters } from "./telemetry/computeSpan.js";
import { measureWorkflow, workflowScope, type WORKFLOW_OPERATION_DEFS, type WorkflowCounters, type WorkflowOperation } from "./telemetry/workflowMetrics.js";

/** The operations the registry places under the `kernel` stage (derived, so a new kernel operation is one registry row). */
export type KernelOperation = { [K in WorkflowOperation]: (typeof WORKFLOW_OPERATION_DEFS)[K]["stage"] extends "kernel" ? K : never }[WorkflowOperation];

/** One kernel operation of a step, measured under the `kernel` stage with the run's scope and its abort signal. */
export function measureKernelOperation<T>(input: RunAgentInput, step: number, operation: KernelOperation, action: () => Promise<T>, counters?: WorkflowCounters<T>): Promise<T> {
  return measureWorkflow(input.ports.events, { ...workflowScope(input, step), operation }, "kernel", action, undefined, input.signal, counters);
}

/** The request span's numbers: the on-device compute use the transport reported, else none (an unmeasured request records no zeros). */
const completionCounters = (completion: ModelCompletion): Record<string, number> | undefined => computeCounters(completion.compute);

/**
 * One model request, measured as the step's `kernel` span. The ONE place a completion's `compute` use is recorded (on that span),
 * whichever host's transport served it: no host writes it itself.
 */
export function measureModelRequest(input: RunAgentInput, step: number, request: ModelRequest, operation: "model_request" | "model_synthesis" = "model_request"): Promise<ModelCompletion> {
  return measureKernelOperation(input, step, operation, () => input.ports.model.complete(request, input.signal), completionCounters);
}

/**
 * What served a turn is what the next one asks for - except `default` (the gateway's own
 * auto label, not a model) and under a strict pin, which the policy keeps. The ONE write of
 * the served model, for the turn and for the closing synthesis alike.
 */
export function adoptServedModel(policy: RunPolicy, state: RunState, served: string | undefined): void {
  // A plain model policy (`RunPolicy.modelStart.plain`: the Brain's) holds no model of its own between turns, as its own loop never
  // did: a held model would also close the analysis -> code re-ask, which only a run holding none earns.
  if (policy.modelStart?.plain) return;
  if (served && served !== "default" && !state.model.strictPin) state.model = { ...state.model, model: served };
}

/** What a request carries beyond the transcript and the tools: the turn's ask of the transport. */
export function withoutToolChoiceIf(drop: boolean, fields: Partial<ModelRequest>): Partial<ModelRequest> {
  if (!drop || !("toolChoice" in fields)) return fields;
  const { toolChoice: _dropped, ...rest } = fields;
  return rest;
}

export function askFields(ask: Partial<TurnAsk> | undefined): Partial<ModelRequest> {
  if (!ask) return {};
  return {
    ...(ask.role ? { role: ask.role } : {}),
    ...(ask.phase ? { phase: ask.phase } : {}),
    ...(ask.toolChoice ? { toolChoice: ask.toolChoice } : {}),
    ...(ask.strict ? { strict: true } : {}),
    ...(ask.excludeModels && ask.excludeModels.length > 0 ? { excludeModels: ask.excludeModels } : {}),
    // The sampling the model policy decided for the ask's role (D4): the transport sends it as it is.
    ...(ask.sampling ? { sampling: ask.sampling } : {}),
  };
}
