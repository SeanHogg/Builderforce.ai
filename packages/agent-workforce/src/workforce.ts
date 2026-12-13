/**
 * A manifest's agents as a running workforce. Every run goes through `createEnvAgentHost` (agent-env → agent-run's
 * `openRun`, the ONE kernel): this module only decides WHEN an agent runs and WHAT it is handed, and turns what happens
 * into the workforce's telemetry (`events.ts`).
 *
 * - Assignment: a person (or the host) assigns a task; an event on the bus assigns one to every agent subscribed to it
 *   (`{ event }` triggers), never back to its publisher, and a chain of events is cut at `limits.eventDepth`.
 * - Governance: the autonomy mode and always-approve tools are kernel gates (`autonomy.ts`); an approval waits for a
 *   person through `resolveApproval` and times out as declined.
 * - Spend: one ledger for every run (a day bucket reset each UTC day, a month bucket reset each UTC month), the single
 *   authority: a turn is reserved on it before the model is asked. At `budget.usdPerDay` or `budget.usdPerMonth`, whichever
 *   comes first, no new assignment or run starts and the running ones are cancelled (`budget.threshold.reached`).
 * - State: the event history, knowledge, source items and cursors, audit trail, ledger and assignments checkpoint to a
 *   `WorkforceStore` after every settled run; `start()` restores them and re-dispatches what was unfinished. Side effects
 *   are idempotent on their content (`actions.ts`), so a re-dispatched run never repeats one.
 */
import { createEnvAgentHost, type EnvAgentDeclaration, type EnvironmentToolPort } from "@builderforce/agent-env";
import { type HumanAnswer, type HumanChannel, type ModelTransport, type RunEvent } from "@builderforce/agent-run";
import { canonicalJson, createAuditTrail, type AuditRecord } from "./actions.js";
import { autonomyGates } from "./autonomy.js";
import { createDispatch } from "./dispatch.js";
import type { AgentConversationPort } from "./conversation.js";
import { clipText } from "@builderforce/spend-contract";
import { createEventLog, type WorkforceEvent, type WorkforceEventScope } from "./events.js";
import { BUILTIN_CONNECTORS, createSourceRegistry, type ConnectorContext, type SourceConnector, type SourceItem } from "./intel.js";
import { createConnectedAgentMemory, type AgentMemoryClient } from "./connectedMemory.js";
import { createHostAgentMemory, createKnowledgeStore, type AgentMemoryPort, type KnowledgeKind, type KnowledgeRecord } from "./knowledge.js";
import { subscribersOf, type WorkforceAgent, type WorkforceOrg } from "./org.js";
import { organisationBrief } from "./persona.js";
import { MC_PER_USD, type PriceLookup } from "./pricing.js";
import { createLedgerPersistence } from "./persistence.js";
import { createSpend, type SpendLedger } from "./spend.js";
import { workforceExtension, type WorkforceCanvasPort } from "./tools.js";
import { runBudget } from "./agentBrief.js";
import { RESUMED_NOTE, type Assignment, type WorkforceLimits } from "./types.js";

export type { Assignment, AssignmentStatus, WorkforceLimits } from "./types.js";

export interface PendingApproval {
  id: string;
  agentId: string;
  runId: string;
  tool: string;
  reason: string;
  args: Record<string, unknown>;
}

export interface WorkforceSnapshot {
  version: 1;
  savedAt: number;
  events: WorkforceEvent[];
  knowledge: KnowledgeRecord[];
  sources: { items: SourceItem[]; cursors: Record<string, string> };
  audit: AuditRecord[];
  ledger: SpendLedger;
  assignments: Assignment[];
  published: string[];
}

/** Where checkpoints go. The host picks the medium (IndexedDB in a browser, a Durable Object in the cloud). */
export interface WorkforceStore {
  load(): Promise<WorkforceSnapshot | undefined> | WorkforceSnapshot | undefined;
  save(snapshot: WorkforceSnapshot): Promise<void> | void;
}

