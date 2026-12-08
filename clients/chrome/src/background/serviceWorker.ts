/**
 * Rovr's SERVICE WORKER — the owner of everything that has to happen with the side panel
 * closed, and of nothing else:
 *
 *   - opens the side panel from the toolbar button (and its keyboard shortcut);
 *   - OWNS the network: the chat sync outbox (messages, step rows, tasks) and the error
 *     report outbox are created here and only here, so two contexts never drain one store;
 *   - replays the backlog: on start, on `online`, on sign-in, and on an alarm that wakes
 *     the worker every minute while anything is queued — an MV3 worker sleeps after ~30 s
 *     idle, and its timers die with it, but the queue is in IndexedDB and the alarm brings
 *     the worker (and the queue) back.
 *
 * The agent loop does NOT run here (see `host/rovrRunHost.ts` for why).
 *
 * `bootRovrServiceWorker` is the only composition root. The extension calls it once, below.
 * A test calls the same function with the network denied. There is no second policy.
 */
import { bootDeniedHost, replayDeniedBatch, type DeniedReplayPorts, type DeniedReplayReceipt } from '@builderforce/local-first';
import { createIndexedDbLocalFirstStore, createIndexedDbSyncLease } from '@builderforce/local-first/indexed-db';
import { createIndexedDbOutboxStore, createOnlineSignal } from '@builderforce/write-outbox';
import { createApiClient } from '../api/apiClient';
import { createSession, reportSessionEvent } from '../auth/session';
import { createCredentialVault } from '../auth/credentialVault';
import { DEFAULT_BASE_URL, ERROR_OUTBOX_DB, LOCAL_DB, SYNC_ALARM, SYNC_ALARM_MINUTES, SYNC_OUTBOX_DB, WORK_SYNC_DB } from '../config';
import { createRovrGuardedFetch } from '../platform/guardedFetch';
import { chromeKeyValue, type KeyValueStore } from '../platform/keyValue';
import { runNetworkDenialSelfCheck, type NetworkDenialAccount } from '../platform/networkDenialSelfCheck';
import { createRovrPlatformPolicy } from '../platform/policy';
import { createSettings } from '../platform/settings';
import { createIdbRecords } from '../store/idbRecords';
import { createChatSync, type SyncItem } from '../sync/chatSync';
import { isRovrRuntimeMessage, type SyncStats, type SyncStatsChanged } from '../sync/runtimeMessages';
import { createWorkSync } from '../sync/workSync';
import type { ClientErrorEvent } from '../telemetry/errorEvents';
import { errorEvent } from '../telemetry/errorEvents';
import { createErrorReports, REPORT_LANE } from '../telemetry/errorReports';
import { singleFlight } from '../sync/singleFlight';

/** Partition that holds a local replay receipt. The send queue is a different partition. */
export const ROVR_REPLAY_PARTITION = 'replayed';

/** One batch replayed on this device. Not a platform acknowledgement. The shared receipt shape. */
export type RovrReplayReceipt = DeniedReplayReceipt;

export interface BootRovrServiceWorkerOptions {
  /** Durable store. The extension uses the worker's IndexedDB; a test injects one that outlives the boot. */
  indexedDB?: IDBFactory;
  /** Policy and session storage. The extension uses `chrome.storage.local`. */
  storage?: KeyValueStore;
  /** Denied: the backlog is written and replayed locally. No platform fetch is attempted. */
  network?: 'denied';
  /** Install chrome.runtime / alarm listeners. Default: the extension host, not an injected store. */
  listen?: boolean;
}

export interface RovrServiceWorkerBoot {
  /** The policy and the durable queue have been read. */
  ready(): Promise<void>;
  /** Queue one item and resolve only after IndexedDB acknowledges it. Does not fetch. */
  writeDurable(chatId: number, item: SyncItem): Promise<string>;
  /**
   * Replay one queued batch. While the network is denied this writes a local receipt and
   * does not call platform fetch. The send-queue row stays, so a later grant can still flush it.
   */
  replayBatch(): Promise<{ count: number; idempotencyKey: string }>;
  /** Drop timers. IndexedDB rows remain for the next boot. */
  stop(): void;
}

