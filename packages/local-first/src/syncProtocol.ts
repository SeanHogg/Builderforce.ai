/**
 * What the sync coordinator (`sync.ts`) and its host agree on: the transport and its batches, the lease, and what a run is given. And
 * the two rules both directions of a run share: nothing is committed once the lease is lost, and how a wire row names its SyncId.
 */
import type { PlatformPolicy } from './policy.js';
import type { EntityDestination, JournalEvent, LocalRecord, SyncReceipt } from './records.js';
import type { LocalFirstStore } from './store.js';
import type { CoordinatorLeaseFence } from './syncLease.js';
import type { RefusedCreate } from './journalRules.js';
import type { OutgoingPayloads } from './outgoingScreen.js';
import { parseSyncId, type SyncId } from './entityId.js';

export const SYNC_PROTOCOL_VERSION = 1;

export interface SyncPushBatch {
  batchId: string;
  protocolVersion: number;
  deviceId: string;
  destination: EntityDestination;
  events: JournalEvent[];
}

export interface SyncPullResult {
  records: LocalRecord[];
  cursor?: string;
  resnapshotRequired?: boolean;
}

/**
 * One pull request. `boardIds` asks for the snapshot-mode canvas records of those boards only (at most
 * 50; the server keeps the ones the caller may read and projects them first) instead of the delta log.
 */
export interface SyncPullInput {
  destination: EntityDestination;
  cursor?: string;
  limit: number;
  boardIds?: readonly string[];
}

/** Per-request options. `signal` aborts the request when the sync lease is lost. */
export interface SyncTransportInit {
  readonly signal?: AbortSignal;
}

export interface SyncTransport {
  push(batch: SyncPushBatch, init?: SyncTransportInit): Promise<SyncReceipt[]>;
  pull(input: SyncPullInput, init?: SyncTransportInit): Promise<SyncPullResult>;
}

/**
 * A lease that may hand its work a fence (`createDeviceStoreCoordinatorLease`
 * does). With a fence, transport requests carry its `signal`, and nothing pulled
 * or acknowledged is committed once `holds()` is false. A lease without one is
 * trusted for the whole run.
 */
export interface SyncLease {
  run<R>(owner: string, work: (fence?: CoordinatorLeaseFence) => Promise<R>): Promise<R | undefined>;
}

export interface SyncCoordinatorOptions {
  store: LocalFirstStore;
  transport: SyncTransport;
  policy: PlatformPolicy;
  deviceId: string;
  lease: SyncLease;
  maxEvents?: number;
  maxBytes?: number;
  maxPullRecords?: number;
  newId?: () => string;
  now?: () => Date;
  /** Screens rows before their first push: what the destination may be told (`outgoingScreen.ts`). */
  outgoing?: OutgoingPayloads;
  /** What becomes of a `create` whose row the server has already (`settleRefusedCreate`): `update` when absent. */
  refusedCreate?: (event: JournalEvent) => RefusedCreate;
}

/** Thrown, before any store write, when the run's lease fence no longer holds. */
export const SYNC_LEASE_LOST = 'sync_lease_lost';

/**
 * Refuse the commit a run that lost its lease was about to make. The throw ends
 * the run before the transaction opens, so nothing is written; a timed-out run's
 * rejection reaches the lease's late-error report, any other reaches the caller.
 */
export function assertFenceHolds(fence: CoordinatorLeaseFence | undefined): void {
  if (fence && !fence.holds()) throw new Error(SYNC_LEASE_LOST);
}

export function transportInit(fence: CoordinatorLeaseFence | undefined): SyncTransportInit | undefined {
  return fence ? { signal: fence.signal } : undefined;
}

/**
 * The SyncId a wire row (a receipt, a pulled record) names: its `syncId`, else its `serverId` read
 * as one — EXCEPT an explicit `syncId: null`, which is the server saying the `serverId` text is not
 * a SyncId of this entity type (a Brain run step's id is not a message id). Never guessed past that.
 */
export function wireSyncId(wire: { syncId?: unknown; serverId?: unknown }): SyncId | null {
  return wire.syncId === null ? null : parseSyncId(wire.syncId) ?? parseSyncId(wire.serverId);
}
