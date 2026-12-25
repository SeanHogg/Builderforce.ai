/**
 * onPremAdapter — the ON-PREM entry point of the one agent for TICKETS (PRD 35 WS5, §3.1).
 *
 * It BUILDS PORTS and calls `openRun`; it has no loop, no policy and no branch on
 * behaviour. `RunPolicy.entryPoint` is the telemetry label `on-prem` and is never read
 * here. Every difference between this machine and the cloud or the editor arrives as a
 * port:
 *
 *   model        — local first (`onPremLocalFirst`: a model the machine's bfi engine serves runs
 *                  here, failing over to the gateway), else the gateway (`gatewayModelTransport`),
 *                  observed so the portal gets its chat and tool-audit frames (`onPremEvents`);
 *   capabilities — node fs + a real shell + memory + delegation (`onPremProvider`);
 *   store        — in memory for the invocation: an on-prem ticket run is one invocation
 *                  and nothing ever resumes it (a late steer starts a NEW follow-up run);
 *   events       — relay frames through the host's {@link OnPremRunSinks}, plus the
 *                  uniform outcome row;
 *   human        — the process-wide approval gate (`onPremHuman`): questions through the
 *                  provider's `human` capability, governance approvals straight to the gate;
 *   steering     — the relay's steering queue (`SteeringChannel`): a steer reaches the next
 *                  model call, one that lands during the last turn is taken too, and what
 *                  is still queued when the run settles goes back to the host as a late steer;
 *   context      — the host's pack (empty when it builds none), its recall filled from the
 *                  workspace's knowledge index (`onPremRecall`, OWN-G010).
 *
 * Only the relay's ticket path calls {@link runOnPremAgent}. Channels, cron and the CLI
 * run on the same agent through `channelRunPorts.ts` (their own ports: the embedded runner's
 * provider stream and tools, over the contract's native message blocks, closed tool catalog
 * and host-chosen failover); neither adapter has a loop or any policy.
 */

import { randomUUID } from "node:crypto";
import { RUN_CANCELLED_REASON, offeredSchemas, ownerRunSystemPrompt, workFinishPorts } from "@builderforce/agent-run";
import type { ChildModelSeam, ContextSource, EventSink, ModelSampling, ModelTransport, RunOutcome, RunPolicy, RunPorts, RunStore, RunWorkPort } from "@builderforce/agent-run";
import { RunKnowledgeRecorder, type CapabilityProvider, type PolicyGate, type RunKnowledgeLog } from "@builderforce/agent-tools";
import type { QueuedSteer, SteeringChannel } from "../infra/relay-steering.js";
import { logWarn } from "../logger.js";
import { gatewayModelTransport } from "@builderforce/agent-run/gateway-transport";
import { onPremHuman } from "./onPremHuman.js";
import { acknowledgedSteering, observedModel, relayEventSink, type OnPremRunSinks } from "./onPremEvents.js";
import { EMPTY_PACK, inMemoryStore, onPremPolicy, deliverOnPremRun } from "./onPremRunPorts.js";
import { buildOnPremProvider } from "./onPremProvider.js";
import { withOnPremRecall } from "./onPremRecall.js";
import { onPremLocalFirstTransport } from "./onPremLocalFirst.js";
import { childRunner } from "./onPremSubagents.js";

export type { OnPremRunSinks } from "./onPremEvents.js";

