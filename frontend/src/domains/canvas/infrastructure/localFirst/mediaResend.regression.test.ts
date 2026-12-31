// @vitest-environment jsdom
/** A manifest the server refused is sent once more when the device starts, and its card follows. */
import { indexedDB } from 'fake-indexeddb';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { countPending } from '@builderforce/local-first';
import { commitBoardDiff, createBoard } from './boardCommit';
import { attachBoardMedia } from './boardMedia';
import { readBoard } from './boardReplica';
import { CANVAS_MEDIA, CANVAS_OBJECT } from './boardRecords';
import { ACCOUNT, AT, boardOf, openTestBlobs, openTestStore, testContext, uuid } from './boardTestkit';
import { MEDIA_REFUSED, mediaResendKey, resendRefusedMedia } from './mediaResend';
import { createMediaUploadQueue } from './mediaUploadQueue';

const open: Array<{ close(): void }> = [];
afterEach(() => { for (const handle of open.splice(0)) handle.close(); });

/** A saved board, `pictures` dropped on it and uploaded, each manifest refused with `reason`: every card waits. */
async function refusedPictures(pictures = 1, reason = MEDIA_REFUSED) {
  const db = `resend-${uuid()}`;
  const store = openTestStore(indexedDB, db);
  const blobs = openTestBlobs(indexedDB, `${db}-blobs`);
  open.push(store, blobs);
  const ctx = testContext(store);
  const boardId = uuid();
  await createBoard(ctx, { boardId, destination: ACCOUNT, header: { title: 'Board' }, board: boardOf([]) });
  const mediaIds: string[] = [];
  const cards = [];
  for (let n = 0; n < pictures; n += 1) {
    const media = await attachBoardMedia(ctx, blobs, { boardId, file: new Blob([new Uint8Array([n])], { type: 'image/png' }), name: `p${n}.png` });
    mediaIds.push(media.mediaId);
    cards.push({ id: uuid(), type: 'creation' as const, position: { x: n, y: 0 }, data: { kind: 'image' as const, title: 'Photo', url: media.url } });
  }
  await commitBoardDiff(ctx, boardId, (await readBoard(store, boardId))!.board, boardOf(cards));
  await createMediaUploadQueue({ ctx, blobs, activeTenantId: () => 'tenant-1', upload: async () => ({ url: 'https://files.example/p', storageKey: '7/private/media/p.png' }) }).drain();
  await store.transact(async (tx) => {
    for (const event of await tx.pending()) {
      if (event.clientEntityId === boardId) {
        await tx.putMapping({ destination: ACCOUNT, entityType: event.entityType, clientEntityId: boardId, serverId: boardId, serverVersion: 1 });
        await tx.acknowledge([event.eventId]);
      } else if (event.entityType === CANVAS_MEDIA) await tx.deadLetter(event.eventId, reason, AT);
    }
  });
  const owed = () => store.read((tx) => countPending(tx, ACCOUNT));
  const live = async () => (await store.read((tx) => tx.pending())).filter((event) => event.entityType === CANVAS_MEDIA && !event.deadLetter);
  return { store, mediaIds, owed, live };
}

describe('sending refused media again', () => {
  it('regression: queues one fresh create, which releases the card that waits on it', async () => {
    const { store, mediaIds: [mediaId], owed, live } = await refusedPictures();
    expect(await owed()).toBe(0);
    expect(await resendRefusedMedia(store)).toEqual([mediaId]);
    expect(await live()).toMatchObject([{
      operation: 'create', clientEntityId: mediaId, idempotencyKey: mediaResendKey(mediaId!),
      payload: { mimeType: 'image/png', status: 'uploaded', storageKey: '7/private/media/p.png' },
    }]);
    expect((await live())[0]!.payload).not.toHaveProperty('attempts');
    // The manifest and its card.
    expect(await owed()).toBe(2);
    expect((await store.read((tx) => tx.pending())).filter((event) => event.entityType === CANVAS_OBJECT)).toHaveLength(1);
  });

  it('does it once per row: not while the first waits, nor after it is refused again', async () => {
    const { store, owed, live } = await refusedPictures();
    await resendRefusedMedia(store);
    expect(await resendRefusedMedia(store)).toEqual([]);
    const [again] = await live();
    await store.transact((tx) => tx.deadLetter(again!.eventId, MEDIA_REFUSED, AT));
    expect(await resendRefusedMedia(store)).toEqual([]);
    expect(await owed()).toBe(0);
  });

  it('leaves alone a manifest refused for another reason, one the server holds, and one deleted here', async () => {
    const other = await refusedPictures(1, 'canvas_board_forbidden');
    expect(await resendRefusedMedia(other.store)).toEqual([]);

    const { store, mediaIds: [held, gone] } = await refusedPictures(2);
    await store.transact(async (tx) => {
      await tx.putMapping({ destination: ACCOUNT, entityType: CANVAS_MEDIA, clientEntityId: held!, serverId: held!, serverVersion: 1 });
      const media = (await tx.get(CANVAS_MEDIA, gone!))!;
      await tx.put({ ...media, version: media.version + 1, deletedAt: AT }, media.version);
    });
    expect(await resendRefusedMedia(store)).toEqual([]);
  });

  it('regression: a start with nothing to send again writes nothing', async () => {
    const { store } = await refusedPictures(1, 'canvas_board_forbidden');
    const transact = vi.spyOn(store, 'transact');
    expect(await resendRefusedMedia(store)).toEqual([]);
    expect(transact).not.toHaveBeenCalled();
  });

  it('takes a bounded number per start, and the rest on the next', async () => {
    const { store, mediaIds } = await refusedPictures(3);
    const first = await resendRefusedMedia(store, 2);
    expect(first).toHaveLength(2);
    expect([...first, ...await resendRefusedMedia(store, 2)].sort()).toEqual([...mediaIds].sort());
    expect(await resendRefusedMedia(store, 2)).toEqual([]);
  });
});
