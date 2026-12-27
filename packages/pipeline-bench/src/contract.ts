/**
 * The pipeline bench's contract (docs/specs/pipeline-bench.md §4): what a surface's driver is handed and what it returns.
 *
 * A surface exports ONE `BenchDriver` (`benchDriver.ts` beside the ports it owns); the bench never imports a surface.
 * The driver runs a {@link BenchPrompt} through its REAL entry with the {@link BenchModel} decorating its model, and hands
 * back a {@link BenchRun}: the workflow spans the run emitted, the tool calls it made, its model turns and its answer.
 * Everything else (fingerprints, percentiles, budgets, findings) is derived by the bench from that one shape.
 */

import type { ModelTransport, RunOutcomeRow, WorkflowMetric, WorkflowOperation, WorkflowStage } from "@builderforce/agent-run";
import type { StandardsLedgerRow } from "@builderforce/agent-tools/run-delta";

/** One prompt of the sample (`src/suite/*.json`, §5). Acceptance is outcome-based, never byte equality. */
export interface BenchPrompt {
  id: string;
  prompt: string;
  /** The fixture workspace dir, relative to `src/suite/fixtures/`. */
  fixture: string;
  surfaces: "all" | string[];
  accept: { tools?: string[]; finalIncludes?: string[]; verify?: string };
  expect: { answeredBy?: "prefetch" | "memory" | "kernel"; maxModelTurns?: number };
  /**
   * Press Stop mid-run: the bench aborts the driver's signal at the first model request after this many answered model
   * turns or requested tool calls (whichever is reached first). The bench owns the abort; drivers only honour the signal.
   */
  stop?: { afterToolCalls?: number; afterModelTurns?: number };
  /**
   * Memories the run starts with: each driver seeds them through its surface's REAL memory port before the run, so a
   * recall prompt is answered from memory, never from a fixture file.
   */
  memory?: { key: string; text: string }[];
}

/**
 * The Brain stream seam, stated structurally (the bench never imports a surface); a real `BrainStreamFn` fits it.
 * The fields of a Brain stream request the bench reads or pins; a real `StreamChatOptions` carries these and more.
 */
export interface BrainStreamOptions {
  model?: string;
  modelStrict?: boolean;
  signal?: AbortSignal;
}

export interface BrainStreamHandlers {
  onTextDelta?(delta: string): void;
  onDone?(finishReason: string | null): void;
  onModel?(model: string, account: string | undefined): void;
}

export interface BrainStreamResult {
  text: string;
  toolCalls: { id: string; name: string; args: string }[];
  finishReason: string | null;
  resolvedModel?: string;
  usage?: { prompt?: number; completion?: number; total?: number; cacheRead?: number };
}

/** A `BrainStreamFn`-compatible stream. `Opts` is the surface's own request type (a `StreamChatOptions`). */
export type BrainStreamLike<Opts extends BrainStreamOptions = BrainStreamOptions> =
  (opts: Opts, handlers?: BrainStreamHandlers) => Promise<BrainStreamResult>;

/** How the bench's model answers: a cassette replay, a pinned live recording, or real models end to end. */
export type BenchMode = "replay" | "record" | "live";

/**
 * The tool vocabulary a surface's model turns are recorded in (`surfaceProfile.json` `vocabulary`). A recorded answer names
 * tools. Every shipped surface shares the canonical recording. Older recordings retain their vocabulary on disk.
 */
export const CANONICAL_VOCABULARY = "canonical";

/**
 * The lanes of one run: each is an independent conversation with its own turn ordinals in the cassette
 * (`<promptId>/<vocabulary>/<lane>/<ordinal>`). `main` is the run itself, `summary` its compaction summaries, `child:<n>` the
 * n-th spawned child run (0-based, in spawn order).
 */
export const BENCH_LANES = {
  main: "main",
  summary: "summary",
  child: (spawnIndex: number): string => `child:${spawnIndex}`,
} as const;

/**
 * The role a compaction summary is asked as (`UTILITY_ROLE`, brain-embedded `transcriptSummarizer.ts`): the Brain stream's
 * summary asks as it, and a transport's `summarize` is counted under it, so a summary turn is ONE role on both paths.
 */
export const SUMMARY_STREAM_ROLE = "utility";

/**
 * The ONE model a run talks to, shared by Brain-path surfaces (a `BrainStreamFn`) and openRun-path surfaces (a
 * `ModelTransport`), so both read and write the same cassette. A driver wraps its own real model with the decorator its
 * path uses, or omits the inner: replay answers from the cassette, and record/live answer from the real gateway model
 * (`BF_EDITOR_KEY`, `BF_BASE_URL`), which replay never builds.
 */
