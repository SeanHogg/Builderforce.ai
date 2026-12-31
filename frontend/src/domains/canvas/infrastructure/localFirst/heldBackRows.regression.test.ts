// @vitest-environment jsdom
/**
 * A card whose media is not uploaded yet has no journal event, and is still this device's unsent work: nothing the
 * server says replaces or removes it, and what another writer did to it meanwhile is asked, never decided silently.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { UNBOUND_DESTINATION } from '@builderforce/local-first';
import type { CanvasObject } from '../../domain/canvasObject';
import { bindBoardToAccount } from './boardBind';
import { appendTimelineMessage, commitBoardDiff } from './boardCommit';
import { attachBoardMedia } from './boardMedia';
import { captureBoardConflicts, listBoardConflicts, resolveBoardConflict } from './boardConflicts';
import { reconcileBoard } from './boardOpen';
import { CANVAS_MEDIA, CANVAS_OBJECT, CANVAS_TIMELINE, type ObjectPayload } from './boardRecords';
import { hasPendingFor, ingestFromServer, pendingIdsOf, readBoard } from './boardReplica';
import { boardOwed, countBoardOwed } from './boardSyncOutcome';
import { ACCOUNT, AT, boardOf, sticky, uuid } from './boardTestkit';
import { importingBoard, uploadedUrl } from './heldBackTestkit';
import { listBoardMediaIssues } from './mediaUploadStatus';

const open: Array<{ close(): void }> = [];
afterEach(() => { for (const handle of open.splice(0)) handle.close(); });

/** The kit's board with its card finished: its picture is on this device only. */
async function finishedCard(options?: Parameters<typeof importingBoard>[0]) {
  const kit = await importingBoard(options);
  open.push(kit);
  const media = await kit.attach('figure.png');
  const markdown = `![Figure](${media.url})`;
  await kit.writeCard({ title: 'Report', markdown });
  return { ...kit, media, markdown };
}

