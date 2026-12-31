/**
 * One push round of the sync coordinator: PICK the next batch (read), then MATERIALIZE it
 * (one commit) — `sync.ts` sends what this returns.
 *
 * PICK costs the batch, not the queue. The general algorithm (`unsendableEventIds` +
 * `wireDependencies` + `batchEvents`) indexes, resolves and checks EVERY pending event: ~5 s a
 * round on a store with 88k queued imports, so draining it took hours of the editor's thread.
 * With the store's own indexes (`LocalFirstTransaction.pendingLookup`) the batch is found by
 * walking the partition in `batchEvents`' order (fresh work, then held events) and deciding each
 * event on its own: its dependencies resolved against those indexes (`storeDependencyIndex`), the
 * store facts read only for it (`MappedFacts`), and BLOCKED / AWAITING BIND / behind-a-HELD-write
 * followed per event (`stuckCheck`, memoized). The walk stops at the batch limits. A dependent of
 * a skipped event is skipped too: what it waits on is pending and not selected. A transaction
 * without the indexes takes the general algorithm, unchanged.
 *
 * MATERIALIZE turns the picked record-payload markers into events carrying the record's payload
 * (`recordPayloadMarker.ts`) and COMMITS that before the push, so a resend after a lost response
 * carries the bytes the server already hashed. A marker whose row is gone is acknowledged — there
 * is nothing left to import (as `queueImport` sends nothing for a deleted row).
 *
 * A host may SCREEN a payload on its way out (`outgoingScreen.ts`). The screened payload is committed the
 * same way and for the same reason, so it is decided once per event, whatever changes by a resend. An
 * event its screen cannot decide yet is skipped by the pick, and asked again inside the commit.
 */

import type { EntityDestination, JournalEvent } from './records.js';
import { destinationKey } from './records.js';
import { SCAN_STOP, type LocalFirstStore, type LocalFirstTransaction, type PendingLookup } from './storeContract.js';
import {
  MappedFacts,
  loadMappedEntities,
  resolveDependency,
  storeDependencyIndex,
  unsendableEventIds,
  type DependencyIndex,
} from './dependencyGraph.js';
import { backingOff, batchEvents, jsonBytes, wireDependencies, wireEvent } from './syncBatch.js';
import { isHeldEvent } from './holdLimits.js';
import { partitionUnboundPending, type UnboundSyncRefusal } from './creationDestination.js';
import { ScreenHolds, awaitsScreen, recordPayloadOf, reportHolds, screenHoldMark, type OutgoingPayloads } from './outgoingScreen.js';
import { isRecordPayloadMarker, materializedEvent } from './recordPayloadMarker.js';
import { clone } from './clone.js';
import { awaitsChatBind } from './chatBindLease.js';

export { sendablePayload } from './outgoingScreen.js';

/**
 * One `synchronize` round. `pull: false` pushes ONLY — no pull before or after. A drain sending
 * a long queue pulls once at the start and once at the end, not twice per batch: every request
 * counts against the tenant's rate limit, which the person's own tabs share.
 */
export interface SyncRoundOptions {
  readonly pull?: boolean;
  /** A scope read verifies access without transmitting any queued writes. */
  readonly push?: boolean;
  /**
   * Send only the events this admits. The rest stay pending, untouched, and so does an event that
   * waits on one of them; everything else goes up as usual.
   */
  readonly only?: ((event: Readonly<JournalEvent>) => boolean) | undefined;
}

export interface RoundLimits extends Pick<SyncRoundOptions, 'only'> {
  readonly maxEvents: number;
  readonly maxBytes: number;
  /** Now, in ms: held events wait out their backoff. */
  readonly at: number;
}

export interface PickedRound {
  /** Cloned, wired; record-payload markers still markers (`materializeRound` fills them). */
  readonly batch: JournalEvent[];
  readonly refused: UnboundSyncRefusal[];
  /** The rows passed over because their screen cannot decide them yet. */
  readonly holds: ScreenHolds;
  /** Every event of the partition was considered (the batch did not fill before the end). */
  readonly whole: boolean;
}

