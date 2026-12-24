/**
 * driverKit — what every surface's `benchDriver.ts` shares, so no driver measures a run its own way (pipeline-bench D6).
 *
 * A driver opens ONE {@link BenchRecorder}, hands its model through `brainStream` / `transport` (turns per role, usage, model
 * time, first token), its run's event sink through `events` (the call sequence: THE recording point, each call on its run's
 * lane and blocked from its own result), and the surface's spans through `reader` (the one {@link createWorkflowReader}: a live
 * sink, a Brain cell's trace, or persisted audit rows). `finish` assembles the {@link BenchRun}. Measurement only: every wrapper
 * hands the surface's own value through untouched.
 *
 * Every driver runs its run through {@link runBenchDriver} (the clock, Stop, the span read-back and the clean-up, once), and a
 * driver whose surface has file tools binds them to a {@link benchWorkdir}: a temporary copy of the prompt's fixture.
 *
 * No static `node:*` and no DOM: the Brain-path drivers (Rovr, the canvas, the browser worker) load it as well as the Node ones;
 * the workdir loads `node:*` lazily, only when a driver asks for one.
 */

/** Disposable fixture workspaces have no repository, remote or authority to publish. */
export const FIXTURE_SHIP_POLICY = Object.freeze({ mode: "leave_uncommitted", merge: "never", review: "none", source: "default" } as const);

import { CONFORMANCE_PROMPT, CONFORMANCE_TOOL, createWorkflowReader, tapEvents, type EventSink, type ModelCompletion, type ModelRequest, type ModelTransport, type RunOutcomeRow, type WorkflowReader } from "@builderforce/agent-run";
import { BENCH_LANES, SUMMARY_STREAM_ROLE, type BenchModel, type BenchPrompt, type BenchRun, type BenchToolCall, type BenchTurn, type BrainStreamLike, type FirstTokenSource, type ToolRecording } from "./contract.js";
import { benchWorkdir, type BenchWorkdir } from "./benchWorkdir.js";
import { isBlockedResult } from "./driverKitResults.js";
import { errorNameOf, messageOf } from "./errors.js";
import { askedTemperature } from "./samplingByRole.js";
import { advertisedToolNames } from "./advertisedTools.js";

/** What a turn's request asked with, as the turn records it: its temperature (D4) and its advertised tool names, in order (D2). */
type AskedOf = Pick<BenchTurn, "lane" | "route" | "temperature" | "tools">;
const askedOf = (request: { model?: unknown; strict?: boolean; modelStrict?: boolean; routingMode?: unknown; temperature?: unknown; sampling?: { temperature?: unknown }; tools?: unknown } | undefined): AskedOf =>
  ({
    route: request?.model || request?.routingMode || request?.strict || request?.modelStrict
      ? [request.strict || request.modelStrict ? "pin" : request.routingMode ?? "auto", request.model ?? ""].join("/")
      : undefined,
    temperature: askedTemperature(request), tools: advertisedToolNames(request),
  });

export type { BenchWorkdir } from "./benchWorkdir.js";
export { benchRefusal, isBlockedResult } from "./driverKitResults.js";
/** Drivers read a thrown value the same way the kit does: one leaf, re-exported through the kit's entry. */
export { messageOf } from "./errors.js";

/**
 * The ONE read-only prompt every surface's driver unit test runs: the conformance task over the suite's `basic` fixture. Frozen,
 * so no test can change it for the next; a test that needs a variant spreads it.
 */
export const BENCH_READ_ONLY_PROMPT: Readonly<BenchPrompt> = Object.freeze({
  id: "read-only",
  prompt: CONFORMANCE_PROMPT,
  fixture: "basic",
  surfaces: "all",
  accept: Object.freeze({ tools: [CONFORMANCE_TOOL] }),
  expect: Object.freeze({}),
}) as BenchPrompt;