/** What a run is given. The names are the relay's: they predate the gateway wire change. */
export interface OnPremRunParams {
  /** Assigned by the authenticated host before the run opens. */
  work?: RunWorkPort;
  /** The local workspace's standing policy, when supplied by the owner. */
  shipPolicy?: RunPolicy["ship"];
  prompt: string;
  model?: string;
  /** `model` is the dispatcher's explicit pin (asked strictly, no silent gateway swap), not a routed seed. */
  modelStrict?: boolean;
  /** The operator's sampling the server decided (a tenant model's stored params): outranks the role table on every turn. */
  sampling?: ModelSampling;
  /** The tenant model's directives the server stamped (its ref removed): ahead of the system prompt, as the cloud run puts them. */
  directives?: string;
  /** Working directory the agent operates in (the repo/workspace). */
  cwd: string;
  /** Gateway base (`<host>/llm`); the transport appends `/v1/chat/completions`. */
  anthropicBaseUrl: string;
  /** Auth key the gateway resolves the tenant from. */
  gatewayAuthKey: string;
  /** Which surface this run executes on, stamped on every gateway request (default `on_prem`). */
  surface?: string;
  /** The execution this run belongs to, stamped on every gateway request. */
  executionId?: number;
  /** Assigned persona / skill / content block, ahead of the task in the system prompt. */
  appendSystemPrompt?: string;
  /** Compiled governance gates: blocked tools leave the catalog, matching calls are refused. */
  policyGates?: PolicyGate[];
  /** Stopping the run: aborting reaches the model call and kills the command in flight. */
  abortController?: AbortController;
  /** Mid-run steering: closed when the run settles, so a late steer is refused, not queued forever. */
  steering?: SteeringChannel;
  /** Steers accepted but never reached by the run: handed back so they continue as a follow-up run. */
  onLateSteers?: (steers: QueuedSteer[]) => void;
  /** Where the run's consolidated memory (its `codemap:` write-back) goes at the end. */
  commitMemory?: (consolidated: unknown) => Promise<void> | void;
  /**
   * The run's record at its end — what it read, searched and changed, and the task — for a
   * host that consolidates or reports it itself (`commitMemory` is the agent's own write-back).
   */
  onRunRecord?: (record: RunKnowledgeLog) => void;
  /** Steps this invocation may take before yielding; omitted ⇒ unbounded. */
  maxSteps?: number;
  /** The context window of a model id, when the host knows it (sizes compaction and result caps). */
  window?: (model: string) => number | undefined;
  /** The host's context pack, built once before turn 1 with no model call. */
  context?: ContextSource;
  /** Seam: a model transport / capability provider the host already built. */
  transport?: ModelTransport;
  capabilities?: CapabilityProvider;
  /**
   * Seam: wrap the run's provider (the one built here, or `capabilities`) before the run binds it, as the cloud's
   * `CloudLoopOpts.decorateProvider` does: the pipeline bench confines the shell to its fixture's verify command. Unset in production.
   */
  decorateProvider?: (provider: CapabilityProvider) => CapabilityProvider;
  /** Seam: the model the n-th sub-agent (in spawn order) runs on (`ChildModelSeam`); the pipeline bench gives each its own lane. Unset in production ⇒ the run's transport. */
  childTransport?: ChildModelSeam<ModelTransport>;
  /**
   * Seam: observe a run's event sink (the relay's, which keeps every event it renders) before the run binds it: the run's own
   * (`child` undefined) and each sub-agent's (`child`: its spawn index, 0-based, in spawn order). The pipeline bench records
   * the dispatched calls from them, each on its run's lane. Unset in production ⇒ every sink as it is.
   */
  decorateEvents?: (events: EventSink, child?: number) => EventSink;
}

/**
 * The result every on-prem caller already reads. The flags are present only when true, so
 * a run that simply finished is exactly `{ ok, text }`.
 */
export interface OnPremRunResult {
  ok: boolean;
  text: string;
  /** The run was stopped (Stop, an abort, or a steered stop command). */
  cancelled?: true;
  /** The invocation's step budget ran out; the run is not over. */
  yielded?: true;
  /** The run parked on a person and is waiting for the answer. */
  awaitingInput?: { approvalId: string; question: string };
}

/** The policy DATA of an on-prem ticket run (the shared on-prem base, `onPremRunPorts`). */
function policyOf(params: OnPremRunParams): RunPolicy {
  return onPremPolicy({
    toolScope: "ticket",
    request: params.prompt,
    ...(params.shipPolicy ? { extra: { ship: params.shipPolicy } } : {}),
    ...(params.model ? { pinnedModel: params.model, ...(params.modelStrict ? { modelStrict: true } : {}) } : {}),
    ...(params.sampling ? { sampling: params.sampling } : {}),
    ...(params.policyGates ? { policyGates: params.policyGates } : {}),
  });
}

/** A run's outcome as the result the relay reads: each real state is its own state. */
function resultOf(outcome: RunOutcome): OnPremRunResult {
  switch (outcome.kind) {
    case "finished":
      return { ok: true, text: outcome.output };
    case "paused":
      return {
        ok: false,
        text: `The run stopped to ask a person: ${outcome.question}`,
        awaitingInput: { approvalId: outcome.approvalId, question: outcome.question },
      };
    case "yielded":
      return { ok: true, text: "", yielded: true };
    case "failed":
      return outcome.reason === RUN_CANCELLED_REASON
        ? { ok: false, text: outcome.reason, cancelled: true }
        : { ok: false, text: outcome.reason };
  }
}

/**
 * Run one on-prem task through the one agent. Never throws: a run that cannot start or
 * crashes is reported through the sinks and the result, like every outcome.
 */
