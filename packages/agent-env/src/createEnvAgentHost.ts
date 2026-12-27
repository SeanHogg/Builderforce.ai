/**
 * createEnvAgentHost — the host that runs a Web Container's declared agents (W12 phase 3), as the runtime's `AgentHostPort`.
 *
 * Every run goes through `openRun`, the ONE entry (`scripts/check-one-execution.mjs`). Like the Brain's `webAdapter`, this file only
 * BUILDS PORTS and the policy DATA: no loop, no branch on behaviour.
 *  - `model`: the host's role-routed transport. The declaration's `role` is policy data (`RunPolicy.role`); no model id is named.
 *  - `capabilities` / `platform`: (catalog ∩ allowlist) plus the environment's `env.*` port (`envCapabilities.ts`).
 *  - `store`, `human`, `context`: injected. `events`: injected, each event stamped with the run's `EnvCorrelation`.
 * Everything persisted (state, appended rows, memory) or emitted (events, the outcome row, the host's own stream) passes through
 * `redactDeep` first, so a credential the run saw is never written or sent as it was.
 *
 * The agent's persona is its `AgentSpec`, lowered by the ONE routine (`lowerAgentSpec`): the personality in its instructions
 * file's front matter (`parseAgentFrontMatter`), overlaid by the declaration's and, on a connected host, the registered agent it
 * names (`personality` port); then the instructions body, the host's context and the line naming its tools.
 */
import { isOnDeviceCostLeverOn } from "@builderforce/cost-levers";
import {
  CODE_CHANGE_TOOLS,
  firstTurnReplyTokens,
  firstTurnSize,
  isRunCancelled,
  openRun,
  measureWorkflowSync,
  recordWorkflowSpan,
  type TurnSize,
  type CapabilityProvider,
  type ContextSource,
  type EventSink,
  type HumanChannel,
  type ModelTransport,
  type RunEvent,
  type RunOutcome,
  type RunPolicy,
  type RunPorts,
  type RunStore,
  type SpendMeter,
  type SteerInput,
  type SteeringSource,
  type ToolExtension,
} from "@builderforce/agent-run";
import { lowerAgentSpec, manifestAgentSpec, mergePersonality, parseAgentFrontMatter, type AgentPersonality, type LoweredAgent } from "@builderforce/agent-tools";
import { redactDeep } from "@builderforce/secret-redaction";
import { createEnvCapabilities } from "./envCapabilities.js";
import type { AgentHostEvent, AgentHostPort, EnvCorrelation, EnvironmentToolPort } from "./envContract.js";

/** A role or agent id: a lowercase vocabulary key the host's model router resolves (core `AGENT_ROLE_PATTERN`). */
export const AGENT_KEY_PATTERN = /^[a-z][a-z0-9-]*$/;

/** The run's telemetry label: agents in a Web Container run in the web app. A label, never a switch. */
export const ENV_AGENT_ENTRY_POINT: RunPolicy["entryPoint"] = "web";

/** Reads before the delegation nudge: an environment agent is never nudged to delegate (`delegation.requested` is false). */
const NO_DELEGATION: RunPolicy["delegation"] = { requested: false, readsBeforeNudge: 0 };

/** The host's own events on a run's stream, beside the run's `RunEvent` kinds. */
export const HOST_EVENT = { settled: "host.settled", failed: "host.failed", personalityUnresolved: "host.personality.unresolved" } as const;

/** One declared agent, as the validated manifest gives it (its allowlist already narrowed by the environment's ceilings). */
export interface EnvAgentDeclaration {
  id: string;
  role: string;
  tools: readonly string[];
  /** The agent's brief (its `agents/<role>.md`), read by the host; may open with personality front matter. */
  instructions?: string;
  /** What the host tells the agent beside its brief (a workforce's organisation brief), after the instructions. */
  context?: string;
  /** Personality the host declares for the agent, over the front matter's. */
  personality?: AgentPersonality;
  budget?: { tokens?: number; usd?: number; steps?: number; /** The reply size a spend hold assumes when neither the model policy nor the model's known ceiling names one (never sent as `max_tokens`). */ replyTokens?: number };
}

