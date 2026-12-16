/**
 * The bench's Stop button (spec §5 `stop-midrun`): a prompt with `stop` has its run aborted by the BENCH, never by a driver.
 * The trigger wraps the run's `BenchModel`: it counts answered model turns (compaction summaries and child lanes included) and the tool calls those turns asked for, and at the
 * first model request after the prompt's threshold it aborts the driver's signal and refuses that request. Any model request
 * after the abort is refused too, and counted: a stopped run must not ask the model again.
 *
 * A prompt without `stop` gets the model back untouched and its signal is never aborted.
 */

import type { ModelCompletion, ModelRequest, ModelTransport } from "@builderforce/agent-run";
import type { BenchModel, BenchPrompt, BrainStreamLike, BrainStreamOptions } from "./contract.js";

/** What the trigger saw: recorded beside the run so the accept rule can judge the stop. */
export interface StopOutcome {
  /** The abort fired. */
  aborted: boolean;
  /** Tool calls the model had asked for when the abort fired: the run may have executed at most these. */
  toolCallsAtAbort: number;
  /** Model requests attempted after the abort (each was refused). A clean stop has 0. */
  requestsAfterAbort: number;
}

export interface StopTrigger {
  model: BenchModel;
  outcome(): StopOutcome;
}

const abortError = (): DOMException => new DOMException("Aborted", "AbortError");

/** Wrap `model` so `controller` is aborted per `prompt.stop`; `undefined` stop ⇒ the model as given. */
export function stopTrigger(model: BenchModel, stop: BenchPrompt["stop"], controller: AbortController): StopTrigger {
  const state: StopOutcome = { aborted: false, toolCallsAtAbort: 0, requestsAfterAbort: 0 };
  if (!stop || (stop.afterModelTurns === undefined && stop.afterToolCalls === undefined)) return { model, outcome: () => ({ ...state }) };
  let turns = 0;
  let toolCalls = 0;

  /** Before a model request: refuse it once stopped, or stop now when the threshold is reached. */
  const gate = (): void => {
    if (state.aborted) { state.requestsAfterAbort += 1; throw abortError(); }
    const reached = (stop.afterModelTurns !== undefined && turns >= stop.afterModelTurns)
      || (stop.afterToolCalls !== undefined && toolCalls >= stop.afterToolCalls);
    if (!reached) return;
    state.aborted = true;
    state.toolCallsAtAbort = toolCalls;
    controller.abort();
    throw abortError();
  };
  const answered = (calls: number): void => { turns += 1; toolCalls += calls; };

  /** One model request through the gate: refused once stopped, counted once answered. */
  const gated = async <T>(ask: () => Promise<T>, calls: (answer: T) => number): Promise<T> => {
    gate();
    const answer = await ask();
    answered(calls(answer));
    return answer;
  };
  const wrap = (inner: BenchModel): BenchModel => ({
    mode: inner.mode,
    lane: inner.lane,
    ...(inner.pin ? { pin: inner.pin } : {}),
    // The inner lane keeps its vocabulary through `forLane`; the wrapper reports it too, so a driver reads one model.
    ...(inner.vocabulary ? { vocabulary: inner.vocabulary } : {}),
    requests: () => inner.requests(),
    // A child lane is the same run: one Stop ends it too.
    forLane: (lane) => wrap(inner.forLane(lane)),
    decorateStream<O extends BrainStreamOptions>(stream?: BrainStreamLike<O>): BrainStreamLike<O> {
      const decorated = inner.decorateStream(stream);
      return (opts, handlers) => gated(() => decorated(opts, handlers), (result) => result.toolCalls.length);
    },
    decorateTransport(transport?: ModelTransport): ModelTransport {
      const decorated = inner.decorateTransport(transport);
      const calls = (completion: ModelCompletion): number => completion.toolCalls?.length ?? 0;
      return {
        ...decorated,
        complete: (request: ModelRequest, signal?: AbortSignal) => gated(() => decorated.complete(request, signal), calls),
        // A compaction summary is a model request too: counted, and refused after Stop.
        ...(decorated.summarize ? { summarize: (request: ModelRequest, signal?: AbortSignal) => gated(() => decorated.summarize!(request, signal), calls) } : {}),
      };
    },
  });
  const wrapped = wrap(model);
  return { model: wrapped, outcome: () => ({ ...state }) };
}
