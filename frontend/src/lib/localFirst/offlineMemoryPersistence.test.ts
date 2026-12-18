/**
 * MEM-03 (browser host): a memory fact written with the network down survives a browser restart, is recalled in its
 * own project and owner scope only, and reaches the platform as ONE logical fact on reconnect.
 *
 * The store is the web app's own (`openWebLocalFirstStore`, the IndexedDB adapter) over `fake-indexeddb`, injected per
 * test. A "restart" is a brand-new store object over the same database after the old one is closed: nothing in memory
 * survives. The write and the recall are the shared journal (`writeLocalScopedMemoryFacts`,
 * `readLocalScopedMemoryFacts`) the editor's memory tools use; the reconnect is the shared sync coordinator. The
 * platform is `createFakeMemoryFactServer`: no socket is opened.
 */
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, describe, expect, it } from 'vitest';
import {
  createMemoryLocalFirstStore,
  destinationKey,
  PROJECT_MEMORY_FACT_KIND,
  projectMemoryFactId,
  readLocalScopedMemoryFact,
  readLocalScopedMemoryFacts,
  writeLocalScopedMemoryFacts,
  type EntityDestination,
  type LocalFirstSnapshot,
  type LocalFirstStore,
} from '@builderforce/local-first';
import type { IndexedDbLocalFirstStore } from '@builderforce/local-first/indexed-db';
import { createFakeMemoryFactServer, OFFLINE_FETCH_ERROR } from '@builderforce/local-first/testing';
import { openWebLocalFirstStore } from './store';

type Bound = Extract<EntityDestination, { kind: 'bound' }>;

const DEVICE = 'device-web';
const AT = '2026-11-28T12:00:00.000Z';
const STATEMENT = 'The release build signs the artifact before upload.';
const OWNER: Bound = { kind: 'bound', platformInstance: 'https://builderforce.example', tenantId: '7' };
const OTHER_OWNER: Bound = { ...OWNER, tenantId: '8' };
const PROJECT: Bound = { ...OWNER, projectId: '41' };
const OTHER_PROJECT: Bound = { ...OWNER, projectId: '42' };
const FACT_ID = projectMemoryFactId(PROJECT, 'build');

const opened: IndexedDbLocalFirstStore[] = [];

afterEach(() => {
  for (const store of opened.splice(0)) store.close();
});

const dbName = (label: string): string => `offline-memory-${label}-${crypto.randomUUID()}`;

/** Open the web app's durable store for an owner, as a page load does. */
async function openBrowser(indexedDB: IDBFactory, name: string, owner: Bound = OWNER): Promise<IndexedDbLocalFirstStore> {
  const handle = await openWebLocalFirstStore({ indexedDB, dbName: name, destination: owner, deviceId: DEVICE });
  expect(handle.storage.state).toBe('durable');
  opened.push(handle.store!);
  return handle.store!;
}

/** A restart: close every store object of the page, then open a new one over the same database. */
async function restart(indexedDB: IDBFactory, name: string, owner: Bound = OWNER): Promise<IndexedDbLocalFirstStore> {
  for (const store of opened.splice(0)) store.close();
  return openBrowser(indexedDB, name, owner);
}

const remember = (store: LocalFirstStore, statement = STATEMENT) => writeLocalScopedMemoryFacts(store, {
  destination: PROJECT, deviceId: DEVICE, occurredAt: new Date().toISOString(), changes: [{ key: 'build', statement }],
});
const pendingOf = (store: LocalFirstStore) => store.read((tx) => tx.pending(PROJECT));

/** Write a row straight into the adapter's object store (the database must already exist): a crash or an older build. */
function putRawRow(indexedDB: IDBFactory, name: string, storeName: 'snapshots' | 'staged', row: Record<string, unknown>): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).put(row);
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    };
    request.onerror = () => reject(request.error);
  });
}

