/**
 * scriptedBenchModel — a {@link BenchModel} that answers from a fixed script, for the drivers' unit tests: the SAME script on
 * the Brain path (a `BrainStreamFn`-shaped stream) and the openRun path (a `ModelTransport`), so every surface's driver test is
 * held to one model behaviour. Defaults to the conformance task's script (`@builderforce/agent-run` `conformanceTask.ts`).
 *
 * Turns beyond the end of the script repeat its LAST answer (the closing prose), as `fakeGateway` does: a surface that asks once
 * more (a delivery rung, a forced final) still gets an answer instead of a script that ran dry.
 */

import { CONFORMANCE_SCRIPT, type ModelCompletion, type ModelTransport } from "@builderforce/agent-run";
import { BENCH_LANES, type BenchModel, type BrainStreamLike, type BrainStreamOptions } from "./contract.js";

const aborted = (): DOMException => new DOMException("Aborted", "AbortError");

/**
 * `inner`, with every Brain stream request's `messages` kept in `asked` (as JSON, in order) before `inner` answers it: what a
 * driver test reads to see what reached the model (the prompt's memory, the run's context).
 */
export function recordingStreamModel(inner: BenchModel, asked: string[]): BenchModel {
  return {
    ...inner,
    decorateStream: <O extends BrainStreamOptions>(): BrainStreamLike<O> => async (opts, handlers) => {
      asked.push(JSON.stringify((opts as { messages?: unknown }).messages ?? []));
      return inner.decorateStream<O>()(opts, handlers);
    },
  };
}

export function scriptedBenchModel(script: readonly ModelCompletion[] = CONFORMANCE_SCRIPT): BenchModel {
  let streamTurn = 0;
  let transportTurn = 0;
  const answer = (turn: number): ModelCompletion => script[Math.min(turn, script.length - 1)] ?? { content: "" };
  const stream: BrainStreamLike = async (opts, handlers) => {
    if (opts.signal?.aborted) throw aborted();
    const turn = answer(streamTurn++);
    if (turn.content) handlers?.onTextDelta?.(turn.content);
    const toolCalls = (turn.toolCalls ?? []).map((call) => ({ id: call.id, name: call.name, args: call.arguments }));
    const finishReason = toolCalls.length ? "tool_calls" : "stop";
    handlers?.onDone?.(finishReason);
    return { text: turn.content, toolCalls, finishReason, ...(turn.model ? { resolvedModel: turn.model } : {}) };
  };
  const transport: ModelTransport = {
    complete: async (_request, signal) => {
      if (signal?.aborted) throw aborted();
      return answer(transportTurn++);
    },
  };
  // Every lane answers from the one script: a driver test checks its wiring, not the cassette's lane keys.
  const model: BenchModel = {
    mode: "replay",
    lane: BENCH_LANES.main,
    forLane: () => model,
    decorateStream: <O extends BrainStreamOptions>() => stream as unknown as BrainStreamLike<O>,
    decorateTransport: () => transport,
    requests: () => [],
  };
  return model;
}
