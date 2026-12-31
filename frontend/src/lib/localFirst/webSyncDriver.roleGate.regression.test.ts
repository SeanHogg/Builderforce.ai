// @vitest-environment jsdom
/**
 * The server lets a developer or above push everything, and a contributor push boards only
 * (`mayBindSyncDestination`). The driver sends what the role may push and keeps the rest pending: a push
 * outside that is a 403 `destination_bind_forbidden` per round, reported as a defect, retried for ever.
 */
import { createMemoryLocalFirstStore, createPlatformPolicy, type EntityDestination, type HttpSyncFetch, type LocalEntityType, type LocalFirstStore } from '@builderforce/local-first';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const session = vi.hoisted(() => ({ token: null as string | null }));
vi.mock('../auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../auth')>()),
  getStoredTenantToken: () => session.token,
}));

import { mayPushBoards, mayPushDeviceWork } from './syncPushRole';
import { createWebSyncDriver, type WebSyncDriver } from './webSyncDriver';

const DEST: EntityDestination = { kind: 'bound', tenantId: 't' };
const AT = '2026-12-30T12:00:00.000Z';
const tokenFor = (claims: object): string => `h.${btoa(JSON.stringify(claims))}.s`;
const running: WebSyncDriver[] = [];

beforeEach(() => { session.token = null; });
afterEach(() => { for (const driver of running.splice(0)) driver.stop(); });

async function storeWithOneEvent(): Promise<LocalFirstStore> {
  const store = createMemoryLocalFirstStore();
  await store.transact((tx) => tx.append({
    idempotencyKey: `project:${crypto.randomUUID()}:v1`, clientEntityId: crypto.randomUUID(), entityType: 'project', operation: 'create',
    schemaVersion: 1, occurredAt: AT, dependsOn: [], destination: DEST, payload: { name: 'p' },
  }));
  return store;
}

async function driverOverOneEvent(store?: LocalFirstStore) {
  const fetch = vi.fn<HttpSyncFetch>(async (_url, init) => {
    const { events } = JSON.parse(init.body) as { events: Array<{ eventId: string }> };
    const receipts = events.map((event) => ({ eventId: event.eventId, status: 'accepted', receivedAt: AT, serverVersion: 1 }));
    return { ok: true, status: 200, json: async () => ({ receipts }), headers: { get: () => null } };
  });
  const report = vi.fn();
  const driver = createWebSyncDriver({
    store: store ?? await storeWithOneEvent(), deviceId: `d-${crypto.randomUUID()}`, destination: () => DEST,
    policy: createPlatformPolicy({ synchronize: true }), baseUrl: 'https://api.example', headers: {},
    events: new EventTarget(), debounceMs: 0, report, fetch,
  });
  running.push(driver);
  return { driver, fetch, report };
}

