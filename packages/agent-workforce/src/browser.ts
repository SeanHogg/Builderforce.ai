/**
 * `@builderforce/agent-workforce/browser` — a manifest's workforce in a BROWSER host: the glue every page that runs one
 * shares, so the VS Code launcher's `agents` plugin and the web Studio's browser run hold one copy of it.
 *  - the model: the host's AI relay (`forwardAi`, the same relay an app's `ai` resource uses) to the manifest's first
 *    `ai` resource — the host attaches the signed-in session, so no credential is ever in the page;
 *  - state: the checkpoint in IndexedDB when the environment's state policy keeps checkpoints;
 *  - governance: a gate that blocks a call is reported to the host (its Shield) as well as to the world.
 * Kept off the package root so a non-browser consumer never loads IndexedDB code.
 */
import { bundledTieredPrices, createRelayModelTransport, type EnvironmentToolPort } from "@builderforce/agent-env";
import { declaresAgents, readWorkforce, type WorkforceAgent, type WorkforceManifest, type WorkforceOrg } from "./org.js";
import type { SourceFetch } from "./intel.js";
import { sourceFetchOf, type SourceRead } from "./sourceHosts.js";
export { pageFetchSource } from "./sourceHosts.js";
export { followManifestBudget, type WorkforceBudget } from "./followBudget.js";
export { createManifestFollower, type ManifestFollower } from "./manifestFollower.js";
// The ONE host assembly and launch registry (Agent World convergence D5): web tab and VS Code launcher both build on them.
export { bindManifestFollower, bindWorkforceSchedule, createManifestWorkforceRuntime, type AgentScheduleBinder, type BrowserWorkforceRuntime, type ManifestWorkforceOptions } from "./manifestWorkforce.js";
export { createProjectWorkforces, workforceRunStopped, type LaunchedWorkforce, type ProjectWorkforces, type ProjectWorkforcesDeps, type WorkforceLaunch, type WorkforceRun } from "./projectWorkforces.js";
import { createWorkforce, type Workforce } from "./workforce.js";
import type { WorkforceCanvasPort } from "./tools.js";
import { decideCanvasAgentToolCall } from "@builderforce/creation-canvas-contract";
import { createCanvasToolHttpClient, grantedCanvasToolSchemas } from "./canvasToolHttp.js";
export { createCanvasToolHttpClient, type CanvasToolHttpClient, type CanvasToolOutcome } from "./canvasToolHttp.js";
import { createAgentMemoryHttpClient, isAgentMemoryClient, type AgentMemoryClient } from "./connectedMemory.js";
import type { FetchJson } from "./fetchJson.js";
import { createPlatformWorkforceState } from "./platformWorkforceState.js";
import { stableHostId } from "./hostIdentity.js";
import { randomId } from "./randomId.js";
import { checkpointKey, checkpointStore } from "./indexedDbCheckpoint.js";
export { checkpointKey, checkpointStore } from "./indexedDbCheckpoint.js";
export { createAgentMemoryHttpClient, type AgentMemoryHttpOptions } from "./connectedMemory.js";
import { createGrantGate, GRANTS_DECLINED_MESSAGE, GRANTS_FAILED_MESSAGE, GRANTS_PENDING_MESSAGE, requestedGrants, type GrantGate } from "./grants.js";
import { workforceStatus } from "./status.js";
import { createAgentConversation, type ConversationTurn, type TranscriptSink } from "./conversation.js";

/** The host's model relay: structurally the webcontainers `HostRelay.forwardAi`. */
export interface AiForwarder {
  forwardAi(request: { resourceId: string; models?: readonly string[]; body: Uint8Array; stream: boolean }): AsyncIterable<Uint8Array>;
}

export interface AiResourceRef {
  resourceId: string;
  models?: string[];
}

/**
 * The host relay's fetch path for live sources, when it has one (`relay.fetchSource`: the extension host performs the
 * request, so the page's CSP never sees it). A relay without it — every release that predates it — gives none, and the
 * workforce's live sources are `unavailable`.
 */