export interface WorkforceDeps {
  org: WorkforceOrg;
  /** The host's role-routed model transport. */
  model: ModelTransport;
  environment(agent: WorkforceAgent): EnvironmentToolPort;
  /** The text of an agent's brief (its `instructions` file). */
  instructions?(agent: WorkforceAgent): Promise<string | undefined> | string | undefined;
  /** Connectors beside the built-in ones (`BUILTIN_CONNECTORS`). */
  connectors?: readonly SourceConnector[];
  connectorContext?: ConnectorContext;
  store?: WorkforceStore;
  correlation: { environmentId: string; runtimeId: string };
  limits?: WorkforceLimits;
  now?: () => number;
  /** Stamped on every event this workforce emits (and on a recovered checkpoint's history), so a view can tell whose events it holds. */
  workforceId?: string;
  /** The host session that launched it, when the host has one. */
  sessionId?: string;
  /** Prices for an unpriced turn's ceiling (the release's bundled price book); absent ⇒ the declared fallback rate. */
  priceBook?: PriceLookup;
  /** The models an agent's role or route may use (the manifest's `ai` allowlist): an unpriced turn counts at the dearest of them. */
  allowedModels?(agent: WorkforceAgent): readonly string[] | undefined;
  /** Tests: how long a charge waits before it is saved (milliseconds; default 500), so they need not wait out the real window. */
  persistDebounceMs?: number;
  /**
   * Each agent's own memory (recalled into its runs). A host connected to builderforce.ai passes the platform's
   * agent-scoped memory; default: the workforce's knowledge store, in the agent's `memory` namespace.
   */
  memory?: AgentMemoryPort;
  /**
   * The signed-in host's client to the platform's agent-scoped memory (`agent_memory`, scope `agent`): when given (and `memory`
   * is not), each agent's memory is the platform's, qualified by `memoryScope`, with the host store as the fallback for a call
   * that fails (reported as a `runtime.error`). Absent: the host store alone (offline).
   */
  memoryClient?: AgentMemoryClient;
  /** What qualifies an agent's platform memory (the project/application): two apps' `writer` agents must not share it. Default: the workforce id, else the organisation's name. */
  memoryScope?: string;
  /** The canvas board agents' granted `canvas.*` tools run on (Agent World phase E); absent, they refuse as `unavailable`. */
  canvas?: WorkforceCanvasPort;
  /** Durable agent conversations (`state.transcripts`): each turn is recorded, and a restored conversation precedes an agent's first run. */
  conversation?: AgentConversationPort;
}

export { MC_PER_USD };

/** How long `stop()` waits for cancelled runs to settle before its final save. */
const STOP_IDLE_MS = 5_000;
const DEFAULT_LIMITS: Required<WorkforceLimits> = { concurrentRuns: 2, assignments: 60, eventDepth: 4, approvalTimeoutMs: 30 * 60_000 };

