/**
 * THE STUDIO RUNTIME — the one composition root that puts the Studio on the local-first store.
 *
 * Studio boards are records in the durable IndexedDB store (`openWebLocalFirstStore`); bytes are in
 * the `BlobStore`; the journal leaves the device through the ONE web sync driver
 * (`webSyncDriver.ts`, the same driver work management adopts); local blobs go up through the media
 * upload queue. This module builds those once per page and hands the same instances to everyone, so
 * no surface opens a second store, a second driver or a second queue.
 *
 * Boot order (design §6): open the store, THEN import the legacy `builderforce:create:local-*` boards, THEN queue
 * refused rows once more (`mediaResend.ts`), THEN start the driver — so the first board open sees every import.
 *
 * ONE partition. The store is opened in the unbound partition for every visitor; a record carries its own
 * destination (unbound for a guest, the workspace's once bound), and the driver pushes only the one
 * `studioDestination()` names, so a different account never sends or adopts a record that is not its own.
 *
 * DURABLE OR VISIBLE, NEVER FAKE: where IndexedDB cannot hold the records this resolves to `undefined` and
 * `studioStorageStatus()` says why — no in-memory stand-in that would let the UI claim a save a reload loses.
 */

import { createBlobStore, type BlobStore } from '@/domains/canvas/infrastructure/localFirst/blobStore';
import type { BoardWriteContext } from '@/domains/canvas/infrastructure/localFirst/boardCommit';
import { pageTabId } from '@/domains/canvas/infrastructure/localFirst/boardWriter';
import { importLegacyBoards } from '@/domains/canvas/infrastructure/localFirst/legacyBoardImport';
import { createMediaUploadQueue, type MediaUploadQueue } from '@/domains/canvas/infrastructure/localFirst/mediaUploadQueue';
import { resendRefusedIds, resendRefusedMedia } from '@/domains/canvas/infrastructure/localFirst/mediaResend';
import { reportLocalFirstFailure } from './reportLocalFirstFailure';
import { studioDestination } from '@/lib/pendingWork';
import { announceStudioBoot } from './studioBoot';
import { noteStudioBootedAgain } from './useStudioBoots';
import { openWebLocalFirstStore, type WebLocalFirstStorageStatus } from './store';
import { mayPushBoards } from './syncPushRole';
import type { SyncTransport } from '@builderforce/local-first';
import { createWebSyncDriver, type WebSyncDriver } from './webSyncDriver';
import { notedDestination } from './workspaceAccounts';

export interface StudioRuntime {
  store: NonNullable<Awaited<ReturnType<typeof openWebLocalFirstStore>>['store']>;
  deviceId: string;
  /** What every board write takes: the store and this device's identity. */
  ctx: BoardWriteContext;
  blobs: BlobStore;
  driver: WebSyncDriver;
  /**
   * The sync transport (the driver's): what board-scoped pulls read through. The driver's own
   * full-destination pull stays OFF; boards are pulled by id (`pullBoardSource`).
   */
  transport: SyncTransport;
  queue: MediaUploadQueue;
}

export { studioDestination };

const isOnline = (): boolean => typeof navigator === 'undefined' || navigator.onLine !== false;

/** The destination this runtime writes and sends to, noted as one the signed-in person works in. */
const runtimeDestination = () => notedDestination(studioDestination());

/** The workspace uploads may go to now: the bound Studio destination's tenant, while online. */
function activeTenantId(): string | undefined {
  const destination = runtimeDestination();
  return destination.kind === 'bound' && isOnline() ? destination.tenantId : undefined;
}

let booting: Promise<StudioRuntime | undefined> | undefined;
let storage: WebLocalFirstStorageStatus | undefined;

async function boot(): Promise<StudioRuntime | undefined> {
  if (typeof window === 'undefined') return undefined;
  const handle = await openWebLocalFirstStore();
  storage = handle.storage;
  const { store } = handle;
  if (!store) {
    reportLocalFirstFailure('studioRuntime.storage', new Error(handle.storage.detail ?? handle.storage.state));
    return undefined;
  }
  const blobs = createBlobStore({ indexedDB: globalThis.indexedDB });
  // The page's writer id, not the store handle's: a runtime re-created in this tab is the same tab.
  const ctx: BoardWriteContext = { store, deviceId: handle.deviceId, tabId: pageTabId(), blobs, onMediaCopied: () => driver.trigger() };
  try {
    // Reports each failed board itself and leaves its legacy key in place; only a total failure lands here.
    await importLegacyBoards({ store, blobs, deviceId: handle.deviceId, destination: runtimeDestination() });
  } catch (error) {
    reportLocalFirstFailure('studioRuntime.legacyImport', error);
  }
  for (const resend of [resendRefusedIds, resendRefusedMedia]) await resend(store).catch((error: unknown) => reportLocalFirstFailure('studioRuntime.resend', error));
  const driver = createWebSyncDriver({ store, deviceId: handle.deviceId, destination: runtimeDestination, ...(handle.lease ? { lease: handle.lease } : {}) });
  const queue = createMediaUploadQueue({ ctx, blobs, activeTenantId });
  const drain = (): void => { void queue.drain().catch((error: unknown) => reportLocalFirstFailure('studioRuntime.mediaDrain', error)); };
  // A finished round (of the boards, for a role that saves only those) is when new bytes can go up: a bind just made them uploadable.
  driver.subscribe((status) => { if (status.state === 'idle' || (status.heldFor === 'role' && mayPushBoards())) drain(); });
  driver.start();
  drain();
  void queue.evictUploaded().catch((error: unknown) => reportLocalFirstFailure('studioRuntime.blobEviction', error));
  return { store, deviceId: handle.deviceId, ctx, blobs, driver, transport: driver.transport, queue };
}

/** The page's Studio runtime, booted once; `undefined` where the browser cannot hold it durably. */
export function getStudioRuntime(): Promise<StudioRuntime | undefined> {
  booting ??= boot();
  announceStudioBoot(booting);
  return booting;
}

/**
 * The runtime when one has ALREADY been booted, without booting one: for a reader that only follows
 * changes to boards something else read (the library's held-board stages).
 */
export function bootedStudioRuntime(): Promise<StudioRuntime | undefined> | undefined {
  return booting;
}

/** What a start came to. One that broke off is no runtime either, and says why. */
async function settledRuntime(start: typeof booting): Promise<StudioRuntime | undefined> {
  try {
    return await start;
  } catch (error) {
    reportLocalFirstFailure('studioRuntime.boot', error);
    return undefined;
  }
}

/** Boots again where the last boot found no storage to hold boards in: it may have been allowed, or freed, since. A runtime that is there stays. */
export async function retryStudioRuntime(): Promise<StudioRuntime | undefined> {
  const last = booting;
  const again = !await settledRuntime(last) && booting === last;
  if (again) booting = undefined;
  const runtime = getStudioRuntime();
  // Whatever follows the runtime on this page follows the new one.
  if (again) noteStudioBootedAgain();
  return runtime;
}

/** Why there is no runtime, when there is none (undefined before the first boot settles). */
export function studioStorageStatus(): WebLocalFirstStorageStatus | undefined {
  return storage;
}

/** Test seam: forget the booted runtime so the next call boots a fresh one. */
export async function resetStudioRuntime(): Promise<void> {
  const runtime = await settledRuntime(booting);
  runtime?.driver.stop();
  runtime?.store.close();
  runtime?.blobs.close();
  booting = undefined;
  storage = undefined;
}
