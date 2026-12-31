/**
 * IMPORT RECEIPTS — what lets a file import that a reload, or a closed board, interrupted run again.
 *
 * A dropped file is a stub card (`importPending`) until it has been read, and a stub holds no bytes. So the
 * bytes are kept beside it, in the `BlobStore`, under an id derived from the card. They are a receipt and
 * NOT board media: no `canvas-media` manifest names them, which is what keeps them out of the upload queue,
 * the eviction, the hydrate and the resend (all of those start from a manifest).
 *
 * ONE IMPORT PER CARD, across the tabs of this browser: a Web Lock per card, held from the drop until the
 * STORED board has the finished card. Holding it past the read matters: another tab still sees a pending card
 * until the save. The browser frees the lock of a closed or crashed tab. Without Web Locks nobody can prove
 * that no other tab is importing, so nothing is kept and nothing resumes; the card says it was not finished.
 *
 * The bytes go only once the stored card is finished (or honestly failed). A deleted card's are left for the
 * sweep, so undoing the delete can still resume it; so are those of an import given up because its board closed.
 */

import { sha256Hex } from '@builderforce/agent-tools/code-shield/sha256';
import { stableEntityId, type LocalFirstStore } from '@builderforce/local-first';
import { defaultLeaseLockManager, tryWebLock, type LeaseLockManager } from '@builderforce/local-first/indexed-db';
import { reportLocalFirstFailure, type LocalFirstFailureSink } from '@/lib/localFirst/reportLocalFirstFailure';
import { MAX_PARSEABLE_BYTES } from '@/lib/officeFormats';
import { mediaRefusalKey, type BlobStore } from './blobStore';
import { CANVAS_OBJECT, type ObjectPayload } from './boardRecords';

/** Media ids are UUIDs, so no media id starts like this. Also a file name in OPFS: no separators. */
const RECEIPT_PREFIX = 'import-';
/** Counted apart, so a receipt never uses a workspace's media allowance. */
const RECEIPT_PARTITION = 'canvas-import';
/** A file whose reading takes the page down must not do so on every open of the board. */
export const MAX_IMPORT_RESUMES = 3;

const receiptId = (cardId: string): string => `${RECEIPT_PREFIX}${cardId}`;
const resumesMark = (cardId: string): string => `canvas-import-resumes:${cardId}`;

export interface ImportStores {
  store: LocalFirstStore;
  blobs: BlobStore;
}

/** `null`: this browser has no Web Locks. */
export type ImportLocks = LeaseLockManager | null;
const browserLocks = (): ImportLocks => defaultLeaseLockManager() ?? null;

export interface ImportClaim {
  cardId: string;
  /** Only the first call does anything: by the second, someone else may hold the card. */
  release(): void;
}

/** The cards this page holds the claim of. */
const heldHere = new Set<string>();

/** Take the one claim on a card's import, or `undefined` while anyone holds it (or without Web Locks). Never waits. */
export async function claimImport(cardId: string, locks: ImportLocks = browserLocks()): Promise<ImportClaim | undefined> {
  if (!locks) return undefined;
  const release = await tryWebLock(locks, `builderforce:canvas-import:${cardId}`);
  if (!release) return undefined;
  heldHere.add(cardId);
  let held = true;
  return {
    cardId,
    release: () => {
      if (!held) return;
      held = false;
      heldHere.delete(cardId);
      release();
    },
  };
}

/**
 * Keep a dropped file's bytes; false for a file larger than any the importer reads, which is expected and not a
 * failure. Any other refusal (`BlobQuotaError`: no room, or none left beside it for the board's own copy) throws.
 */
export async function keepImportBytes(blobs: BlobStore, cardId: string, file: File): Promise<boolean> {
  try {
    // A receipt is never uploaded, so the workspace's upload cap says nothing about it: what can be read can be kept.
    await blobs.put(receiptId(cardId), file, { partition: RECEIPT_PARTITION, reserveBytes: file.size, fileBytes: MAX_PARSEABLE_BYTES });
    return true;
  } catch (error) {
    if (mediaRefusalKey(error) !== 'tooLarge') throw error;
    return false;
  }
}

type StoredCard = 'missing' | 'deleted' | 'pending' | 'finished';

async function storedCard(store: LocalFirstStore, cardId: string): Promise<StoredCard> {
  const record = await store.read((tx) => tx.get<ObjectPayload>(CANVAS_OBJECT, cardId));
  if (!record) return 'missing';
  if (record.deletedAt) return 'deleted';
  return record.payload.content.importPending === true ? 'pending' : 'finished';
}

const resumesOf = async (store: LocalFirstStore, cardId: string): Promise<number> => Number(await store.read((tx) => tx.readMark(resumesMark(cardId))) ?? 0);

/**
 * Forget how often a card's import was resumed. The count is of runs that took the page down, so an import the
 * page itself gives up starts again from none.
 */
export async function forgetImportResumes(store: LocalFirstStore, cardId: string): Promise<void> {
  if (await resumesOf(store, cardId)) await store.transact((tx) => tx.setReadMark(resumesMark(cardId), undefined));
}

async function dropReceipt({ store, blobs }: ImportStores, cardId: string): Promise<void> {
  await blobs.delete(receiptId(cardId));
  await forgetImportResumes(store, cardId);
}