export function relayFetchSource(relay: unknown): SourceFetch | undefined {
  const candidate = (relay as { fetchSource?: unknown } | null | undefined)?.fetchSource;
  if (typeof candidate !== "function") return undefined;
  // The relay's wire shape is `{ status, body }`; the connectors read a `fetch`-like response (one adapter, `sourceFetchOf`).
  return sourceFetchOf((request) => (candidate as SourceRead).call(relay, request));
}

/**
 * The host relay's platform call (`relay.platformFetch`: the launcher's host makes it with the signed-in session), as the
 * workforce's ONE `FetchJson`; none when the relay has none (signed out, or a host that predates it).
 */
export function relayFetchJson(relay: unknown): FetchJson | undefined {
  const candidate = (relay as { platformFetch?: unknown } | null | undefined)?.platformFetch;
  if (typeof candidate !== "function") return undefined;
  return (path, init) => (candidate as (request: { path: string; method?: string; body?: string }) => Promise<{ status: number; body: unknown }>).call(relay, { path, ...(init?.method ? { method: init.method } : {}), ...(typeof init?.body === "string" ? { body: init.body } : {}) });
}

/** The agent-memory client over a host relay's platform call; none when the relay has none (offline: the host store). */
export function relayAgentMemory(relay: unknown): AgentMemoryClient | undefined {
  const fetchJson = relayFetchJson(relay);
  return fetchJson ? createAgentMemoryHttpClient({ fetchJson }) : undefined;
}

/**
 * The canvas port a HEADLESS host gives the workforce (a cloud session container): each granted `canvas.*` call goes to the
 * board `sessionId` through the relay's platform call ({@link createCanvasToolHttpClient}), and the API applies it to the
 * board's persisted graph under the agent's stored grants. None without a relay platform call or a board to name — the
 * tools then answer `unavailable`, as before.
 */
export function relayCanvasPort(relay: unknown, sessionId: string | null | undefined): WorkforceCanvasPort | undefined {
  const fetchJson = relayFetchJson(relay);
  if (!fetchJson || !sessionId) return undefined;
  const client = createCanvasToolHttpClient({ fetchJson });
  return {
    schemas: grantedCanvasToolSchemas,
    async call(agent, name, args) {
      // The grants are the API's to judge (stored manifest); this only maps the model's function name back to the catalog key.
      const decision = decideCanvasAgentToolCall(agent, name, true);
      if (!decision.allowed) return { ok: false, code: decision.code, reason: decision.reason };
      return client.call({ sessionId, agent: { id: agent.id }, tool: decision.tool.key, args });
    },
  };
}

/** Why a signed-in host's agents keep their memory in the host store: the app is not linked to a platform project. */
export const PLATFORM_MEMORY_UNSCOPED = "This app is not linked to a Builderforce project, so its agents keep their memory on this device only.";

/** The manifest's first `ai` resource: the model relay's target. */
export function aiResourceOf(manifest: { resources?: Record<string, unknown> }): AiResourceRef | undefined {
  for (const [resourceId, spec] of Object.entries(manifest.resources ?? {})) {
    if (!spec || typeof spec !== "object" || (spec as { type?: unknown }).type !== "ai") continue;
    const models = (spec as { models?: unknown }).models;
    return { resourceId, ...(Array.isArray(models) && models.length > 0 ? { models: models.filter((model): model is string => typeof model === "string") } : {}) };
  }
  return undefined;
}

/** POST a chat-completions body through the relay and parse the whole answer. */
export function relayCompletion(relay: AiForwarder, ai: AiResourceRef): (body: Record<string, unknown>) => Promise<unknown> {
  return async (body) => {
    const chunks: Uint8Array[] = [];
    for await (const chunk of relay.forwardAi({ resourceId: ai.resourceId, ...(ai.models ? { models: ai.models } : {}), body: new TextEncoder().encode(JSON.stringify(body)), stream: false })) chunks.push(chunk);
    const bytes = chunks.length === 1 ? chunks[0]! : new Uint8Array(chunks.flatMap((chunk) => [...chunk]));
    return JSON.parse(new TextDecoder().decode(bytes));
  };
}

