/**
 * The bench's model: record/replay/live decorators over BOTH model seams a surface can have, a Brain `BrainStreamFn` and an
 * agent-run `ModelTransport`, sharing ONE cassette (spec §4 Modes). Replay answers by (prompt, lane, ordinal), so every surface
 * gets the same model behaviour and only our pipeline is measured. Each request's masked wire hash (model pin masked) is stored
 * beside the answer per surface; a hash that changes is reported as request drift. The Brain stream types are structural
 * (`contract.ts`).
 *
 * Vocabulary: a cassette turn is keyed `<prompt>/<vocabulary>/<lane>/<ordinal>`. A surface reads and records only its own tool
 * vocabulary's turns (`surfaceProfile.json`), so a surface with its own tool names is never handed tools it lacks; every lane of
 * a run keeps the vocabulary the run's model was created with.
 *
 * Record mode holds the wire to the pin: an answer whose model is not the pinned one fails the recording (no silent swap).
 *
 * Lanes: every run starts on `main`. A compaction summary is asked on the `summary` lane (a transport's `summarize`, or a Brain
 * stream request with the utility role), and a child run's driver takes `model.forLane(childLane(n))`. Each lane counts its own
 * ordinals, so a fold or a child never shifts the main turns.
 *
 * Record/live with no inner: the BenchModel answers from the real gateway model (`realModel.ts`), built lazily on the first
 * live request. Replay never builds it.
 */

import type { ModelCompletion, ModelRequest, ModelTransport } from "@builderforce/agent-run";
import { stableStringify } from "@builderforce/agent-tools";
import { fnv1a64Hex } from "@builderforce/code/hash";
import { BENCH_LANES, CANONICAL_VOCABULARY, SUMMARY_STREAM_ROLE, type BenchMode, type BenchModel, type BrainStreamHandlers, type BrainStreamLike, type BrainStreamOptions, type BrainStreamResult, type RequestDrift } from "./contract.js";
import type { CassetteResponse, CassetteStore } from "./cassetteStore.js";
import { realModelTransport, streamOverTransport } from "./realModel.js";
import { copyWire, normalise } from "./wireMask.js";

/** Replay found no recorded answer for this (prompt, vocabulary, lane, turn): the cassette is stale or the surface asked an extra turn. */
export class CassetteMissError extends Error {
  constructor(readonly promptId: string, readonly turn: string, readonly vocabulary: string = CANONICAL_VOCABULARY) {
    super(`pipeline-bench: no cassette for prompt '${promptId}' (${vocabulary} vocabulary) turn ${turn} — re-record with \`pnpm --dir packages/pipeline-bench bench --mode record --model <id> --prompt ${promptId}\``);
    this.name = "CassetteMissError";
  }
}

/** The request fields the bench's model pin writes (record/live) and replay leaves alone: masked out of the hash in every mode. */
const PIN_FIELDS = ["model", "modelStrict", "strict"] as const;

/** The masked hash of a request: wire copy → model pin masked → volatile fields masked → key-sorted JSON → FNV-1a 64. */
export function requestHash(request: Record<string, unknown>): string {
  const wire = copyWire(request);
  for (const field of PIN_FIELDS) delete wire[field];
  return fnv1a64Hex(stableStringify(normalise(wire)));
}

export { SUMMARY_STREAM_ROLE };

/** A streamed answer is replayed in chunks of this many characters, so the streaming paths run as they do live. */
const CHUNK = 24;

const aborted = (): DOMException => new DOMException("Aborted", "AbortError");

function responseFromStream(result: BrainStreamResult): CassetteResponse {
  const usage = result.usage;
  return {
    text: result.text,
    toolCalls: result.toolCalls.map((c) => ({ id: c.id, name: c.name, arguments: c.args })),
    finishReason: result.finishReason,
    ...(result.resolvedModel !== undefined ? { model: result.resolvedModel } : {}),
    ...(usage ? { usage: { inputTokens: usage.prompt, outputTokens: usage.completion, cacheReadTokens: usage.cacheRead } } : {}),
  };
}