export interface BenchModel {
  readonly mode: BenchMode;
  /** The model recorded in replay, or the model every turn asks for in record/live mode; record mode holds it by an exact match on the answering model (spec §4 Modes). */
  readonly pin?: string;
  /** The lane this model answers on (`main` for the run the driver was handed). */
  readonly lane: string;
  /** The tool vocabulary whose cassette turns this model reads and records; absent ⇒ {@link CANONICAL_VOCABULARY}. Every lane keeps it. */
  readonly vocabulary?: string;
  /** The same run's model on another lane (`BENCH_LANES.child(n)` for a spawned child); it shares the drift log, ordinals and vocabulary. */
  forLane(lane: string): BenchModel;
  /** Wrap a `BrainStreamFn` (`O` is its request type, a `StreamChatOptions`). */
  decorateStream<O extends BrainStreamOptions>(inner?: BrainStreamLike<O>): BrainStreamLike<O>;
  decorateTransport(inner?: ModelTransport): ModelTransport;
  /** The masked request hash of every turn this run asked, in order, with the hash the cassette holds for it. */
  requests(): readonly RequestDrift[];
}

/** One turn's request hash (model pin masked) against the cassette's: `recorded` undefined ⇒ nothing recorded for this surface yet. */
export interface RequestDrift {
  /** `<lane>/<ordinal>`. */
  turn: string;
  hash: string;
  recorded?: string;
  /** Live model time of the turn (record/live mode only). */
  ms?: number;
}

/** One tool call, in the order the run made it. */
export interface BenchToolCall {
  ordinal: number;
  name: string;
  /** The call was refused (governance, a guard, an approval). */
  blocked?: boolean;
  /** The run that made the call: a sub-agent's lane (`BENCH_LANES.child(n)`); absent for the run's own calls (`main`). */
  lane?: string;
}

/** One model turn, for the per-turn metrics (§7). `ms`/`ttftMs` are measured in live mode only. */
export interface BenchTurn {
  lane?: string;
  /** Host decision before transport decoration, for repeat comparisons. */
  route?: string;
  role: string;
  promptTokens?: number;
  outputTokens?: number;
  cacheReadTokens?: number;
  promptBytes?: number;
  ms?: number;
  ttftMs?: number;
  /** The temperature the turn asked with (`ModelRequest.sampling` / the stream's `temperature`); absent when it named none. */
  temperature?: number;
  /** The tool names the turn's request advertised, in the order sent (D2); absent when the request carried no tools array. */
  tools?: string[];
  /** The turn's call threw (an abort, a failed request): it keeps its time and this message. */
  error?: string;
  /** The thrown value's own name beside {@link error} (`AbortError` for an abort); absent for a plain `Error`. */
  errorName?: string;
}

/**
 * Where `firstTokenMs` was stamped, the first visible model text: the stream path stamps the first non-empty delta, the
 * transport path the end of the first completion carrying text (a stream that streamed no delta counts as `completion` too).
 * They are different clocks, so the report never pools them: a cell whose repeats mix sources reports p50 / p95 per source
 * (`CellReport.firstTokenBySource`, e.g. `120 / 180 (stream) · 300 / 310 (completion)`), and a single pooled `firstTokenMs`
 * only when every repeat used the same one.
 */
export type FirstTokenSource = "stream" | "completion";

/**
 * Where a surface's tool calls are recorded (pipeline-bench §4): `events`, the run's own event stream (the one recording point);
 * `dispatcher`, the kit's fallback around the surface's tool dispatcher; `auditRows`, the calls the surface persisted, read back.
 */
export type ToolRecording = "events" | "dispatcher" | "auditRows";

