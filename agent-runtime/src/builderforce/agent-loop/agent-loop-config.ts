/**
 * What one run of the native agent (`agent-loop.ts`) is configured with — the contract
 * the entry point, its stateful {@link Agent} wrapper (`agent.ts`) and the channel adapter
 * (`run/channelRunPorts.ts`) share.
 */

import type { PolicyGate, RunKnowledgeLog } from "@builderforce/agent-tools";
import type { RunRef, SamplingOverride } from "@builderforce/agent-run";
import type { PrefetchPort } from "@builderforce/prefetch";
import type { AgentMessage } from "../model/agent-types.js";
import type { Message, Model } from "../model/types.js";
import type { RunGovernance } from "./run-governance.js";

export interface AgentLoopConfig {
  model: Model;
  /** Host execution referenced by its lifecycle and memory ledger. */
  runId?: RunRef;
  /** The bound session was started as a sub-agent. */
  subagent?: boolean;
  /**
   * The next model to try once the current one has burned its whole stall budget
   * without emitting a single tool call — i.e. re-prompting it is spent and only a
   * DIFFERENT model can finish the request. `tried` holds every {@link modelRef}
   * already attempted this run, the run's original pin included.
   *
   * OMITTED — or returning undefined — keeps the previous behaviour exactly: the run
   * ends on {@link stallExhaustedNotice} rather than switching. That default is the
   * point. An on-prem model is an operator's explicit pin, not a gateway auto-select,
   * so this loop never reaches for a catalog of its own: the HOST decides whether a
   * successor exists and what it may be (on-prem that is the operator's own configured
   * `agents.defaults.model.fallbacks` chain — see `createStallFallbackPicker`), and a
   * host that wired nothing up gets no substitution.
   *
   * The swap is never silent: it is announced on the transcript through
   * {@link AgentLoopConfig.onModelFallback} and bounded by `MAX_MODEL_FAILOVERS`.
   */
  pickFallbackModel?: (tried: readonly string[]) => Model | undefined;
  /**
   * Called when the loop switches models mid-run, with the user-facing notice that
   * says which model gave up and why. The loop also appends the notice to the
   * transcript; this is the seam a host uses to update its own "current model" state
   * and persist the swap (see {@link Agent}).
   */
  onModelFallback?: (from: Model, to: Model, notice: string) => void;
  /** What this run learns about governance, shared by every attempt of it (see {@link RunGovernance}): which gates refused its calls, and which refused approvals not to ask again. */
  governance?: RunGovernance;
  /** The directory the run works in. A path-scoped governance gate judges an absolute path inside it by its workspace-relative form. */
  workspaceDir?: string;
  /** Converts AgentMessage[] to LLM-compatible Message[] before each LLM call. */
  convertToLlm: (messages: AgentMessage[]) => Message[] | Promise<Message[]>;
  /** Optional AgentMessage[] → AgentMessage[] transform applied before conversion. */
  transformContext?: (
    messages: AgentMessage[],
    signal?: AbortSignal,
  ) => AgentMessage[] | Promise<AgentMessage[]>;
  getSteeringMessages?: () => AgentMessage[] | Promise<AgentMessage[]>;
  /** True while a steering message waits: the rest of the turn's calls are skipped so it reaches the next model call. */
  hasSteeringMessages?: () => boolean;
  /** Be told the moment a steering message arrives (it aborts a foreground command running at that time); returns the unsubscribe. */
  onSteeringMessage?: (listener: () => void) => () => void;
  getFollowUpMessages?: () => AgentMessage[] | Promise<AgentMessage[]>;
  getApiKey?: (provider: string) => Promise<string | undefined> | string | undefined;
  apiKey?: string;
  /**
   * The run's sampling inputs for the ONE role table (D4, `samplingFor`): the operator's temperature outranks the table on every
   * turn; the persona's applies to the `chat` role only, below it. Absent ⇒ the table decides.
   */
  sampling?: SamplingOverride;
  maxTokens?: number;
  /**
   * Compiled governance gates evaluated at tool dispatch (`beforeDispatch`).
   * A `block` / `require-approval` hit short-circuits `ports.dispatch` so the
   * tool never runs; the model sees the refusal as an error tool result.
   */
  policyGates?: readonly PolicyGate[];
  /**
   * THE run's record (`infra/run-knowledge-registry.ts`), when the host keeps one — so
   * this loop's per-turn brief and the run's note and code map are one record. Omitted
   * ⇒ the loop keeps its own for the brief.
   */
  knowledge?: RunKnowledgeLog;
  /** The deterministic-first PreFetch port (bound by `channelRunPorts.ts`); omitted ⇒ no gate. */
  prefetch?: PrefetchPort;
}