describe('a card finished before its media is uploaded', () => {
  it('regression: keeps its content when the server\'s stub is read in, and is sent once the upload finishes', async () => {
    const { server, store, boardId, card, serverCard, cardEvents, queue, driver, markdown } = await finishedCard();
    expect(await cardEvents()).toEqual([]);

    const read = await ingestFromServer(store, server.snapshot(boardId), ACCOUNT, { replaceMissing: true });
    expect(read).toMatchObject({ skippedPending: 1, removed: 0 });
    expect(await card()).toMatchObject({ title: 'Report', markdown });

    await queue.drain();
    expect(await cardEvents()).toMatchObject([{ operation: 'update', baseVersion: 1 }]);
    expect((await driver.syncNow()).pending).toBe(0);
    expect(serverCard()).toMatchObject({ title: 'Report', markdown: `![Figure](${uploadedUrl('figure.png')})` });
    expect(await listBoardConflicts(store, boardId)).toEqual([]);
  });

  it('counts as unsent work of its board until it is sent', async () => {
    const { store, boardId, cardId, queue, driver } = await finishedCard();
    expect([...await pendingIdsOf(store, boardId)]).toEqual([cardId]);
    expect(await hasPendingFor(store, boardId)).toBe(true);
    expect(await boardOwed(store, boardId, ACCOUNT)).toEqual({ events: 0, heldBack: 1 });
    expect(await countBoardOwed(store, boardId, { ...ACCOUNT, tenantId: 'tenant-2' })).toBe(0);
    await queue.drain();
    await driver.syncNow();
    expect(await hasPendingFor(store, boardId)).toBe(false);
    expect(await countBoardOwed(store, boardId, ACCOUNT)).toBe(0);
  });

  it('regression: stays when a complete snapshot no longer lists it, and the deletion is asked about once it is sent', async () => {
    const { server, store, boardId, cardId, card, queue, driver, markdown } = await finishedCard();
    server.collaboratorDeleteObject(boardId, cardId);
    expect(await ingestFromServer(store, server.snapshot(boardId), ACCOUNT, { replaceMissing: true })).toMatchObject({ removed: 0 });
    expect(await card()).toMatchObject({ markdown });

    await queue.drain();
    await driver.syncNow();
    await captureBoardConflicts(store, server.snapshot(boardId));
    expect(await listBoardConflicts(store, boardId)).toMatchObject([{ clientEntityId: cardId, reason: 'edit_vs_remote_delete' }]);
    expect((await card())?.title).toBe('Report');
  });

  it('regression: another writer\'s change of the same card is a question, and neither side is lost', async () => {
    const { server, store, ctx, boardId, cardId, card, serverCard, queue, driver } = await finishedCard();
    server.collaboratorEdit(boardId, cardId, { title: 'Theirs' });
    await ingestFromServer(store, server.snapshot(boardId), ACCOUNT, { replaceMissing: true });
    expect((await card())?.title).toBe('Report');
    // The device still only knows the version its card was made from.
    expect((await store.read((tx) => tx.mapping(CANVAS_OBJECT, cardId, ACCOUNT)))?.serverVersion).toBe(1);

    await queue.drain();
    await driver.syncNow();
    expect(serverCard()).toMatchObject({ title: 'Theirs' });
    await captureBoardConflicts(store, server.snapshot(boardId));
    const [conflict] = await listBoardConflicts(store, boardId);
    expect(conflict).toMatchObject({ clientEntityId: cardId, reason: 'same_object_edited' });
    expect((conflict!.remote.payload as ObjectPayload).content).toMatchObject({ title: 'Theirs' });
    expect((conflict!.local.payload as ObjectPayload).content).toMatchObject({ title: 'Report' });

    await resolveBoardConflict(ctx, conflict!.id, 'mine');
    expect((await driver.syncNow()).pending).toBe(0);
    expect(serverCard()).toMatchObject({ title: 'Report' });
  });

  it('regression: "Keep mine" for a card still waiting for its media sends it after the upload, over the server\'s version', async () => {
    const kit = await importingBoard();
    open.push(kit);
    const { server, store, ctx, boardId, cardId, attach, writeCard, cardEvents, serverCard, driver, queue } = kit;
    server.collaboratorEdit(boardId, cardId, { title: 'Theirs' });
    await writeCard({ title: 'Mine' });
    await driver.syncNow();
    await writeCard({ markdown: `![Figure](${(await attach('figure.png')).url})` });
    await captureBoardConflicts(store, server.snapshot(boardId));
    const [conflict] = await listBoardConflicts(store, boardId);

    await resolveBoardConflict(ctx, conflict!.id, 'mine');
    expect(await cardEvents()).toEqual([]);
    expect([...await pendingIdsOf(store, boardId)]).toEqual([cardId]);

    await queue.drain();
    expect(await cardEvents()).toMatchObject([{ operation: 'update', baseVersion: 2 }]);
    expect((await driver.syncNow()).pending).toBe(0);
    expect(serverCard()).toMatchObject({ title: 'Mine', markdown: `![Figure](${uploadedUrl('figure.png')})` });
  });

  it('regression: is kept while its upload has failed for good, which is still listed for a retry', async () => {
    const { server, store, boardId, media, card, serverCard, queue, driver, refusedFiles, markdown } = await finishedCard({ maxAttempts: 1 });
    refusedFiles.add('figure.png');
    expect((await queue.drain()).failed).toEqual([media.mediaId]);
    await ingestFromServer(store, server.snapshot(boardId), ACCOUNT, { replaceMissing: true });
    expect(await card()).toMatchObject({ markdown });
    expect(await boardOwed(store, boardId, ACCOUNT)).toEqual({ events: 0, heldBack: 1 });
    expect(await listBoardMediaIssues(store, boardId, new Date(AT))).toHaveLength(1);

    refusedFiles.clear();
    await queue.retry(media.mediaId);
    await driver.syncNow();
    expect(serverCard()).toMatchObject({ markdown: `![Figure](${uploadedUrl('figure.png')})` });
  });
});