/**
 * The import has ended on screen: give the claim up, and the bytes with it, once the STORED card says so too.
 * Settles then with true, or with false as soon as `closed` aborts: the board is gone and with it whoever would
 * have saved the card, so the claim is given up and the bytes stay for a resume or the sweep to decide.
 * Never rejects (a failed read is reported, and leaves the bytes to the sweep).
 */
export function releaseWhenSaved(
  stores: ImportStores,
  claim: ImportClaim,
  report: LocalFirstFailureSink = reportLocalFirstFailure,
  closed?: AbortSignal,
): Promise<boolean> {
  return new Promise((resolve) => {
    let done = false;
    let checking = false;
    let changed = false;
    const finish = (settled: boolean): void => {
      if (done) return;
      done = true;
      unsubscribe();
      closed?.removeEventListener('abort', onClosed);
      claim.release();
      resolve(settled);
    };
    const onClosed = (): void => finish(false);
    const check = async (): Promise<void> => {
      changed = true;
      if (checking || done) return;
      checking = true;
      try {
        while (changed && !done) {
          changed = false;
          const card = await storedCard(stores.store, claim.cardId);
          if (card === 'finished') await dropReceipt(stores, claim.cardId);
          if (card === 'finished' || card === 'deleted') finish(true);
        }
      } catch (error) {
        report('importReceipts.settle', error);
        finish(true);
      } finally {
        checking = false;
      }
    };
    const unsubscribe = stores.store.subscribe(() => { void check(); });
    if (closed?.aborted) return finish(false);
    closed?.addEventListener('abort', onClosed);
    void check();
  });
}

export type InterruptedImport =
  | { kind: 'file'; file: File; claim: ImportClaim }
  /** Another tab is importing it, or its finished card has not reached this screen yet: ask again later. */
  | { kind: 'busy' }
  /** This device cannot finish it. */
  | { kind: 'unavailable' };

/** Claim a pending card's import and rebuild its file. The caller owns the claim of a `file` answer. */
export async function openInterruptedImport(
  stores: ImportStores,
  card: { id: string; fileName: string; mimeType: string },
  locks: ImportLocks = browserLocks(),
): Promise<InterruptedImport> {
  // Held by this very page: its import has ended and the save is pending, so there is nothing left to resume.
  if (!locks || heldHere.has(card.id)) return { kind: 'unavailable' };
  const claim = await claimImport(card.id, locks);
  if (!claim) return { kind: 'busy' };
  let handedOver = false;
  try {
    // Read AFTER the claim: the tab that held it may just have saved the finished card.
    if (await storedCard(stores.store, card.id) !== 'pending') return { kind: 'busy' };
    const bytes = await stores.blobs.get(receiptId(card.id));
    if (!bytes) return { kind: 'unavailable' };
    const allowed = await stores.store.transact(async (tx) => {
      const mark = resumesMark(card.id);
      const resumes = Number(await tx.readMark(mark) ?? 0);
      if (resumes >= MAX_IMPORT_RESUMES) return false;
      await tx.setReadMark(mark, String(resumes + 1));
      return true;
    });
    if (!allowed) return { kind: 'unavailable' };
    // COPIED: a large receipt is a file on disk, and a `File` made over it stops being readable once the receipt is
    // dropped, while the page goes on showing the imported picture or video from an object URL.
    const file = new File([await bytes.arrayBuffer()], card.fileName, { type: card.mimeType });
    handedOver = true;
    return { kind: 'file', file, claim };
  } finally {
    if (!handedOver) claim.release();
  }
}

/** Whether a resume may still want a card's receipt: it is pending, and has not used its resumes up. */
const isWanted = async (store: LocalFirstStore, cardId: string): Promise<boolean> =>
  await storedCard(store, cardId) === 'pending' && await resumesOf(store, cardId) < MAX_IMPORT_RESUMES;

/**
 * Delete the receipts nothing will resume (a deleted card, a page that closed early, a file that took the page
 * down too often). Reads the receipts' keys only.
 */
export async function sweepImportReceipts(stores: ImportStores, locks: ImportLocks = browserLocks()): Promise<string[]> {
  const swept: string[] = [];
  for (const id of await stores.blobs.ids(RECEIPT_PREFIX)) {
    const cardId = id.slice(RECEIPT_PREFIX.length);
    if (await isWanted(stores.store, cardId)) continue;
    // A drop whose stub is not saved yet has no record either, and a last resume may be running: its tab holds the claim.
    const claim = await claimImport(cardId, locks);
    if (!claim) continue;
    try {
      if (await isWanted(stores.store, cardId)) continue;
      await dropReceipt(stores, cardId);
      swept.push(cardId);
    } finally {
      claim.release();
    }
  }
  return swept;
}

/**
 * The media id of bytes an import stores for a card. Derived from the card and the bytes, so an import that
 * runs a second time names the media of the first run again instead of leaving it behind.
 */
export async function importMediaId(cardId: string, file: File): Promise<string> {
  return stableEntityId(`canvas-import-media:${cardId}:${file.name}:${await sha256Hex(await file.arrayBuffer())}`);
}