/**
 * The ONE memory prompt the drivers' unit tests run: a recall answered from the memory the prompt seeds (the suite's
 * `memory-recall`, over the `basic` fixture). Frozen, as {@link BENCH_READ_ONLY_PROMPT} is.
 */
export const BENCH_MEMORY_PROMPT: Readonly<BenchPrompt> = Object.freeze({
  id: "memory-recall",
  prompt: "What did we decide about the release branch name?",
  fixture: "basic",
  surfaces: "all",
  accept: Object.freeze({ finalIncludes: ["release/next"] }),
  expect: Object.freeze({}),
  memory: Object.freeze([Object.freeze({ key: "decision.release-branch-name", text: "The release branch is named release/next." })]),
}) as BenchPrompt;

let benchKey = -7_000_000;
/**
 * A fresh key for one bench run (its chat id, run key, session or dispatch id): negative, so it sits below every id a real chat,
 * session or dispatch takes, and never reused in this process. The ONE counter every driver takes its keys from.
 */
export const nextBenchKey = (): number => (benchKey -= 1);

/** The role a model turn is counted under when its request names none: ONE default for the stream and the transport path. */
const DEFAULT_TURN_ROLE = "chat";

/** The usage a Brain stream result carries (`StreamChatResult.usage`). */
interface StreamUsage { prompt?: number; completion?: number; cacheRead?: number }
/** The Brain stream's shape as the kit observes it: a role on the request, a usage on the result, a text-delta handler. */
type StreamLike = (opts: never, handlers?: never) => Promise<unknown>;

export interface BenchRecorder {
  /** The ONE span reader: pass it as the surface's workflow sink, or feed it what the surface persisted. */
  readonly reader: WorkflowReader;
  /** A Brain stream, observed: each call is one model turn of the role it asks as (default {@link DEFAULT_TURN_ROLE}). */
  stream<S extends StreamLike>(inner: S, lane?: string): S;
  /** The bench model's Brain stream (`model.decorateStream()`), observed, typed as the surface's own stream (`BrainStreamFn`). */
  brainStream<S extends StreamLike = BrainStreamLike>(model: Pick<BenchModel, "decorateStream"> & { lane?: string }): S;
  /** An agent-run transport, observed: each `complete` a turn of `request.role` (default `chat`), each `summarize` of `utility`. */
  transport(inner: ModelTransport): ModelTransport;
  /**
   * THE recording point: an event sink for ONE run that records each `tool.dispatched` it carries, in dispatch order, on `lane`
   * (the run's own `main` by default; a sub-agent's sink `child:<n>`), blocked exactly when that call's own result is a refusal
   * ({@link isBlockedResult}). Every call the kernel dispatches as `tool.dispatched` is recorded, meta tools and gate refusals
   * included; the kernel emits none for a read-coverage stub or a parked approval's result (`kernelHooks.ts`), so those are not
   * recorded here (the {@link wrapTool} fallback does record them). The surface's own sink keeps every event. Stamps the run's
   * `recording` as `events`.
   */
  events(inner: EventSink | undefined, lane?: string): EventSink;
  /**
   * {@link events} on the lane of a run's spawn index, as a surface's event seam hands it (`decorateEvents(events, child)`): the
   * run's own `main` when `child` is undefined, the n-th sub-agent's `child:<n>` otherwise. ONE mapping for every such seam.
   */
  laneEvents(inner: EventSink | undefined, child?: number): EventSink;
  /**
   * The ONE exception to {@link events}, kept for D1: the browser agent worker runs its own loop, not `openRun`, so it emits no
   * run events. One call of `name` through the surface's dispatcher, recorded when it is made (call order) on `lane`, and
   * blocked by the SAME rule as {@link events}, from the result `call` returns. A synchronous call stays synchronous. It sees
   * every call the dispatcher makes, read-coverage stubs and parked-approval results included, which {@link events} does not.
   * Stamps the run's `recording` as `dispatcher` (unless {@link events} was bound). Retire it when D1 ports the worker onto `openRun`.
   */
  wrapTool<R>(name: string, call: () => R, lane?: string): R;
  /** A call the surface persisted, read back after the run with its persisted verdict (the cloud's audit rows), on the run's own lane. */
  tool(name: string, blocked?: boolean): void;
  /** The run is over: the clock stops now (the span read-back and the verify that follow are never timed). */
  stopClock(): void;
  noteStop(): void;
  /** The run's record: its answer, its outcome row and any failure. */
  finish(end: { outcomeText: string; outcomeRow?: RunOutcomeRow; error?: unknown }): BenchRun;
}

