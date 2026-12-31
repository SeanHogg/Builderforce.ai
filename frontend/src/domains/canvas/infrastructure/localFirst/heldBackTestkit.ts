/**
 * TEST KIT for a card held back for its media: one device over the real test store and blob store, the fake
 * board server, the real driver and the real upload queue. The card starts as the stub an import leaves
 * (accepted by the server when the board is bound), and the test decides what happens to it and when.
 */

import { indexedDB } from 'fake-indexeddb';
import { createPlatformPolicy, type EntityDestination } from '@builderforce/local-first';
import { createWebSyncDriver } from '@/lib/localFirst/webSyncDriver';
import { createWebSyncLease } from '@/lib/localFirst/webSyncLease';
import type { CanvasObject } from '../../domain/canvasObject';
import { commitBoardDiff, createBoard } from './boardCommit';
import { attachBoardMedia } from './boardMedia';
import { CANVAS_OBJECT, type ObjectPayload } from './boardRecords';
import { readBoard } from './boardReplica';
import { ACCOUNT, boardOf, createFakeBoardServer, openTestBlobs, openTestStore, sticky, testContext, uuid } from './boardTestkit';
import { createMediaUploadQueue } from './mediaUploadQueue';

export const uploadedUrl = (name: string): string => `https://files.example/api/brain/uploads/${name}`;

export async function importingBoard(options: { destination?: EntityDestination; maxAttempts?: number } = {}) {
  const server = createFakeBoardServer();
  const db = `held-back-${uuid()}`;
  const store = openTestStore(indexedDB, db);
  const blobs = openTestBlobs(indexedDB, `${db}-blobs`);
  const ctx = testContext(store);
  const [boardId, cardId, noteId] = [uuid(), uuid(), uuid()];
  const stub: CanvasObject = { id: cardId, type: 'creation', position: { x: 0, y: 0 }, data: { kind: 'document', title: 'report.docx' } };
  await createBoard(ctx, { boardId, destination: options.destination ?? ACCOUNT, header: { title: 'Board' }, board: boardOf([stub, sticky(noteId, 300)]) });

  const driver = createWebSyncDriver({
    store, deviceId: 'device-a', destination: () => ACCOUNT, policy: createPlatformPolicy({ synchronize: true }),
    fetch: server.fetch, baseUrl: 'https://api.example', headers: {}, lease: createWebSyncLease({ deviceId: 'device-a', locks: null }),
    events: new EventTarget(), debounceMs: 0, report: () => undefined,
  });
  await driver.syncNow();

  /** The files whose upload does not go through. */
  const refusedFiles = new Set<string>();
  const queue = createMediaUploadQueue({
    ctx, blobs, activeTenantId: () => 'tenant-1', report: () => undefined,
    ...(options.maxAttempts !== undefined ? { maxAttempts: options.maxAttempts } : {}),
    upload: async (file) => (refusedFiles.has(file.name) ? null : { url: uploadedUrl(file.name), storageKey: `tenant-1/${file.name}` }),
  });

  return {
    server, store, blobs, ctx, boardId, cardId, noteId, driver, queue, refusedFiles,
    /** Bytes for the board, not uploaded yet. */
    attach: (name: string) => attachBoardMedia(ctx, blobs, { boardId, file: new Blob([new TextEncoder().encode(name)], { type: 'image/png' }), name }),
    /** One autosave that changes the card's own fields. */
    async writeCard(data: Record<string, unknown>): Promise<void> {
      const { board } = (await readBoard(store, boardId))!;
      const next = board.nodes.map((node) => (node.id === cardId ? { ...node, data: { ...node.data, ...data } as CanvasObject['data'] } : node));
      await commitBoardDiff(ctx, boardId, board, boardOf(next, board.edges));
    },
    /** The card's fields as this device holds them. */
    card: async () => (await readBoard(store, boardId))!.board.nodes.find((node) => node.id === cardId)?.data,
    /** The card's fields as the server holds them. */
    serverCard: () => (server.entity(CANVAS_OBJECT, cardId)!.payload as ObjectPayload).content,
    /** The card's events waiting to be sent. */
    cardEvents: async () => (await store.read((tx) => tx.pending())).filter((event) => event.clientEntityId === cardId && !event.deadLetter),
    close(): void {
      driver.stop();
      store.close();
      blobs.close();
    },
  };
}