function streamFromResponse(response: CassetteResponse): BrainStreamResult {
  const usage = response.usage;
  return {
    text: response.text,
    toolCalls: response.toolCalls.map((c) => ({ id: c.id, name: c.name, args: c.arguments })),
    finishReason: response.finishReason,
    ...(response.model !== undefined ? { resolvedModel: response.model } : {}),
    ...(usage ? { usage: { prompt: usage.inputTokens, completion: usage.outputTokens, cacheRead: usage.cacheReadTokens } } : {}),
  };
}

function responseFromCompletion(completion: ModelCompletion): CassetteResponse {
  const usage = completion.usage;
  return {
    text: completion.content,
    toolCalls: (completion.toolCalls ?? []).map((c) => ({ id: c.id, name: c.name, arguments: c.arguments })),
    finishReason: completion.finishReason ?? ((completion.toolCalls?.length ?? 0) > 0 ? "tool_calls" : "stop"),
    ...(completion.model !== undefined ? { model: completion.model } : {}),
    ...(usage ? { usage: { inputTokens: usage.inputTokens, outputTokens: usage.outputTokens, cacheReadTokens: usage.cacheReadTokens } } : {}),
  };
}

function completionFromResponse(response: CassetteResponse): ModelCompletion {
  return {
    content: response.text,
    ...(response.toolCalls.length ? { toolCalls: response.toolCalls.map((c) => ({ ...c })) } : {}),
    ...(response.finishReason !== null ? { finishReason: response.finishReason } : {}),
    ...(response.model !== undefined ? { model: response.model } : {}),
    ...(response.usage ? { usage: { ...response.usage } } : {}),
  };
}

/** Replay one recorded answer through the stream handlers, in chunks, honouring the abort signal between them. */
async function replayStream(response: CassetteResponse, handlers: BrainStreamHandlers | undefined, signal: AbortSignal | undefined): Promise<BrainStreamResult> {
  if (response.model !== undefined) handlers?.onModel?.(response.model, undefined);
  for (let i = 0; i < response.text.length; i += CHUNK) {
    if (signal?.aborted) throw aborted();
    handlers?.onTextDelta?.(response.text.slice(i, i + CHUNK));
    await Promise.resolve();
  }
  if (signal?.aborted) throw aborted();
  handlers?.onDone?.(response.finishReason);
  return streamFromResponse(response);
}

export interface BenchModelOptions {
  mode: BenchMode;
  promptId: string;
  surface: string;
  store: CassetteStore;
  /** The pinned model for record/live (spec §4): asked by name, and in record mode any other answering model fails the turn. */
  pin?: string;
  /** The surface's tool vocabulary (`surfaceProfile.json`): whose cassette turns it reads and records. Default `canonical`. */
  vocabulary?: string;
  now?: () => number;
  /** The real model a record/live request falls to when the driver passed no inner; default: the gateway from the environment. */
  realModel?: () => ModelTransport;
}

/**
 * A recording is pinned to ONE model: an answer from any other (a gateway swap, a fallback, an unnamed model) fails the
 * recording, naming both, before anything is written.
 */
function assertPinned(pin: string | undefined, response: CassetteResponse, turn: string): void {
  if (pin === undefined || response.model === pin) return;
  throw new Error(`pipeline-bench: recording is pinned to '${pin}' but turn ${turn} was answered by '${response.model ?? "an unnamed model"}'; nothing was recorded for it`);
}

/** What every lane of one run shares: the drift rows, each lane's ordinal, and the lazily built real model. */
interface RunState {
  drift: RequestDrift[];
  ordinals: Map<string, number>;
  real?: ModelTransport;
}

/** The summary lane of `lane`: `summary` for the main conversation, `<lane>:summary` for a child's own compaction. */
const summaryLaneOf = (lane: string): string => (lane === BENCH_LANES.main ? BENCH_LANES.summary : `${lane}:${BENCH_LANES.summary}`);

/** One run's model, on the `main` lane. */
export function createBenchModel(options: BenchModelOptions): BenchModel {
  return laneModel(options, { drift: [], ordinals: new Map() }, BENCH_LANES.main);
}

