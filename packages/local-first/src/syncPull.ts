/** One pull of the sync coordinator (`sync.ts`): ask for a page, and merge its rows into the store in ONE commit with the new cursor. */
import { destinationKey, type EntityDestination, type LocalRecord, type SyncConflict } from './records.js';
import type { LocalFirstTransaction } from './store.js';
import type { CoordinatorLeaseFence } from './syncLease.js';
import { withOwnPayload } from './outgoingScreen.js';
import { applyPulledLinkTombstone, derivedIdOfPulledLink, hasLivePendingOfRow, mappingCarriesServerKey, PulledLinkIndex, pulledLinkPayload, repairLegacyLinksOnce } from './pulledChatTicketLink.js';
import { PROJECT_MEMORY_FACT_KIND, memoryFactDestinationKind, projectMemoryFactId, readProjectMemoryFact } from './projectMemoryFact.js';
import { assertFenceHolds, transportInit, wireSyncId, type SyncCoordinatorOptions } from './syncProtocol.js';

/** What merging one pulled row did: a conflict recorded, the row stored (or deleted), or not stored. */
type PulledOutcome = 'conflict' | 'stored' | 'not-stored';

async function mergePulled(
  tx: LocalFirstTransaction,
  remote: LocalRecord,
  destination: EntityDestination,
  now: Date,
): Promise<PulledOutcome> {
  const local = await tx.get(remote.entityType, remote.id);
  // The row's own live events (per-row index): a pull of 500 rows must not walk the journal 500 times.
  const hasPending = await hasLivePendingOfRow(tx, remote.id, destination);
  if (local && hasPending) {
    const conflict: SyncConflict = {
      id: `${remote.entityType}:${remote.id}:${local.version}:${remote.version}`,
      clientEntityId: remote.id,
      entityType: remote.entityType,
      local,
      remote,
      reason: 'pending_local_mutation_overlaps_remote_version',
      createdAt: now.toISOString(),
    };
    await tx.putConflict(conflict);
    return 'conflict';
  }
  // The wire row's server keys belong to the MAPPING only, never to the stored record.
  const { syncId: _wireSyncId, serverId: _wireServerId, ...record } = remote as LocalRecord & { syncId?: unknown; serverId?: unknown };
  // A link is served in the server's form: it lands in the device's (`pulledChatTicketLink.ts`), or
  // not at all (its parents are not mapped here, or its id is another device's derived one). Its
  // mapping is written either way; the rail's ingest stores such a link under its derived id.
  const payload = remote.entityType === 'chat-ticket-link'
    ? await pulledLinkPayload(tx, remote.id, remote.payload, local, destination)
    : remote.payload;
  if (payload !== undefined) {
    await tx.put({
      ...record,
      payload,
      destination,
      baseVersion: remote.version,
      provenance: { ...remote.provenance, deviceId: remote.provenance?.deviceId ?? 'remote', source: 'imported' },
    });
  }
  // A pulled server row MAY name its own server id alongside the client id
  // (`serverId` is not part of `LocalRecord`; the wire row carries it when the
  // server knows it). Record the mapping so a caller handed the numeric server
  // id (a prompt directive names the selected project by it) resolves it back to
  // the live client id via `mappingByServerId`. Idempotent — writing the same
  // row again is the same mapping.
  const wire = remote as { syncId?: unknown; serverId?: unknown };
  const syncId = wireSyncId(wire);
  const serverId = typeof wire.serverId === 'string' && wire.serverId.trim() !== '' ? wire.serverId : undefined;
  // A link the pull refused (another device's id) is mapped under THIS device's derived id of the
  // pair, never under the pulled id: a later unlink names the server key, and the earliest mapping
  // of that key must be the one that reaches this device's record. Unresolvable here: no mapping.
  // The derived id's own mapping is kept only when it already names this server key; one naming an
  // OLDER key (the pair was unlinked, then linked again elsewhere) is replaced, at the larger version.
  let mappedId: string | undefined = remote.id;
  let serverVersion = remote.version;
  if (remote.entityType === 'chat-ticket-link' && payload === undefined) {
    mappedId = await derivedIdOfPulledLink(tx, remote.payload, local, destination);
    const known = mappedId !== undefined ? await tx.mapping('chat-ticket-link', mappedId, destination) : undefined;
    if (known && mappingCarriesServerKey(known, syncId, serverId)) mappedId = undefined;
    else if (known) serverVersion = Math.max(serverVersion, known.serverVersion);
  }
  if (mappedId !== undefined && (syncId !== null || serverId !== undefined)) {
    await tx.putMapping({
      destination,
      entityType: remote.entityType,
      clientEntityId: mappedId,
      syncId,
      ...(serverId !== undefined ? { serverId } : {}),
      serverVersion,
    });
  }
  return payload === undefined ? 'not-stored' : 'stored';
}

