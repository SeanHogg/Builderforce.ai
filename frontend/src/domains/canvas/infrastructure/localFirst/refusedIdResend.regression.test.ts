// @vitest-environment jsdom
/** Rows the server refused for an id this device derived are sent once more, now that it takes them. */
import { indexedDB } from 'fake-indexeddb';
import { afterEach, describe, expect, it } from 'vitest';
import { countPending, stableEntityId } from '@builderforce/local-first';
import type { CanvasObject } from '../../domain/canvasObject';
import { commitBoardDiff, createBoard } from './boardCommit';
import { readBoard } from './boardReplica';
import { CANVAS_BOARD, CANVAS_EDGE, CANVAS_MEDIA, CANVAS_OBJECT, CANVAS_TIMELINE } from './boardRecords';
import { ACCOUNT, AT, boardOf, link, openTestStore, sticky, testContext, uuid } from './boardTestkit';
import { attachBoardMedia } from './boardMedia';
import { importingBoard } from './heldBackTestkit';
import { MEDIA_REFUSED, isDerivedId, mediaResendKey, resendKey, resendRefusedIds, resendRefusedMedia } from './mediaResend';

const open: Array<{ close(): void }> = [];
afterEach(() => { for (const handle of open.splice(0)) handle.close(); });

const REFUSAL: Record<string, string> = {
  [CANVAS_BOARD]: 'canvas_board_id_invalid', [CANVAS_OBJECT]: 'canvas_object_invalid', [CANVAS_EDGE]: 'canvas_edge_invalid', [CANVAS_TIMELINE]: 'canvas_timeline_invalid',
};

/**
 * A board of two linked cards and a message, the create of every row refused. `idOf` names each row; `edit` is
 * what the cards become before anything is sent.
 */
async function refusedBoard(idOf: (name: string) => string, edit?: (cards: CanvasObject[], x: string) => CanvasObject[]) {
  const store = openTestStore(indexedDB, `refused-ids-${uuid()}`);
  open.push(store);
  const [boardId, x, y, edge] = ['board', 'x', 'y', 'edge'].map(idOf) as [string, string, string, string];
  await createBoard(testContext(store), {
    boardId, destination: ACCOUNT, header: { title: 'Board', viewport: { x: 1, y: 1, zoom: 1 } }, board: boardOf([sticky(x, 0), sticky(y, 200)], [link(edge, x, y)]),
    timeline: [{ clientMessageId: 'm1', role: 'user', body: 'hi', createdAt: AT }],
  });
  if (edit) {
    const { board } = (await readBoard(store, boardId))!;
    const cards = edit(board.nodes, x);
    await commitBoardDiff(testContext(store), boardId, board, boardOf(cards, board.edges.filter((row) => [row.source, row.target].every((id) => cards.some((card) => card.id === id)))));
  }
  const refuseAll = () => store.transact(async (tx) => {
    for (const event of await tx.pending()) if (!event.deadLetter && event.operation === 'create') await tx.deadLetter(event.eventId, REFUSAL[event.entityType]!, AT);
  });
  await refuseAll();
  const live = async () => (await store.read((tx) => tx.pending())).filter((event) => !event.deadLetter);
  return { store, boardId, x, y, edge, refuseAll, live };
}

it('tells a derived id from a random one', () => {
  expect(isDerivedId(stableEntityId('a'))).toBe(true);
  expect(isDerivedId(uuid())).toBe(false);
  expect(isDerivedId('not-an-id-8888')).toBe(false);
  expect(isDerivedId(undefined)).toBe(false);
});