/** What a browser host hands {@link startBrowserWorkforce}: the launched application's own ports, nothing more. */
export interface BrowserWorkforceHost {
  manifest: WorkforceManifest & { resources?: Record<string, unknown> };
  /** The launch's model relay; absent when the host has none. */
  relay?: AiForwarder | undefined;
  /** The environment the application runs in (`local`, `preview`, …): half of the checkpoint key. */
  environment: string;
  applicationId: string;
  /** This launch's session id, when the host has one; absent: a fresh one. Stamped on every event next to the workforce's own id (`workforce.scope`). */
  sessionId?: string;
  /** The page's `env.*` tool port for one agent (allowlist, idempotency, Shield). */
  environmentPort(agent: WorkforceAgent): EnvironmentToolPort;
  /** A project file as text; absent or unreadable is `undefined`. */
  readText(path: string): string | null | undefined;
  /** Whether the environment's state policy keeps checkpoints. */
  durable: boolean;
  /** Something the person should hear: why the workforce cannot run, a run that failed, a store that cannot open. */
  report(kind: "error" | "diagnostics", subject: string, text: string): void;
  /** A gate blocked an agent's call: policy telemetry for the host's Shield. */
  blocked?(detail: { agentId: string; tool?: string; gateId?: string }): void;
  /**
   * How a live source (Hacker News…) is fetched: THROUGH THE HOST (the extension host, a server), because the page's CSP
   * blocks every origin but its own. Absent: live sources report `unavailable`, and the page's own `fetch` is never tried.
   */
  fetchSource?: SourceFetch | undefined;
  /** Tests: an IndexedDB of their own. */
  indexedDB?: IDBFactory;
  /**
   * Grant review (AVR-16): the workforce is provisioned and its checkpoint recovered only after a person accepts what it
   * asks for (`result.grants.accept()`, from the world's review panel). Until then `assign`/`kickoff` refuse, and a
   * decline means nothing ever runs. Default: off, the workforce starts at once.
   */
  awaitGrantAcceptance?: boolean;
  /** The canvas board the agents' granted `canvas.*` tools run on (Agent World phase E): the web canvas's bridge. */
  canvas?: WorkforceCanvasPort;
  /** The platform's agent-scoped memory, when the host is signed in (see {@link createAgentMemoryHttpClient}); absent: each agent's memory is the host store's. */
  memory?: AgentMemoryClient | undefined;
  /** The PLATFORM project/session id the platform memory is qualified by. Without it there is no platform memory (reported; the host store serves). */
  memoryScope?: string | undefined;
  /** The signed-in host's platform call (default: the relay's `platformFetch`). With a durable state policy it holds the checkpoint and agent inbox on the platform (AE-G093). */
  platformFetch?: FetchJson | null | undefined;
  /**
   * This device's or install's STABLE id: the owner identity on the platform's checkpoint and inbox (AE-G093), the same across launches.
   * Absent: one is generated and kept in localStorage (`stableHostId`), and only without any storage is it per-session.
   */
  hostId?: string | undefined;
  /** Durable transcripts (`state.transcripts`): the runtime's port each conversation turn is appended to. Absent: conversations stay in memory. */
  transcripts?: TranscriptSink | undefined;
  /** The saved turns per agent the runtime read back at launch; each agent's first run starts after its restored conversation. */
  restoredTranscripts?: Record<string, ConversationTurn[]> | undefined;
}

/** Seams for TESTS only (never part of what a host declares): the second argument of {@link startBrowserWorkforce}. */
export interface BrowserWorkforceTesting {
  /** The ledger save debounce (milliseconds), so a test need not wait out the real one. */
  persistDebounceMs?: number;
}

export type BrowserWorkforceStart =
  | { ok: true; org: WorkforceOrg; workforce: Workforce; /** Present when `awaitGrantAcceptance` was asked for. */ grants?: GrantGate }
  /** `no-agents`: the manifest declares none. `no-model`: it has agents but no `ai` resource, or the host no relay. */
  | { ok: false; code: "no-agents" | "no-model"; org?: WorkforceOrg };

