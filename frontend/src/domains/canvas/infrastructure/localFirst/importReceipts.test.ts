// @vitest-environment jsdom
import { indexedDB } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UNBOUND_DESTINATION } from '@builderforce/local-first';
import type { CanvasObject } from '../../domain/canvasObject';
import { attachBoardMedia } from './boardMedia';
import { commitBoardDiff, createBoard } from './boardCommit';
import { readBoard } from './boardReplica';
import { boardOf, openTestBlobs, openTestLocks, openTestStore, testContext, uuid } from './boardTestkit';
import { MAX_PARSEABLE_BYTES } from '@/lib/officeFormats';
import { createBlobStore } from './blobStore';
import {
  claimImport, forgetImportResumes, importMediaId, keepImportBytes, MAX_IMPORT_RESUMES, openInterruptedImport, releaseWhenSaved, sweepImportReceipts,
} from './importReceipts';

const pending = (id: string): CanvasObject => ({
  id, type: 'creation', position: { x: 0, y: 0 }, data: { kind: 'file', title: 'notes.txt', fileName: 'notes.txt', importPending: true },
});
const finished = (id: string): CanvasObject => ({ ...pending(id), data: { kind: 'document', title: 'notes.txt', markdown: 'Hello', importPending: false } });
const notes = () => new File(['Hello'], 'notes.txt', { type: 'text/plain' });
const asked = (id: string) => ({ id, fileName: 'notes.txt', mimeType: 'text/plain' });

function setup() {
  const name = `import-receipts-${uuid()}`;
  const store = openTestStore(indexedDB, name);
  const blobs = openTestBlobs(indexedDB, `${name}-blobs`);
  return { store, blobs, ctx: testContext(store), locks: openTestLocks(), boardId: uuid(), cardId: uuid() };
}

let env: ReturnType<typeof setup>;
beforeEach(async () => {
  env = setup();
  await createBoard(env.ctx, { boardId: env.boardId, destination: UNBOUND_DESTINATION, header: { title: 'Board' }, board: boardOf([pending(env.cardId)]) });
});
afterEach(() => { env.store.close(); env.blobs.close(); });

const held = async () => (await env.blobs.ids('import-')).length;
/** A lock that was given up is free a moment later, here as in a browser. */
const freed = () => new Promise((resolve) => { setTimeout(resolve, 0); });
const save = (next: CanvasObject[]) => commitBoardDiff(env.ctx, env.boardId, boardOf([pending(env.cardId)]), boardOf(next));

describe('an interrupted import', () => {
  it('gives back the file that was dropped, once, while its claim is held', async () => {
    await keepImportBytes(env.blobs, env.cardId, notes());
    const opened = await openInterruptedImport(env, asked(env.cardId), env.locks);
    if (opened.kind !== 'file') throw new Error(opened.kind);
    expect(opened.file).toMatchObject({ name: 'notes.txt', type: 'text/plain' });
    expect(await opened.file.text()).toBe('Hello');
    expect((await openInterruptedImport(env, asked(env.cardId), env.locks)).kind).toBe('unavailable');
    opened.claim.release();
  });

  it('keeps the empty type of a file that had none', async () => {
    await keepImportBytes(env.blobs, env.cardId, new File(['x'], 'data.bin'));
    const opened = await openInterruptedImport(env, { id: env.cardId, fileName: 'data.bin', mimeType: '' }, env.locks);
    expect(opened).toMatchObject({ kind: 'file', file: { type: '' } });
  });

  it('waits while another tab holds the card', async () => {
    await keepImportBytes(env.blobs, env.cardId, notes());
    env.locks.held.add(`builderforce:canvas-import:${env.cardId}`);
    expect(await openInterruptedImport(env, asked(env.cardId), env.locks)).toEqual({ kind: 'busy' });
  });

  it('is not run again over a card another tab has just finished', async () => {
    await keepImportBytes(env.blobs, env.cardId, notes());
    await save([finished(env.cardId)]);
    expect(await openInterruptedImport(env, asked(env.cardId), env.locks)).toEqual({ kind: 'busy' });
    await freed();
    expect(env.locks.held.size).toBe(0);
  });

  it('cannot run without the bytes, or without Web Locks', async () => {
    expect(await openInterruptedImport(env, asked(env.cardId), env.locks)).toEqual({ kind: 'unavailable' });
    await freed();
    expect(env.locks.held.size).toBe(0);
    await keepImportBytes(env.blobs, env.cardId, notes());
    expect(await openInterruptedImport(env, asked(env.cardId), null)).toEqual({ kind: 'unavailable' });
    expect(await claimImport(env.cardId, null)).toBeUndefined();
  });

  it('stops being tried after a few interrupted runs', async () => {
    await keepImportBytes(env.blobs, env.cardId, notes());
    for (let run = 0; run < MAX_IMPORT_RESUMES; run += 1) {
      const opened = await openInterruptedImport(env, asked(env.cardId), env.locks);
      if (opened.kind !== 'file') throw new Error(opened.kind);
      opened.claim.release();
      await freed();
    }
    expect(await openInterruptedImport(env, asked(env.cardId), env.locks)).toEqual({ kind: 'unavailable' });
  });
});