/** Pick the next batch for `destination` (see the module comment). Read-only. */
export async function pickRound(
  tx: LocalFirstTransaction,
  destination: EntityDestination,
  limits: RoundLimits,
  outgoing: OutgoingPayloads = {},
): Promise<PickedRound> {
  const key = destinationKey(destination);
  const holds = await ScreenHolds.load(tx, destination, outgoing, limits.at);
  const lookup = tx.pendingLookup?.();
  if (!lookup) return pickGeneral(tx, key, limits, holds);
  // An event the round leaves out is not a candidate; what waits on it is skipped by `walk`.
  const candidate = (event: Readonly<JournalEvent>): boolean => !event.deadLetter && limits.only?.(event) !== false;

  // A first look at the head of the queue: the journal keeps its events in sequence order, so the
  // next batch is almost always among the first fresh events — read just those, not the queue.
  const head: JournalEvent[] = [];
  let truncated = false;
  await tx.scanPending((event) => {
    if (isHeldEvent(event) || !candidate(event)) return;
    if (head.length >= HEAD_WINDOW) { truncated = true; return SCAN_STOP; }
    head.push(event as JournalEvent);
  }, destination);
  if (truncated) {
    head.sort(bySequence);
    const picked = await walk(tx, key, lookup, head, limits, holds);
    // Only a FULL batch from the head is the batch: held events come after fresh work anyway.
    if (picked.full) return { batch: picked.batch, refused: picked.refused, holds, whole: false };
  }

  // The whole partition, in `batchEvents`' order: fresh work first, held events after it.
  const partition: JournalEvent[] = [];
  await tx.scanPending((event) => { if (candidate(event)) partition.push(event as JournalEvent); }, destination);
  partition.sort(bySequence);
  const ordered = [...partition.filter((event) => !isHeldEvent(event)), ...partition.filter(isHeldEvent)];
  const picked = await walk(tx, key, lookup, ordered, limits, holds);
  return { batch: picked.batch, refused: picked.refused, holds, whole: !picked.full && !limits.only };
}

/** Fresh events read for the first look at a round (`pickRound`). */
const HEAD_WINDOW = 1000;
const bySequence = (a: JournalEvent, b: JournalEvent): number => a.localSequence - b.localSequence;

/** Decide each candidate in order (see the module comment) until the batch limits. */
async function walk(
  tx: LocalFirstTransaction,
  key: string,
  lookup: PendingLookup,
  candidates: readonly JournalEvent[],
  limits: RoundLimits,
  holds: ScreenHolds,
): Promise<{ batch: JournalEvent[]; refused: UnboundSyncRefusal[]; full: boolean }> {
  const facts = new MappedFacts();
  const index: DependencyIndex = storeDependencyIndex(lookup, facts.mapped);
  const { syncable, refused } = partitionUnboundPending(candidates);
  const stuck = stuckCheck(tx, index, facts);
  // Pending in THIS partition and live: a dependency the batch must carry first.
  const pendingHere = (eventId: string): boolean => {
    const event = lookup.byId(eventId);
    return !!event && !event.deadLetter && destinationKey(event.destination) === key;
  };
  const batch: JournalEvent[] = [];
  const selected = new Set<string>();
  let bytes = 0;
  let full = false;
  for (const event of syncable) {
    if (batch.length >= limits.maxEvents) { full = true; break; }
    if (backingOff(event, limits.at)) continue;
    // A chat import whose bind is in flight goes up after the bind mapping, naming its chat
    // (`chatBindLease.ts`); its dependents wait with it (the `pendingHere` rule below).
    if (await awaitsChatBind(tx, event, limits.at)) continue;
    // Blocked behind a dead letter, waiting on an entity the next pass binds, or behind a HELD
    // write (the server would only hold it too): not sendable now.
    if (await stuck(event)) continue;
    const wired = wireEvent(event, index);
    // A dependent never goes up ahead of what it waits on: a skipped dependency is pending here
    // and not selected, so its dependents are skipped with it.
    if (wired.dependsOn.some((id) => pendingHere(id) && !selected.has(id))) continue;
    // Skipped, never the end of the walk: undecided rows at the head must not starve the rest.
    if (await holds.holds(event)) continue;
    // Same byte rule as `batchEvents`. A marker is sized once it is filled (`materializeRound`).
    const size = jsonBytes(wired);
    if (batch.length > 0 && bytes + size > limits.maxBytes) { full = true; break; }
    batch.push(wired);
    selected.add(event.eventId);
    bytes += size;
    if (size > limits.maxBytes) { full = true; break; }
  }
  if (batch.length >= limits.maxEvents) full = true;
  return { batch: clone(batch), refused, full };
}

