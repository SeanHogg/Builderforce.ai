// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { UNBOUND_DESTINATION } from '@builderforce/local-first';
import { CANVAS_MEDIA, CANVAS_OBJECT } from './boardRecords';
import { ACCOUNT, AT, uuid } from './boardTestkit';
import { countHeldBack, heldBackRowsOf, mediaAwaitingUpload, unuploadedMediaIn } from './heldBackRows';
import { importingBoard } from './heldBackTestkit';

const open: Array<{ close(): void }> = [];
afterEach(() => { for (const handle of open.splice(0)) handle.close(); });

async function boardWithPicture() {
  const kit = await importingBoard({ maxAttempts: 1 });
  open.push(kit);
  const picture = await kit.attach('figure.png');
  await kit.writeCard({ markdown: `![Figure](${picture.url})` });
  const heldBack = (boardId = kit.boardId) => kit.store.read(async (tx) => (await heldBackRowsOf(tx, boardId)).map((row) => row.id));
  return { ...kit, picture, heldBack };
}

describe('rows held back for their media', () => {
  it('finds the row that names the media, and only it', async () => {
    const { store, boardId, cardId, picture, heldBack } = await boardWithPicture();
    expect(await heldBack()).toEqual([cardId]);
    expect(await heldBack(uuid())).toEqual([]);
    expect([...await store.read(mediaAwaitingUpload)]).toEqual([picture.mediaId]);
    expect(await store.read((tx) => unuploadedMediaIn(tx, { url: picture.url, other: `media:${uuid()}` }))).toEqual([picture.mediaId]);
    expect(await store.read((tx) => countHeldBack(tx, boardId, ACCOUNT))).toBe(1);
    expect(await store.read((tx) => countHeldBack(tx, boardId, { ...ACCOUNT, accountId: 'account-2' }))).toBe(0);
  });

  it('counts media whose upload failed, and not media that is uploaded', async () => {
    const { cardId, picture, queue, refusedFiles, heldBack } = await boardWithPicture();
    refusedFiles.add('figure.png');
    await queue.drain();
    expect(await heldBack()).toEqual([cardId]);
    refusedFiles.clear();
    await queue.retry(picture.mediaId);
    expect(await heldBack()).toEqual([]);
  });

  it('owes a server nothing for a board that is on this device only', async () => {
    const kit = await importingBoard({ destination: UNBOUND_DESTINATION });
    open.push(kit);
    await kit.writeCard({ markdown: `![Figure](${(await kit.attach('figure.png')).url})` });
    expect((await kit.store.read((tx) => heldBackRowsOf(tx, kit.boardId))).map((row) => row.id)).toEqual([kit.cardId]);
    expect(await kit.store.read((tx) => countHeldBack(tx, kit.boardId, UNBOUND_DESTINATION))).toBe(0);
  });

  it('leaves out a deleted card, and media that was deleted', async () => {
    const card = await boardWithPicture();
    const picture = await boardWithPicture();
    const remove = (kit: typeof card, entityType: typeof CANVAS_OBJECT | typeof CANVAS_MEDIA, id: string) => kit.store.transact(async (tx) => {
      const row = (await tx.get(entityType, id))!;
      await tx.put({ ...row, version: row.version + 1, deletedAt: AT }, row.version);
    });
    await remove(card, CANVAS_OBJECT, card.cardId);
    await remove(picture, CANVAS_MEDIA, picture.picture.mediaId);
    expect(await card.heldBack()).toEqual([]);
    expect(await picture.heldBack()).toEqual([]);
  });

  it('reads no row of the board when no media waits', async () => {
    const { store, boardId } = await boardWithPicture();
    await store.read(async (tx) => {
      const get = vi.spyOn(tx, 'get');
      const scan = vi.spyOn(tx, 'scan');
      expect(await heldBackRowsOf(tx, boardId, new Set())).toEqual([]);
      expect(get).not.toHaveBeenCalled();
      expect(scan).not.toHaveBeenCalled();
    });
  });
});