describe('the kept bytes', () => {
  it('stay, with the claim, until the stored card is finished', async () => {
    const claim = (await claimImport(env.cardId, env.locks))!;
    await keepImportBytes(env.blobs, env.cardId, notes());
    let settled = false;
    const released = releaseWhenSaved(env, claim).then(() => { settled = true; });
    // Another write of the store is not this card's save.
    await env.store.transact((tx) => tx.setReadMark('other', 'x'));
    await new Promise((resolve) => { setTimeout(resolve, 20); });
    expect(settled).toBe(false);
    expect(await held()).toBe(1);
    expect(env.locks.held.size).toBe(1);

    await save([finished(env.cardId)]);
    await released;
    expect(await held()).toBe(0);
    expect(env.locks.held.size).toBe(0);
  });

  it('of a deleted card are left for the sweep, so an undo can still resume it', async () => {
    const claim = (await claimImport(env.cardId, env.locks))!;
    await keepImportBytes(env.blobs, env.cardId, notes());
    await save([]);
    await releaseWhenSaved(env, claim);
    await freed();
    expect(env.locks.held.size).toBe(0);
    expect(await held()).toBe(1);
    expect(await sweepImportReceipts(env, env.locks)).toEqual([env.cardId]);
    expect(await held()).toBe(0);
  });

  it('a failed check is reported and gives the claim up', async () => {
    const claim = (await claimImport(env.cardId, env.locks))!;
    const report = vi.fn();
    const store = { ...env.store, subscribe: () => () => undefined, read: async () => { throw new Error('store_gone'); } } as unknown as typeof env.store;
    await releaseWhenSaved({ store, blobs: env.blobs }, claim, report);
    expect(report).toHaveBeenCalledWith('importReceipts.settle', expect.any(Error));
    await freed();
    expect(env.locks.held.size).toBe(0);
  });

  it('are swept only when no pending card and no tab needs them', async () => {
    const [unsaved, crashed] = [uuid(), uuid()];
    for (const id of [env.cardId, unsaved, crashed]) await keepImportBytes(env.blobs, id, notes());
    env.locks.held.add(`builderforce:canvas-import:${unsaved}`);
    await env.blobs.put(uuid(), new Blob(['media']));
    expect(await sweepImportReceipts(env, env.locks)).toEqual([crashed]);
    expect(await env.blobs.ids('import-')).toEqual(expect.arrayContaining([`import-${env.cardId}`, `import-${unsaved}`]));
    expect(await env.blobs.usage()).toBe('Hello'.length * 2 + 'media'.length);
  });

  it('are never board media: no manifest names them', async () => {
    await keepImportBytes(env.blobs, env.cardId, notes());
    expect((await readBoard(env.store, env.boardId))!.media).toEqual([]);
  });
});

describe('an import whose board has closed', () => {
  it('regression: gives the claim up at once and leaves the bytes to a resume', async () => {
    const claim = (await claimImport(env.cardId, env.locks))!;
    await keepImportBytes(env.blobs, env.cardId, notes());
    const board = new AbortController();
    const released = releaseWhenSaved(env, claim, vi.fn(), board.signal);
    board.abort();
    expect(await released).toBe(false);
    await freed();
    expect(env.locks.held.size).toBe(0);
    expect(await held()).toBe(1);

    const opened = await openInterruptedImport(env, asked(env.cardId), env.locks);
    if (opened.kind !== 'file') throw new Error(opened.kind);
    // The closed board's claim is spent: giving it up again does not free the card under the new import.
    claim.release();
    expect((await openInterruptedImport(env, asked(env.cardId), env.locks)).kind).toBe('unavailable');
    expect(env.locks.held.size).toBe(1);
    opened.claim.release();
  });

  it('starts counting its resumes from none again', async () => {
    await keepImportBytes(env.blobs, env.cardId, notes());
    for (let run = 0; run < MAX_IMPORT_RESUMES + 1; run += 1) {
      const opened = await openInterruptedImport(env, asked(env.cardId), env.locks);
      if (opened.kind !== 'file') throw new Error(opened.kind);
      await forgetImportResumes(env.store, env.cardId);
      opened.claim.release();
      await freed();
    }
  });
});

