// @vitest-environment jsdom
import { indexedDB } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BlobQuotaError, type BlobRefusal } from '@/domains/canvas/infrastructure/localFirst/blobStore';
import { openTestBlobs, openTestLocks, openTestStore, uuid } from '@/domains/canvas/infrastructure/localFirst/boardTestkit';

const { runtime, report } = vi.hoisted(() => ({ runtime: { current: undefined as unknown }, report: vi.fn() }));
vi.mock('@/lib/localFirst/studioRuntime', () => ({ getStudioRuntime: async () => runtime.current }));
vi.mock('@/lib/localFirst/reportLocalFirstFailure', () => ({ reportLocalFirstFailure: report }));

import { holdImport } from './canvasImportReceipt';

let store: ReturnType<typeof openTestStore>;
let blobs: ReturnType<typeof openTestBlobs>;
let locks: ReturnType<typeof openTestLocks>;
let board: AbortController;
let cardId: string;
const file = () => new File(['Hello'], 'notes.txt');
const settle = () => new Promise((resolve) => { setTimeout(resolve, 40); });
const refusing = (reason: BlobRefusal) => { runtime.current = { store, blobs: { ...blobs, put: async () => { throw new BlobQuotaError(reason); } } }; };

beforeEach(() => {
  cardId = uuid();
  store = openTestStore(indexedDB, `hold-${cardId}`);
  blobs = openTestBlobs(indexedDB, `hold-${cardId}-blobs`);
  locks = openTestLocks();
  board = new AbortController();
  runtime.current = { store, blobs };
  Object.defineProperty(navigator, 'locks', { configurable: true, value: locks });
});
afterEach(() => {
  Reflect.deleteProperty(navigator, 'locks');
  store.close();
  blobs.close();
  report.mockClear();
});

describe('holdImport', () => {
  it('regression: is given up when its board closes, even before the bytes are kept: the card is free and the bytes stay', async () => {
    const hold = holdImport(cardId, file(), board.signal);
    board.abort();
    await vi.waitFor(() => expect(hold.givenUp.aborted).toBe(true));
    await vi.waitFor(() => expect(locks.held.size).toBe(0));
    expect(await blobs.ids('import-')).toEqual([`import-${cardId}`]);
  });

  it('is given up while it waits for the save, too', async () => {
    const hold = holdImport(cardId, file(), board.signal);
    hold.ended();
    await settle();
    expect(locks.held.size).toBe(1);
    board.abort();
    await vi.waitFor(() => expect(hold.givenUp.aborted).toBe(true));
    await vi.waitFor(() => expect(locks.held.size).toBe(0));
    expect(await blobs.ids('import-')).toHaveLength(1);
  });

  it('goes on after its board closed when its bytes could not be kept, and frees the card at the end', async () => {
    refusing('storage-full');
    const hold = holdImport(cardId, file(), board.signal);
    board.abort();
    await settle();
    expect(hold.givenUp.aborted).toBe(false);
    expect(locks.held.size).toBe(1);
    hold.ended();
    await vi.waitFor(() => expect(locks.held.size).toBe(0));
    expect(report).toHaveBeenCalledWith('canvasImportReceipt.keep', expect.any(BlobQuotaError));
  });

  it('regression: a file too large to keep is expected, not reported', async () => {
    refusing('file-too-large');
    holdImport(cardId, file(), board.signal);
    await settle();
    expect(report).not.toHaveBeenCalled();
  });
});
