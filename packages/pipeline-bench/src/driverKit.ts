/**
 * driverKit — what every surface's `benchDriver.ts` shares, so no driver measures a run its own way (pipeline-bench D6).
 *
 * A driver opens ONE {@link BenchRecorder}, hands its model through `stream` / `transport` (turns per role, usage, model time,
 * first token), its tool dispatcher or event sink through `tool` / `events` (the call sequence), and the surface's spans
 * through `reader` (the one {@link createWorkflowReader}: a live sink, a Brain cell's trace, or persisted audit rows). `finish`
 * assembles the {@link BenchRun}. Measurement only: every wrapper hands the surface's own value through untouched.
 *
 * Every driver runs its run through {@link runBenchDriver} (the clock, Stop, the span read-back and the clean-up, once), and a
 * driver whose surface has file tools binds them to a {@link benchWorkdir}: a temporary copy of the prompt's fixture.
 *
 * No static `node:*` and no DOM: the Brain-path drivers (Rovr, the canvas, the browser worker) load it as well as the Node ones;
 * the workdir loads `node:*` lazily, only when a driver asks for one.
 */

import { CONFORMANCE_PROMPT, CONFORMANCE_TOOL, createWorkflowReader, tapEvents, type EventSink, type ModelTransport, type RunOutcomeRow, type WorkflowReader } from "@builderforce/agent-run";
import type { BenchPrompt, BenchRun, BenchToolCall, BenchTurn } from "./contract.js";
import { benchWorkdir, type BenchWorkdir } from "./benchWorkdir.js";

export { benchFixtureRoot, benchWorkdir, type BenchWorkdir } from "./benchWorkdir.js";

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

/** The usage a Brain stream result carries (`StreamChatResult.usage`). */
interface StreamUsage { prompt?: number; completion?: number; cacheRead?: number }
/** The Brain stream's shape as the kit observes it: a role on the request, a usage on the result, a text-delta handler. */
type StreamLike = (opts: never, handlers?: never) => Promise<unknown>;

export interface BenchRecorder {
  /** The ONE span reader: pass it as the surface's workflow sink, or feed it what the surface persisted. */
  readonly reader: WorkflowReader;
  /** A Brain stream, observed: each call is one model turn of the role it asks as (default `chat`). */
  stream<S extends StreamLike>(inner: S): S;
  /** An agent-run transport, observed: each `complete` is one model turn of `request.role` (default `code`). */
  transport(inner: ModelTransport): ModelTransport;
  /** One tool call, in the order the run made it. */
  tool(name: string, blocked?: boolean): void;
  /** An event sink that records each dispatched call (and each governance refusal) while the surface's own sink keeps every event. */
  events(inner: EventSink | undefined): EventSink;
  /** The run is over: its answer, its outcome row and any failure. */
  finish(end: { outcomeText: string; outcomeRow?: RunOutcomeRow; error?: unknown }): BenchRun;
}

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** Start recording one run of `prompt` on `surface`; the clock starts now (prompt submitted). */
export function benchRecorder(surface: string, prompt: BenchPrompt, now: () => number = Date.now): BenchRecorder {
  const reader = createWorkflowReader();
  const startedAt = now();
  const toolCalls: BenchToolCall[] = [];
  const turns: BenchTurn[] = [];
  const modelTurns: Record<string, number> = {};
  const usage = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0 };
  let modelMs = 0;
  let firstTokenAt: number | undefined;

  const turn = (role: string, ms: number, tokens: { input?: number; output?: number; cacheRead?: number }): void => {
    modelTurns[role] = (modelTurns[role] ?? 0) + 1;
    modelMs += ms;
    usage.inputTokens += tokens.input ?? 0;
    usage.outputTokens += tokens.output ?? 0;
    usage.cacheReadTokens += tokens.cacheRead ?? 0;
    turns.push({ role, ms, ...(tokens.input !== undefined ? { promptTokens: tokens.input } : {}), ...(tokens.output !== undefined ? { outputTokens: tokens.output } : {}), ...(tokens.cacheRead !== undefined ? { cacheReadTokens: tokens.cacheRead } : {}) });
  };
  const firstToken = (): void => { firstTokenAt ??= now(); };

  return {
    reader,
    stream<S extends StreamLike>(inner: S): S {
      const observed = async (opts: { role?: string }, handlers?: { onTextDelta?: (text: string) => void }) => {
        const began = now();
        const result = await (inner as unknown as (o: unknown, h?: unknown) => Promise<{ usage?: StreamUsage; text?: string }>)(opts, handlers ? {
          ...handlers,
          onTextDelta: (text: string) => { if (text) firstToken(); handlers.onTextDelta?.(text); },
        } : handlers);
        if (result?.text) firstToken();
        turn(opts?.role ?? "chat", now() - began, { input: result?.usage?.prompt, output: result?.usage?.completion, cacheRead: result?.usage?.cacheRead });
        return result;
      };
      return observed as unknown as S;
    },
    transport(inner) {
      return {
        ...inner,
        complete: async (request, signal) => {
          const began = now();
          const completion = await inner.complete(request, signal);
          if (completion.content.trim()) firstToken();
          turn(request.role ?? "code", now() - began, { input: completion.usage?.inputTokens, output: completion.usage?.outputTokens, cacheRead: completion.usage?.cacheReadTokens });
          return completion;
        },
      };
    },
    tool(name, blocked) {
      toolCalls.push({ ordinal: toolCalls.length, name, ...(blocked ? { blocked: true } : {}) });
    },
    events(inner) {
      return tapEvents(inner, {
        before: (event) => {
          if (event.kind === "tool.dispatched") toolCalls.push({ ordinal: toolCalls.length, name: event.tool, ...(event.ok ? {} : { blocked: true }) });
        },
      });
    },
    finish({ outcomeText, outcomeRow, error }) {
      const end = now();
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
        endToEndMs: Math.max(0, end - startedAt),
        ...(firstTokenAt !== undefined ? { firstTokenMs: Math.max(0, firstTokenAt - startedAt) } : {}),
        modelMs,
        ...(error !== undefined ? { error: messageOf(error) } : {}),
      };
    },
  };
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
  /** Hand the run's spans to the recorder's reader (after the run, whether it finished or failed). */
  readSpans?(): Promise<void> | void;
  /** Release what the drive opened (a host, a listener). */
  dispose?(): Promise<void> | void;
}

