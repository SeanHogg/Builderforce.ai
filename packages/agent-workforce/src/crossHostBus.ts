/**
 * The OWNER's half of the event bus across HOSTS (AE-G093). The local bus (`eventBus.ts`) wakes the agents on THIS host; a host
 * that does not own the workforce posts the events its UI publishes to the platform inbox (`platformWorkforceState.ts`), and
 * this module reads them:
 *  - `pull` (on start, after each settled run and on the poll timer): ONE read for every local agent subscribed to an event;
 *    what it returns is delivered as events from a REMOTE publisher (cut at `eventDepth`, never back to the publisher), and each
 *    agent's cursor advances to what its page SCANNED — also when nothing woke it, so retention runs on a single host.
 *
 * ONE OWNER: the host that claimed the checkpoint last is the only host that runs the workforce and reads the inbox; the
 * platform refuses everyone else's read (409), which the platform module turns into a stop. So `pull` runs only while the
 * workforce is `active`. The owner never posts its own events: nothing it reads is its own.
 *
 * The checkpoint records each (agentId, deliveryId) receipt and recognises legacy workforce-wide `remote:<id>` receipts, so
 * a restart (or a new owner restoring the checkpoint) that reads an old message again replays nothing. Dependency-injected
 * (an inbox, a `deliver`, a `report`) so it runs against a fake fetch; it never throws.
 */
import { subscribersOf, type WorkforceOrg } from "./org.js";
import type { InboxBatch, InboxMessage, PlatformInbox } from "./platformInbox.js";

/** What the workforce is asked to do with one remote event: wake `agentId` as it would for a local one. */
export interface RemoteDelivery {
  from: string;
  event: string;
  summary: string;
  /** The assignment's task text (`event: summary` plus references), as a local event's. */
  task: string;
  depth: number;
  deliveryId: string;
}

export interface CrossHostBusDeps {
  inbox: PlatformInbox;
  org: Pick<WorkforceOrg, "agents">;
  /** `limits.eventDepth`: a chain deeper than this is not delivered. */
  eventDepth: number;
  /** Wake `agentId`; `ok: false` (budget, queue full, stopped) leaves the message unconsumed so a later pull retries it. */
  deliver(agentId: string, delivery: RemoteDelivery): { ok: boolean };
  /** Told of every failed platform call (the workforce turns it into a `runtime.error`). */
  report(error: unknown, operation: "read" | "advance"): void;
  /** Checkpointed receipts of delivered messages. */
  ledger: { has(key: string): boolean; add(key: string): unknown };
  /** False once the workforce stopped (or lost ownership): nothing is pulled. */
  active(): boolean;
}

export interface CrossHostBus {
  /** Deliver what other hosts posted to this host's agents. While one pull runs at most one more waits; resolves when this one is done. */
  pull(): Promise<void>;
}

const PAGE = 100;
const MAX_PAGES = 5;

function depthOf(message: InboxMessage): number {
  const depth = (message.payload as { depth?: unknown } | null)?.depth;
  return typeof depth === "number" && Number.isInteger(depth) && depth >= 1 ? depth : 1;
}

export function createCrossHostBus(deps: CrossHostBusDeps): CrossHostBus {
  const listeners = deps.org.agents.filter((agent) => agent.triggers.some((trigger) => "event" in trigger && !("service" in trigger)));
  let running: Promise<void> | undefined;
  let waiting: Promise<void> | undefined;

  /** One agent's page: deliver each message it is subscribed to, advance past what was handled. True when the page was full and handled whole. */
  async function consume(batch: InboxBatch): Promise<boolean> {
    const agentId = batch.agentId;
    let handled = 0;
    let refused = false;
    for (const message of batch.messages) {
      const subscribed = subscribersOf(deps.org, message.event).some((agent) => agent.id === agentId);
      const depth = depthOf(message);
      const receipt = JSON.stringify([agentId, message.deliveryId]);
      // Not for this agent, back to its own publisher, already delivered, or a chain too deep: consumed without waking anyone.
      if (subscribed && !deps.ledger.has(receipt) && !deps.ledger.has(`remote:${message.deliveryId}`) && message.fromAgent !== agentId && depth <= deps.eventDepth) {
        const refs = (message.payload as { refs?: unknown } | null)?.refs;
        const references = Array.isArray(refs) && refs.length > 0 ? `\nReferences: ${refs.join(", ")}` : "";
        const delivered = deps.deliver(agentId, { from: message.fromAgent, event: message.event, summary: message.summary, task: `${message.event}: ${message.summary}${references}`, depth, deliveryId: message.deliveryId });
        if (!delivered.ok) {
          refused = true;
          break;
        }
        deps.ledger.add(receipt);
      }
      handled = message.seq;
    }
    // A page handled whole has been SCANNED through its last row, whether or not any message woke this agent.
    if (!refused && batch.scannedThrough !== null) handled = Math.max(handled, batch.scannedThrough);
    if (handled > 0) {
      try {
        await deps.inbox.advance(agentId, handled);
      } catch (error) {
        // Delivered but not recorded: the ledger keeps the next pull from delivering them again; stop here and say so.
        deps.report(error, "advance");
        return false;
      }
    }
    return !refused && batch.full;
  }

  async function pullAll(): Promise<void> {
    let pending = listeners.map((agent) => agent.id);
    for (let page = 0; page < MAX_PAGES && pending.length > 0 && deps.active(); page++) {
      let batches: InboxBatch[];
      try {
        batches = await deps.inbox.read(pending, PAGE);
      } catch (error) {
        deps.report(error, "read");
        return;
      }
      const more: string[] = [];
      for (const batch of batches) {
        if (!deps.active()) return;
        if (await consume(batch)) more.push(batch.agentId);
      }
      pending = more;
    }
  }

  function start(): Promise<void> {
    const run: Promise<void> = pullAll().finally(() => {
      if (running === run) running = undefined;
    });
    running = run;
    return run;
  }

  return {
    pull() {
      if (!running) return start();
      waiting ??= running.then(() => {
        waiting = undefined;
        return start();
      });
      return waiting;
    },
  };
}