export interface EnvAgentHostDeps {
  agents: readonly EnvAgentDeclaration[];
  /** The host's role-routed model transport. */
  model: ModelTransport;
  /** The environment's tool port, bound to one agent (its allowlist, its environment's services, the Shield). */
  environment(agent: EnvAgentDeclaration): EnvironmentToolPort;
  /** Where one run's state lives. */
  store(runId: string, agent: EnvAgentDeclaration): RunStore;
  human: HumanChannel;
  /** One run's own human channel (an approval names the agent that asked); absent: `human` serves every run. */
  humanFor?(agent: EnvAgentDeclaration, runId: string): HumanChannel;
  context: ContextSource;
  /** Where every run's (redacted, correlated) events go, beside each run's own stream. */
  events?: EventSink;
  /** The host's catalog services; an agent sees only the capabilities its allowlist names. */
  catalog?: CapabilityProvider;
  /**
   * The governance gates one agent's runs are judged by (`RunPolicy.approvalGates`): a workforce's autonomy mode and its
   * always-approve tools, lowered to `block` / `require-approval` gates. Default: none.
   */
  gates?(agent: EnvAgentDeclaration): RunPolicy["approvalGates"];
  /** One run's spend meter (a workforce's daily ceiling, as what is left of it): the run's USD cap reads and feeds it. Default: each run keeps its own. */
  spend?(agent: EnvAgentDeclaration, runId: string): SpendMeter;
  /** Tools the host runs itself for one agent's run (a workforce's bus, shared memory, sources), already narrowed to its allowlist. Default: none. */
  extensions?(agent: EnvAgentDeclaration, runId: string): ToolExtension | undefined;
  /**
   * Resolve an agent's declared personality before its run (a connected host turns `agent: <ref>` / `personas` into the
   * registered agent's personality, merged under the declared one). Default: the declared personality as it is.
   */
  personality?(agent: EnvAgentDeclaration, declared: AgentPersonality): Promise<AgentPersonality> | AgentPersonality;
  /** A fresh run id. Default `crypto.randomUUID()`. */
  newRunId?: () => string;
  /** Clock, for tests. Default `Date.now`. */
  now?: () => number;
}

export interface EnvAgentHost extends AgentHostPort {
  /** The run's outcome once it settles; rejects with the run's failure when a port threw.
   * A sole consumer can release the host's records on settlement. Existing readers keep their references.
   */
  settled(runId: string, options?: { consume?: boolean }): Promise<RunOutcome>;
  /**
   * How big the agent's FIRST turn will be held for `prompt`, before any run exists: the same function the kernel sizes every hold
   * with (`firstTurnSize`), over the persona, tools and context pack the run's own ports will carry. Throws for an agent this host does not hold.
   */
  firstTurnSize(agentId: string, prompt: string): TurnSize;
}

/** A run id the host never started (or a declaration it does not hold). */
export class UnknownAgentRunError extends Error {
  constructor(what: string) {
    super(what);
    this.name = "UnknownAgentRunError";
  }
}

/** One run's live stream: what happened so far, and the readers waiting for more. */
function eventChannel() {
  const history: AgentHostEvent[] = [];
  const waiters = new Set<() => void>();
  let closed = false;
  const wake = () => {
    for (const waiter of [...waiters]) waiter();
    waiters.clear();
  };
  return {
    push(event: AgentHostEvent) {
      history.push(event);
      wake();
    },
    close() {
      closed = true;
      wake();
    },
    async *read(): AsyncIterable<AgentHostEvent> {
      for (let next = 0; ; ) {
        while (next < history.length) yield history[next++]!;
        if (closed) return;
        await new Promise<void>((resolve) => waiters.add(resolve));
      }
    },
  };
}

/** A run's steered messages, drained between steps. */
function steeringQueue(): SteeringSource & { push(text: string): void } {
  let queued: SteerInput[] = [];
  return {
    push: (text) => void queued.push({ text }),
    drain: () => {
      const drained = queued;
      queued = [];
      return drained;
    },
  };
}

/** The run store, redacting every state, row and memory it is handed before the host's store keeps it. */
function redactingStore(store: RunStore): RunStore {
  return {
    load: () => store.load(),
    save: (state) => store.save(redactDeep(state)),
    // The host's store says whether it keeps what it is handed; the wrapper must not turn a non-durable store durable.
    ...(store.durable === false ? { durable: false as const } : {}),
    ...(store.commitMemory ? { commitMemory: (consolidated: unknown) => store.commitMemory!(redactDeep(consolidated)) } : {}),
    ...(store.appended ? { appended: (row: Parameters<NonNullable<RunStore["appended"]>>[0]) => store.appended!(redactDeep(row)) } : {}),
    ...(store.isResumable ? { isResumable: (err: unknown) => store.isResumable!(err) } : {}),
  };
}

function validateDeclaration(agent: EnvAgentDeclaration): void {
  if (!AGENT_KEY_PATTERN.test(agent.id)) throw new TypeError(`Agent id "${agent.id}" must match ${AGENT_KEY_PATTERN}.`);
  if (!AGENT_KEY_PATTERN.test(agent.role)) throw new TypeError(`Agent "${agent.id}" role "${agent.role}" must match ${AGENT_KEY_PATTERN}: agents are declared by role, never by model.`);
}