/**
 * Whether an event cannot be sent because of what it (transitively) depends on: a dead letter
 * (`blocked`), an entity awaiting its bind, or a held write. Resolved per event and memoized, so
 * a round costs the events it considers — the per-event form of `unsendableEventIds` (+ the
 * held rule of `batchEvents`), followed into other partitions too.
 */
function stuckCheck(tx: LocalFirstTransaction, index: DependencyIndex, facts: MappedFacts): (event: JournalEvent) => Promise<boolean> {
  const memo = new Map<string, boolean>();
  const visit = async (event: JournalEvent, depth: number): Promise<boolean> => {
    const known = memo.get(event.eventId);
    if (known !== undefined) return known;
    memo.set(event.eventId, false); // a cycle is not stuck by itself
    await facts.load(tx, [event], index);
    let result = false;
    for (const dependency of event.dependsOn) {
      const resolved = resolveDependency(dependency, index, event);
      if (resolved.kind === 'blocked' || resolved.kind === 'awaiting-bind') { result = true; break; }
      if (resolved.kind !== 'event' || resolved.event.eventId === event.eventId) continue;
      if (isHeldEvent(resolved.event)) { result = true; break; }
      if (depth < 64 && await visit(resolved.event, depth + 1)) { result = true; break; }
    }
    memo.set(event.eventId, result);
    return result;
  };
  return (event) => visit(event, 0);
}

/** The general algorithm, over every pending event (a transaction without the store's indexes). */
async function pickGeneral(tx: LocalFirstTransaction, key: string, limits: RoundLimits, holds: ScreenHolds): Promise<PickedRound> {
  const every: JournalEvent[] = [];
  await tx.scanPending((event) => { every.push(event as JournalEvent); });
  every.sort((a, b) => a.localSequence - b.localSequence);
  // A dependent of a dead-lettered write is BLOCKED (not sent, not counted) until a new live
  // event appears under that key; it needs no state change of its own to become sendable.
  // Likewise a dependent of an entity whose record still awaits the sync pass's bind.
  const mapped = await loadMappedEntities(tx, every);
  const blocked = unsendableEventIds(every, mapped);
  const sendable = every.filter((event) => !event.deadLetter && !blocked.has(event.eventId)
    && destinationKey(event.destination) === key);
  // G10: an unbound event parked in the bound partition (a record rebound without its events, or a
  // destination smuggled onto an unbound value) is refused here, not pushed and not dropped.
  const { syncable, refused } = partitionUnboundPending(wireDependencies(sendable, every, mapped));
  // An event the round leaves out, or its screen cannot decide yet, is skipped, and so is what waits on it.
  const waiting = new Set<string>();
  for (const event of syncable) {
    if (limits.only?.(event) === false || event.dependsOn.some((id) => waiting.has(id)) || await holds.holds(event)) waiting.add(event.eventId);
  }
  const picked = batchEvents(syncable.filter((event) => !waiting.has(event.eventId)), limits.maxEvents, limits.maxBytes, limits.at);
  return { batch: clone(picked.batch), refused, holds, whole: !limits.only };
}

export interface MaterializedRound {
  /** What to push: every event carries its payload. A prefix of the picked batch within the byte limit. */
  readonly batch: JournalEvent[];
  readonly bytes: number;
  /** The types whose rows are in the batch undecided: their hold lasted too long. */
  readonly gaveUp?: ReadonlySet<JournalEvent['entityType']>;
}

/**
 * Inside a transaction: fill the picked markers from their records and commit them (see the
 * module comment), drop the ones whose row is gone, and trim the batch to `maxBytes` (never below
 * one event). Events that are no longer pending (another commit acknowledged or replaced them
 * since the pick) are left out, and so is everything after the first one left out, so a
 * dependent never goes up without what it depends on.
 */
