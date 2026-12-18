import { createPlatformPolicy } from '../policy.js';
import { createSyncCoordinator, type SyncPushBatch, type SyncTransport } from '../sync.js';
import type { JournalEvent, SyncReceipt } from '../records.js';
import type { LocalFirstStore } from '../storeContract.js';
import { createReceiptJournal } from './receiptJournal.js';

/**
 * A fake platform for the offline-memory acceptance tests of every host (the editor and the browser), holding
 * memory facts by the rules the real one applies (`api/src/application/memory/importSyncedProjectMemoryFact.ts`):
 *
 *   - ONE logical fact per memory id (the event's `clientEntityId`).
 *   - A redelivered (device, eventId) is answered from the receipt journal (`receiptJournal.ts`): `duplicate`, or
 *     `rejected` `event_payload_mismatch` for another payload under that id. The idempotency key is never read.
 *   - An `import` onto a fact the server already holds is `accepted` at its stored version without being applied
 *     again when the statement is the same (`appliedExisting`), and a `conflict` `entity_already_imported` when not.
 *   - An `update` / `delete` needs the fact and its base version; a stale base is a `conflict`.
 *
 * No socket is opened: the transport is handed straight to `createSyncCoordinator` (`coordinator`).
 */
export interface ServerMemoryFact {
  readonly id: string;
  readonly statement: string | undefined;
  readonly version: number;
  /** How many deliveries CHANGED this fact (a replay or an applied-existing import does not). */
  readonly applied: number;
}

export interface FakeMemoryFactServer {
  readonly transport: SyncTransport;
  /** The network is down: every request fails the way `fetch` does offline. */
  disconnect(): void;
  /** The network is up. `loseResponses` pushes are applied and then their responses are lost. */
  reconnect(options?: { loseResponses?: number }): void;
  /** Deliver a batch directly, as a retrying proxy or a second transport attempt would. */
  deliver(batch: SyncPushBatch): SyncReceipt[];
  /** The shared sync coordinator over `store`, synchronizing with this server. */
  coordinator(store: LocalFirstStore, deviceId: string): ReturnType<typeof createSyncCoordinator>;
  facts(): ServerMemoryFact[];
  /** Every event id delivered, in order, duplicates included. */
  deliveries(): readonly string[];
  /** Requests attempted, failed ones included. */
  attempts(): number;
}

export const OFFLINE_FETCH_ERROR = 'fetch failed';

type StoredFact = ServerMemoryFact & { readonly syncId: number; readonly deleted: boolean };

export function createFakeMemoryFactServer(): FakeMemoryFactServer {
  let online = false;
  let loseResponses = 0;
  let attempted = 0;
  let nextSyncId = 1;
  const journal = createReceiptJournal();
  const facts = new Map<string, StoredFact>();
  const delivered: string[] = [];

  const request = (): void => {
    attempted += 1;
    if (!online) throw new TypeError(OFFLINE_FETCH_ERROR);
  };

  const receiptOf = (event: JournalEvent, status: SyncReceipt['status'], fact?: StoredFact, detail?: string): SyncReceipt => ({
    eventId: event.eventId, entityType: event.entityType, clientEntityId: event.clientEntityId, status,
    receivedAt: new Date(0).toISOString(),
    ...(fact ? { syncId: fact.syncId, serverId: String(fact.syncId), serverVersion: fact.version } : {}),
    ...(detail ? { detail } : {}),
  });

  const apply = (event: JournalEvent): SyncReceipt => {
    const current = facts.get(event.clientEntityId);
    const deleting = event.operation === 'delete';
    const statement = deleting ? undefined : (event.payload as { statement?: string } | null)?.statement?.trim();
    const same = !!current && !current.deleted && !deleting && current.statement === statement;
    if (event.operation === 'import' || event.operation === 'create') {
      if (current) return same ? receiptOf(event, 'accepted', current) : receiptOf(event, 'conflict', current, 'entity_already_imported');
    } else {
      if (!current) return receiptOf(event, 'rejected', undefined, 'entity_not_imported');
      if (event.baseVersion === undefined) return receiptOf(event, 'rejected', undefined, 'base_version_required');
      if (event.baseVersion !== current.version) return receiptOf(event, 'conflict', current, 'version_conflict');
      if (same) return receiptOf(event, 'accepted', current);
    }
    const fact: StoredFact = {
      id: event.clientEntityId, statement, deleted: deleting, syncId: current?.syncId ?? nextSyncId++,
      version: (current?.version ?? 0) + 1, applied: (current?.applied ?? 0) + 1,
    };
    facts.set(event.clientEntityId, fact);
    return receiptOf(event, 'accepted', fact);
  };

  const deliver = (batch: SyncPushBatch): SyncReceipt[] => batch.events.map((event) => {
    delivered.push(event.eventId);
    return journal.replay(batch.deviceId, event) ?? journal.record(batch.deviceId, event, apply(event));
  });

  const transport: SyncTransport = {
    async push(batch) {
      request();
      const answered = deliver(batch);
      if (loseResponses > 0) {
        loseResponses -= 1;
        throw new TypeError(OFFLINE_FETCH_ERROR);
      }
      return answered;
    },
    async pull() {
      request();
      return { records: [] };
    },
  };

  return {
    transport,
    disconnect() { online = false; },
    reconnect(options = {}) {
      online = true;
      loseResponses = options.loseResponses ?? 0;
    },
    deliver,
    coordinator: (store, deviceId) => createSyncCoordinator({
      store, transport, deviceId, policy: createPlatformPolicy({ synchronize: true }), lease: { run: (_owner, work) => work() },
    }),
    facts: () => [...facts.values()].map(({ id, statement, version, applied }) => ({ id, statement, version, applied })),
    deliveries: () => [...delivered],
    attempts: () => attempted,
  };
}
