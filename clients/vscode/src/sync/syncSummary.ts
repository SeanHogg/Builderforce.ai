/**
 * The sync summary (G23), derived from the local store on every read — never cached, never
 * a second status. It answers: where does this device send (mode and destination), what is
 * waiting (queued items and their bytes), what needs a person (conflicts, dead letters), and
 * when the platform last took a push and last answered a pull.
 *
 * Local completion never waits on any of this: the summary is a READ of what the journal
 * already holds, so a denied or offline platform changes the numbers, never what finished.
 *
 * Pure over a snapshot (`buildSyncSummary`), with one async reader (`readSyncSummary`) that
 * takes its facts and its last-pull time from ports. No `vscode`, no network.
 */

import { createTimeBudgetedYield } from "@builderforce/agent-tools/knowledge";
import { consumeSteps, consumeStepsAsync, isRecordPayloadFence, type EntityDestination, type InferenceMode, type LocalFirstChange } from "@builderforce/local-first";
import type { LocalFirstView } from "../localFirst/localFirstView";

export type SyncSummaryDestination =
  | { kind: "unbound" }
  | { kind: "bound"; /** The account / workspace this device syncs into. */ label: string };

export interface SyncSummary {
  mode: InferenceMode;
  destination: SyncSummaryDestination;
  /** Journal events waiting to be sent (dead letters are not waiting: they are counted apart). */
  queued: { items: number; bytes: number };
  /** Conflicts no one has resolved. */
  conflicts: number;
  deadLetters: number;
  /** The newest accepted (or duplicate) receipt: the last time the platform took a push. */
  lastPushAt?: string;
  /** The last completed pull for the destination. */
  lastPullAt?: string;
}

export type SyncSummaryFacts = Pick<LocalFirstView, "events" | "receipts" | "conflicts">;

export interface SyncSummaryContext {
  mode: InferenceMode;
  destination: EntityDestination | undefined;
  lastPullAt?: string;
}

const encoder = new TextEncoder();

/** The destination a person recognises: the workspace, else the account, else the platform host. */
export function summaryDestination(destination: EntityDestination | undefined): SyncSummaryDestination {
  if (!destination || destination.kind !== "bound") return { kind: "unbound" };
  const label = destination.tenantId ?? destination.accountId ?? destination.platformInstance;
  return label ? { kind: "bound", label } : { kind: "unbound" };
}

/**
 * Each queued event's payload size, measured ONCE. A committed event is never mutated (a dead letter, a hold or a
 * materialized payload is a NEW object), so the size keyed by the event object stays right, and an event that left the
 * queue is collected with its entry. Before, every repaint (one per commit, 250 ms after it) re-encoded EVERY queued
 * payload: during an agent run that was the whole queue's JSON on the host thread every few seconds.
 */
const measuredBytes = new WeakMap<object, number>();

function payloadBytes(event: { payload: unknown }): number {
  const known = measuredBytes.get(event);
  if (known !== undefined) return known;
  let bytes = 0;
  try {
    bytes = encoder.encode(JSON.stringify(event.payload) ?? "").length;
  } catch (error) {
    console.warn("local-first: sync payload has no wire size", error);
    bytes = 0; // a payload JSON cannot encode (a cycle, a BigInt) has no wire size: it is counted, as 0 bytes
  }
  measuredBytes.set(event, bytes);
  return bytes;
}

/**
 * Whether a commit can change the summary at all: a pending event appended or acknowledged, or a receipt, conflict, mapping
 * or cursor changed (or the change is unknown). A run's checkpoint, a message's rows alone, a usage row: no repaint.
 */
export function changesSyncSummary(change: LocalFirstChange | undefined): boolean {
  return !change || change.events || change.syncState;
}

function* summarize(facts: SyncSummaryFacts, context: SyncSummaryContext): Generator<void, SyncSummary> {
  // Checking once per row includes the cost of a first encoding of a large payload.

  let items = 0;
  let bytes = 0;
  let deadLetters = 0;
  for (const event of facts.events) {
    yield;
    // The record-payload fence is no failed write: it only holds older builds off markers.
    if (isRecordPayloadFence(event)) continue;
    if (event.deadLetter) {
      deadLetters += 1;
      continue;
    }
    // An unbound write journals a MARKER (no payload) that is never sent: nothing is waiting on it
    // until a bind replaces it with a real import, which counts then.
    if (event.destination?.kind !== "bound") continue;
    items += 1;
    bytes += payloadBytes(event);
  }
  let lastPushAt: string | undefined;
  for (const receipt of facts.receipts) {
    yield;
    if (receipt.status !== "accepted" && receipt.status !== "duplicate") continue;
    if (lastPushAt === undefined || receipt.receivedAt > lastPushAt) lastPushAt = receipt.receivedAt;
  }
  let conflicts = 0;
  for (const conflict of facts.conflicts) {
    yield;
    if (!conflict.resolvedAt) conflicts++;
  }
  return {
    mode: context.mode,
    destination: summaryDestination(context.destination),
    queued: { items, bytes },
    conflicts,
    deadLetters,
    ...(lastPushAt !== undefined ? { lastPushAt } : {}),
    ...(context.lastPullAt !== undefined ? { lastPullAt: context.lastPullAt } : {}),
  };
}

/** Synchronous projection for callers that already own a small snapshot. The host reader slices the same traversal. */
export function buildSyncSummary(facts: SyncSummaryFacts, context: SyncSummaryContext): SyncSummary {
  return consumeSteps(summarize(facts, context));
}

/** What the reader needs from its host: the committed facts, the mode, the destination, the last pull. */
export interface SyncSummaryPorts {
  facts(): Promise<SyncSummaryFacts>;
  mode(): InferenceMode;
  destination(): EntityDestination | undefined;
  lastPullAt(destination: EntityDestination): Promise<string | undefined>;
}

export async function readSyncSummary(ports: SyncSummaryPorts, pause = createTimeBudgetedYield()): Promise<SyncSummary> {
  const destination = ports.destination();
  const [facts, lastPullAt] = await Promise.all([
    ports.facts(),
    destination ? ports.lastPullAt(destination) : Promise.resolve(undefined),
  ]);
  return consumeStepsAsync(summarize(facts, { mode: ports.mode(), destination, lastPullAt }), pause);
}