export async function materializeRound(
  tx: LocalFirstTransaction,
  picked: readonly JournalEvent[],
  maxBytes: number,
  at: number = Date.now(),
  outgoing: OutgoingPayloads = {},
): Promise<MaterializedRound> {
  const out: JournalEvent[] = [];
  const gone: string[] = [];
  const holds = picked[0] ? await ScreenHolds.load(tx, picked[0].destination, outgoing, at) : undefined;
  let bytes = 0;
  for (const wired of picked) {
    const current = tx.pendingLookup ? tx.pendingLookup().byId(wired.eventId) : (await tx.pending()).find((event) => event.eventId === wired.eventId);
    if (!current) break;
    // A bind claimed since the pick: this commit is the one that orders the two
    // (`chatBindLease.ts`), so the import is left for a round after the bind mapping.
    if (await awaitsChatBind(tx, current, at)) break;
    // As it is NOW (another commit may have filled it since the pick), with the wired dependencies.
    let wire: JournalEvent = { ...current, dependsOn: wired.dependsOn };
    const marker = isRecordPayloadMarker(current);
    if (marker || awaitsScreen(current, outgoing)) {
      // Filling a marker (or screening a payload) without committing it would let a resend carry other
      // bytes than the first push: a transaction that cannot persist it must not send it.
      if (!tx.materializeEvent) throw new Error('record_payload_marker_needs_materialize_event');
      const record = marker ? await tx.get(current.entityType, current.clientEntityId) : undefined;
      if (marker && (!record || record.deletedAt)) {
        // Nothing left to import. Its dependents were wired to it: stop here, so none of them goes
        // up this round — the next round resolves the acknowledged dependency as satisfied.
        gone.push(current.eventId);
        break;
      }
      const own = record ? await recordPayloadOf(tx, current, record) : current.payload;
      // Undecided since the pick (the workspace in use changed): left for a round that can decide it. Nothing
      // is awaited between this and the screen, so the answer is of the same moment.
      if (holds?.holdsPayload(current, own)) break;
      const screen = outgoing[current.entityType];
      const payload = screen ? screen(own, current.destination) : own;
      const filled = materializedEvent(current, payload);
      wire = { ...filled, dependsOn: wired.dependsOn };
      const size = jsonBytes(wire);
      if (out.length > 0 && bytes + size > maxBytes) break;
      await tx.materializeEvent(current.eventId, payload);
      out.push(wire);
      bytes += size;
      continue;
    }
    const size = jsonBytes(wire);
    if (out.length > 0 && bytes + size > maxBytes) break;
    out.push(clone(wire));
    bytes += size;
  }
  if (gone.length > 0) await tx.acknowledge(gone);
  return { batch: out, bytes, ...(holds?.gaveUp.size ? { gaveUp: holds.gaveUp } : {}) };
}

export interface TakenRound extends MaterializedRound {
  readonly refused: UnboundSyncRefusal[];
}

/**
 * PICK (a read that costs the batch), then MATERIALIZE what must be fixed before it is sent, in one
 * commit. `assertHolds` throws when the caller lost its lease: nothing is committed then.
 */
export async function takeRound(
  store: LocalFirstStore,
  destination: EntityDestination,
  limits: RoundLimits,
  assertHolds: () => void,
  outgoing: OutgoingPayloads = {},
): Promise<TakenRound> {
  const { batch, refused, holds, whole } = await store.read((tx) => pickRound(tx, destination, limits, outgoing));
  const mark = holds.nextMark(whole);
  if (batch.length === 0 && !mark) return { batch, bytes: 0, refused };
  assertHolds();
  const settle = mark !== undefined || batch.some((event) => isRecordPayloadMarker(event) || awaitsScreen(event, outgoing));
  const { gaveUp, ...taken }: MaterializedRound = settle
    ? await store.transact(async (tx) => {
      if (mark) await tx.setReadMark(screenHoldMark(destination), mark.since);
      return materializeRound(tx, batch, limits.maxBytes, limits.at, outgoing);
    })
    : { batch, bytes: batch.reduce((total, event) => total + jsonBytes(event), 0) };
  if (mark?.since) reportHolds(outgoing, holds.held, 'held', destination);
  if (gaveUp) reportHolds(outgoing, gaveUp, 'gave_up', destination);
  return { ...taken, refused };
}