describe('web sync driver — who may push', () => {
  it('regression: a contributor sends nothing, and the work reads as kept on this device', async () => {
    session.token = tokenFor({ tid: 14, role: 'contributor' });
    const { driver, fetch, report } = await driverOverOneEvent();
    expect(await driver.syncNow()).toMatchObject({ state: 'unbound', pending: 1 });
    expect(fetch).not.toHaveBeenCalled();
    expect(report).not.toHaveBeenCalled();
  });

  it('pushes the kept work once the session holds a role that may', async () => {
    session.token = tokenFor({ tid: 14, role: 'contributor' });
    const { driver, fetch } = await driverOverOneEvent();
    await driver.syncNow();
    session.token = tokenFor({ tid: 14, role: 'developer' });
    expect(await driver.syncNow()).toMatchObject({ state: 'idle', pending: 0 });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('with nothing owed a contributor reads as settled, not as kept on this device only', async () => {
    session.token = tokenFor({ tid: 14, role: 'contributor' });
    const { driver, fetch } = await driverOverOneEvent(createMemoryLocalFirstStore());
    const status = await driver.syncNow();
    expect(status).toMatchObject({ state: 'idle', pending: 0 });
    expect(status.heldFor).toBeUndefined();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('regression: the status names the role as the reason, and drops it once the role may push', async () => {
    session.token = tokenFor({ tid: 14, role: 'viewer' });
    const { driver } = await driverOverOneEvent();
    expect(await driver.syncNow()).toMatchObject({ state: 'unbound', heldFor: 'role', pending: 1 });
    session.token = tokenFor({ tid: 14, role: 'developer' });
    expect((await driver.syncNow()).heldFor).toBeUndefined();
  });

  it('follows the tenant ladder, and leaves a token that names no role to the server', () => {
    const may = (claims: object) => { session.token = tokenFor(claims); return mayPushDeviceWork(); };
    expect(['viewer', 'contributor', 'developer', 'manager', 'owner'].map((role) => may({ role }))).toEqual([false, false, true, true, true]);
    expect(may({ tid: 14 })).toBe(true);
  });

  it('saves boards for a contributor and above, and for no viewer', () => {
    const may = (claims: object) => { session.token = tokenFor(claims); return mayPushBoards(); };
    expect(['viewer', 'contributor', 'developer', 'manager', 'owner'].map((role) => may({ role }))).toEqual([false, true, true, true, true]);
    expect(may({ tid: 14 })).toBe(true);
  });
});

describe('web sync driver — a contributor saves boards', () => {
  /** Queue events in order; each entry is a type and, optionally, the index of the event it waits on. Returns their row ids. */
  async function queue(store: LocalFirstStore, entries: Array<[LocalEntityType, number?]>, destination = DEST): Promise<string[]> {
    const ids = entries.map(() => crypto.randomUUID() as string);
    const keys = entries.map(([type], n) => `${type}:${ids[n]}:v1`);
    for (const [n, [entityType, waitsOn]] of entries.entries()) {
      await store.transact((tx) => tx.append({
        idempotencyKey: keys[n]!, clientEntityId: ids[n]!, entityType, operation: 'create', schemaVersion: 1, occurredAt: AT,
        dependsOn: waitsOn === undefined ? [] : [keys[waitsOn]!], destination, payload: { n },
      }));
    }
    return ids;
  }
  const sentRows = (fetch: { mock: { calls: Array<Parameters<HttpSyncFetch>> } }): string[][] =>
    fetch.mock.calls.map(([, init]) => (JSON.parse(init.body) as { events: Array<{ clientEntityId: string }> }).events.map((event) => event.clientEntityId));

  it('regression: boards are sent in a batch of their own, and other work stays pending with no further request and no report', async () => {
    session.token = tokenFor({ tid: 14, role: 'contributor' });
    const store = createMemoryLocalFirstStore();
    const ids = await queue(store, [['chat'], ['canvas-board'], ['ticket'], ['canvas-object', 1]]);
    const { driver, fetch, report } = await driverOverOneEvent(store);
    expect(await driver.syncNow()).toMatchObject({ state: 'unbound', heldFor: 'role', pending: 2, lastSummary: { pushed: 2 } });
    expect(sentRows(fetch)).toEqual([[ids[1], ids[3]]]);

    await driver.syncNow();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(report).not.toHaveBeenCalled();
    expect((await store.read((tx) => tx.pending())).map((event) => event.clientEntityId)).toEqual([ids[0], ids[2]]);
  });

  it('with only boards owed, a contributor ends settled', async () => {
    session.token = tokenFor({ tid: 14, role: 'contributor' });
    const store = createMemoryLocalFirstStore();
    await queue(store, [['canvas-board']]);
    const { driver } = await driverOverOneEvent(store);
    const status = await driver.syncNow();
    expect(status).toMatchObject({ state: 'idle', pending: 0 });
    expect(status.heldFor).toBeUndefined();
  });

  it('regression: a board event that waits on work kept back stays owed, and the other boards still go up', async () => {
    session.token = tokenFor({ tid: 14, role: 'contributor' });
    const store = createMemoryLocalFirstStore();
    const ids = await queue(store, [['chat'], ['canvas-object', 0], ['canvas-board']]);
    const { driver, fetch, report } = await driverOverOneEvent(store);
    expect(await driver.syncNow()).toMatchObject({ state: 'idle', pending: 1 });
    await driver.syncNow();
    expect(sentRows(fetch)).toEqual([[ids[2]]]);
    expect(report).not.toHaveBeenCalled();
  });

  describe('when the server grants less than the token says', () => {
    /** A driver over `store`, against a server that takes `granted` from this membership and answers 403 to the rest. */
    function driverAgainst(store: LocalFirstStore, membership: { granted: 'boards' | 'none' }) {
      const fetch = vi.fn<HttpSyncFetch>(async (_url, init) => {
        const { events } = JSON.parse(init.body) as { events: Array<{ eventId: string; entityType: string }> };
        if (membership.granted === 'none' || !events.every((event) => event.entityType.startsWith('canvas-'))) {
          return { ok: false, status: 403, json: async () => ({ error: 'destination_bind_forbidden' }), headers: { get: () => null } };
        }
        const receipts = events.map((event) => ({ eventId: event.eventId, status: 'accepted', receivedAt: AT, serverVersion: 1 }));
        return { ok: true, status: 200, json: async () => ({ receipts }), headers: { get: () => null } };
      });
      const report = vi.fn();
      const driver = createWebSyncDriver({
        store, deviceId: `d-${crypto.randomUUID()}`, destination: () => DEST, policy: createPlatformPolicy({ synchronize: true }),
        baseUrl: 'https://api.example', headers: {}, events: new EventTarget(), debounceMs: 0, report, fetch,
      });
      running.push(driver);
      return { driver, fetch, report };
    }
    /** A token of its own per test: a step down is remembered for the token it was given to. */
    const ownToken = (role: string) => tokenFor({ tid: 14, role, jti: crypto.randomUUID() });

    it('regression: the round after a refusal carries the boards, without waiting out a backoff', async () => {
      session.token = ownToken('developer');
      const store = createMemoryLocalFirstStore();
      const ids = await queue(store, [['chat'], ['canvas-board']]);
      const { driver, fetch, report } = driverAgainst(store, { granted: 'boards' });
      const refused = await driver.syncNow();
      expect(refused).toMatchObject({ state: 'held', pending: 2, lastError: expect.stringContaining('destination_bind_forbidden') });
      expect(refused.nextAttemptAt).toBeUndefined();
      expect(await driver.syncNow()).toMatchObject({ state: 'unbound', heldFor: 'role', pending: 1 });
      expect(sentRows(fetch)).toEqual([[ids[0], ids[1]], [ids[1]]]);
      await driver.syncNow();
      expect(fetch).toHaveBeenCalledTimes(2);
      expect(report).toHaveBeenCalledTimes(1);
      expect([mayPushDeviceWork(), mayPushBoards()]).toEqual([false, true]);
    });

    it('a started driver goes on to the boards by itself', async () => {
      session.token = ownToken('developer');
      const store = createMemoryLocalFirstStore();
      const ids = await queue(store, [['chat'], ['canvas-board']]);
      const { driver, fetch } = driverAgainst(store, { granted: 'boards' });
      driver.start();
      await vi.waitFor(() => expect(sentRows(fetch)).toEqual([[ids[0], ids[1]], [ids[1]]]));
    });

    it('after a refusal of boards alone nothing is sent, until the session holds another token', async () => {
      session.token = ownToken('contributor');
      const store = createMemoryLocalFirstStore();
      const ids = await queue(store, [['canvas-board']]);
      const membership: { granted: 'boards' | 'none' } = { granted: 'none' };
      const { driver, fetch } = driverAgainst(store, membership);
      await driver.syncNow();
      expect(await driver.syncNow()).toMatchObject({ state: 'unbound', heldFor: 'role', pending: 1 });
      expect(fetch).toHaveBeenCalledTimes(1);
      expect(mayPushBoards()).toBe(false);

      membership.granted = 'boards';
      session.token = ownToken('contributor');
      expect(await driver.syncNow()).toMatchObject({ state: 'idle', pending: 0 });
      expect(sentRows(fetch)).toEqual([[ids[0]], [ids[0]]]);
    });
  });

  it('sends nothing for a destination that names a project', async () => {
    session.token = tokenFor({ tid: 14, role: 'contributor' });
    const store = createMemoryLocalFirstStore();
    const project: EntityDestination = { ...DEST, projectId: '41' };
    await queue(store, [['canvas-board']], project);
    const fetch = vi.fn<HttpSyncFetch>();
    const driver = createWebSyncDriver({
      store, deviceId: `d-${crypto.randomUUID()}`, destination: () => project, policy: createPlatformPolicy({ synchronize: true }),
      baseUrl: 'https://api.example', headers: {}, events: new EventTarget(), debounceMs: 0, report: vi.fn(), fetch,
    });
    running.push(driver);
    expect(await driver.syncNow()).toMatchObject({ state: 'unbound', heldFor: 'role', pending: 1 });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('a viewer sends no board either', async () => {
    session.token = tokenFor({ tid: 14, role: 'viewer' });
    const store = createMemoryLocalFirstStore();
    await queue(store, [['canvas-board']]);
    const { driver, fetch } = await driverOverOneEvent(store);
    expect(await driver.syncNow()).toMatchObject({ state: 'unbound', heldFor: 'role', pending: 1 });
    expect(fetch).not.toHaveBeenCalled();
  });
});