/** A memory fact, or its tombstone: only one that is of this destination, under its own id, and newer than what is held here. */
async function mergePulledFact(tx: LocalFirstTransaction, record: LocalRecord, destination: EntityDestination, now: Date): Promise<PulledOutcome> {
  const fact = readProjectMemoryFact(record.payload, !!record.deletedAt);
  if (!fact || !memoryFactDestinationKind(destination)
    || destinationKey(destination) !== destinationKey(record.destination)
    || record.id !== projectMemoryFactId(destination, fact.key)) return 'not-stored';
  const local = await tx.get(PROJECT_MEMORY_FACT_KIND, record.id);
  const mapping = await tx.mapping(PROJECT_MEMORY_FACT_KIND, record.id, destination);
  const serverVersion = Math.max(local?.baseVersion ?? 0, mapping?.serverVersion ?? 0);
  if (local && record.version <= serverVersion) return 'not-stored';
  // Merge live facts and tombstones through the same pending-write conflict check.
  // Keeping the tombstone and its version lets an explicit re-create name it later.
  return mergePulled(tx, { ...record, payload: fact }, destination, now);
}

const isLink = (record: LocalRecord): boolean => record.entityType === 'chat-ticket-link';

export type PullOptions = Pick<SyncCoordinatorOptions, 'store' | 'transport' | 'deviceId' | 'outgoing'> & { readonly limit: number; readonly now: () => Date };

/** What the rows of one page share. */
interface PulledPage {
  readonly destination: EntityDestination;
  /** When the page is committed. */
  readonly at: string;
  /** The live-link index of the page's tombstones: built once, dropped when a link is merged. */
  readonly links: PulledLinkIndex;
  readonly device: PullOptions;
}

async function applyPulledRow(tx: LocalFirstTransaction, record: LocalRecord, { destination, at, links, device }: PulledPage): Promise<PulledOutcome> {
  if (record.entityType === PROJECT_MEMORY_FACT_KIND) return mergePulledFact(tx, record, destination, device.now());
  // Old servers do not recognize ticket destinations. Never adopt ordinary work records
  // into a partition reserved for ticket memory, even when an older server sends them.
  if (destination.kind === 'bound' && destination.ticketId !== undefined) return 'not-stored';
  // G18: a tombstone is a deletion, not a row to merge. Writing it back
  // with `mergePulled` would resurrect the entity the server deleted.
  // A non-blank `deletedAt` is the same signal `applyServerCursor` uses.
  // The row is removed, and its body is never stored.
  if (typeof record.deletedAt === 'string' && record.deletedAt.trim() !== '') {
    // An unlink also reaches the pair where this device holds it under another id.
    if (isLink(record)) await applyPulledLinkTombstone(tx, record, destination, at, links);
    await tx.delete(record.entityType, record.id);
    return 'stored';
  }
  const outcome = await mergePulled(tx, await withOwnPayload(tx, record, destination, device), destination, device.now());
  if (isLink(record)) links.invalidate();
  return outcome;
}

/** Pull one page of `destination`. Nothing is committed once `fence` no longer holds. */
export async function pullPage(
  device: PullOptions, destination: EntityDestination, fence: CoordinatorLeaseFence | undefined,
): Promise<{ count: number; conflicts: number }> {
  const { store, transport, limit } = device;
  const init = transportInit(fence);
  const cursor = await store.read((tx) => tx.cursor(destination));
  let result = await transport.pull({ destination, ...(cursor ? { cursor } : {}), limit }, init);
  if (result.resnapshotRequired) {
    assertFenceHolds(fence);
    await store.transact(async (tx) => {
      await tx.setCursor(destination, undefined);
    });
    result = await transport.pull({ destination, limit }, init);
  }
  assertFenceHolds(fence);
  return store.transact(async (tx) => {
    const tally: Record<PulledOutcome, number> = { conflict: 0, stored: 0, 'not-stored': 0 };
    const at = device.now().toISOString();
    const page: PulledPage = { destination, at, links: new PulledLinkIndex(), device };
    // Links last: a link resolves its chat and ticket through their mappings, which a row of the
    // same page may be what writes.
    for (const record of [...result.records.filter((row) => !isLink(row)), ...result.records.filter(isLink)]) {
      tally[await applyPulledRow(tx, record, page)] += 1;
    }
    // Links an earlier build's pull stored in the server's form are put back in the device's (once).
    await repairLegacyLinksOnce(tx, destination, at);
    await tx.setCursor(destination, result.cursor, at);
    // A row the device did not store (a link: `pulledChatTicketLink.ts`) is not counted as pulled.
    return { count: result.records.length - tally['not-stored'], conflicts: tally.conflict };
  });
}