describe('MEM-03 browser: offline memory persistence', () => {
  it('acknowledges an offline write only once its scope and version are in IndexedDB, recalls it in its own scope after a restart, and keeps ONE logical fact through a lost response and a redelivery', async () => {
    const indexedDB = new IDBFactory();
    const name = dbName('reconnect');
    const server = createFakeMemoryFactServer();
    const page = await openBrowser(indexedDB, name);
    await expect(server.coordinator(page, DEVICE).synchronize(PROJECT)).rejects.toThrow(OFFLINE_FETCH_ERROR);
    await remember(page);
    // The write resolved after the commit: another tab's store object already reads scope and version.
    const tab = await openBrowser(indexedDB, name);
    expect(await tab.read((tx) => tx.get(PROJECT_MEMORY_FACT_KIND, FACT_ID))).toMatchObject({
      destination: PROJECT, version: 1, payload: { key: 'build', statement: STATEMENT },
    });
    expect(await pendingOf(tab)).toMatchObject([{
      clientEntityId: FACT_ID, idempotencyKey: `${PROJECT_MEMORY_FACT_KIND}:${FACT_ID}:1`, operation: 'import', destination: PROJECT,
    }]);
    await expect(server.coordinator(page, DEVICE).synchronize(PROJECT)).rejects.toThrow(OFFLINE_FETCH_ERROR);
    expect(server.deliveries()).toEqual([]);

    const store = await restart(indexedDB, name);
    expect(await readLocalScopedMemoryFacts(store, PROJECT)).toMatchObject([{ id: FACT_ID, key: 'build', statement: STATEMENT, version: 1 }]);
    expect(await readLocalScopedMemoryFact(store, OTHER_PROJECT, 'build')).toBeUndefined();
    expect(await readLocalScopedMemoryFacts(store, { ...OTHER_OWNER, projectId: '41' })).toEqual([]);
    // Another owner's partition of the same database holds none of this owner's facts or queued writes.
    const otherOwner = await openBrowser(indexedDB, name, OTHER_OWNER);
    expect(await readLocalScopedMemoryFacts(otherOwner, PROJECT)).toEqual([]);
    expect(await pendingOf(otherOwner)).toEqual([]);
    // A caller that retries the acknowledged write after the restart queues nothing new.
    await remember(store);
    const [queued, ...extra] = await pendingOf(store);
    expect(extra).toEqual([]);

    server.reconnect({ loseResponses: 1 });
    await expect(server.coordinator(store, DEVICE).synchronize(PROJECT)).rejects.toThrow(OFFLINE_FETCH_ERROR);
    expect(await pendingOf(store)).toMatchObject([{ eventId: queued!.eventId }]);
    await server.coordinator(store, DEVICE).synchronize(PROJECT);
    expect(await pendingOf(store)).toEqual([]);
    expect(server.deliver({ batchId: 'replay', protocolVersion: 1, deviceId: DEVICE, destination: PROJECT, events: [queued!] }))
      .toMatchObject([{ status: 'duplicate' }]);
    expect(server.deliveries()).toEqual([queued!.eventId, queued!.eventId, queued!.eventId]);
    expect(server.facts()).toEqual([{ id: FACT_ID, statement: STATEMENT, version: 1, applied: 1 }]);

    const reloaded = await restart(indexedDB, name);
    await server.coordinator(reloaded, DEVICE).synchronize(PROJECT);
    expect(server.deliveries()).toHaveLength(3);
    expect(await readLocalScopedMemoryFact(reloaded, PROJECT, 'build')).toMatchObject({ statement: STATEMENT });
  });

  describe('an interrupted write', () => {
    it('promotes a write staged before the crash: the whole fact and ONE queued event, and a retry adds nothing', async () => {
      const indexedDB = new IDBFactory();
      const name = dbName('staged');
      const page = await openBrowser(indexedDB, name);
      // The snapshot the commit staged before the page died, never promoted to the live row.
      const next = createMemoryLocalFirstStore(await page.export());
      await remember(next);
      await putRawRow(indexedDB, name, 'staged', {
        id: destinationKey(OWNER), value: await next.export(), writtenAt: Date.now(), stagedAt: Date.now(),
      });
      const store = await restart(indexedDB, name);
      expect(await readLocalScopedMemoryFacts(store, PROJECT)).toMatchObject([{ id: FACT_ID, statement: STATEMENT, version: 1 }]);
      await remember(store);
      expect(await pendingOf(store)).toMatchObject([{ clientEntityId: FACT_ID, operation: 'import' }]);
    });

    it('keeps nothing of a write cut off mid-stage or failed between its row and its queued event, and the retry holds ONE fact', async () => {
      const indexedDB = new IDBFactory();
      const name = dbName('torn');
      const page = await openBrowser(indexedDB, name);
      // A write that fails after the fact row and before its queued event commits neither.
      await expect(writeLocalScopedMemoryFacts(page, {
        destination: PROJECT, deviceId: DEVICE, occurredAt: AT, changes: [{ key: 'build', statement: STATEMENT }, { key: '', statement: 'torn' }],
      })).rejects.toThrow('project_memory_fact_invalid');
      // A staged snapshot that HOLDS the fact but does not validate (its event list never landed): it must not be promoted.
      const next = createMemoryLocalFirstStore(await page.export());
      await remember(next);
      await putRawRow(indexedDB, name, 'staged', {
        id: destinationKey(OWNER), value: { ...(await next.export()), events: undefined }, writtenAt: Date.now(), stagedAt: Date.now(),
      });
      const store = await restart(indexedDB, name);
      expect(await readLocalScopedMemoryFact(store, PROJECT, 'build')).toBeUndefined();
      expect(await readLocalScopedMemoryFacts(store, PROJECT)).toEqual([]);
      expect(await pendingOf(store)).toEqual([]);
      await remember(store);
      await remember(store);
      expect(await readLocalScopedMemoryFacts(store, PROJECT)).toMatchObject([{ id: FACT_ID, version: 1 }]);
      expect(await pendingOf(store)).toHaveLength(1);
    });
  });

  // The IndexedDB format itself has never changed (schema 2 since the adapter was written); this pins the oldest ROW shape.
  it('reads a raw snapshot row whose fact and event lack the optional fields later builds add (provenance, base version) and syncs it as ONE logical fact through a later edit', async () => {
    const indexedDB = new IDBFactory();
    const name = dbName('prior-format');
    await openBrowser(indexedDB, name);
    const payload = { kind: PROJECT_MEMORY_FACT_KIND, key: 'build', statement: STATEMENT };
    const legacyEventId = crypto.randomUUID();
    const legacy: LocalFirstSnapshot = {
      records: [{
        id: FACT_ID, entityType: PROJECT_MEMORY_FACT_KIND, schemaVersion: 1, version: 1, destination: PROJECT,
        occurredAt: AT, updatedAt: AT, payload,
      }],
      events: [{
        eventId: legacyEventId, idempotencyKey: `${PROJECT_MEMORY_FACT_KIND}:${FACT_ID}:1`, clientEntityId: FACT_ID,
        entityType: PROJECT_MEMORY_FACT_KIND, operation: 'import', schemaVersion: 1, localSequence: 1, occurredAt: AT,
        dependsOn: [], destination: PROJECT, payload, payloadHash: 'prior-build',
      }],
      mappings: [], receipts: [], conflicts: [], cursors: {}, nextSequence: 2,
    };
    await putRawRow(indexedDB, name, 'snapshots', { id: destinationKey(OWNER), value: legacy, writtenAt: Date.parse(AT) });

    const store = await restart(indexedDB, name);
    expect(await readLocalScopedMemoryFact(store, PROJECT, 'build')).toMatchObject({ id: FACT_ID, statement: STATEMENT, version: 1 });
    expect(await readLocalScopedMemoryFact(store, OTHER_PROJECT, 'build')).toBeUndefined();
    expect(await pendingOf(store)).toMatchObject([{ eventId: legacyEventId }]);

    const server = createFakeMemoryFactServer();
    server.reconnect();
    await server.coordinator(store, DEVICE).synchronize(PROJECT);
    await remember(store, 'The release build signs and notarizes the artifact.');
    await server.coordinator(await restart(indexedDB, name), DEVICE).synchronize(PROJECT);
    expect(server.facts()).toEqual([{ id: FACT_ID, statement: 'The release build signs and notarizes the artifact.', version: 2, applied: 2 }]);
    expect(await readLocalScopedMemoryFact(await restart(indexedDB, name), PROJECT, 'build'))
      .toMatchObject({ statement: 'The release build signs and notarizes the artifact.', version: 2 });
  });
});
