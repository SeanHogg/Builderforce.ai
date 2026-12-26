/**
 * A screen that cannot decide yet holds its rows (`outgoingScreen.ts`): what is lost by deciding too early is lost
 * for good, because a row goes up once. And what went up comes back in the next pull, without replacing the row.
 */
import { describe, expect, it, vi } from 'vitest';
import {
  createMemoryLocalFirstStore,
  createPlatformPolicy,
  createSyncCoordinator,
  newLocalRecord,
  queueImport,
  HOLD_MAX_AGE_MS,
  type EntityDestination,
  type LocalFirstStore,
  type LocalRecord,
  type OutgoingScreen,
  type SyncPushBatch,
} from './index.js';

const BOUND: EntityDestination = { kind: 'bound', platformInstance: 'https://example.test', tenantId: '8' };
const START = Date.parse('2026-01-01T00:00:00.000Z');
const uuid = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const usage = (model: string) => ({ model, promptTokens: 10 });

/** A screen that knows the owner of `own` models only while `known`, and sends the others as `unnamed`. */
function screenOf(state: { known: boolean }) {
  const screen: OutgoingScreen = (payload) => (state.known || (payload as { model: string }).model === 'catalog' ? payload : { ...(payload as object), model: 'unnamed' });
  screen.undecided = vi.fn((payload: unknown) => !state.known && (payload as { model: string }).model !== 'catalog');
  screen.onHold = vi.fn();
  return screen;
}

async function queueUsage(store: LocalFirstStore, from: number, count: number, model: string, occurredAt = START) {
  await store.transact(async (tx) => {
    for (let n = from; n < from + count; n++) {
      const row = { ...newLocalRecord({ id: uuid(n), entityType: 'usage', payload: usage(model), deviceId: 'd', occurredAt: new Date(occurredAt).toISOString() }), destination: BOUND };
      await tx.put(row);
      await queueImport(tx, row);
    }
  });
}

