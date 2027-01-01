import { expect, it } from 'vitest';
import { createReceiptJournal } from './acceptance/receiptJournal.js';
import { rebaseNewerWrites, type RefusedCreate } from './journalRules.js';
import { createPlatformPolicy } from './policy.js';
import type { JournalEvent, LocalEntityType, SyncReceipt } from './records.js';
import { createMemoryLocalFirstStore, type LocalFirstStore } from './store.js';
import { createSyncCoordinator } from './sync.js';

/* regression: a `create` of a row another device had made first got the same conflict for good, and what it carried was never sent. */

const AT = '2026-10-19T00:00:00.000Z';
const BOUND = { kind: 'bound' as const, tenantId: '7' };

/** One write of the row `r1`. */
const write = (store: LocalFirstStore, entityType: LocalEntityType, key: string, operation: 'create' | 'update', payload: unknown, baseVersion?: number) =>
  store.transact((tx) => tx.append({
    idempotencyKey: key, clientEntityId: 'r1', entityType, operation, ...(baseVersion !== undefined ? { baseVersion } : {}),
    schemaVersion: 1, occurredAt: AT, dependsOn: [], destination: BOUND, payload,
  }));

/** A server that holds `r1` already, at `version`, and answers as the platform's does: an event sent again gets its stored answer. */
function serverAt(version: number, payload: unknown = { by: 'another device' }) {
  const receipts = createReceiptJournal();
  const row = { version, payload };
  const pushed: JournalEvent[] = [];
  const answer = (event: JournalEvent): SyncReceipt => {
    const seen = receipts.replay('d', event);
    if (seen) return seen;
    const receipt = (status: SyncReceipt['status'], detail?: string): SyncReceipt =>
      receipts.record('d', event, { eventId: event.eventId, status, receivedAt: AT, serverId: '9', serverVersion: row.version, ...(detail ? { detail } : {}) });
    if (event.operation === 'create') return receipt('conflict', 'entity_already_imported');
    if (event.baseVersion !== row.version) return receipt('conflict', 'base_version_conflict');
    // A change that changes nothing makes no version.
    if (JSON.stringify(event.payload) === JSON.stringify(row.payload)) return receipt('accepted');
    row.version += 1;
    row.payload = event.payload;
    return receipt('accepted');
  };
  return { row, pushed, push: async ({ events }: { events: readonly JournalEvent[] }) => { pushed.push(...events); return events.map(answer); } };
}

/** Synchronizes until what can go has gone, and answers what still waits. */
async function sync(store: LocalFirstStore, server: ReturnType<typeof serverAt>, verdict?: RefusedCreate) {
  const policy = createPlatformPolicy();
  policy.set({ synchronize: true });
  let clock = Date.parse(AT);
  const coordinator = createSyncCoordinator({
    store, policy, deviceId: 'd', now: () => new Date(clock), lease: { run: (_owner, work) => work() },
    ...(verdict ? { refusedCreate: () => verdict } : {}),
    transport: { push: server.push, async pull() { return { records: [] }; } },
  });
  for (let round = 0; round < 3; round += 1) {
    await coordinator.synchronize(BOUND);
    clock += 3_600_000;
  }
  return store.read((tx) => tx.pending(BOUND));
}

it.each<LocalEntityType>(['canvas-board', 'canvas-object', 'canvas-edge', 'ticket', 'project', 'audit-finding', 'run-delta'])('regression: a refused create of a %s nobody changed since is sent as a change of it', async (entityType) => {
  const store = createMemoryLocalFirstStore();
  const server = serverAt(1);
  await write(store, entityType, 'k1', 'create', { by: 'me' });
  expect(await sync(store, server)).toEqual([]);
  expect(server.row).toEqual({ version: 2, payload: { by: 'me' } });
  expect(server.pushed.map(({ operation, baseVersion, idempotencyKey }) => ({ operation, baseVersion, idempotencyKey }))).toEqual([
    { operation: 'create', baseVersion: undefined, idempotencyKey: 'k1' },
    { operation: 'update', baseVersion: 1, idempotencyKey: 'k1' },
  ]);
});

it('regression: a row somebody changed since stays a conflict, and is not overwritten', async () => {
  const store = createMemoryLocalFirstStore();
  const server = serverAt(2);
  await write(store, 'canvas-board', 'k1', 'create', { by: 'me' });
  const left = await sync(store, server);
  expect(left).toHaveLength(1);
  expect(left[0]).toMatchObject({ operation: 'create', payload: { by: 'me' } });
  expect(server.row).toEqual({ version: 2, payload: { by: 'another device' } });
});

