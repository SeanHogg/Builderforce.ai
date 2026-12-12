/**
 * The workforce's telemetry: ONE ordered stream of what actually happened — agents provisioned, tasks assigned,
 * each run's kernel events, messages between agents, approvals, simulated external actions, sources read,
 * knowledge written, spend, checkpoints. Every view (the Agent World's 3D office, its 2D dashboard, an inspector,
 * the launch's diagnostics) reduces this same stream; none of them invents activity.
 *
 * Events are plain JSON (they are persisted in checkpoints and may cross a frame), carry a monotonic `seq`, and never
 * carry a credential: run payloads are already redacted by `createEnvAgentHost`, and tool arguments are summarised,
 * never copied whole.
 */

export type RunOutcomeKind = "finished" | "failed" | "yielded" | "cancelled";

export type WorkforceEventBody =
  | { type: "workforce.started"; name: string; autonomy: string; agents: string[] }
  | { type: "workforce.stopped"; reason: string }
  | { type: "agent.provisioned"; agentId: string; role: string; department?: string; reason: "manifest" | "factory" }
  | { type: "agent.retired"; agentId: string; reason: string }
  | { type: "task.assigned"; agentId: string; runId: string; task: string; by: string; eventId?: string }
  /** One kernel `RunEvent`, flattened to what a view needs. */
  | { type: "run.event"; agentId: string; runId: string; kind: string; step: number; tool?: string; ok?: boolean; gateId?: string; reason?: string; outcome?: string; model?: string; tokens?: number; pricedMc?: number; /** The turn's model had no known price: `pricedMc` is the conservative fallback (`pricing.ts`), not a measured price. */ priceUnknown?: true }
  | { type: "run.settled"; agentId: string; runId: string; outcome: RunOutcomeKind | string; output?: string; error?: string }
  /** A message on the bus: agent-to-agent communication and event-driven assignment (`to` is who it woke). */
  | { type: "message.sent"; from: string; to: string[]; event: string; eventId: string; summary: string }
  | { type: "approval.requested"; approvalId: string; agentId: string; runId?: string; tool: string; summary: string }
  | { type: "approval.resolved"; approvalId: string; approved: boolean; by: "person" | "timeout" | "stopped" }
  /** A simulated external action, written to the audit trail; `duplicate` when an identical action was already recorded. */
  | { type: "action.recorded"; auditId: string; agentId: string; tool: string; simulated: true; summary: string; duplicate: boolean }
  | { type: "source.read"; sourceId: string; connector: string; items: number; fresh: number; fixture: boolean; agentId?: string }
  | { type: "source.failed"; sourceId: string; reason: string; /** The host has no fetch path to this live source (as opposed to the source failing). */ unavailable?: true; agentId?: string }
  | { type: "knowledge.updated"; recordId: string; agentId: string; kind: string; title: string; sources: number }
  /** The running total (the day's). `estimated`: a turn counted in it had no known price, so the total is an estimate. The month fields ride only under a monthly cap. */
  | { type: "budget.updated"; spentMc: number; capMc?: number; estimated?: true; monthSpentMc?: number; monthCapMc?: number; /** The workforce was already stopped when this settlement landed: it never reads as "back under the cap". */ stopped?: true }
  /** `estimated`: a turn counted toward the stop had no known price, so the stop came from an estimate. `cap`: which cap stopped it (absent ⇒ the day's); for the month, `spentMc`/`capMc` are the month's. */
  /**
   * `kind` absent ⇒ the WORKFORCE's cap. `kind: "tokens"`: one agent reached its daily token cap (`agentId`, `spentTokens`/`capTokens`; the mc fields are 0).
   * `kind: "department"`: a department reached its budget (`departmentId`; `spentMc`/`capMc` are its day's, or its month's with `cap: "month"`). Neither stops the workforce.
   */
  | { type: "budget.threshold.reached"; spentMc: number; capMc: number; estimated?: true; cap?: "month"; kind?: "tokens" | "department"; agentId?: string; departmentId?: string; spentTokens?: number; capTokens?: number }
  | { type: "runtime.checkpointed"; runs: number; events: number }
  /** Something the workforce tried and could not do (a run that would not cancel, a checkpoint that would not save): reported, never swallowed. */
  | { type: "runtime.error"; where: "cancel" | "checkpoint" | "ledger" | "memory"; reason: string; agentId?: string }
  | { type: "runtime.recovered"; runs: number; redispatched: string[] };

