// @vitest-environment jsdom
/**
 * The server lets a developer or above push (`mayBindSyncDestination`). A contributor's driver pushed
 * anyway: a 403 `destination_bind_forbidden` per round, each reported as a defect, retried for ever.
 */
import { createMemoryLocalFirstStore, createPlatformPolicy, type EntityDestination, type HttpSyncFetch, type LocalFirstStore } from '@builderforce/local-first';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const session = vi.hoisted(() => ({ token: null as string | null }));
vi.mock('../auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../auth')>()),
  getStoredTenantToken: () => session.token,
}));

import { mayPushDeviceWork } from './syncPushRole';
import { createWebSyncDriver, type WebSyncDriver } from './webSyncDriver';

const DEST: EntityDestination = { kind: 'bound', platformInstance: 'https://builderforce.example', accountId: 'a', tenantId: 't' };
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
});
