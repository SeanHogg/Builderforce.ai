/**
 * onPremRunPorts — the ONE on-prem port/policy builder (PRD 35 WS5).
 *
 * The ticket adapter (`onPremAdapter`) and the channel adapter (`channelRunPorts`) run the SAME agent on the SAME machine, so what
 * they share is built here once: the policy DATA every on-prem run carries (entry point, role, inference, verify, governance gates,
 * the delegation ask), the in-memory store (an on-prem run is one invocation; nothing resumes it) and the empty context pack.
 * What differs between them — a ticket's relay sinks and steering channel, a channel's `AgentEvent` stream bridge, its closed
 * tool catalog and delivery rungs — stays in the adapter that owns it. Nothing here decides how the run behaves.
 */

import { CODE_CHANGE_TOOLS, DEFAULT_READS_BEFORE_NUDGE, asksForSubagents, measureWorkflowSync, openRun, recordWorkflowSpan, workflowScope, samplingPolicy } from "@builderforce/agent-run";
import type { ContextSource, ModelSampling, OpenRunInput, RunOutcome, RunPolicy, RunStore } from "@builderforce/agent-run";
import type { PolicyGate } from "@builderforce/agent-tools";
import { onDeviceCostLeverOn } from "../infra/cost-levers.js";
import { logWarn } from "../logger.js";

/** The host's context pack when it builds none. */
export const EMPTY_PACK: ContextSource = { pack: () => ({ focus: [], facts: [], recall: [] }) };

/** The on-prem entry for ticket, session and child bindings. The caller receives the shared terminal outcome. */
export function openOnPremRun(input: OpenRunInput): Promise<RunOutcome> {
  return openRun({
    ...input,
    policy: { ...input.policy, entryPoint: "on-prem" },
    surface: { ...input.surface, verify: { observeNativeChecks: true, ...input.surface?.verify } },
  });
}

/** Measure the same preparation and delivery boundaries for owners and their children. */
export async function deliverOnPremRun<T>(input: OpenRunInput, setupAt: number, deliver: (outcome: RunOutcome) => T): Promise<T> {
  const scope = workflowScope(input);
  recordWorkflowSpan(input.ports.events, scope, "surface", setupAt);
  const outcome = await openOnPremRun(input);
  return measureWorkflowSync(input.ports.events, { ...scope, step: outcome.state.step, operation: "host_settle" },
    "settle", () => deliver(outcome));
}

/** Drive a session binding and close its presentation stream after the shared outcome is delivered. */
export function runOnPremSession<Stream>(binding: {
  stream: Stream;
  prepare(): { run: OpenRunInput; report(outcome: RunOutcome): void };
  finish(): void;
}): Stream {
  void (async () => {
    try {
      const bound = binding.prepare();
      bound.report(await openOnPremRun(bound.run));
    } catch (err) {
      logWarn(`[on-prem] session run failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      binding.finish();
    }
  })();
  return binding.stream;
}

export interface OnPremPolicyInput {
  /** Which tool scope the surface's catalog is (`ticket`, `chat-work`). */
  toolScope: RunPolicy["toolScope"];
  /** The request the delegation ask is read from. */
  request: string;
  /** Compiled governance gates. */
  policyGates?: readonly PolicyGate[];
  /** The model the run is pinned to, when the host chose one. */
  pinnedModel?: string;
  /**
   * `pinnedModel` is the dispatcher's explicit pin, not a routed seed: the model policy asks for it strictly, so the gateway serves
   * that model or fails the turn rather than silently swapping in another (pipeline-bench D4). The pin is still the run's own: a
   * rate limit, a too-small window or an outage releases it (`pinReleasable`), as on the cloud.
   */
  modelStrict?: boolean;
  /**
   * The operator's sampling the server decided for the run (a tenant model's stored params): it outranks the role table on every
   * turn, and a `topP` with no `temperature` sends no temperature (`samplingFor`). A surface's own `extra.sampling` wins over it.
   */
  sampling?: ModelSampling;
  /** The surface's own policy data beyond the shared base (levers, hand-off, stall exhaustion). */
  extra?: Partial<RunPolicy>;
}

/** The policy DATA every on-prem run carries. How the run behaves is the agent's. */
export function onPremPolicy(input: OnPremPolicyInput): RunPolicy {
  return {
    entryPoint: "on-prem",
    toolScope: input.toolScope,
    role: "code",
    levers: onDeviceCostLeverOn("d8_parallel_tool_calls") ? ["d8_parallel_tool_calls"] : [],
    budgets: {},
    // The ONE code-change set (D4): a planning run's first edit moves it to `code` here exactly as on every other surface.
    codeChangeTools: CODE_CHANGE_TOOLS,
    ...(input.pinnedModel ? { pinnedModel: input.pinnedModel } : {}),
    ...(input.pinnedModel && input.modelStrict ? { modelOptions: { strictPin: true, pinReleasable: true } } : {}),
    ...samplingPolicy(input.sampling),
    inference: "hybrid",
    verify: "none",
    approvalGates: [...(input.policyGates ?? [])],
    delegation: { requested: asksForSubagents(input.request), readsBeforeNudge: DEFAULT_READS_BEFORE_NUDGE },
    ...input.extra,
  };
}

/**
 * The store of a one-invocation run: nothing is loaded and nothing kept, but for what the surface names. With no `save` of the
 * surface's own it keeps nothing (`durable: false`), so only the terminal settle checkpoints. A surface that names its own `save`
 * reads what it is handed, so its store stays durable and every settle saves to it.
 */
export function inMemoryStore(own: Partial<RunStore> = {}): RunStore {
  return { load: () => undefined, save: () => undefined, ...(own.save ? {} : { durable: false as const }), ...own };
}