/** An agent's brief from the project, when it names one; unreadable is absent, never a failed launch. */
function briefOf(host: BrowserWorkforceHost, agent: WorkforceAgent): string | undefined {
  if (!agent.instructions) return undefined;
  try {
    return host.readText(`/${agent.instructions.replace(/^\/+/, "")}`) ?? undefined;
  } catch {
    return undefined;
  }
}

/**
 * Provision the manifest's workforce in the page and start it — recovering its checkpoint when the state policy kept one.
 * Nothing runs (and nothing is spent) until someone assigns work or kicks it off. Rejects when the workforce cannot start.
 */
export async function startBrowserWorkforce(host: BrowserWorkforceHost, testing: BrowserWorkforceTesting = {}): Promise<BrowserWorkforceStart> {
  if (!declaresAgents(host.manifest)) return { ok: false, code: "no-agents" };
  const org = readWorkforce(host.manifest);
  const ai = aiResourceOf(host.manifest);
  if (!ai || !host.relay) return { ok: false, code: "no-model", org };

  if (host.memory && !host.memoryScope) host.report("diagnostics", "agents", PLATFORM_MEMORY_UNSCOPED);
  const sessionId = host.sessionId ?? randomId("s");
  const reportDiagnostic = (message: string) => host.report("diagnostics", "agents", message);
  // A signed-in host (one with a platform call) whose state policy keeps checkpoints holds them, and the agent inbox, on the platform
  // (AE-G093), so another host can resume the workforce; otherwise the page's own IndexedDB, unchanged. The LAST host to start owns the
  // workforce (it runs the agents and reads the inbox); an earlier owner learns it lost, stops, and becomes the workforce's event producer
  // (`platformWorkforceState.ts`). The device's STABLE id (`hostId`, else one kept in localStorage) names the host; each start adds a claim token.
  const platformFetch = host.durable && host.platformFetch !== null ? (host.platformFetch ?? relayFetchJson(host.relay)) : undefined;
  let started: Workforce | undefined;
  const stateApplicationId = platformFetch ? host.memoryScope ?? host.applicationId : host.applicationId;
  const platform = platformFetch && createPlatformWorkforceState({
    fetchJson: platformFetch, applicationId: stateApplicationId, environment: host.environment,
    originHost: host.hostId ?? stableHostId({ sessionFallback: `${host.applicationId}:${sessionId}`, onError: reportDiagnostic }),
    report: host.report,
    stop: (reason) => void started?.stop(reason).catch((error: unknown) => host.report("error", "agents", error instanceof Error ? error.message : String(error))),
  });
  const conversation = createAgentConversation(host.transcripts, host.restoredTranscripts);
  const workforce = createWorkforce({
    org,
    ...(conversation ? { conversation } : {}),
    model: createRelayModelTransport({ complete: relayCompletion(host.relay, ai) }),
    // An unpriced turn counts at the dearest model the manifest's `ai` resource allows (the relay's own price book).
    priceBook: bundledTieredPrices(),
    allowedModels: () => ai.models,
    environment: (agent) => host.environmentPort(agent),
    instructions: (agent) => briefOf(host, agent),
    ...(host.canvas ? { canvas: host.canvas } : {}),
    // A signed-in host's agent memory (`agent_memory`, scope `agent`), qualified by the platform project/session; offline, or with no
    // such scope (an unlinked project): the host store — and the person hears why, never a silent downgrade.
    ...(host.memory && host.memoryScope ? { memoryClient: host.memory, memoryScope: host.memoryScope } : {}),
    store: platform?.store ?? checkpointStore({ durable: host.durable, key: checkpointKey(org.name, host.environment), factory: host.indexedDB, onError: reportDiagnostic }),
    ...(platform ? { inbox: platform.inbox } : {}),
    correlation: { environmentId: host.environment, runtimeId: host.applicationId },
    // One id per workforce (stable across launches of the project, so a recovered checkpoint is its own), on every event.
    workforceId: `${stateApplicationId}/${host.environment}/${org.name}`,
    sessionId,
    ...(host.fetchSource ? { connectorContext: { fetch: host.fetchSource } } : {}),
    ...(testing.persistDebounceMs !== undefined ? { persistDebounceMs: testing.persistDebounceMs } : {}),
  });
  started = workforce;
  platform?.attach(workforce);
  workforce.events.subscribe((event) => {
    if (event.type === "run.event" && event.kind === "policy.blocked") host.blocked?.({ agentId: event.agentId, ...(event.tool ? { tool: event.tool } : {}), ...(event.gateId ? { gateId: event.gateId } : {}) });
    if (event.type === "run.settled" && event.outcome === "failed") host.report("error", `agent:${event.agentId}`, event.error ?? "failed");
    // A tool call is a turn of the agent's conversation too (its verdict; the arguments never leave the run).
    if (event.type === "run.event" && event.kind === "tool.dispatched" && event.tool) conversation?.record(event.agentId, { role: "tool", toolName: event.tool, content: event.ok === false ? "failed" : "ok" });
  });
  if (!host.awaitGrantAcceptance) {
    // A checkpoint puts its history back before anyone draws the world from it.
    try {
      await workforce.start();
    } catch (error) {
      // A platform checkpoint that could not be read refuses the start: nothing runs, and nothing is saved over a checkpoint nobody saw.
      host.report("error", "agents", error instanceof Error ? error.message : String(error));
      throw error;
    }
    return { ok: true, org, workforce };
  }
  return { ok: true, org, ...gatedByGrants(host, org, workforce) };
}