describe('a reconcile while cards are unsent', () => {
  it('regression: a card finished while the server was answering is the one shown, not the stub read before', async () => {
    const { server, store, boardId, cardId, attach, writeCard, ...kit } = await importingBoard();
    open.push(kit);
    const before = (await readBoard(store, boardId))!;
    const { url } = await attach('figure.png');
    const outcome = await reconcileBoard({
      store, destination: ACCOUNT, report: () => undefined,
      source: { read: async () => { await writeCard({ title: 'Report', markdown: `![Figure](${url})` }); return server.snapshot(boardId); } },
    }, boardId, before);
    expect(outcome.kind).toBe('rebased');
    if (outcome.kind !== 'rebased') return;
    expect(outcome.rebased!.nodes.find((node) => node.id === cardId)?.data).toMatchObject({ title: 'Report', markdown: `![Figure](${url})` });
  });

  it('regression: a card deleted here and not sent yet is not put back on screen', async () => {
    const { server, store, ctx, boardId, cardId, noteId, ...kit } = await importingBoard();
    open.push(kit);
    const before = (await readBoard(store, boardId))!;
    await commitBoardDiff(ctx, boardId, before.board, boardOf(before.board.nodes.filter((node) => node.id !== noteId)));
    const outcome = await reconcileBoard({
      store, destination: ACCOUNT, report: () => undefined, source: { read: async () => server.snapshot(boardId) },
    }, boardId, (await readBoard(store, boardId))!);
    expect(outcome.kind === 'rebased' && outcome.rebased!.nodes.map((node) => node.id)).toEqual([cardId]);
  });

  /**
   * The note is edited and stays unsent; `change` is made to the card or beside it, and the server accepts that one
   * AFTER it read the snapshot it answers with. Returns the board shown.
   */
  async function acceptedInFlight(change: (nodes: CanvasObject[], cardId: string) => CanvasObject[], acceptedId: (cardId: string) => string, serverVersion: number) {
    const kit = await importingBoard();
    open.push(kit);
    const { server, store, ctx, boardId, cardId, noteId } = kit;
    const { board } = (await readBoard(store, boardId))!;
    const edited = board.nodes.map((node) => (node.id === noteId ? { ...node, data: { ...node.data, title: 'Unsent' } } : node));
    await commitBoardDiff(ctx, boardId, board, boardOf(change(edited, cardId)));
    const id = acceptedId(cardId);
    const read = async () => {
      const snapshot = server.snapshot(boardId);
      await store.transact(async (tx) => {
        const accepted = (await tx.pending()).filter((event) => event.clientEntityId === id);
        expect(accepted).toHaveLength(1);
        await tx.putMapping({ destination: ACCOUNT, entityType: CANVAS_OBJECT, clientEntityId: id, serverId: id, serverVersion });
        await tx.acknowledge(accepted.map((event) => event.eventId));
      });
      return snapshot;
    };
    const outcome = await reconcileBoard({ store, destination: ACCOUNT, report: () => undefined, source: { read } }, boardId, (await readBoard(store, boardId))!);
    if (outcome.kind !== 'rebased') throw new Error(`expected a rebase, got ${outcome.kind}`);
    expect(outcome.rebased).toEqual((await readBoard(store, boardId))!.board);
    const titles = Object.fromEntries(outcome.rebased!.nodes.map((node) => [node.id, node.data.title]));
    expect(titles[noteId]).toBe('Unsent');
    return { titles, cardId };
  }

  it('regression: an edit accepted while the snapshot was in flight is not shown at its older value', async () => {
    const { titles, cardId } = await acceptedInFlight(
      (nodes, id) => nodes.map((node) => (node.id === id ? { ...node, data: { ...node.data, title: 'Accepted' } } : node)), (id) => id, 2);
    expect(titles[cardId]).toBe('Accepted');
  });

  it('regression: a card created and accepted while the snapshot was in flight stays', async () => {
    const created = uuid();
    const { titles } = await acceptedInFlight((nodes) => [...nodes, sticky(created, 600, 'New')], () => created, 1);
    expect(titles[created]).toBe('New');
  });

  it('regression: a card whose deletion was accepted while the snapshot was in flight does not come back', async () => {
    const { titles, cardId } = await acceptedInFlight((nodes, id) => nodes.filter((node) => node.id !== id), (id) => id, 2);
    expect(titles).not.toHaveProperty(cardId);
  });
});