/**
 * One declared agent's persona: its personality (front matter, then the declaration's, then what the host resolved), its
 * instructions body, the host's context and `toolBrief`, through `personalitySpec` → `lowerAgentSpec`. Pure; exported so a view
 * (or a test) renders exactly what the run is handed.
 */
export function envAgentPersona(agent: EnvAgentDeclaration, toolBrief = "", resolved?: AgentPersonality): LoweredAgent {
  return lowerAgentSpec(manifestAgentSpec({
    name: agent.id,
    instructions: agent.instructions,
    ...(agent.personality ? { personality: agent.personality } : {}),
    ...(resolved ? { resolved } : {}),
    context: [agent.context, toolBrief],
  }));
}

/** The declared personality of an agent: its front matter, under the declaration's own. */
const declaredPersonality = (agent: EnvAgentDeclaration): AgentPersonality => mergePersonality(parseAgentFrontMatter(agent.instructions).personality, agent.personality);

/** The policy DATA of one agent's run: its role and budgets, read off its declaration. */
export function agentPolicy(agent: EnvAgentDeclaration, gates: RunPolicy["approvalGates"]): RunPolicy {
  return {
    entryPoint: ENV_AGENT_ENTRY_POINT,
    toolScope: "subagent",
    role: agent.role,
    levers: isOnDeviceCostLeverOn((globalThis as { process?: { env?: unknown } }).process?.env, "d8_parallel_tool_calls", null) ? ["d8_parallel_tool_calls"] : [],
    budgets: { ...agent.budget },
    // The ONE code-change set (D4): a planning run's first edit moves it to `code`, the same rule as every other surface.
    codeChangeTools: CODE_CHANGE_TOOLS,
    inference: "hybrid",
    verify: "none",
    approvalGates: [...gates],
    delegation: NO_DELEGATION,
  };
}

/**
 * The reply a spend hold assumes for this agent's FIRST turn, through the same rule and the same model policy its runs use
 * (`replyTokensFor` over the model hook's own decision, role cap included), so a host that admits work before a run exists holds
 * it at the size the run's own first reservation will be. `undefined` ⇒ the ledger's own expected reply.
 */
export function agentFirstTurnReplyTokens(agent: EnvAgentDeclaration, model: ModelTransport, gates: RunPolicy["approvalGates"] = []): number | undefined {
  return firstTurnReplyTokens(agentPolicy(agent, gates), model, agent.tools.length > 0);
}