describe('rows refused for a derived id', () => {
  it('regression: the board, its cards, their connection and its message are each queued once more, the board first', async () => {
    const { store, boardId, x, y, edge, refuseAll, live } = await refusedBoard((name) => stableEntityId(`canvas-legacy:${name}:${uuid()}`));
    const sent = await resendRefusedIds(store);
    expect(sent).toHaveLength(5);
    expect(sent[0]).toBe(boardId);
    expect(sent).toEqual(expect.arrayContaining([x, y, edge]));
    const events = await live();
    expect(events.every((event) => event.operation === 'create' && event.idempotencyKey === resendKey(event.entityType, event.clientEntityId))).toBe(true);
    // The board's event carries what syncs, never this device's viewport.
    expect(events.find((event) => event.entityType === CANVAS_BOARD)!.payload).toEqual({ title: 'Board' });

    expect(await resendRefusedIds(store)).toEqual([]);
    await refuseAll();
    expect(await resendRefusedIds(store)).toEqual([]);
  });

  it('regression: a card edited before it was first sent is queued as one create with the edit in it', async () => {
    const { store, x, live } = await refusedBoard(
      (name) => stableEntityId(`canvas-legacy:${name}:${uuid()}`),
      (cards, id) => cards.map((card) => (card.id === id ? { ...card, data: { ...card.data, title: 'Edited' } } : card)),
    );
    expect(await live()).toMatchObject([{ clientEntityId: x, operation: 'update' }]);
    expect(await resendRefusedIds(store)).toHaveLength(5);
    const ofCard = async () => (await live()).filter((event) => event.clientEntityId === x);
    expect(await ofCard()).toMatchObject([{ operation: 'create', idempotencyKey: resendKey(CANVAS_OBJECT, x), payload: { content: { title: 'Edited' } } }]);
    // Nothing waits on a write that is gone: every row can be sent.
    expect(await store.read((tx) => countPending(tx, ACCOUNT))).toBe(5);
    expect(await resendRefusedIds(store)).toEqual([]);
    expect(await ofCard()).toHaveLength(1);
  });

  it('a card deleted before it was first sent stays deleted', async () => {
    const { store, x, y } = await refusedBoard((name) => stableEntityId(`canvas-legacy:${name}:${uuid()}`), (cards, id) => cards.filter((card) => card.id !== id));
    const sent = await resendRefusedIds(store);
    expect(sent).toContain(y);
    expect(sent).not.toContain(x);
    expect((await store.read((tx) => tx.get(CANVAS_OBJECT, x)))?.deletedAt).toBeDefined();
  });

  it('a connection between random ids follows one derived card it names', async () => {
    const { store, x, edge } = await refusedBoard((name) => (name === 'x' ? stableEntityId(`canvas-legacy:x:${uuid()}`) : uuid()));
    expect((await resendRefusedIds(store)).sort()).toEqual([x, edge].sort());
  });

  it('leaves alone rows that name no derived id: they were refused for something else', async () => {
    const { store } = await refusedBoard(() => uuid());
    expect(await resendRefusedIds(store)).toEqual([]);
  });

  it('leaves a card that waits for its media to the upload queue', async () => {
    const { store, boardId, x } = await refusedBoard((name) => (name === 'x' ? stableEntityId(`canvas-legacy:x:${uuid()}`) : uuid()));
    const kit = await importingBoard();
    open.push(kit);
    const picture = await attachBoardMedia(testContext(store), kit.blobs, { boardId, file: new Blob([new Uint8Array([1])]), name: 'p.png' });
    await store.transact(async (tx) => {
      const card = (await tx.get<Record<string, unknown>>(CANVAS_OBJECT, x))!;
      await tx.put({ ...card, version: card.version + 1, payload: { ...card.payload, content: { kind: 'image', url: picture.url } } }, card.version);
    });
    expect(await resendRefusedIds(store)).not.toContain(x);
  });
});

it('regression: a manifest whose resend was already refused is sent again now that the server takes its id', async () => {
  const kit = await importingBoard();
  open.push(kit);
  const { mediaId } = await kit.attach('figure.png');
  await kit.queue.drain();
  const refuse = () => kit.store.transact(async (tx) => {
    for (const event of await tx.pending()) if (!event.deadLetter) await tx.deadLetter(event.eventId, MEDIA_REFUSED, AT);
  });
  await refuse();
  // The one resend the device spent while the server still refused the id.
  await kit.store.transact(async (tx) => {
    const media = (await tx.get(CANVAS_MEDIA, mediaId))!;
    await tx.append({
      idempotencyKey: `${CANVAS_MEDIA}:${mediaId}:resend`, clientEntityId: mediaId, entityType: CANVAS_MEDIA, operation: 'create', schemaVersion: 1,
      occurredAt: AT, dependsOn: [], destination: ACCOUNT, payload: media.payload,
    });
  });
  await refuse();
  expect(await resendRefusedMedia(kit.store)).toEqual([mediaId]);
  expect(mediaResendKey(mediaId)).not.toBe(`${CANVAS_MEDIA}:${mediaId}:resend`);
  await refuse();
  expect(await resendRefusedMedia(kit.store)).toEqual([]);
});