/** Start recording one run of `prompt` on `surface`; the clock starts now (prompt submitted). */
export function benchRecorder(surface: string, prompt: BenchPrompt, now: () => number = Date.now): BenchRecorder {
  const reader = createWorkflowReader();
  const startedAt = now();
  let endedAt: number | undefined;
  let stoppedAt: number | undefined;
  const toolCalls: BenchToolCall[] = [];
  const turns: BenchTurn[] = [];
  const modelTurns: Record<string, number> = {};
  const usage = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0 };
  let modelMs = 0;
  let firstTokenAt: number | undefined;
  let firstTokenSource: FirstTokenSource | undefined;
  /** Where this run's calls were recorded (`events` wins over the `dispatcher` fallback); unset for `tool`'s read-back. */
  let recording: ToolRecording | undefined;

  const turn = (role: string, ms: number, tokens: { input?: number; output?: number; cacheRead?: number }, error: unknown, asked: AskedOf): void => {
    const errorName = errorNameOf(error);
    modelTurns[role] = (modelTurns[role] ?? 0) + 1;
    modelMs += ms;
    usage.inputTokens += tokens.input ?? 0;
    usage.outputTokens += tokens.output ?? 0;
    usage.cacheReadTokens += tokens.cacheRead ?? 0;
    turns.push({
      role, ms,
      ...(asked.lane && asked.lane !== BENCH_LANES.main ? { lane: asked.lane } : {}),
      ...(asked.route ? { route: asked.route } : {}),
      ...(asked.temperature !== undefined ? { temperature: asked.temperature } : {}),
      ...(asked.tools !== undefined ? { tools: asked.tools } : {}),
      ...(tokens.input !== undefined ? { promptTokens: tokens.input } : {}),
      ...(tokens.output !== undefined ? { outputTokens: tokens.output } : {}),
      ...(tokens.cacheRead !== undefined ? { cacheReadTokens: tokens.cacheRead } : {}),
      ...(error !== undefined ? { error: messageOf(error) } : {}),
      ...(errorName !== undefined ? { errorName } : {}),
    });
  };
  const firstToken = (source: FirstTokenSource): void => {
    if (firstTokenAt !== undefined) return;
    firstTokenAt = now();
    firstTokenSource = source;
  };
  /** One call, in the order it is recorded; its verdict is its own (`blocked`), never another call's. */
  const record = (name: string, blocked: boolean, lane: string = BENCH_LANES.main): BenchToolCall => {
    const call: BenchToolCall = { ordinal: toolCalls.length, name, ...(lane !== BENCH_LANES.main ? { lane } : {}), ...(blocked ? { blocked: true } : {}) };
    toolCalls.push(call);
    return call;
  };
  /** One model call, timed: a call that throws is still a turn (its time and its error), then rethrown to the surface. */
  const timed = async <T>(role: string, call: () => Promise<T>, tokensOf: (result: T) => { input?: number; output?: number; cacheRead?: number }, asked: AskedOf): Promise<T> => {
    const began = now();
    let result: T;
    try {
      result = await call();
    } catch (error) {
      turn(role, now() - began, {}, error, asked);
      throw error;
    }
    turn(role, now() - began, tokensOf(result), undefined, asked);
    return result;
  };

  const recorder: BenchRecorder = {
    reader,
    stream<S extends StreamLike>(inner: S, lane?: string): S {
      const call = inner as unknown as (o: unknown, h?: unknown) => Promise<{ usage?: StreamUsage; text?: string } | undefined>;
      const observed = (opts: { role?: string; temperature?: number; tools?: unknown } | undefined, handlers?: { onTextDelta?: (text: string) => void }) =>
        timed(opts?.role ?? DEFAULT_TURN_ROLE, async () => {
          const result = await call(opts, handlers ? {
            ...handlers,
            onTextDelta: (text: string) => { if (text) firstToken("stream"); handlers.onTextDelta?.(text); },
          } : handlers);
          // A stream that handed the surface no delta shows its text when the completion ends.
          if (result?.text) firstToken("completion");
          return result;
        }, (result) => ({ input: result?.usage?.prompt, output: result?.usage?.completion, cacheRead: result?.usage?.cacheRead }), { ...askedOf(opts), lane });
      return observed as unknown as S;
    },
    brainStream<S extends StreamLike = BrainStreamLike>(model: Pick<BenchModel, "decorateStream"> & { lane?: string }): S {
      return recorder.stream(model.decorateStream() as unknown as S, model.lane);
    },
    transport(inner) {
      const tokensOf = (completion: ModelCompletion) => ({ input: completion.usage?.inputTokens, output: completion.usage?.outputTokens, cacheRead: completion.usage?.cacheReadTokens });
      return {
        ...inner,
        complete: (request, signal) => timed(request.role ?? DEFAULT_TURN_ROLE, async () => {
          const completion = await inner.complete(request, signal);
          if (completion.content?.trim()) firstToken("completion");
          return completion;
        }, tokensOf, askedOf(request)),
        // A summary is a turn too: its error (a pin mismatch) lands in `turns` even when the surface swallows it. No first token.
        ...(inner.summarize ? { summarize: (request: ModelRequest, signal?: AbortSignal) => timed(request.role ?? SUMMARY_STREAM_ROLE, () => inner.summarize!(request, signal), tokensOf, askedOf(request)) } : {}),
      };
    },
    events(inner, lane) {
      recording = "events";
      return tapEvents(inner, {
        before: (event) => {
          if (event.kind === "tool.dispatched") record(event.tool, isBlockedResult(event.result), lane);
        },
      });
    },
    laneEvents(inner, child) {
      return recorder.events(inner, child === undefined ? BENCH_LANES.main : BENCH_LANES.child(child));
    },
    wrapTool<R>(name: string, call: () => R, lane?: string): R {
      recording ??= "dispatcher";
      const recorded = record(name, false, lane);
      const judge = <T>(result: T): T => {
        if (isBlockedResult(result)) recorded.blocked = true;
        return result;
      };
      const result = call();
      const pending = result as { then?: unknown } | null | undefined;
      return (pending && typeof pending.then === "function" ? Promise.resolve(result).then(judge) : judge(result)) as R;
    },
    tool(name, blocked) {
      record(name, blocked === true);
    },
    noteStop() {
      if (endedAt === undefined) stoppedAt ??= now();
    },
    stopClock() {
      endedAt ??= now();
    },
    finish({ outcomeText, outcomeRow, error }) {
      const end = endedAt ?? now();
      return {
        surface,
        promptId: prompt.id,
        workflow: reader.spans(),
        toolCalls,
        modelTurns,
        turns,
        outcomeText,
        usage,
        ...(outcomeRow ? { outcomeRow } : {}),
        ...(recording ? { recording } : {}),
        endToEndMs: Math.max(0, end - startedAt),
        ...(stoppedAt !== undefined ? { stopToSettleMs: Math.max(0, end - stoppedAt) } : {}),
        ...(firstTokenAt !== undefined ? { firstTokenMs: Math.max(0, firstTokenAt - startedAt), firstTokenSource } : {}),
        modelMs,
        ...(error !== undefined ? { error: messageOf(error) } : {}),
      };
    },
  };
  return recorder;
}