function laneModel(options: BenchModelOptions, state: RunState, lane: string): BenchModel {
  const { mode, promptId, surface, store, pin } = options;
  const vocabulary = options.vocabulary ?? CANONICAL_VOCABULARY;
  const now = options.now ?? Date.now;

  const nextTurn = (onLane: string): string => {
    const n = state.ordinals.get(onLane) ?? 0;
    state.ordinals.set(onLane, n + 1);
    return String(n);
  };
  /** The real model, built on first use (record/live only: replay never reaches it). */
  const real = (): ModelTransport => (state.real ??= (options.realModel ?? (() => realModelTransport()))());

  /** Answer one turn: from the cassette (replay, or a turn already recorded this session), else from the live model. */
  async function answer(onLane: string, request: Record<string, unknown>, live: () => Promise<CassetteResponse>): Promise<{ response: CassetteResponse; replayed: boolean }> {
    const turn = nextTurn(onLane);
    const hash = requestHash(request);
    const entry = mode === "live" ? undefined : store.read(promptId, vocabulary, onLane, turn);
    const row: RequestDrift = { turn: `${onLane}/${turn}`, hash, ...(entry?.requestHashes[surface] !== undefined ? { recorded: entry.requestHashes[surface] } : {}) };
    state.drift.push(row);
    if (entry) {
      if (mode === "record") store.write({ ...entry, requestHashes: { ...entry.requestHashes, [surface]: hash } });
      return { response: entry.response, replayed: true };
    }
    if (mode === "replay") throw new CassetteMissError(promptId, `${onLane}/${turn}`, vocabulary);
    const started = now();
    const response = await live();
    row.ms = now() - started;
    if (mode === "record") {
      assertPinned(pin, response, `${promptId} ${onLane}/${turn}`);
      store.write({ promptId, vocabulary, lane: onLane, turn, response, requestHashes: { [surface]: hash } });
    }
    return { response, replayed: false };
  }

  const pinStream = <O extends BrainStreamOptions>(opts: O): O => (pin && mode !== "replay" ? { ...opts, model: pin, modelStrict: true } : opts);
  const pinRequest = (request: ModelRequest): ModelRequest => (pin && mode !== "replay" ? { ...request, model: pin, strict: true } : request);

  return {
    mode,
    lane,
    vocabulary,
    ...(pin ? { pin } : {}),
    forLane: (other) => laneModel(options, state, other),
    decorateStream<O extends BrainStreamOptions>(inner?: BrainStreamLike<O>): BrainStreamLike<O> {
      return async (opts, handlers) => {
        const pinned = pinStream(opts);
        const onLane = (opts as { role?: unknown }).role === SUMMARY_STREAM_ROLE ? summaryLaneOf(lane) : lane;
        let live: BrainStreamResult | undefined;
        const { response, replayed } = await answer(onLane, pinned as unknown as Record<string, unknown>, async () => {
          const stream = inner ?? streamOverTransport<O>(real());
          live = await stream(pinned, handlers);
          return responseFromStream(live);
        });
        return replayed ? replayStream(response, handlers, opts.signal) : live!;
      };
    },
    decorateTransport(inner?: ModelTransport): ModelTransport {
      const call = (method: "complete" | "summarize") => async (request: ModelRequest, signal?: AbortSignal): Promise<ModelCompletion> => {
        if (signal?.aborted) throw aborted();
        const pinned = pinRequest(request);
        const onLane = method === "summarize" ? summaryLaneOf(lane) : lane;
        let live: ModelCompletion | undefined;
        const { response, replayed } = await answer(onLane, pinned as unknown as Record<string, unknown>, async () => {
          const target = inner ?? real();
          const run = method === "summarize" && target.summarize ? target.summarize.bind(target) : target.complete.bind(target);
          live = await run(pinned, signal);
          return responseFromCompletion(live);
        });
        if (signal?.aborted) throw aborted();
        return replayed ? completionFromResponse(response) : live!;
      };
      return {
        ...(inner?.window ? { window: inner.window.bind(inner) } : {}),
        ...(inner?.maxOutput ? { maxOutput: inner.maxOutput.bind(inner) } : {}),
        complete: call("complete"),
        summarize: call("summarize"),
      };
    },
    requests: () => state.drift.map((d) => ({ ...d })),
  };
}