export interface BenchDriveKit<P> {
  recorder: BenchRecorder;
  /** The temporary copy of the prompt's fixture, when the driver asked for one. */
  workdir: BenchWorkdir | undefined;
  /** What `prepare` returned (the database the run reads, say). */
  prepared: P;
}

export interface BenchDriverOptions<P> {
  /** Set-up that is not part of the run (a database built for the bench): done BEFORE the clock starts. */
  prepare?: () => Promise<P>;
  /** Copy the prompt's fixture to a temporary workdir (before the clock starts), verify in it after the run, and remove it. */
  workdir?: boolean;
  now?: () => number;
}

const combined = (error: unknown, readError: unknown): string =>
  `${messageOf(error)} (and its spans could not be read back: ${messageOf(readError)})`;

/**
 * The ONE driver body every surface's `benchDriver.ts` runs: prepare and copy the fixture off the clock, start the recorder, open
 * the surface's drive, wire Stop to the bench's signal, run it, read its spans (a failed read is reported beside the run's own
 * error, never dropped), finish the {@link BenchRun}, run the prompt's `verify` in the workdir, and always release everything.
 */
export async function runBenchDriver<P = undefined>(
  surface: string,
  prompt: BenchPrompt,
  signal: AbortSignal,
  open: (kit: BenchDriveKit<P>) => Promise<BenchDrive> | BenchDrive,
  options: BenchDriverOptions<P> = {},
): Promise<BenchRun> {
  const prepared = (options.prepare ? await options.prepare() : undefined) as P;
  const workdir = options.workdir ? await benchWorkdir(prompt) : undefined;
  let drive: BenchDrive | undefined;
  let stop: (() => void) | undefined;
  try {
    const recorder = benchRecorder(surface, prompt, options.now);
    let end: BenchDriveEnd;
    try {
      drive = await open({ recorder, workdir, prepared });
      const opened = drive;
      stop = () => opened.stop();
      signal.addEventListener("abort", stop, { once: true });
      if (signal.aborted) opened.stop();
      end = await opened.run();
    } catch (error) {
      end = { outcomeText: "", error };
    }
    try {
      await drive?.readSpans?.();
    } catch (readError) {
      end = { ...end, error: end.error !== undefined ? combined(end.error, readError) : readError };
    }
    const run = recorder.finish(end);
    const verified = await workdir?.verify();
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