/** A Brain run store's persistence port, as the kit observes it: the rows a chat saves. */
interface SavesRows { sendMessages(chatId: number, rows: never[]): Promise<unknown> }

/**
 * The surface's persistence with the run's answer read off it: the last assistant row with text it saved (in a chat `ofChat`
 * accepts, when given: a sub-agent's rows land in its own chat). The rows still reach the surface's own port untouched.
 */
export function captureAnswer<P extends SavesRows>(persistence: P, ofChat?: (chatId: number) => boolean): { persistence: P; answer(): string } {
  let answer = "";
  const send = persistence.sendMessages.bind(persistence) as (chatId: number, rows: readonly { role?: unknown; content?: unknown }[]) => Promise<unknown>;
  return {
    persistence: {
      ...persistence,
      sendMessages: async (chatId: number, rows: readonly { role?: unknown; content?: unknown }[]) => {
        const saved = await send(chatId, rows);
        if (!ofChat || ofChat(chatId)) for (const row of rows) if (row.role === "assistant" && typeof row.content === "string" && row.content) answer = row.content;
        return saved;
      },
    } as P,
    answer: () => answer,
  };
}

/** One memory as an Evermind recall returns it (`@seanhogg/builderforce-memory/evermind` `EvermindRecallItem`). */
export interface BenchRecallItem { id: number; text: string; score: number; tier: "project" }
/** An Evermind recall (`EvermindRecallResult`): the project's posture plus the recalled memories. */
export interface BenchRecall { seeded: boolean; version: number; mode: "connected"; items: BenchRecallItem[] }

