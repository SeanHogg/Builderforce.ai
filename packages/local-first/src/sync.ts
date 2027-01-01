/**
 * The sync coordinator: one run under the lease pulls a page (`syncPull.ts`), pushes one round (`syncRound.ts`), settles the answers
 * (`syncReceipts.ts`) and pulls again. What it and its host agree on is `syncProtocol.ts`.
 */
import { destinationKey, type EntityDestination, type JournalEvent, type LocalRecord } from './records.js';
import { partitionUnboundPending, type UnboundSyncRefusal } from './creationDestination.js';
import { destinationsForSync, readOfflineDestinations } from './destinationRebind.js';
import type { CoordinatorLeaseFence } from './syncLease.js';
import { takeRound, type SyncRoundOptions } from './syncRound.js';
import { addSyncSummary, emptySyncSummary, type SyncSummary } from './syncSummary.js';
import { pullPage, type PullOptions } from './syncPull.js';
import { settleReceipts } from './syncReceipts.js';
import { SYNC_PROTOCOL_VERSION, assertFenceHolds, transportInit, type SyncCoordinatorOptions } from './syncProtocol.js';

export {
  SYNC_LEASE_LOST,
  SYNC_PROTOCOL_VERSION,
  type SyncCoordinatorOptions,
  type SyncLease,
  type SyncPullInput,
  type SyncPullResult,
  type SyncPushBatch,
  type SyncTransport,
  type SyncTransportInit,
} from './syncProtocol.js';
export type { SyncRoundOptions } from './syncRound.js';
export type { SyncSummary } from './syncSummary.js';
export { wireDependencies } from './syncBatch.js';

/**
 * A live parent lookup a caller used to pass into sync. Accepted only so the
 * call can prove it is never invoked. It does not select a destination.
 */
export interface SnapshottedSyncInput {
  readonly liveParent?: unknown;
  readonly liveLookup?: () => unknown;
}

export function createSyncCoordinator(options: SyncCoordinatorOptions) {
  const maxEvents = options.maxEvents ?? 100;
  const maxBytes = options.maxBytes ?? 512 * 1024;
  const newId = options.newId ?? (() => crypto.randomUUID());
  const now = options.now ?? (() => new Date());
  const pulling: PullOptions = { ...options, limit: options.maxPullRecords ?? 500, now };
  const owner = `local-first:${options.deviceId}`;

  const syncPartition = async (
    destination: EntityDestination,
    fence: CoordinatorLeaseFence | undefined,
    round: SyncRoundOptions = {},
  ): Promise<SyncSummary> => {
    const pulled = round.pull === false ? { count: 0, conflicts: 0 } : await pullPage(pulling, destination, fence);
    if (round.push === false) return { ...emptySyncSummary(0), pulled: pulled.count, conflicts: pulled.conflicts, bytes: 0 };
    // Everything the batch carries is committed BEFORE the push: a resend after a lost response
    // must carry the bytes the server already hashed (`syncRound.ts`).
    const { batch, bytes, refused } = await takeRound(
      options.store, destination, { maxEvents, maxBytes, at: now().getTime(), only: round.only }, () => assertFenceHolds(fence), options.outgoing,
    );
    const summary: SyncSummary = { ...emptySyncSummary(refused.length), pulled: pulled.count, conflicts: pulled.conflicts, bytes };
    if (batch.length === 0) return summary;
    assertFenceHolds(fence);
    const receipts = await options.transport.push({
      batchId: newId(),
      protocolVersion: SYNC_PROTOCOL_VERSION,
      deviceId: options.deviceId,
      destination,
      events: batch,
    }, transportInit(fence));
    const byEvent = new Map(receipts.map((receipt) => [receipt.eventId, receipt]));
    if (byEvent.size !== receipts.length) throw new Error('sync_duplicate_event_receipt');
    // The events stay pending when the lease was lost mid-push: the server's
    // receipts dedupe them on the next holder's push, so nothing is lost.
    assertFenceHolds(fence);
    await options.store.transact((tx) => settleReceipts(tx, { destination, events: batch, byEvent, refusedCreate: options.refusedCreate, now }, summary));
    if (round.pull === false) return summary;
    const caughtUp = await pullPage(pulling, destination, fence);
    summary.pulled += caughtUp.count;
    summary.conflicts += caughtUp.conflicts;
    return summary;
  };

  return {
    async synchronize(destination: EntityDestination, round?: SyncRoundOptions): Promise<SyncSummary | undefined> {
      options.policy.assert('synchronize');
      if (destination.kind === 'unbound') throw new Error('sync_destination_required');
      return options.lease.run(owner, async (fence) => {
        options.policy.assert('synchronize');
        return syncPartition(destination, fence, round);
      });
    },

    /**
     * Sync written records to the destination snapshotted on each of them.
     * `liveParent` and `liveLookup` are the lookups this replaces
     * (`taskProjectId()`, the selected project, the parent after it moved).
     * They are not called. A record written against parent A is pushed to A
     * after that parent moves to B. Unbound events are refused, not pushed.
     * This does not rebind.
     */
    async synchronizeSnapshotted(input?: SnapshottedSyncInput): Promise<SyncSummary | undefined> {
      options.policy.assert('synchronize');
      return options.lease.run(owner, async (fence) => {
        options.policy.assert('synchronize');
        const liveParent = input?.liveLookup ?? input?.liveParent;
        // Planning only reads each row's destination (and copies it), so the rows are
        // borrowed from the store, not cloned — every record and event of the store.
        const planned = await options.store.read(async (tx) => {
          const events: JournalEvent[] = [];
          const records: LocalRecord[] = [];
          await tx.scanPending((event) => { events.push(event as JournalEvent); });
          events.sort((a, b) => a.localSequence - b.localSequence);
          await tx.scan(undefined, (record) => { records.push(record as LocalRecord); });
          return destinationsForSync(events, records, liveParent);
        });
        const summary = emptySyncSummary(planned.unboundRefused);
        for (const destination of planned.bound) {
          addSyncSummary(summary, await syncPartition(destination, fence));
        }
        return summary;
      });
    },

    /**
     * Offline read. Each record's destination key is the snapshot stored on
     * it. `liveParent` is not called and not read, so a parent move does not
     * move the record and does not rebind it.
     */
    async readOffline(liveParent?: unknown) {
      const records = await options.store.read((tx) => tx.list());
      return readOfflineDestinations(records, liveParent);
    },

    /**
     * G10: sync an unbound record, by asking the coordinator to push whatever is
     * parked in the unbound partition. There is no destination to name, so the
     * coordinator cannot `synchronize` it — that call throws
     * `sync_destination_required` for an unbound argument. This is the path a
     * caller uses instead, and it refuses every event rather than dropping it.
     *
     * Nothing is sent. The events stay pending, so the same call after a
     * destination is chosen returns an empty refusal.
     */
    async refuseUnbound(): Promise<UnboundSyncRefusal[]> {
      const pending = await options.store.read((tx) => tx.pending({ kind: 'unbound' }));
      const { syncable, refused } = partitionUnboundPending(pending);
      if (syncable.length > 0) {
        throw new Error('unbound_partition_held_bound_event');
      }
      return refused;
    },
    destinationKey,
  };
}
