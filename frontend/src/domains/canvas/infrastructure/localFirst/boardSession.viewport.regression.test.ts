// @vitest-environment jsdom
/**
 * The camera of a board was written only as a side effect of its next card save, so a pan followed by a reload was lost.
 * `BoardSession.keepViewport` keeps it on its own: on this device, never in the journal, and never as an edit of the board.
 */
import { indexedDB } from 'fake-indexeddb';
import { UNBOUND_DESTINATION, type EntityDestination } from '@builderforce/local-first';
import { afterEach, describe, expect, it } from 'vitest';
import { createBoard, updateBoardHeader } from './boardCommit';
import { CANVAS_BOARD, type BoardPayload } from './boardRecords';
import { readBoard } from './boardReplica';
import { openBoardSession } from './boardSession';
import { ACCOUNT, boardOf, openTestStore, sticky, testContext, uuid } from './boardTestkit';

const open: Array<{ close(): void }> = [];
afterEach(() => { for (const handle of open.splice(0)) handle.close(); });

const viewport = { x: 120, y: -40, zoom: 1.25 };

/** A stored board this tab has open, over a clock that moves on one minute with every write. */
async function openBoard(destination: EntityDestination = ACCOUNT) {
  const store = openTestStore(indexedDB, `viewport-${uuid()}`);
  open.push(store);
  let minute = 0;
  const ctx = { ...testContext(store), now: () => new Date(Date.UTC(2026, 11, 31, 9, minute++)) };
  const boardId = uuid();
  await createBoard(ctx, { boardId, destination, header: { title: 'Board' }, board: boardOf([sticky(uuid(), 0)]) });
  const read = async () => (await readBoard(store, boardId))!;
  const session = openBoardSession(ctx, await read());
  open.push({ close: () => session.dispose() });
  return {
    ctx, boardId, session, read,
    header: async () => (await store.read((tx) => tx.get<BoardPayload>(CANVAS_BOARD, boardId)))!,
    events: async () => (await store.read((tx) => tx.pending())).length,
  };
}

describe('keepViewport', () => {
  it('regression: the camera is stored with no journal event, and a commit with the same camera writes nothing more', async () => {
    const { session, read, header, events } = await openBoard();
    const [eventsBefore, versionBefore] = [await events(), (await header()).version];

    await session.keepViewport(viewport);
    const kept = await header();
    expect(kept.payload.viewport).toEqual(viewport);
    expect(kept.version).toBe(versionBefore + 1);
    expect(await events()).toBe(eventsBefore);

    const committed = await session.commit({ board: (await read()).board, timeline: [], viewport: { ...viewport } });
    await session.keepViewport({ ...viewport });
    expect(committed.written).toBe(0);
    expect((await header()).version).toBe(kept.version);
    expect(await events()).toBe(eventsBefore);
  });

  it('regression: a move back to the camera of an older read-in is stored, not skipped as already there', async () => {
    const { session, read, header } = await openBoard();
    await session.keepViewport(viewport);
    const older = await read();
    await session.keepViewport({ x: 0, y: 0, zoom: 1 });

    session.rebase(older);
    await session.keepViewport({ ...viewport });
    expect((await header()).payload.viewport).toEqual(viewport);
  });

  it('regression: a view a person looked at themselves is stored as theirs, also over the same one kept before', async () => {
    const { session, header } = await openBoard();
    await session.keepViewport(viewport);
    await session.keepViewport({ ...viewport, own: true });
    expect((await header()).payload.viewport).toEqual({ ...viewport, own: true });
  });
});

describe('when a board was last changed', () => {
  it('regression: a camera write is no edit of a workspace board, and a rename is', async () => {
    const { ctx, boardId, session, header } = await openBoard();
    const created = (await header()).updatedAt;
    await session.keepViewport(viewport);
    expect((await header()).updatedAt).toBe(created);
    await updateBoardHeader(ctx, boardId, { title: 'Renamed' });
    expect(Date.parse((await header()).updatedAt)).toBeGreaterThan(Date.parse(created));
  });

  it('a guest\'s board still moves up its list with the camera: nothing else of an open board does that', async () => {
    const { session, header } = await openBoard(UNBOUND_DESTINATION);
    const created = (await header()).updatedAt;
    await session.keepViewport(viewport);
    expect(Date.parse((await header()).updatedAt)).toBeGreaterThan(Date.parse(created));
  });
});