it('regression: a newer change of the row goes in place of the refused create', async () => {
  const store = createMemoryLocalFirstStore();
  const server = serverAt(1);
  await write(store, 'canvas-board', 'k1', 'create', { title: 'First' });
  await write(store, 'canvas-board', 'k2', 'update', { title: 'Second' }, 1);
  expect(await sync(store, server)).toEqual([]);
  expect(server.row.payload).toEqual({ title: 'Second' });
});

it('regression: a refused create the host has nothing to say with is given up for the server\'s row as it was made', async () => {
  const store = createMemoryLocalFirstStore();
  const server = serverAt(1);
  await write(store, 'canvas-board', 'k1', 'create', { by: 'me' });
  expect(await sync(store, server, 'drop')).toEqual([]);
  expect(server.row).toEqual({ version: 1, payload: { by: 'another device' } });
  expect(server.pushed.map(({ operation }) => operation)).toEqual(['create']);
});

it.each([2, 7])('regression: a refused create is never given up over a row that may be a deleted one, here at version %i', async (version) => {
  const store = createMemoryLocalFirstStore();
  const server = serverAt(version);
  await write(store, 'canvas-board', 'k1', 'create', { by: 'me' });
  expect(await sync(store, server, 'drop')).toMatchObject([{ operation: 'create', payload: { by: 'me' } }]);
  expect(server.row).toEqual({ version, payload: { by: 'another device' } });
});

/** A change that says what the server has already, then `later` more, each numbered one version further on. */
async function unchangedThen(later: number) {
  const store = createMemoryLocalFirstStore();
  await write(store, 'canvas-board', 'k0', 'update', { by: 'another device' }, 1);
  for (let n = 1; n <= later; n += 1) await write(store, 'canvas-board', `k${n}`, 'update', { title: `Name ${n}` }, 1 + n);
  return store;
}

it.each([1, 2])('regression: a change the server takes without a new version leaves the %i queued after it no conflict, its answer seen once or sent again', async (later) => {
  for (const sentAgain of [false, true]) {
    const store = await unchangedThen(later);
    const server = serverAt(1);
    const push: typeof server.push = async (batch) => { if (sentAgain) await server.push(batch); return server.push(batch); };
    expect(await sync(store, { ...server, push })).toEqual([]);
    expect(server.row).toEqual({ version: 1 + later, payload: { title: `Name ${later}` } });
  }
});

it('regression: a change accepted in the same batch as the answer to an earlier one, sent again, is not queued a second time', async () => {
  const store = await unchangedThen(0);
  const server = serverAt(1);
  // The server took the first change and its answer was lost; then somebody else wrote the row.
  await server.push({ events: await store.read((tx) => tx.pending(BOUND)) });
  Object.assign(server.row, { version: 2, payload: { title: 'Theirs' } });
  await write(store, 'canvas-board', 'k1', 'update', { title: 'Mine' }, 2);
  expect(await sync(store, server)).toEqual([]);
  expect(server.pushed.filter(({ idempotencyKey }) => idempotencyKey === 'k1')).toHaveLength(1);
});

it('regression: where somebody else has written the row as well, what is queued keeps the version it was made over', async () => {
  const store = await unchangedThen(2);
  const bases = await store.transact(async (tx) => {
    const [first] = await tx.pending(BOUND);
    await rebaseNewerWrites(tx, first!, first!.localSequence, 1, 4, new Map());
    return (await tx.pending(BOUND)).map(({ baseVersion }) => baseVersion);
  });
  expect(bases).toEqual([1, 2, 3]);
});

it('regression: what was changed after a create that is given up is sent, and over a row somebody changed since both wait', async () => {
  for (const [version, waits] of [[1, 0], [2, 2]] as const) {
    const store = createMemoryLocalFirstStore();
    const server = serverAt(version);
    await write(store, 'canvas-board', 'k1', 'create', {});
    await write(store, 'canvas-board', 'k2', 'update', { mode: 'work' }, 1);
    expect(await sync(store, server, 'drop')).toHaveLength(waits);
    expect(server.row.payload).toEqual(waits ? { by: 'another device' } : { mode: 'work' });
  }
});

it.each(['update', 'drop'] as const)('regression: a row the server never changes has no update to become: its refused create waits as it is (%s)', async (verdict) => {
  const store = createMemoryLocalFirstStore();
  const server = serverAt(1);
  await write(store, 'canvas-timeline', 'k1', 'create', { text: 'mine' });
  expect(await sync(store, server, verdict)).toMatchObject([{ operation: 'create' }]);
  expect(server.pushed.every(({ operation }) => operation === 'create')).toBe(true);
});