describe('what the upload queue sends', () => {
  it('a card naming two pictures is sent once, when the second is uploaded, with both URLs', async () => {
    const kit = await importingBoard({ maxAttempts: 1 });
    open.push(kit);
    const { attach, writeCard, cardEvents, card, serverCard, queue, driver, refusedFiles, store, boardId } = kit;
    const [first, second] = [await attach('one.png'), await attach('two.png')];
    await writeCard({ markdown: `![1](${first.url}) ![2](${second.url})` });
    refusedFiles.add('two.png');
    await queue.drain();
    expect(await cardEvents()).toEqual([]);
    expect(await card()).toMatchObject({ markdown: `![1](${uploadedUrl('one.png')}) ![2](${second.url})` });
    expect((await boardOwed(store, boardId, ACCOUNT)).heldBack).toBe(1);

    refusedFiles.clear();
    await queue.retry(second.mediaId);
    expect(await cardEvents()).toHaveLength(1);
    expect((await driver.syncNow()).pending).toBe(0);
    expect(serverCard()).toMatchObject({ markdown: `![1](${uploadedUrl('one.png')}) ![2](${uploadedUrl('two.png')})` });
  });

  it('regression: a message naming a picture is sent after the upload, on a board bound before it', async () => {
    const kit = await importingBoard({ destination: UNBOUND_DESTINATION });
    open.push(kit);
    const { store, ctx, boardId, attach, queue, driver, server } = kit;
    const { url } = await attach('shot.png');
    await appendTimelineMessage(ctx, boardId, { clientMessageId: 'm1', role: 'user', body: `![Shot](${url})`, createdAt: AT });
    await bindBoardToAccount(ctx, boardId, ACCOUNT);
    const messages = async () => (await store.read((tx) => tx.pending())).filter((event) => event.entityType === CANVAS_TIMELINE);
    expect(await messages()).toEqual([]);
    expect((await boardOwed(store, boardId, ACCOUNT)).heldBack).toBe(1);

    await queue.drain();
    expect(await messages()).toMatchObject([{ operation: 'create', payload: { body: `![Shot](${uploadedUrl('shot.png')})` } }]);
    expect((await driver.syncNow()).pending).toBe(0);
    expect(server.snapshot(boardId).timeline).toHaveLength(1);
  });

  it('regression: a message sent before its picture was here is not written again, nor counted as unsent', async () => {
    const kit = await importingBoard();
    open.push(kit);
    const { store, ctx, blobs, boardId, queue, driver } = kit;
    const mediaId = uuid();
    await appendTimelineMessage(ctx, boardId, { clientMessageId: 'm1', role: 'user', body: `![Shot](media:${mediaId})`, createdAt: AT });
    await driver.syncNow();
    await attachBoardMedia(ctx, blobs, { boardId, mediaId, file: new Blob([new Uint8Array([1])], { type: 'image/png' }), name: 'shot.png' });
    expect(await countBoardOwed(store, boardId, ACCOUNT)).toBe(0);

    expect((await queue.drain()).uploaded).toEqual([mediaId]);
    expect((await store.read((tx) => tx.pending())).map((event) => event.entityType)).toEqual([CANVAS_MEDIA]);
    expect((await driver.syncNow()).pending).toBe(0);
    expect(await countBoardOwed(store, boardId, ACCOUNT)).toBe(0);
  });

  it('regression: keeps the device copies of a board while one of its cards still waits', async () => {
    const kit = await importingBoard({ maxAttempts: 1 });
    open.push(kit);
    const { attach, writeCard, queue, driver, refusedFiles } = kit;
    const [first, second] = [await attach('one.png'), await attach('two.png')];
    await writeCard({ markdown: `![1](${first.url}) ![2](${second.url})` });
    refusedFiles.add('two.png');
    await queue.drain();
    await driver.syncNow();
    expect(await queue.evictUploaded(0)).toEqual([]);

    refusedFiles.clear();
    await queue.retry(second.mediaId);
    await driver.syncNow();
    expect((await queue.evictUploaded(0)).sort()).toEqual([first.mediaId, second.mediaId].sort());
  });
});