/**
 * The prompt's `memory`, as a Brain host's memory port takes it (`EvermindRunHooks.recall`): an in-memory project memory that
 * recalls every seeded fact for any ask, as a seeded Evermind recalls a project's decisions. Undefined when the prompt seeds
 * nothing, so the run binds no memory at all (as a signed-out run does). Build it in `prepare`: seeding is off the clock.
 */
export function benchMemoryRecall(prompt: Pick<BenchPrompt, "memory">): { recall(query: string): Promise<BenchRecall | null> } | undefined {
  const facts = prompt.memory ?? [];
  if (facts.length === 0) return undefined;
  const items: BenchRecallItem[] = facts.map((fact, index) => ({ id: index + 1, text: fact.text, score: 1, tier: "project" }));
  return { recall: async (query) => (query.trim() ? { seeded: true, version: 1, mode: "connected", items } : null) };
}

/** What a driver's run ended with: the answer the person saw, the surface's outcome row, and any failure the surface reported. */
export interface BenchDriveEnd {
  outcomeText: string;
  outcomeRow?: RunOutcomeRow;
  error?: unknown;
}

/** One run as a driver opens it on its surface's real entry; {@link runBenchDriver} owns the clock, Stop, the spans and the clean-up. */
export interface BenchDrive {
  /** Run the prompt to its end through the surface's entry. A throw is the run's failure. */
  run(): Promise<BenchDriveEnd>;
  /** Press Stop: the surface's own stop (called once, at the signal's abort, or at once when it is already aborted). */
  stop(): void;
  /** Hand the run's spans to the recorder's reader (after the run and off the clock, whether it finished or failed). */
  readSpans?(): Promise<void> | void;
  /** Release what the drive opened (a host, a listener). */
  dispose?(): Promise<void> | void;
}

export interface BenchDriveKit<P> {
  recorder: BenchRecorder;
  /** The temporary copy of the prompt's fixture, when the driver asked for one. */
  workdir: BenchWorkdir | undefined;
  /** What `prepare` returned (the database the run reads, the memory the prompt seeded). */
  prepared: P;
}