describe('a receipt on disk', () => {
  it('regression: the resumed file can still be read once its receipt is gone', async () => {
    const entries = new Map<string, Blob>();
    /** A file on disk, as a browser hands it out: only reading it NOW gives its bytes; anything made over it holds none of them. */
    const onDisk = (name: string) => Object.assign(new Blob(['']), {
      arrayBuffer: async () => {
        const entry = entries.get(name);
        if (!entry) throw Object.assign(new Error('gone'), { name: 'NotFoundError' });
        return entry.arrayBuffer();
      },
    });
    const blobs = createBlobStore({
      indexedDB, dbName: `receipts-disk-${uuid()}`, opfsThresholdBytes: 1, estimate: async () => undefined, hash: async () => 'hash',
      opfs: {
        getFileHandle: async (name) => ({
          createWritable: async () => ({ write: async (data) => { entries.set(name, data); }, close: async () => undefined }),
          getFile: async () => onDisk(name),
        }),
        removeEntry: async (name) => { entries.delete(name); },
      },
    });
    await keepImportBytes(blobs, env.cardId, notes());
    expect(entries.size).toBe(1);
    const opened = await openInterruptedImport({ store: env.store, blobs }, asked(env.cardId), env.locks);
    if (opened.kind !== 'file') throw new Error(opened.kind);
    await save([finished(env.cardId)]);
    await releaseWhenSaved({ store: env.store, blobs }, opened.claim);
    expect(entries.size).toBe(0);
    expect(await opened.file.text()).toBe('Hello');
    blobs.close();
  });
});

describe('which files are kept', () => {
  const capped = (quota?: number) => createBlobStore({
    indexedDB, dbName: `receipts-caps-${uuid()}`, opfs: null, hash: async () => 'hash',
    estimate: async () => (quota === undefined ? undefined : { quota, usage: 0 }),
    caps: { fileBytes: 2, videoBytes: 2, partitionBytes: 100 },
  });

  it('regression: one over the upload cap is, up to the size the importer reads', async () => {
    const blobs = capped();
    expect(await keepImportBytes(blobs, env.cardId, notes())).toBe(true);
    expect(await blobs.ids('import-')).toHaveLength(1);
    const huge = Object.defineProperty(notes(), 'size', { value: MAX_PARSEABLE_BYTES + 1 });
    expect(await keepImportBytes(blobs, uuid(), huge)).toBe(false);
    expect(await blobs.ids('import-')).toHaveLength(1);
    blobs.close();
  });

  it('a full device still refuses', async () => {
    const blobs = capped(6);
    await expect(keepImportBytes(blobs, env.cardId, notes())).rejects.toMatchObject({ reason: 'storage-full' });
    blobs.close();
  });

  it('regression: a pending card that used its resumes up is swept', async () => {
    await keepImportBytes(env.blobs, env.cardId, notes());
    for (let run = 0; run < MAX_IMPORT_RESUMES; run += 1) {
      expect(await sweepImportReceipts(env, env.locks)).toEqual([]);
      const opened = await openInterruptedImport(env, asked(env.cardId), env.locks);
      if (opened.kind !== 'file') throw new Error(opened.kind);
      // The last resume may be the one that works: its bytes stay while it runs.
      expect(await sweepImportReceipts(env, env.locks)).toEqual([]);
      opened.claim.release();
    }
    expect(await sweepImportReceipts(env, env.locks)).toEqual([env.cardId]);
    expect(await held()).toBe(0);
  });
});

describe('the media an import stores', () => {
  it('is named by the card and the bytes', async () => {
    const id = await importMediaId(env.cardId, notes());
    expect(await importMediaId(env.cardId, notes())).toBe(id);
    expect(await importMediaId(uuid(), notes())).not.toBe(id);
    expect(await importMediaId(env.cardId, new File(['Other'], 'notes.txt'))).not.toBe(id);
  });

  it('regression: a second run reuses the first run\'s media instead of adding another', async () => {
    const input = { boardId: env.boardId, file: notes(), name: 'notes.txt', mediaId: await importMediaId(env.cardId, notes()) };
    const [first, twin] = await Promise.all([attachBoardMedia(env.ctx, env.blobs, input), attachBoardMedia(env.ctx, env.blobs, input)]);
    const again = await attachBoardMedia(env.ctx, env.blobs, input);
    expect([twin, again]).toEqual([first, first]);
    const { media } = (await readBoard(env.store, env.boardId))!;
    expect(media).toHaveLength(1);
    expect(media[0]!.version).toBe(1);
  });
});