export function bootRovrServiceWorker(options: BootRovrServiceWorkerOptions = {}): RovrServiceWorkerBoot {
  const networkDenied = options.network === 'denied';
  const listen = options.listen ?? options.indexedDB === undefined;
  const indexedDB = options.indexedDB ?? self.indexedDB;
  const local = options.storage ?? chromeKeyValue('local');

  // The PLATFORM POLICY is composed here, before anything can reach the network (G01/G02):
  // the worker derives it at startup from the person's inference mode, sign-in and any
  // advanced `policy.*` override, and refuses every platform request and every outbox send
  // it denies. A fresh, signed-out install is Local only — nothing leaves; signed in and
  // unchosen it is Hybrid, where sync is on (an explicit `policy.synchronize: false` turns it
  // off), so the queued chats reach the account once connected. `ready()` is the FIRST
  // read of storage, awaited below before any fetch or flush runs.
  const platformPolicy = createRovrPlatformPolicy(local);

  // Every platform call the worker makes goes through this: a BuilderForce origin is
  // classified into a capability and refused (before `fetch` is called) unless the policy
  // allows it; any other origin — loopback inference, a provider called directly — passes
  // through untouched.
  const requestAccount: NetworkDenialAccount = { attempted: 0, blocked: 0 };
  const fetchImpl = createRovrGuardedFetch({
    policy: platformPolicy,
    onRequest: (record) => {
      requestAccount[record.outcome] += 1;
      if (record.outcome === 'blocked') console.warn(`Rovr platform: ${record.capability} denied (${record.url})`);
    },
  });

  // PACKAGED network-denial self-check (gap #6378): prove the guard the boot just installed
  // actually refuses a denied platform request before the network and lets a non-platform
  // URL through. Real boots only — a `network: 'denied'` boot asserts the fetch stub is
  // never called, so it must not probe. Non-blocking; every failure is logged loudly.
  if (!networkDenied) {
    void runNetworkDenialSelfCheck({ fetchImpl, policy: platformPolicy, account: requestAccount })
      .catch((error: unknown) => console.error('Rovr network-denial self-check: failed to run', error));
  }

  const session = createSession({ storage: local, baseUrl: DEFAULT_BASE_URL, fetch: fetchImpl, now: Date.now, vault: createCredentialVault(indexedDB), report: reportSessionEvent });
  const settings = createSettings(local, session);
  const api = createApiClient({ session, baseUrl: DEFAULT_BASE_URL, fetch: fetchImpl });
  const records = createIdbRecords(indexedDB, LOCAL_DB);
  const syncStore = createIndexedDbOutboxStore<SyncItem, number>({ indexedDB, dbName: SYNC_OUTBOX_DB, partition: 'chats' });
  const workDb = { indexedDB, dbName: WORK_SYNC_DB };
  let deviceId: Promise<string> | undefined;
  const readDeviceId = async (): Promise<string> => {
    const key = 'workSync.deviceId';
    const existing = await local.get<string>(key);
    if (existing) return existing;
    const id = crypto.randomUUID();
    await local.set(key, id);
    return id;
  };
  const replayTask = createWorkSync({
    records,
    store: createIndexedDbLocalFirstStore(workDb),
    lease: createIndexedDbSyncLease({ ...workDb, partition: 'worker-sync' }),
    deviceId: () => (deviceId ??= readDeviceId().catch((error: unknown) => {
      deviceId = undefined;
      throw error;
    })),
    session,
    policy: platformPolicy,
    baseUrl: DEFAULT_BASE_URL,
    fetch: fetchImpl,
    onError: (error, operation) => reportCaught(error, operation),
  });

  // Connectivity, from the worker's own events — the queue waits offline and replays on return.
  // It starts OFFLINE: the outboxes are built at boot and a stored backlog leaves as soon as
  // it loads, so a `true` here would let a denied worker send before the policy has been read.
  // It turns on after `ready()`, and only when `synchronize` is allowed. A denied boot never turns it on.
  const online = createOnlineSignal(false);
  const browserReached = (): boolean => !networkDenied && typeof self !== 'undefined' && self.navigator.onLine;
  const connectivity = (reached: boolean): void => online.set(reached && platformPolicy.allows('synchronize'));

  const chatSync = createChatSync({
    api,
    records,
    store: syncStore,
    online,
    scope: () => session.scope(),
    taskProjectId: () => settings.taskProjectId(),
    replayTask,
    onError: (error) => console.warn('Rovr sync: will retry', error),
  });

  const errorReports = createErrorReports({
    api,
    store: createIndexedDbOutboxStore<ClientErrorEvent, string>({ indexedDB, dbName: ERROR_OUTBOX_DB, partition: REPORT_LANE }),
    online,
    scope: () => session.scope(),
  });

  const receiptStore = createIndexedDbOutboxStore<RovrReplayReceipt, string>({
    indexedDB,
    dbName: SYNC_OUTBOX_DB,
    partition: ROVR_REPLAY_PARTITION,
  });

  // A tab can close after writing the task but before handing it to the worker.
  // Reconcile its durable record with the send queue before opening the network gate.
  const recoverTasks = async (): Promise<void> => {
    const [chats, entries] = await Promise.all([records.listChats(), syncStore.load()]);
    const queued = new Set(entries.flatMap(({ item }) => item.kind === 'task' ? [item.taskId] : []));
    for (const chat of chats) {
      for (const task of await records.listTasks(chat.id)) {
        if (task.replay !== 'batch-v1' || task.state !== 'queued' || queued.has(task.id) || task.projectId === undefined) continue;
        await chatSync.enqueueDurable(chat.id, { kind: 'task', taskId: task.id, projectId: task.projectId }, undefined, chat.scope);
      }
    }
  };
  const recovered = listen ? recoverTasks() : Promise.resolve();

  /**
   * A caught error that is not fatal to the sync: logged, and filed through the same opt-in
   * report outbox the panel's `rovr.error.report` uses. A failure to file is logged, never
   * reported again (no recursion).
   */
  const reportCaught = (error: unknown, operation: string): void => {
    console.warn(`Rovr: ${operation} failed`, error);
    const release = typeof chrome !== 'undefined' ? chrome.runtime?.getManifest?.().version : undefined;
    void settings.reportErrors().then((on) => {
      if (!on) return;
      errorReports.enqueue(REPORT_LANE, errorEvent(error, { operation, ...(release ? { release } : {}) }));
      void keepAlarm();
    }).catch((reportFailure: unknown) => console.error('Rovr: could not file error report', reportFailure));
  };

  // Grant fires the policy AND the session subscription, plus `online`, the alarm and the panel's
  // flush message: they must not run overlapping flushes. One runs; the rest share one follow-up.
  const flushAll = singleFlight(async (): Promise<void> => {
    await session.ready();
    // The persisted policy is read BEFORE anything leaves — on a fresh install it is still
    // loading here, and the answer (denied) is the one that must win. With `synchronize`
    // denied NOTHING is flushed: every entry stays queued, the alarm stays armed so the
    // backlog is still there when it is granted, and no platform request is attempted.
    await platformPolicy.ready();
    await recovered;
    connectivity(browserReached());
    if (!platformPolicy.allows('synchronize')) return;
    await Promise.all([chatSync.flush(), errorReports.flush()]);
  });

  const stats = (): SyncStats => {
    const a = chatSync.stats();
    return { queued: a.queued, inFlight: a.inFlight, dropped: a.dropped };
  };

  /** Keep an alarm while there is a backlog, so the worker wakes to replay it. */
  const keepAlarm = async (): Promise<void> => {
    const pending = chatSync.size() + errorReports.size();
    const existing = await chrome.alarms.get(SYNC_ALARM);
    if (pending > 0 && !existing) await chrome.alarms.create(SYNC_ALARM, { periodInMinutes: SYNC_ALARM_MINUTES });
    if (pending === 0 && existing) await chrome.alarms.clear(SYNC_ALARM);
  };

  if (listen) {
    self.addEventListener('online', () => { void flushAll().then(keepAlarm); });
    self.addEventListener('offline', () => connectivity(false));
    // Revoking sync mid-session must also close the door the retry/probe path walks through.
    platformPolicy.subscribe(() => {
      if (platformPolicy.allows('synchronize')) void flushAll().then(keepAlarm);
      else connectivity(false);
    });

    // Every change of the queue reaches an open panel's "waiting to sync" — pushed, never polled.
    // With no panel open there is no receiver and the send rejects; that is expected.
    chatSync.subscribe(() => {
      const message: SyncStatsChanged = { type: 'rovr.sync.changed', stats: stats() };
      chrome.runtime.sendMessage(message).catch(() => undefined);
    });

    // A sign-in (in the panel) is a new identity: replay what waited for one.
    session.subscribe(() => {
      if (session.isSignedIn()) void flushAll();
    });

    chrome.runtime.onInstalled.addListener(() => {
      void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
    });
    chrome.runtime.onStartup.addListener(() => {
      void flushAll().then(keepAlarm);
    });
    chrome.alarms.onAlarm.addListener((alarm) => {
      if (alarm.name === SYNC_ALARM) void flushAll().then(keepAlarm);
    });

    chrome.runtime.onMessage.addListener((message: unknown, sender, sendResponse) => {
      // A tab can display our side panel document. Content scripts still have the tab's web URL.
      if (sender.id !== chrome.runtime.id || !sender.url?.startsWith(chrome.runtime.getURL('/'))
        || !isRovrRuntimeMessage(message)) return false;
      switch (message.type) {
        case 'rovr.sync.enqueue':
          void recovered.then(() => records.getChat(message.chatId)).then(async (chat) => {
            for (const item of message.items) await chatSync.enqueueDurable(message.chatId, item, undefined, chat?.scope);
            void keepAlarm();
            sendResponse(true);
          }).catch(() => sendResponse(false));
          return true;
        case 'rovr.sync.flush':
          void flushAll().then(() => sendResponse(stats()));
          return true;
        case 'rovr.sync.stats':
          sendResponse(stats());
          return false;
        case 'rovr.diagnostics.networkAccount':
          sendResponse({ ...requestAccount });
          return false;
        case 'rovr.error.report':
          void settings.reportErrors().then((on) => {
            if (on) {
              errorReports.enqueue(REPORT_LANE, message.event);
              void keepAlarm();
            }
            sendResponse(on);
          });
          return true;
      }
    });

    void flushAll().then(keepAlarm);
  }

  const ready = async (): Promise<void> => {
    await session.ready();
    await platformPolicy.ready();
    await chatSync.ready();
  };

  // Local replay — the shared denied-host rule over this worker's two outbox partitions:
  // the send queue (grouped by chat) and the receipts partition. A receipt row never
  // reuses a queue entry id (same object store, keyPath `id`), or the put would replace
  // the backlog row.
  const replayPorts: DeniedReplayPorts = {
    async pending() {
      const queued = (await syncStore.load()).filter((entry) => !entry.deadLetter);
      return queued.map((entry) => ({
        id: entry.id,
        group: String(entry.key),
        ...(entry.batch ? { idempotencyKey: entry.batch } : {}),
      }));
    },
    async receipts() {
      return (await receiptStore.load()).map((entry) => entry.item);
    },
    async putReceipt(receipt) {
      await receiptStore.put([{ id: `replay:${receipt.idempotencyKey}`, key: receipt.idempotencyKey, item: { ...receipt, ids: [...receipt.ids] }, seq: Date.now() }]);
    },
  };

  // A denied boot is the shared denied-host primitive: the deny probe through the same
  // guarded fetch, the stopped flag, and replay that writes a local receipt only.
  const denied = networkDenied
    ? bootDeniedHost({
        network: 'denied',
        policy: platformPolicy,
        open: ready,
        ...replayPorts,
        onStop: () => {
          chatSync.close();
          errorReports.close();
        },
      })
    : undefined;

  return {
    ready: denied ? denied.ready : ready,
    async writeDurable(chatId, item) {
      await (denied ? denied.ready() : ready());
      // Durable user work: resolve only after the store acknowledges the row.
      return chatSync.enqueueDurable(chatId, item);
    },
    async replayBatch() {
      if (denied) return denied.replayBatch();
      await ready();
      // Sync granted and online: the platform path. Otherwise replay on this device.
      if (platformPolicy.allows('synchronize') && online.isOnline()) {
        await chatSync.flush();
        return { count: 0, idempotencyKey: '' };
      }
      return replayDeniedBatch(replayPorts);
    },
    stop() {
      if (denied) {
        denied.stop();
        return;
      }
      chatSync.close();
      errorReports.close();
    },
  };
}

// The extension host starts by calling the same boot. A test imports the function and does not take this path.
if (typeof chrome !== 'undefined' && typeof chrome.runtime !== 'undefined' && typeof chrome.alarms !== 'undefined') {
  void bootRovrServiceWorker();
}