export async function runOnPremAgent(params: OnPremRunParams, sinks: OnPremRunSinks): Promise<OnPremRunResult> {
  const setupAt = Date.now();
  const signal = params.abortController?.signal;
  const steering = params.steering ? acknowledgedSteering(params.steering) : undefined;
  // Nothing reads a saved state: the run's record is read off the outcome's own state, which every settle returns. So the store
  // keeps nothing (`durable: false`), and only the terminal settle takes a checkpoint.
  const store: RunStore = inMemoryStore(params.commitMemory ? { commitMemory: params.commitMemory } : {});
  /** The run has settled: refuse further steers and hand back the ones it never reached. */
  const settleSteering = (): void => {
    if (!params.steering) return;
    const leftover = params.steering.takeAll();
    params.steering.close();
    if (leftover.length > 0) params.onLateSteers?.(leftover);
  };

  // ONE id for this run: the owner's row carries it as its `runId`, and every sub-agent it spawns
  // names it as its `parentRunId`, so a child's row points at a row that exists.
  const runId = params.executionId !== undefined ? String(params.executionId) : randomUUID();

  let result: OnPremRunResult;
  try {
    const policy = policyOf(params);
    // Local first: a model this machine's bfi engine serves (a `local/bfi…` ref, a tenant's own GGUF) runs here, failing over
    // to the gateway (`onPremLocalFirst`, OWN-G011); every other model goes to the gateway as before.
    const transport =
      params.transport ??
      onPremLocalFirstTransport({
        gateway: gatewayModelTransport({
          baseUrl: params.anthropicBaseUrl,
          apiKey: params.gatewayAuthKey,
          ...(params.surface ? { surface: params.surface } : {}),
          ...(params.executionId !== undefined ? { executionId: params.executionId } : {}),
          ...(params.window ? { window: params.window } : {}),
        }),
      });
    const model = observedModel(transport, sinks);
    // The provider is built after the ports that need it, so those read it late.
    let capabilities!: CapabilityProvider;
    const human = onPremHuman(() => capabilities);
    const relayEvents = relayEventSink(sinks, steering?.takeApplied ?? (() => ""));
    const events = params.decorateEvents ? params.decorateEvents(relayEvents) : relayEvents;
    const spawn = childRunner({
      model: transport,
      ...(params.childTransport ? { childTransport: params.childTransport } : {}),
      ...(params.decorateEvents ? { decorateEvents: params.decorateEvents } : {}),
      human,
      get capabilities() {
        return capabilities;
      },
      policy,
      sinks,
      ...(signal ? { signal } : {}),
      parentRunId: runId,
      basePrompt: params.appendSystemPrompt,
      ...(params.directives ? { directives: params.directives } : {}),
      workspace: params.cwd,
      context: params.context,
      ...(params.work ? { work: params.work } : {}),
    });
    const provider = params.capabilities ?? (await buildOnPremProvider({ workspaceRoot: params.cwd, spawn }));
    capabilities = params.decorateProvider ? params.decorateProvider(provider) : provider;

    const ports: RunPorts = {
      model,
      capabilities,
      store,
      events,
      human,
      ...(steering ? { steering: steering.source } : {}),
      // The host's pack (empty when it builds none), recalling the workspace's BFKP knowledge through the ONE port (OWN-G010).
      context: withOnPremRecall(params.context ?? EMPTY_PACK, params.cwd),
    };
    // The run's system prompt: the tenant model's directives ahead of the assigned block, then the engineering standards when the
    // tools this run is offered, after its policy gates, can change code (the ONE owner-run seam the cloud run applies).
    const offered = { toolNames: offeredSchemas(ports).map((schema) => schema.function.name), gates: policy.approvalGates };
    const persona = ownerRunSystemPrompt(params.appendSystemPrompt ?? "", params.directives, offered).trim();
    result = await deliverOnPremRun({
      task: {
        runId,
        prompt: params.prompt,
        ...(params.work ? { assignedWork: params.work.assigned } : {}),
        ...(persona ? { persona } : {}),
        dispatch: { source: "manual" },
        workspace: { defaultRepo: params.cwd },
      },
      policy,
      ...(params.work ? { surface: { finish: workFinishPorts(params.work) } } : {}),
      ports,
      ...(params.maxSteps !== undefined ? { maxSteps: params.maxSteps } : {}),
      ...(signal ? { signal } : {}),
    }, setupAt, (outcome) => {
      // Close before anything else can await so no steer slips past the last drain.
      settleSteering();
      // The state the run settled with: every outcome carries it (finished, failed, paused, yielded at the step budget), and nothing
      // after the settle changes its memory. A run that throws before settling has no outcome and no record, as before.
      params.onRunRecord?.(RunKnowledgeRecorder.restore(outcome.state.memory));
      return resultOf(outcome);
    });
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    logWarn(`[on-prem] run failed: ${reason}`);
    result = { ok: false, text: reason };
  } finally {
    settleSteering();
  }
  if (!result.ok) sinks.onResult(false, result.text, { inputTokens: 0, outputTokens: 0 });
  return result;
}