/** The same store behind a transaction without its indexes: the general algorithm picks. */
const withoutIndexes = (store: LocalFirstStore): LocalFirstStore => ({
  ...store,
  read: (work) => store.read((tx) => work(new Proxy(tx, {
    get: (target, key) => {
      if (key === 'pendingLookup') return undefined;
      const value: unknown = Reflect.get(target, key);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  }))),
});

function setup(screen: OutgoingScreen, options: { store?: LocalFirstStore; onPull?: () => void; echo?: boolean } = {}) {
  const store = options.store ?? createMemoryLocalFirstStore();
  const clock = { at: START };
  const pushed: SyncPushBatch[] = [];
  /** What the server holds and has not served yet: its change log carries the pusher's own rows too. */
  let log: LocalRecord[] = [];
  const coordinator = createSyncCoordinator({
    store, deviceId: 'd', policy: createPlatformPolicy({ synchronize: true }), now: () => new Date(clock.at), maxEvents: 10,
    lease: { run: (_owner, work) => work() },
    transport: {
      async push(batch) {
        pushed.push(structuredClone(batch));
        for (const event of batch.events) {
          log.push({
            id: event.clientEntityId, entityType: event.entityType, schemaVersion: 1, version: 5, destination: BOUND, occurredAt: event.occurredAt,
            updatedAt: event.occurredAt, payload: event.payload, provenance: { deviceId: batch.deviceId, source: 'imported' },
          });
        }
        return batch.events.map((event) => ({ eventId: event.eventId, status: 'accepted' as const, receivedAt: '2026-01-01T00:00:01.000Z', serverVersion: 5 }));
      },
      async pull() {
        options.onPull?.();
        const records = options.echo ? log : [];
        log = [];
        return { records };
      },
    },
    outgoing: { usage: screen },
  });
  return { store, clock, pushed, serve: (record: LocalRecord) => { log.push(record); }, sync: (pull = false) => coordinator.synchronize(BOUND, { pull }) };
}

const models = (pushed: SyncPushBatch[]) => pushed.flatMap((batch) => batch.events.map((event) => (event.payload as { model: string }).model));

describe('a screen that cannot decide yet', () => {
  it.each([['the store’s indexes', false], ['the general algorithm', true]])('regression: holds its rows without starving the queue behind them (%s)', async (_name, general) => {
    const state = { known: false };
    const inner = createMemoryLocalFirstStore();
    const { store, pushed, sync } = setup(screenOf(state), { store: general ? withoutIndexes(inner) : inner });
    await queueUsage(store, 1, 25, 'mine');
    await queueUsage(store, 100, 3, 'catalog');
    await sync();
    expect(models(pushed)).toEqual(['catalog', 'catalog', 'catalog']);
    // Nothing but held rows: a round pushes nothing and says so, which is what ends a drain.
    expect(await sync()).toMatchObject({ pushed: 0, duplicates: 0 });
    expect(pushed).toHaveLength(1);
    state.known = true;
    for (let i = 0; i < 3; i++) await sync();
    expect(models(pushed).slice(3)).toEqual(Array.from({ length: 25 }, () => 'mine'));
  });

  it('regression: rows that stop being decidable between the pick and the commit are left for a later round', async () => {
    const state = { known: true };
    const screen = screenOf(state);
    const inner = createMemoryLocalFirstStore();
    let switching = false;
    // The workspace switches while the commit waits for the store.
    const store: LocalFirstStore = { ...inner, transact: (work) => { if (switching) state.known = false; return inner.transact(work); } };
    const { pushed, sync } = setup(screen, { store });
    await queueUsage(store, 1, 3, 'mine');
    switching = true;
    await sync();
    expect(pushed).toEqual([]);
    switching = false;
    state.known = true;
    await sync();
    expect(models(pushed)).toEqual(['mine', 'mine', 'mine']);
  });

  it('regression: the hold lasts as long as any other hold, across a restart, then sends what the screen can show', async () => {
    const screen = screenOf({ known: false });
    const { store, clock, pushed, sync } = setup(screen);
    // Written long before anything asked: a device that was offline for months gets the whole hold too.
    await queueUsage(store, 1, 12, 'mine', START - 90 * 24 * 60 * 60 * 1000);
    await sync();
    clock.at = START + HOLD_MAX_AGE_MS - 1;
    const restarted = setup(screen, { store });
    restarted.clock.at = clock.at;
    await restarted.sync();
    expect([...pushed, ...restarted.pushed]).toEqual([]);
    clock.at = START + HOLD_MAX_AGE_MS;
    // More than one batch: sending the first does not start a new hold for the rest.
    await sync();
    await sync();
    expect(models(pushed)).toEqual(Array.from({ length: 12 }, () => 'unnamed'));
    // Said once when it began, and when it gave up; the device keeps the name.
    expect(vi.mocked(screen.onHold!).mock.calls.filter(([event]) => event === 'held')).toEqual([['held', BOUND]]);
    expect(screen.onHold).toHaveBeenCalledWith('gave_up', BOUND);
    expect((await store.read((tx) => tx.get('usage', uuid(1))))!.payload).toEqual(usage('mine'));
  });

  it('a hold that ended starts afresh the next time', async () => {
    const state = { known: false };
    const { store, clock, pushed, sync } = setup(screenOf(state));
    await queueUsage(store, 1, 1, 'mine');
    await sync();
    state.known = true;
    await sync(); // sent
    await sync(); // nothing held in the whole queue: the mark is cleared
    state.known = false;
    clock.at = START + 2 * HOLD_MAX_AGE_MS;
    await queueUsage(store, 2, 1, 'mine');
    await sync();
    expect(models(pushed)).toEqual(['mine']);
  });
});

describe('the pull that echoes this device’s own push', () => {
  const masked: OutgoingScreen = (payload) => ({ ...(payload as object), model: 'unnamed' });

  it('regression: keeps what the row says and takes the server’s version', async () => {
    const { store, pushed, sync } = setup(masked, { echo: true });
    await queueUsage(store, 1, 1, 'mine');
    await sync(true);
    expect(models(pushed)).toEqual(['unnamed']);
    expect(await store.read((tx) => tx.get('usage', uuid(1)))).toMatchObject({ payload: usage('mine'), version: 5, baseVersion: 5 });
  });

  it('takes a row another device wrote, and one this device no longer has, as the server says', async () => {
    const { store, serve, sync } = setup(masked, { echo: true });
    await queueUsage(store, 1, 1, 'mine');
    await sync(true);
    const row = (n: number, deviceId: string): LocalRecord => ({
      id: uuid(n), entityType: 'usage', schemaVersion: 1, version: 6, destination: BOUND, occurredAt: '2026-01-02T00:00:00.000Z',
      updatedAt: '2026-01-02T00:00:00.000Z', payload: usage(`from-${deviceId}`), provenance: { deviceId, source: 'imported' },
    });
    serve(row(1, 'other'));
    serve(row(2, 'd'));
    await sync(true);
    expect((await store.read((tx) => tx.get('usage', uuid(1))))!.payload).toEqual(usage('from-other'));
    expect((await store.read((tx) => tx.get('usage', uuid(2))))!.payload).toEqual(usage('from-d'));
  });
});