/** What `prepare` is handed: the prompt, and the fixture copy when the driver asked for one. */
export interface BenchPrepareContext {
  prompt: BenchPrompt;
  workdir: BenchWorkdir | undefined;
}

// Mount a local fixture copy through the browser's read-only attachment port.
export async function prepareBrowserWorkspace({ prompt, workdir }: BenchPrepareContext) {
  if (!workdir) throw new Error('A browser attachment requires a fixture workspace');
  const { readFile, readdir } = await import('node:fs/promises');
  const { join, relative, sep } = await import('node:path');
  const workspaceFiles = new Map<string, string>();
  for (const entry of await readdir(workdir.root, { recursive: true, withFileTypes: true })) {
    if (entry.isSymbolicLink()) throw new Error('Unexpected link in attached workspace');
    if (!entry.isFile()) continue;
    const path = join(entry.parentPath, entry.name);
    workspaceFiles.set(relative(workdir.root, path).split(sep).join('/'), await readFile(path, 'utf8'));
  }
  return { workspaceFiles, memory: benchMemoryRecall(prompt) };
}

export interface BenchDriverOptions<P> {
  /**
   * Set-up that is not part of the run, done BEFORE the clock starts: a database built for the bench, and the prompt's `memory`
   * seeded through the surface's memory port. The ONE seam for seeding: nothing a driver seeds is ever timed.
   */
  prepare?: (context: BenchPrepareContext) => P | Promise<P>;
  /** Copy the prompt's fixture to a temporary workdir (before the clock starts), verify in it after the run, and remove it. */
  workdir?: boolean;
  now?: () => number;
}

/** The run's own error, with a failure of the bench's after-run work (`what`) reported beside it, never dropped. */
const besides = (error: unknown, what: string, after: unknown): unknown =>
  error === undefined ? after : `${messageOf(error)} (and ${what}: ${messageOf(after)})`;

/**
 * The ONE driver body every surface's `benchDriver.ts` runs: copy the fixture and prepare (seed) off the clock, start the
 * recorder, open the surface's drive, wire Stop to the bench's signal, run it, stop the clock, read its spans and run the
 * prompt's `verify` in the workdir (each failure reported beside the run's own error, never dropped), finish the
 * {@link BenchRun}, and always release everything.
 */
export async function runBenchDriver<P = undefined>(
  surface: string,
  prompt: BenchPrompt,
  signal: AbortSignal,
  open: (kit: BenchDriveKit<P>) => Promise<BenchDrive> | BenchDrive,
  options: BenchDriverOptions<P> = {},
): Promise<BenchRun> {
  let workdir: BenchWorkdir | undefined;
  let drive: BenchDrive | undefined;
  let stop: (() => void) | undefined;
  try {
    workdir = options.workdir ? await benchWorkdir(prompt) : undefined;
    const prepared = (options.prepare ? await options.prepare({ prompt, workdir }) : undefined) as P;
    const recorder = benchRecorder(surface, prompt, options.now);
    let end: BenchDriveEnd;
    try {
      drive = await open({ recorder, workdir, prepared });
      const opened = drive;
      stop = () => { recorder.noteStop(); opened.stop(); };
      signal.addEventListener("abort", stop, { once: true });
      if (signal.aborted) stop();
      end = await opened.run();
    } catch (error) {
      end = { outcomeText: "", error };
    }
    recorder.stopClock();
    try {
      await drive?.readSpans?.();
    } catch (readError) {
      end = { ...end, error: besides(end.error, "its spans could not be read back", readError) };
    }
    let verified: boolean | undefined;
    try {
      verified = await workdir?.verify();
    } catch (verifyError) {
      end = { ...end, error: besides(end.error, "its verify could not run", verifyError) };
    }
    const run = recorder.finish(end);
    return verified === undefined ? run : { ...run, verified };
  } finally {
    if (stop) signal.removeEventListener("abort", stop);
    try {
      await drive?.dispose?.();
    } finally {
      await workdir?.dispose();
    }
  }
}
