/**
 * The workforce's event bus: an agent (or the host) publishes an event and every agent subscribed to it is assigned the work
 * (never the publisher; a chain is cut at `eventDepth`; the same agent saying the same thing again wakes no one twice). With a
 * platform inbox the OWNING host also consumes what other hosts posted (`crossHostBus.ts`), on start, after each settled run and
 * on a poll timer (`POLL_MS`), until the workforce stops. It never posts its own events: a host that does not own the workforce
 * is the producer (`platformWorkforceState.ts`).
 */
import { clipText } from "@builderforce/spend-contract";
import { canonicalJson } from "@builderforce/local-first";
import { createCrossHostBus } from "./crossHostBus.js";
import type { createDispatch } from "./dispatch.js";
import type { EventLog } from "./events.js";
import { subscribersOf, type WorkforceOrg } from "./org.js";
import type { PlatformInbox } from "./platformInbox.js";
import type { Assignment } from "./types.js";

/** How often the owner re-reads the inbox between settled runs. */
export const POLL_MS = 20_000;

export interface EventBusDeps {
  org: WorkforceOrg;
  eventDepth: number;
  log: EventLog;
  assignments: readonly Assignment[];
  /** The checkpointed ledger: publish dedupe keys, and the cross-host `remote:` marks. */
  published: Set<string>;
  nextId(prefix: string): string;
  assign: ReturnType<typeof createDispatch>["assign"];
  inbox?: PlatformInbox | undefined;
  /** False once the workforce stopped: nothing is pulled. */
  active(): boolean;
}

export type PublishResult = { ok: true; eventId: string; woke: string[] } | { ok: false; error: string };

export function createEventBus(deps: EventBusDeps) {
  const { org, log, published } = deps;
  const crossHost = deps.inbox ? createCrossHostBus({
    inbox: deps.inbox,
    org,
    eventDepth: deps.eventDepth,
    ledger: published,
    active: deps.active,
    report: (error, operation) => log.emit({ type: "runtime.error", where: "inbox", reason: clipText(`${operation}: ${error instanceof Error ? error.message : String(error)}`) }),
    deliver: (agentId, delivery) => {
      const eventId = deps.nextId("event");
      const assigned = deps.assign(agentId, delivery.task, delivery.from, { eventId, depth: delivery.depth });
      if (assigned.ok) log.emit({ type: "message.sent", from: delivery.from, to: [agentId], event: delivery.event, eventId, summary: clipText(delivery.summary) });
      return assigned;
    },
  }) : undefined;

  function publishFrom(from: string, event: string, summary: string, payload: unknown, fromRunId?: string): PublishResult {
    const parent = fromRunId ? deps.assignments.find((entry) => entry.runId === fromRunId) : undefined;
    const depth = (parent?.depth ?? 0) + 1;
    if (depth > deps.eventDepth) return { ok: false, error: `This chain of events is ${deps.eventDepth} deep already; report instead of publishing.` };
    // Idempotent on content: the same agent telling the same thing again (a retried call, a recovered run) wakes no one twice.
    const key = canonicalJson({ from, event, summary });
    if (published.has(key)) return { ok: true, eventId: `dup:${event}`, woke: [] };
    published.add(key);
    const eventId = deps.nextId("event");
    const woke = subscribersOf(org, event).filter((agent) => agent.id !== from).map((agent) => agent.id);
    log.emit({ type: "message.sent", from, to: woke, event, eventId, summary: clipText(summary) });
    const refs = (payload as { refs?: string[] } | undefined)?.refs ?? [];
    for (const agentId of woke) deps.assign(agentId, `${event}: ${summary}${refs.length > 0 ? `\nReferences: ${refs.join(", ")}` : ""}`, from, { eventId, depth });
    return { ok: true, eventId, woke };
  }

  const pull = (): Promise<void> => crossHost?.pull() ?? Promise.resolve();
  let timer: ReturnType<typeof setInterval> | undefined;
  const stopPolling = (): void => {
    if (timer !== undefined) clearInterval(timer);
    timer = undefined;
  };

  return {
    publishFrom,
    pull,
    /** Re-read the inbox every `POLL_MS` until `stopPolling` (or the workforce stops). Only with an inbox. */
    startPolling(): void {
      if (!crossHost || timer !== undefined) return;
      timer = setInterval(() => (deps.active() ? void pull() : stopPolling()), POLL_MS);
    },
    stopPolling,
  };
}