export function createEnvAgentHost(deps: EnvAgentHostDeps): EnvAgentHost {
  for (const agent of deps.agents) validateDeclaration(agent);
  const byId = new Map(deps.agents.map((agent) => [agent.id, agent]));
  const now = deps.now ?? Date.now;
  const newRunId = deps.newRunId ?? (() => crypto.randomUUID());
  const runs = new Map<string, { abort: AbortController; steering: ReturnType<typeof steeringQueue>; channel: ReturnType<typeof eventChannel>; outcome: Promise<RunOutcome> }>();

  /** What an agent's runs offer the model, ONE assembly for a run and for its admission: the environment's tools, the host's extensions, and the persona (its brief, then the environment's). */
  const menuOf = (agent: EnvAgentDeclaration, runId: string) => {
    const { capabilities, platform, brief } = createEnvCapabilities({ port: deps.environment(agent), allowlist: agent.tools, runId, ...(deps.catalog ? { catalog: deps.catalog } : {}) });
    const extensions = deps.extensions?.(agent, runId);
    return { capabilities, platform, ...(extensions ? { extensions } : {}), brief };
  };
  /** The menu admission sizes against: made once per agent (its tools and persona do not change between runs). */
  const admissionMenus = new Map<string, ReturnType<typeof menuOf>>();

  const runOf = (runId: string) => {
    const run = runs.get(runId);
    if (!run) throw new UnknownAgentRunError(`No agent run "${runId}" on this host.`);
    return run;
  };

  return {
    firstTurnSize(agentId, prompt) {
      const agent = byId.get(agentId);
      if (!agent) throw new UnknownAgentRunError(`No agent "${agentId}" is declared in this environment.`);
      let menu = admissionMenus.get(agentId);
      if (!menu) admissionMenus.set(agentId, (menu = menuOf(agent, `admission-${agentId}`)));
      const { brief, ...offered } = menu;
      // The persona a run is handed, before the host resolves a personality for it (that only changes its wording).
      const task = { prompt, agentName: agent.id, persona: envAgentPersona(agent, brief).systemPrompt, dispatch: { source: "manual" as const } };
      // The ports a run reads its first turn from; the host's own store, events and human are not part of the size.
      const ports: RunPorts = {
        model: deps.model,
        ...offered,
        store: { load: () => undefined, save: () => undefined },
        events: { emit: () => undefined },
        human: deps.human,
        context: deps.context,
      };
      return firstTurnSize(task, agentPolicy(agent, deps.gates?.(agent) ?? []), ports);
    },
    async start(agentId, input) {
      const agent = byId.get(agentId);
      if (!agent) throw new UnknownAgentRunError(`No agent "${agentId}" is declared in this environment.`);
      // The host's own setup (menu, ports, personality) is the run's `surface` stage, timed from here on the wall clock (the
      // injected `now` stamps the stream; it is not read an extra time). Measurement only: pipeline-bench D6.
      const setupAt = Date.now();
      const runId = newRunId();
      const correlation: EnvCorrelation = { ...input.correlation, agentId: agent.id };
      const channel = eventChannel();
      const publish = (type: string, payload: unknown) => channel.push({ type, correlation, payload: redactDeep(payload), ts: now() });

      const events: EventSink = {
        async emit(event, meta) {
          const stamped = redactDeep({ ...event, ...correlation } as RunEvent);
          await deps.events?.emit(stamped, meta);
          channel.push({ type: stamped.kind, correlation, payload: stamped, ts: now() });
        },
        outcome: async (row) => deps.events?.outcome?.(redactDeep(row)),
        workflow: async (metric) => deps.events?.workflow?.(redactDeep(metric)),
      };
      const { brief, extensions, capabilities, platform } = menuOf(agent, runId);
      const steering = steeringQueue();
      const abort = new AbortController();
      const ports: RunPorts = {
        model: deps.model,
        ...(extensions ? { extensions } : {}),
        ...(deps.spend ? { spend: deps.spend(agent, runId) } : {}),
        capabilities,
        platform,
        store: redactingStore(deps.store(runId, agent)),
        events,
        human: deps.humanFor?.(agent, runId) ?? deps.human,
        steering,
        context: deps.context,
      };
      // Every port above is built before the first await: a host binds the run's meter inside `start`, synchronously.
      // A resolver that fails (the platform unreachable) leaves the declared personality: the run still starts as itself,
      // and the failure is on the run's stream (`host.personality.unresolved`), never dropped.
      const resolved = deps.personality
        ? await Promise.resolve()
            .then(() => deps.personality!(agent, declaredPersonality(agent)))
            .catch((error: unknown) => {
              publish(HOST_EVENT.personalityUnresolved, { error: error instanceof Error ? error.message : String(error) });
              return undefined;
            })
        : undefined;
      // The setup above as one closed `surface` span on the run's own workflow sink, as it hands off to `openRun` (no await).
      const scope = { runId, entryPoint: ENV_AGENT_ENTRY_POINT, step: 0 };
      recordWorkflowSpan(events, scope, "surface", setupAt);
      const outcome = openRun({
        task: { runId, prompt: input.task, agentName: agent.id, persona: envAgentPersona(agent, brief, resolved).systemPrompt, dispatch: { source: "manual" } },
        policy: agentPolicy(agent, deps.gates?.(agent) ?? []),
        ports,
        signal: abort.signal,
      });
      runs.set(runId, { abort, steering, channel, outcome });
      // The stream ends on the outcome or the failure; the failure itself is the caller's through `settled`, never dropped.
      void outcome.then(
        (settled) => measureWorkflowSync(events, { ...scope, step: settled.state.step, operation: "host_settle" }, "settle", () =>
          publish(HOST_EVENT.settled, isRunCancelled(settled) ? { kind: "cancelled" } : settled.kind === "finished" ? { kind: settled.kind, output: settled.output } : { kind: settled.kind, ...("reason" in settled ? { reason: settled.reason } : {}) })),
        (error: unknown) => publish(HOST_EVENT.failed, { error: error instanceof Error ? error.message : String(error) }),
      ).finally(() => channel.close());
      return { runId };
    },
    async steer(runId, message) {
      runOf(runId).steering.push(message);
    },
    async cancel(runId) {
      runOf(runId).abort.abort();
    },
    events: (runId) => runOf(runId).channel.read(),
    settled(runId, options) {
      const run = runOf(runId);
      if (!options?.consume) return run.outcome;
      return run.outcome.finally(() => {
        if (runs.get(runId) === run) runs.delete(runId);
      });
    },
  };
}
