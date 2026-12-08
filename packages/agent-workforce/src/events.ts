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
  | { type: "budget.updated"; spentMc: number; capMc?: number }
  | { type: "budget.threshold.reached"; spentMc: number; capMc: number }
  | { type: "runtime.checkpointed"; runs: number; events: number }
  | { type: "runtime.recovered"; runs: number; redispatched: string[] };

export type WorkforceEvent = WorkforceEventBody & { seq: number; ts: number };

export type WorkforceEventType = WorkforceEvent["type"];

export type WorkforceListener = (event: WorkforceEvent) => void;

/** At most this many characters of free text (a task, an output, a summary) travel on an event. */
export const EVENT_TEXT_LIMIT = 280;

export function clip(value: string, limit = EVENT_TEXT_LIMIT): string {
  const flat = value.replace(/\s+/g, " ").trim();
  return flat.length > limit ? `${flat.slice(0, limit - 1)}…` : flat;
}

/** The stream: append-only, numbered, with live listeners. The history is what a checkpoint keeps and a late view replays. */
export function createEventLog(options: { now?: () => number; limit?: number; seq?: number } = {}) {
  const now = options.now ?? Date.now;
  const limit = options.limit ?? 2_000;
  let seq = options.seq ?? 0;
  let history: WorkforceEvent[] = [];
  const listeners = new Set<WorkforceListener>();
  return {
    emit(body: WorkforceEventBody): WorkforceEvent {
      const event = { ...body, seq: ++seq, ts: now() } as WorkforceEvent;
      history.push(event);
      if (history.length > limit) history = history.slice(history.length - limit);
      for (const listener of [...listeners]) {
        try {
          listener(event);
        } catch {
          // A view that throws never stops the workforce.
        }
      }
      return event;
    },
    subscribe(listener: WorkforceListener): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    history: (): readonly WorkforceEvent[] => history,
    /** Put a checkpoint's history back, numbering on from its last event. */
    restore(events: readonly WorkforceEvent[]): void {
      history = [...events].slice(-limit);
      seq = Math.max(seq, ...history.map((event) => event.seq));
    },
  };
}

export type EventLog = ReturnType<typeof createEventLog>;