/**
 * What the webcontainers workforce runtime (`createWorkforceRuntime`, `@seanhogg/builderforce-webcontainers/agents`) hands
 * its engine: its `WorkforceHostServices` port, structurally — the {@link BrowserWorkforceHost} with `fetchSource`, `memory`
 * and `canvas` untyped (the runtime does not know this package's {@link SourceFetch} or ports): the engine narrows each.
 */
export type BrowserWorkforceServices = Omit<BrowserWorkforceHost, "fetchSource" | "memory" | "canvas"> & { fetchSource?: unknown; memory?: unknown; canvas?: unknown };

/** Whether a host's untyped `canvas` service is a {@link WorkforceCanvasPort} (the runtime's port types it `unknown`). */
const isCanvasPort = (value: unknown): value is WorkforceCanvasPort =>
  !!value && typeof (value as Partial<WorkforceCanvasPort>).schemas === "function" && typeof (value as Partial<WorkforceCanvasPort>).call === "function";

/**
 * One started workforce as the runtime holds it (its `WorkforceSession`): the runtime drives `assign`/`kickoff`/`status`/
 * `checkpoint`/`stop`; the host reads `org`, `workforce` and `grants` to draw the Agent World.
 */
export interface BrowserWorkforceSession {
  org: WorkforceOrg;
  workforce: Workforce;
  grants?: GrantGate;
  assign: Workforce["assign"];
  kickoff: Workforce["kickoff"];
  hasAssignments(): boolean;
  status(): Record<string, unknown>;
  checkpoint(): Promise<void>;
  stop(reason?: string): Promise<void>;
}

export type BrowserWorkforceEngineStart = { ok: true; session: BrowserWorkforceSession } | { ok: false; code: "no-agents" | "no-model" };

/**
 * The Builderforce workforce as the runtime's ENGINE (`createWorkforceRuntime({ engine: browserWorkforceEngine, services })`):
 * provisions the manifest's agents on the host's services ({@link startBrowserWorkforce}) and hands back the session.
 * Nothing runs until the runtime assigns work or kicks it off.
 */