/**
 * Which workforce (and which host session) emitted an event: stamped on EVERY event at emit by the log, so a view that is
 * handed a merged or remote stream can tell whose it is. `seq` is monotonic per log; order across streams by
 * `(workforceId, seq)`, never by wall-clock time.
 */
export interface WorkforceEventScope {
  workforceId?: string;
  sessionId?: string;
}

export type WorkforceEvent = WorkforceEventBody & WorkforceEventScope & { seq: number; ts: number };

export type WorkforceEventType = WorkforceEvent["type"];

export type WorkforceListener = (event: WorkforceEvent) => void;

/** At most this many characters of free text (a task, an output, a summary) travel on an event. */
export const EVENT_TEXT_LIMIT = 280;

export function clip(value: string, limit = EVENT_TEXT_LIMIT): string {
  const flat = value.replace(/\s+/g, " ").trim();
  return flat.length > limit ? `${flat.slice(0, limit - 1)}…` : flat;
}

/** The stream: append-only, numbered, with live listeners. The history is what a checkpoint keeps and a late view replays. */
export function createEventLog(options: { now?: () => number; limit?: number; seq?: number; scope?: WorkforceEventScope; onError?: (error: unknown) => void } = {}) {
  const now = options.now ?? Date.now;
  const report = options.onError ?? ((error: unknown) => console.error("[workforce events] a listener threw", error));
  /** Run every listener; a view that throws never stops the workforce, and its error is reported (never swallowed). */
  const notify = <A extends unknown[]>(targets: ReadonlySet<(...args: A) => void>, ...args: A): void => {
    for (const target of [...targets]) {
      try {
        target(...args);
      } catch (error) {
        report(error);
      }
    }
  };
  const limit = options.limit ?? 2_000;
  let seq = options.seq ?? 0;
  let history: WorkforceEvent[] = [];
  const listeners = new Set<WorkforceListener>();
  const restoreListeners = new Set<() => void>();
  const stamp: WorkforceEventScope = {
    ...(options.scope?.workforceId !== undefined ? { workforceId: options.scope.workforceId } : {}),
    ...(options.scope?.sessionId !== undefined ? { sessionId: options.scope.sessionId } : {}),
  };
  return {
    emit(body: WorkforceEventBody): WorkforceEvent {
      const event = { ...body, ...stamp, seq: ++seq, ts: now() } as WorkforceEvent;
      history.push(event);
      if (history.length > limit) history = history.slice(history.length - limit);
      notify(listeners, event);
      return event;
    },
    subscribe(listener: WorkforceListener): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    /** Told after `restore` put a history back: it emits no event, and a restore need not jump `seq`, so a view re-reads `history()`. */
    onRestore(listener: () => void): () => void {
      restoreListeners.add(listener);
      return () => restoreListeners.delete(listener);
    },
    history: (): readonly WorkforceEvent[] => history,
    /** Put a checkpoint's history back, numbering on from its last event. */
    restore(events: readonly WorkforceEvent[]): void {
      // A checkpoint is this workforce's own history: it takes on this log's stamp, so a view scoped to the workforce sees it.
      history = [...events].slice(-limit).map((event) => ({ ...event, ...stamp }) as WorkforceEvent);
      seq = Math.max(seq, ...history.map((event) => event.seq));
      notify(restoreListeners);
    },
  };
}

export type EventLog = ReturnType<typeof createEventLog>;
