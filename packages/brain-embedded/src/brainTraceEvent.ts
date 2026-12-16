/**
 * The recorded step of the Brain agent loop (split out of `brainTriage.ts`, which re-exports it).
 * A leaf type module: every trace reader and the triage report import it from here.
 */

/** One step of the Brain agent loop, recorded as it runs. */
export interface BrainTraceEvent {
  /** ISO timestamp of when the step completed. */
  ts: string;
  /**
   * Category, matching the host/cloud triage vocabulary:
   * - `llm`       — a streamed completion (model, step, tool-call count)
   * - `tool`      — a client action the model invoked (args + result)
   * - `message`   — assistant text emitted on a turn
   * - `error`     — a thrown exception or a tool result that failed
   * - `recall`    — the project Evermind recalled learned memories before answering
   * - `learn`     — the turn was contributed back to the project Evermind
   * - `reconcile` — the turn superseded (updated) recalled memories (write-through)
   */
  category: 'llm' | 'tool' | 'message' | 'error' | 'recall' | 'learn' | 'reconcile';
  /** Display label — the tool name, or `llm.complete` / `agent.message`. */
  label: string;
  /** Wall-clock duration of the step, when measured. */
  durationMs?: number;
  /**
   * `llm` steps: time-to-first-token (ms) — the delay from issuing the
   * completion request to the FIRST streamed text delta of the turn. Undefined
   * when no token arrived (a pure tool-call / empty turn). The timeline uses it
   * for the "Thought for Xs" thinking node so it reflects latency-to-first-token
   * rather than the full-turn duration.
   */
  ttftMs?: number;
  /** Tool arguments / completion request summary. */
  args?: unknown;
  /** Tool result / completion summary / error message. */
  result?: unknown;
  /** True when this step represents a failure (thrown, or `{ ok: false }`). */
  isError?: boolean;
  // --- Diagnostics (optional, populated by the loop for A-vs-B triage) ---
  /** `llm` steps: token usage the gateway reported for this completion. */
  usage?: { prompt?: number; completion?: number; total?: number };
  /** `llm` steps: OpenAI finish_reason (`stop` | `length` | `tool_calls` | …). */
  finishReason?: string | null;
  /** `llm` steps: length of the assistant text this turn produced. */
  textChars?: number;
  /**
   * `tool` steps: byte length of the FULL result the tool returned, before any
   * transcript trimming — so a diagnostics reader sees which tool flooded the
   * context even though the model only ever saw a truncated copy.
   */
  resultBytes?: number;
  /** `tool` steps: true when the result sent to the model was truncated. */
  truncated?: boolean;
  /**
   * True when this event was RECONSTRUCTED from a durable step row rather than
   * recorded live this session (see `persistedSteps.traceWithPersistedSteps`).
   * Diagnostics uses it to tell a fully-observed run from a partially-recovered
   * one, so mismatched coverage is labelled instead of silently averaged in.
   */
  recovered?: boolean;
}