/** What a driver returns for one run of one prompt. */
export interface BenchRun {
  surface: string;
  promptId: string;
  /** Every `WorkflowMetric` the run emitted, read through the one `WorkflowSink` (D6). */
  workflow: WorkflowMetric[];
  toolCalls: BenchToolCall[];
  /** Model turns per role (`plan`, `code`, `review`, `chat`, …). */
  modelTurns: Record<string, number>;
  turns?: BenchTurn[];
  /** The answer the person saw. */
  outcomeText: string;
  usage: { inputTokens: number; outputTokens: number; cacheReadTokens: number };
  /** The run's §8.2 outcome row, when the surface built one: the waste counters are read from it. */
  outcomeRow?: RunOutcomeRow;
  /** The helpers the run engaged (§6), as the surface observed them. */
  helpers?: Partial<Fingerprint["helpers"]>;
  /** Prompt submitted → answer visible, and → first visible token (ms). */
  endToEndMs: number;
  /** Bench signal to driver settlement, excluding span read-back, verification and cleanup. */
  stopToSettleMs?: number;
  firstTokenMs?: number;
  /** How `firstTokenMs` was stamped ({@link FirstTokenSource}). */
  firstTokenSource?: FirstTokenSource;
  /** Model time inside the run (ms); end to end minus this is pipeline overhead. */
  modelMs?: number;
  /** The `verify` script passed, when the prompt has one (the driver runs it in its fixture). */
  verified?: boolean;
  /**
   * Where the run's tool calls were actually recorded, as the driver kit stamps it. It must equal the surface's declared
   * `surfaceProfile.json` `recording` (absent there ⇒ `events`), or the run is a `recording` finding; absent here ⇒ not checked.
   */
  recording?: ToolRecording;
  /**
   * The run's engineering-standards ledger (D8 §2.5), set by the suite runner, never by a driver: measured by run-delta on the
   * run's fixture workdir when the kit disposes it (`standardsScope.ts`). Absent when the run opened no workdir (not measured,
   * never 0 fails), when that measurement failed (reported), and on records written before this field existed. Informational:
   * reported per cell, never compared, budgeted or gated.
   */
  standards?: readonly StandardsLedgerRow[];
  /**
   * The run's workflow trace, set by a driver whose outcome row is built outside the run (the cloud reads its spans back): an
   * in-process run carries it on `outcomeRow.trace`, which wins. Absent ⇒ efficiency not measured. Informational only.
   */
  trace?: RunOutcomeRow["trace"];
  /** How many telemetry rows the host WROTE for the run's spans, as the driver counted them; absent ⇒ write amplification unmeasured. */
  telemetryWrites?: number;
  /** The run failed outright; the bench records it as a finding. */
  error?: string;
}

/** One driver per surface, built on that surface's real entry. */
export interface BenchDriver {
  surface: string;
  start(prompt: BenchPrompt, model: BenchModel, signal: AbortSignal): Promise<BenchRun>;
}

/** One stage or operation's durations across the repeats of one (prompt, surface). */
export interface StageSample {
  stage: WorkflowStage;
  operation?: WorkflowOperation;
  samples: number[];
  p50: number;
  p95: number;
  /** p50 over each run's own (stage total ÷ its model turns) — what a `per: "turn"` budget is held to. */
  perTurnP50: number;
  /** p50 over each run's own (stage total ÷ its tool calls) — what a `per: "call"` budget is held to. */
  perCallP50: number;
}

/** A run reduced to what must be the same on every surface (§6). Timings are stripped. */
export interface Fingerprint {
  surface: string;
  promptId: string;
  /** `stage` or `stage:operation`, in the order the spans opened. */
  path: string[];
  helpers: {
    prefetchVerdict?: string;
    memoryVerdict?: string;
    deterministicFinish?: boolean;
    /** D2, informational (catalogs differ by surface by design): the first tool-carrying turn's advertised set, sorted. */
    toolRanker?: string;
    /** D2, informational: how many tools the first tool-carrying turn advertised. */
    advertisedTools?: number;
    /** D2, informational: a stable hash of the first tool-carrying turn's ordered advertised names. */
    catalogOrderHash?: string;
    /** D2, compared: every tool-carrying turn's advertised order agrees with one total order (the prompt cache stays warm). */
    catalogOrderStable?: boolean;
    promptCacheStable?: boolean;
    /** Each role's temperature; a role whose turns asked with different temperatures reports them all (sorted), a finding. */
    samplingByRole?: Record<string, number | number[]>;
    routingSource?: string;
  };
  routes?: string[];
  toolSequence: string[];
  modelTurns: Record<string, number>;
  accepted: boolean;
  /**
   * Non-terminal settles of a DURABLE store (`settle` span counter `durable: 1`) that have no completed `store_save`. The path leaves tick
   * saves out, so this is where a durable host that lost one is reported (`compareFingerprints`, field `durableSave`). Absent ⇒ none.
   * A cell's fingerprint carries its worst repeat's count (`analyze.ts`).
   */
  missingDurableSaves?: number;
}

export const stageKey = (stage: string, operation?: string): string => (operation ? `${stage}:${operation}` : stage);
