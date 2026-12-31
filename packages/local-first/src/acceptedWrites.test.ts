import { describe, expect, it } from 'vitest';
import {
  createMemoryLocalFirstStore,
  createPlatformPolicy,
  createSyncCoordinator,
  settleRefusedWrites,
  type EntityDestination,
  type LocalEntityType,
  type LocalFirstStore,
  type SyncReceipt,
} from './index.js';

const BOUND: EntityDestination = { kind: 'bound', tenantId: '7' };
const AT = '2026-12-30T12:00:00.000Z';
const CARD = '00000000-0000-4000-8000-000000000001';

/** One more write of the row, as the device makes it: its base is the version it predicts. */
const write = (store: LocalFirstStore, n: number, baseVersion: number, entityType: LocalEntityType = 'canvas-object') =>
  store.transact((tx) => tx.append({
    idempotencyKey: `${entityType}:${CARD}:v${n}`, clientEntityId: CARD, entityType, operation: 'update', schemaVersion: 1,
    occurredAt: AT, baseVersion, dependsOn: [], destination: BOUND, payload: { n },
  }));

/** Push once; `refused` names the writes (by `n`) the server refuses for good, the rest are accepted as `serverVersion`. */
async function push(store: LocalFirstStore, refused: readonly number[], serverVersion = 2) {
  const policy = createPlatformPolicy();
  policy.set({ synchronize: true });
  await createSyncCoordinator({
    store, policy, deviceId: 'd', lease: { run: (_owner, work) => work() },
    transport: {
      pull: async () => ({ records: [] }),
      push: async (batch) => batch.events.map((event): SyncReceipt => (refused.includes((event.payload as { n: number }).n)
        ? { eventId: event.eventId, status: 'rejected', receivedAt: AT, detail: 'payload_invalid' }
        : { eventId: event.eventId, status: 'accepted', receivedAt: AT, serverId: CARD, serverVersion })),
    },
  }).synchronize(BOUND);
}

/** The writes still in the journal, by `n`. */
const kept = async (store: LocalFirstStore) => (await store.read((tx) => tx.pending(BOUND))).map((event) => (event.payload as { n: number }).n);

describe('a refused canvas write', () => {
  it('regression: two writes refused in a row are settled by a later one the server accepts', async () => {
    const store = createMemoryLocalFirstStore();
    await write(store, 1, 1);
    await write(store, 2, 2);
    await push(store, [1, 2]);
    expect(await kept(store)).toEqual([1, 2]);
    await write(store, 3, 1);
    await push(store, []);
    expect(await kept(store)).toEqual([]);
  });

  it('settles the same way when all three are answered in one push', async () => {
    const store = createMemoryLocalFirstStore();
    for (const [n, base] of [[1, 1], [2, 2], [3, 3]] as const) await write(store, n, base);
    await push(store, [1, 2]);
    expect(await kept(store)).toEqual([]);
  });

  it('stays when it was made after the accepted one', async () => {
    const store = createMemoryLocalFirstStore();
    await write(store, 1, 1);
    await write(store, 2, 2);
    await push(store, [2]);
    expect(await kept(store)).toEqual([2]);
  });

  it('of another record type stays as the audit record', async () => {
    const store = createMemoryLocalFirstStore();
    await write(store, 1, 1, 'ticket');
    await push(store, [1]);
    await write(store, 2, 1, 'ticket');
    await push(store, []);
    expect(await kept(store)).toEqual([1]);
    await store.transact((tx) => settleRefusedWrites(tx, { entityType: 'ticket', id: CARD, destination: BOUND }));
    expect(await kept(store)).toEqual([1]);
  });
});