export async function browserWorkforceEngine(services: BrowserWorkforceServices): Promise<BrowserWorkforceEngineStart> {
  const { fetchSource, memory, canvas, ...host } = services;
  const started = await startBrowserWorkforce({
    ...host,
    // An unlinked launcher has a memory relay but no project authorised for cross-host state.
    platformFetch: services.platformFetch === undefined && !host.memoryScope ? null : services.platformFetch,
    ...(isCanvasPort(canvas) ? { canvas } : {}),
    ...(typeof fetchSource === "function" ? { fetchSource: fetchSource as SourceFetch } : {}),
    ...(isAgentMemoryClient(memory) ? { memory } : {}),
  });
  if (!started.ok) return { ok: false, code: started.code };
  const { org, workforce, grants } = started;
  return {
    ok: true,
    session: {
      org,
      workforce,
      ...(grants ? { grants } : {}),
      assign: (...args) => workforce.assign(...args),
      kickoff: () => workforce.kickoff(),
      hasAssignments: () => workforce.assignments().length > 0,
      status: () => ({ ...workforceStatus(org, workforce) }),
      checkpoint: () => workforce.checkpoint(),
      stop: (reason) => workforce.stop(reason),
    },
  };
}

/**
 * The workforce behind the grant gate: its real start runs on acceptance, and nothing is assigned before it. Until then the
 * gate also keeps the durable checkpoint safe: `stop` and `checkpoint` touch no store (a stop would save an EMPTY snapshot
 * over the saved one), and `start` is refused (the gate owns the one real start).
 */
function gatedByGrants(host: BrowserWorkforceHost, org: WorkforceOrg, workforce: Workforce): { workforce: Workforce; grants: GrantGate } {
  let stopped = false;
  let stopReason: string | undefined;
  let pendingBudget: Parameters<Workforce["setBudget"]>[0] | undefined;
  /** The real workforce has started (set the instant `start` resolves, before the gate reads active). */
  let started = false;
  const grants = createGrantGate(requestedGrants(org), async () => {
    // A workforce stopped before (or while) it was accepted never starts, so the saved checkpoint stays as it was.
    if (stopped) return;
    try {
      await workforce.start();
    } catch (error) {
      host.report("error", "agents", error instanceof Error ? error.message : String(error));
      throw error;
    }
    // From here (synchronously, with nothing between `start` resolving and this flag) the real workforce takes budget edits itself: the
    // gate's own `active()` turns true a few microtasks later, and an edit landing in that gap must not fall between the two.
    started = true;
    // Stopped while the start was in flight: it did start, so it stops properly (and saves what it recovered).
    if (stopped) return workforce.stop(stopReason);
    if (pendingBudget) workforce.setBudget(pendingBudget);
  });
  const refusal = () => ({
    ok: false as const,
    error: grants.state() === "declined" ? GRANTS_DECLINED_MESSAGE : grants.state() === "failed" ? GRANTS_FAILED_MESSAGE : GRANTS_PENDING_MESSAGE,
  });
  const gated: Workforce = {
    ...workforce,
    // A spread copies a getter's VALUE: the cap is live (`setBudget`), so the gate reads it from the workforce each time.
    get capMc() {
      return workforce.capMc;
    },
    assign: (...args: Parameters<Workforce["assign"]>) => (grants.active() ? workforce.assign(...args) : refusal()),
    kickoff: () => (grants.active() ? workforce.kickoff() : refusal()),
    publish: (...args: Parameters<Workforce["publish"]>) => (grants.active() ? workforce.publish(...args) : refusal()),
    start: () => (grants.active() ? Promise.resolve() : Promise.reject(new Error(refusal().error))),
    checkpoint: () => (grants.active() ? workforce.checkpoint() : Promise.resolve()),
    // A budget edited before Accept would persist a ledger (an EMPTY one over the saved checkpoint); it waits, and the latest applies once started.
    setBudget: (budget: Parameters<Workforce["setBudget"]>[0]) => {
      if (started) workforce.setBudget(budget);
      else pendingBudget = budget;
    },
    async stop(reason?: string) {
      stopped = true;
      stopReason = reason;
      if (grants.active()) return workforce.stop(reason);
      // Not active: the real workforce never started, so there is nothing of its own to save. A pending gate is closed,
      // so a later Accept cannot start what was stopped.
      if (grants.state() === "pending") grants.decline();
    },
  };
  return { workforce: gated, grants };
}