export function createWorkforce(deps: WorkforceDeps) {
  const { org } = deps;
  const now = deps.now ?? Date.now;
  const limits = { ...DEFAULT_LIMITS, ...deps.limits };
  const scope: WorkforceEventScope = { ...(deps.workforceId !== undefined ? { workforceId: deps.workforceId } : {}), ...(deps.sessionId !== undefined ? { sessionId: deps.sessionId } : {}) };
  const log = createEventLog({ now, scope });
  const knowledge = createKnowledgeStore({ now });
  const sources = createSourceRegistry({ sources: org.sources, connectors: [...BUILTIN_CONNECTORS, ...(deps.connectors ?? [])], context: deps.connectorContext, now });
  const audit = createAuditTrail({ now });
  const agents = new Map(org.agents.map((agent) => [agent.id, agent]));
  const hostMemory = createHostAgentMemory(knowledge, (agentId) => agents.get(agentId)?.memory);
  const reportMemory = (error: unknown, detail: { operation: string; agentId: string }) =>
    log.emit({ type: "runtime.error", where: "memory", agentId: detail.agentId, reason: clipText(`${detail.operation}: ${error instanceof Error ? error.message : String(error)}`) });
  const connectedMemory = deps.memoryClient
    ? createConnectedAgentMemory({ client: deps.memoryClient, scope: deps.memoryScope ?? deps.workforceId ?? org.name, fallback: hostMemory, report: reportMemory })
    : undefined;
  const memory = deps.memory ?? connectedMemory ?? hostMemory;
  const assignments: Assignment[] = [];
  const published = new Set<string>();
  const approvals = new Map<string, PendingApproval & { settle(answer: HumanAnswer): void; timer: ReturnType<typeof setTimeout> }>();
  let counter = 0;
  const nextId = (prefix: string) => `${prefix}-${++counter}`;
  const declarations = new Map<string, EnvAgentDeclaration>();
  // ── Dispatch (`dispatch.ts`): the queue and the runs; it points at the ledger and host built next ──
  const dispatch = createDispatch({
    log,
    limits,
    agents,
    assignments,
    correlation: deps.correlation,
    nextId,
    spend: () => spend,
    host: () => host,
    checkpoint: () => checkpoint(),
    ...(deps.conversation ? { conversation: deps.conversation } : {}),
    // An assignment is admitted on the size of its own first turn: its prompt and the reply its agent is held at (the run's own first
    // reservation is made on the same estimator; it also counts the tool schemas and the context tail, which only the kernel can see).
    // An assignment is admitted on the size its run's first reservation will be: the host sizes it with the kernel's own function over
    // the same persona, tools, context pack and reply rule (`firstTurnSize`), not on an estimate of its own.
    sizeOf: (agent, prompt) => host.firstTurnSize(agent.id, prompt),
  });

  // ── Persistence: a charge or a hold is saved soon (debounced) and before the next admission reads it, so money charged after the last settled run survives a reload; saves are serialized ──
  const persistence = createLedgerPersistence({
    ...(deps.persistDebounceMs !== undefined ? { debounceMs: deps.persistDebounceMs } : {}),
    prepare: () => {
      const store = deps.store;
      if (!store) return undefined;
      const taken = snapshot();
      return () => store.save(taken);
    },
    report: (error) => log.emit({ type: "runtime.error", where: "ledger", reason: clipText(error instanceof Error ? error.message : String(error)) }),
  });

  // ── Spend: one ledger and the runs' meters (`spend.ts`); a cap reached (the day's or the month's) stops new work: the queue is cancelled and a running run stops at its next turn ──
  const spend = createSpend({
    log,
    now,
    usdPerDay: org.budget.usdPerDay,
    usdPerMonth: org.budget.usdPerMonth,
    priceBook: deps.priceBook,
    allowedModels: deps.allowedModels,
    onSuspend: (reason) => dispatch.onSuspend(reason),
    onResume: () => dispatch.resume(),
    onRoom: () => dispatch.room(),
    persistSoon: () => persistence.soon(),
    persistNow: () => persistence.now(),
  });
  const { spentMc } = spend;

  // ── Approvals: the kernel parks a gated call here until a person answers ─────
  function humanFor(agent: EnvAgentDeclaration, runId: string): HumanChannel {
    return {
      // Nobody watches every question: an agent decides with what it has, and says what it assumed.
      ask: async () => ({ kind: "answered", answer: "No one is available to answer now. Decide with what you have, and state what you assumed." }),
      approve: (gate, call) =>
        new Promise<HumanAnswer>((resolve) => {
          const id = nextId("approval");
          const tool = call?.tool ?? gate.tool ?? "?";
          const settle = (answer: HumanAnswer) => {
            const pending = approvals.get(id);
            if (!pending) return;
            clearTimeout(pending.timer);
            approvals.delete(id);
            resolve(answer);
          };
          const timer = setTimeout(() => {
            log.emit({ type: "approval.resolved", approvalId: id, approved: false, by: "timeout" });
            settle({ kind: "answered", answer: "", approved: false, refusal: "timed_out" });
          }, limits.approvalTimeoutMs);
          approvals.set(id, { id, agentId: agent.id, runId, tool, reason: gate.reason ?? "", args: { ...(call?.args ?? {}) }, settle, timer });
          log.emit({ type: "approval.requested", approvalId: id, agentId: agent.id, runId, tool, summary: clipText(`${tool} ${canonicalJson(call?.args ?? {})}`) });
        }),
    };
  }

  // ── The host: one kernel, the workforce's ports ────────────────────────────────
  const host = createEnvAgentHost({
    // Every run has a USD cap (its own, else the ledger's), so the kernel consults its meter (`runBudget`).
    // The host holds these very objects: the organisation's brief is its context, and `prepareDeclarations` sets the brief.
    agents: org.agents.map((agent) => {
      const declaration: EnvAgentDeclaration = { id: agent.id, role: agent.role, tools: agent.tools, context: organisationBrief(org, agent), ...runBudget(agent) };
      declarations.set(agent.id, declaration);
      return declaration;
    }),
    model: deps.model,
    environment: (declaration) => deps.environment(agents.get(declaration.id)!),
    store: () => {
      let saved: unknown;
      return { load: () => saved as never, save: (state) => void (saved = state) };
    },
    human: { ask: async () => ({ kind: "answered", answer: "" }) },
    humanFor,
    context: {
      pack: async (task) => ({
        focus: [],
        facts: org.objectives.map((objective) => ({ key: `objective:${objective.id}`, content: objective.description })),
        recall: [
          ...knowledge.search({ text: task.prompt, limit: 5 }).map((record) => `[${record.id}] ${record.kind}: ${record.title} — ${clipText(record.body, 400)}${record.fixture ? " (fixture data)" : ""}`),
          ...(await ownMemory(task.agentName, task.prompt)),
        ],
      }),
    },
    events: { emit: (event) => onRunEvent(event) },
    gates: (declaration) => autonomyGates(org, agents.get(declaration.id)!),
    spend: (declaration, runId) => {
      dispatch.bindRun(runId);
      return spend.runMeter(agents.get(declaration.id)!, runId);
    },
    extensions: (declaration, runId) => workforceExtension({ agent: agents.get(declaration.id)!, runId }, { log, knowledge, sources, audit, publish: (from, event, summary, payload, fromRunId) => publishFrom(from.id, event, summary, payload, fromRunId), ...(deps.canvas ? { canvas: deps.canvas } : {}), ...(connectedMemory && !deps.memory ? { rememberPrivate: (agentId: string, fact: { title: string; body: string; kind: KnowledgeKind }) => void connectedMemory.remember(agentId, fact).catch((error: unknown) => reportMemory(error, { operation: "remember", agentId })) } : {}) }),
  });

  /** What an agent's own memory recalls for a task, as recall lines; a memory that cannot be read is reported and the run goes on without it. */
  async function ownMemory(agentId: string | undefined, query: string): Promise<string[]> {
    if (!agentId || !agents.has(agentId)) return [];
    try {
      const entries = await memory.recall(agentId, query, 5);
      return entries.map((entry) => `[memory ${entry.id}] ${entry.title} — ${clipText(entry.body, 400)}${entry.fixture ? " (fixture data)" : ""}`);
    } catch (error) {
      log.emit({ type: "runtime.error", where: "memory", agentId, reason: clipText(error instanceof Error ? error.message : String(error)) });
      return [];
    }
  }

  /**
   * Each declaration's brief: the instructions file (front matter = personality), read once, at start. The host lowers it with
   * the organisation's brief (the declaration's `context`) into the run's system persona, the same prompt `workforcePersona`
   * renders (`persona.ts`); the task text carries only the task.
   */
  async function prepareDeclarations(): Promise<void> {
    for (const agent of org.agents) {
      const brief = await deps.instructions?.(agent);
      const declaration = declarations.get(agent.id)!;
      if (brief === undefined) delete declaration.instructions;
      else declaration.instructions = brief;
    }
  }

  function onRunEvent(event: RunEvent): void {
    const stamped = event as RunEvent & { agentId?: string; correlationId?: string };
    const assignment = assignments.find((entry) => entry.id === stamped.correlationId);
    if (!assignment) return;
    const usage = "usage" in event ? event.usage : undefined;
    // A turn whose model has no known price is charged at the role's ceiling (else the fallback rate) and flagged, never counted as $0.
    const turn = event.kind === "model.completed" ? spend.priceTurn(agents.get(assignment.agentId)!, usage) : undefined;
    // The turn's real cost settles the hold its run placed; a call in flight at a suspension is still charged. The hold is keyed
    // by run id, which kernel events do not carry: the assignment (found by correlation id) holds it, bound in `host.start`.
    if (turn) spend.charge(turn, assignment.runId);
    const chargedMc = turn?.mc;
    const priceUnknown = turn?.estimated === true;
    log.emit({
      type: "run.event",
      agentId: assignment.agentId,
      runId: assignment.runId ?? assignment.id,
      kind: event.kind,
      step: event.step,
      ...("tool" in event ? { tool: event.tool } : {}),
      ...("ok" in event ? { ok: event.ok } : {}),
      ...("gateId" in event ? { gateId: event.gateId } : {}),
      ...("reason" in event && typeof event.reason === "string" ? { reason: clipText(event.reason) } : {}),
      ...(event.kind === "run.finished" ? { outcome: event.outcome } : {}),
      ...("model" in event && typeof event.model === "string" ? { model: event.model } : {}),
      ...(usage ? { tokens: (usage.inputTokens ?? 0) + (usage.outputTokens ?? 0) } : {}),
      ...(chargedMc !== undefined ? { pricedMc: chargedMc } : {}),
      ...(priceUnknown ? { priceUnknown: true } : {}),
    });
  }

  // Assignment and dispatch live in `dispatch.ts`.
  const { assign } = dispatch;

  function publishFrom(from: string, event: string, summary: string, payload: unknown, fromRunId?: string): { ok: true; eventId: string; woke: string[] } | { ok: false; error: string } {
    const parent = fromRunId ? assignments.find((entry) => entry.runId === fromRunId) : undefined;
    const depth = (parent?.depth ?? 0) + 1;
    if (depth > limits.eventDepth) return { ok: false, error: `This chain of events is ${limits.eventDepth} deep already; report instead of publishing.` };
    // Idempotent on content: the same agent telling the same thing again (a retried call, a recovered run) wakes no one twice.
    const key = canonicalJson({ from, event, summary });
    if (published.has(key)) return { ok: true, eventId: `dup:${event}`, woke: [] };
    published.add(key);
    const eventId = nextId("event");
    const woke = subscribersOf(org, event).filter((agent) => agent.id !== from).map((agent) => agent.id);
    log.emit({ type: "message.sent", from, to: woke, event, eventId, summary: clipText(summary) });
    const refs = (payload as { refs?: string[] } | undefined)?.refs ?? [];
    for (const agentId of woke) assign(agentId, `${event}: ${summary}${refs.length > 0 ? `\nReferences: ${refs.join(", ")}` : ""}`, from, { eventId, depth });
    return { ok: true, eventId, woke };
  }

  // ── State ──────────────────────────────────────────────────────────────────────
  function snapshot(): WorkforceSnapshot {
    return {
      version: 1,
      savedAt: now(),
      events: [...log.history()],
      knowledge: knowledge.snapshot(),
      sources: sources.snapshot(),
      audit: audit.snapshot(),
      ledger: spend.ledger(),
      assignments: assignments.map((assignment) => ({ ...assignment })),
      published: [...published],
    };
  }

  async function checkpoint(): Promise<void> {
    // A stopped workforce has written its last state: it neither saves nor says it did.
    if (!deps.store || persistence.closed()) return;
    knowledge.purgeExpired();
    sources.purgeExpired();
    log.emit({ type: "runtime.checkpointed", runs: assignments.length, events: log.history().length });
    await persistence.save();
  }

  /** Put a checkpoint back and re-dispatch what it left unfinished. */
  function recover(saved: WorkforceSnapshot): string[] {
    log.restore(saved.events);
    knowledge.restore(saved.knowledge);
    sources.restore(saved.sources);
    audit.restore(saved.audit);
    spend.restore(saved.ledger);
    for (const key of saved.published) published.add(key);
    counter = Math.max(counter, ...saved.assignments.map((assignment) => Number(/-(\d+)$/.exec(assignment.id)?.[1] ?? 0)), ...saved.events.map((event) => ("approvalId" in event ? Number(/-(\d+)$/.exec(event.approvalId)?.[1] ?? 0) : 0)));
    const unfinished = saved.assignments.filter((assignment) => assignment.status === "queued" || assignment.status === "running");
    for (const assignment of saved.assignments) if (!unfinished.includes(assignment)) assignments.push({ ...assignment });
    const redispatched: string[] = [];
    for (const assignment of unfinished) {
      const result = assign(assignment.agentId, assignment.task + RESUMED_NOTE, assignment.by, { ...(assignment.eventId ? { eventId: assignment.eventId } : {}), depth: assignment.depth });
      if (result.ok) redispatched.push(assignment.agentId);
    }
    log.emit({ type: "runtime.recovered", runs: saved.assignments.length, redispatched });
    return redispatched;
  }

  return {
    org,
    /** The ids stamped on this workforce's events: what a view scopes its store to. */
    scope,
    events: log,
    knowledge,
    /** Each agent's own memory (the injected port, else the host-backed one). */
    memory,
    sources,
    audit,
    /** Provision the agents and, when a checkpoint exists, recover it. */
    async start(): Promise<void> {
      await prepareDeclarations();
      const saved = await deps.store?.load();
      if (!saved) {
        log.emit({ type: "workforce.started", name: org.name, autonomy: org.autonomy, agents: org.agents.map((agent) => agent.id) });
        for (const agent of org.agents) log.emit({ type: "agent.provisioned", agentId: agent.id, role: agent.role, ...(agent.department ? { department: agent.department } : {}), reason: "manifest" });
        return;
      }
      recover(saved);
    },
    assign,
    /** Hand the executive (else the first agent) the organisation's objectives as its opening task. */
    kickoff(): ReturnType<typeof assign> {
      const lead = (org.executive && agents.get(org.executive)) || org.agents[0];
      if (!lead) return { ok: false, error: "The workforce has no agents." };
      const objectives = org.objectives.map((objective) => `- ${objective.description}`).join("\n");
      return assign(lead.id, `Start the workforce on its objectives:\n${objectives || "- Work toward the organisation's goals."}\nRead the sources, decide what matters, and hand work to the right departments by publishing events.`, "host");
    },
    publish: (event: string, summary: string, refs: string[] = []) => publishFrom("host", event, summary, { refs }),
    approvals: (): PendingApproval[] => [...approvals.values()].map(({ settle: _settle, timer: _timer, ...pending }) => pending),
    resolveApproval(id: string, approved: boolean): boolean {
      const pending = approvals.get(id);
      if (!pending) return false;
      log.emit({ type: "approval.resolved", approvalId: id, approved, by: "person" });
      pending.settle({ kind: "answered", answer: approved ? "Approved." : "Declined by a person.", approved, ...(approved ? {} : { refusal: "declined" as const }) });
      return true;
    },
    assignments: (): readonly Assignment[] => assignments,
    /** Cancel one agent's queued and running work (a person pressing Cancel on its station); true when anything was cancelled. */
    cancelAgent: (agentId: string, reason = "Cancelled by a person."): boolean => dispatch.cancelAgent(agentId, reason),
    spentMc,
    /** The daily cap in millicents; live (`setBudget` changes it). */
    get capMc(): number | undefined {
      return spend.capMc;
    },
    /** The budget was edited while running (USD; absent ⇒ no cap): a raised cap lifts a stop it caused, a lowered one stops the workforce if already spent. */
    setBudget(budget: { usdPerDay?: number | undefined; usdPerMonth?: number | undefined }): void {
      const mc = (usd: number | undefined) => (usd !== undefined ? Math.round(usd * MC_PER_USD) : undefined);
      spend.setCaps({ dayMc: mc(budget.usdPerDay), monthMc: mc(budget.usdPerMonth) });
    },
    checkpoint,
    /** Resolves once nothing runs and nothing is queued. */
    idle: dispatch.idle,
    async stop(reason = "stopped"): Promise<void> {
      if (dispatch.isStopped()) return;
      dispatch.markStopped();
      for (const pending of [...approvals.values()]) {
        log.emit({ type: "approval.resolved", approvalId: pending.id, approved: false, by: "stopped" });
        pending.settle({ kind: "answered", answer: "", approved: false, refusal: "stopped" });
      }
      await dispatch.cancelAll(reason);
      // A cancelled run settles (charging its forfeited hold) after the cancel: wait for it, bounded, before the last save.
      let timer: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([dispatch.idle(), new Promise<void>((resolve) => { timer = setTimeout(resolve, STOP_IDLE_MS); })]);
      if (timer !== undefined) clearTimeout(timer);
      log.emit({ type: "workforce.stopped", reason });
      try {
        await persistence.save();
      } finally {
        persistence.close();
      }
    },
  };
}

export type Workforce = ReturnType<typeof createWorkforce>;
