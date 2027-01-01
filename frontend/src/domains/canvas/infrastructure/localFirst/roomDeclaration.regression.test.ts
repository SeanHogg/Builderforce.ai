// @vitest-environment jsdom
/** A room an older app lowered offline must not be declared by the updated app that sends it. */
import { indexedDB } from 'fake-indexeddb';
import { afterEach, describe, expect, it } from 'vitest';
import type { JournalEvent, LocalRecord } from '@builderforce/local-first';
import type { CanvasObject } from '../../domain/canvasObject';
import { commitBoardDiff, createBoard } from './boardCommit';
import { recordTabConflict, resolveBoardConflict } from './boardConflicts';
import { appendRecordEvent, writeRecord } from './boardJournal';
import { CANVAS_OBJECT, type ObjectPayload } from './boardRecords';
import { readBoard } from './boardReplica';
import { sameServerValue } from './boardServerForm';
import { ACCOUNT, boardOf, openTestStore, testContext, uuid } from './boardTestkit';
import { localProvenance, serverProvenance } from './boardWriter';

const flat = { schemaVersion: 2, layout: 'custom', furniture: [] };
const open: Array<{ close(): void }> = [];
afterEach(() => { for (const handle of open.splice(0)) handle.close(); });

/** A saved board with one room, whose record then reads as `provenance` wrote it. */
async function roomWrittenBy(provenance: LocalRecord['provenance'], roomDesign: Record<string, unknown> = flat) {
  const store = openTestStore(indexedDB, `room-declaration-${uuid()}`);
  open.push(store);
  const ctx = testContext(store);
  const [boardId, roomId] = [uuid(), uuid()];
  const room = { id: roomId, type: 'creation', position: { x: 0, y: 0 }, data: { kind: 'room', title: 'HQ', roomDesign } } as unknown as CanvasObject;
  await createBoard(ctx, { boardId, destination: ACCOUNT, header: { title: 'B' }, board: boardOf([room]) });
  const stored = () => store.read(async (tx) => (await tx.get<ObjectPayload>(CANVAS_OBJECT, roomId))!);
  await store.transact(async (tx) => {
    const row = (await tx.get<ObjectPayload>(CANVAS_OBJECT, roomId))!;
    await tx.put({ ...row, version: row.version + 1, baseVersion: row.version, provenance }, row.version);
  });
  const edit = async (patch: Record<string, unknown>) => {
    const { board } = (await readBoard(store, boardId))!;
    const next = boardOf(board.nodes.map((node) => ({ ...node, data: { ...node.data, ...patch } }) as CanvasObject), board.edges);
    await commitBoardDiff(ctx, boardId, board, next);
  };
  /** The payload of the room's newest event. */
  const sent = async () => {
    const events: JournalEvent[] = [];
    await store.read((tx) => tx.scanPending((event) => { if (event.clientEntityId === roomId) events.push(event as JournalEvent); }));
    return events.sort((a, b) => a.localSequence - b.localSequence).at(-1)!.payload;
  };
  return { store, ctx, boardId, roomId, stored, edit, sent };
}
const older = localProvenance({ deviceId: 'device-a' });

describe('the declaration of a room follows whoever made its design', () => {
  it('regression: renaming a room an older app lowered does not declare it', async () => {
    const { edit, sent } = await roomWrittenBy(older);
    await edit({ title: 'Renamed' });
    expect(await sent()).toMatchObject({ content: { title: 'Renamed' } });
    expect(await sent()).not.toHaveProperty('roomSchema');
  });

  it('regression: changing the design of a room an older app lowered does not declare it, and later edits carry that', async () => {
    const { edit, sent } = await roomWrittenBy(older);
    for (const sky of ['#112233', '#445566']) {
      await edit({ roomDesign: { ...flat, sky } });
      expect(await sent()).toMatchObject({ content: { roomDesign: { sky } } });
      expect(await sent()).not.toHaveProperty('roomSchema');
    }
  });

  it('regression: a second edit does not declare it either, when the first gave the lowered room levels, until the server\'s copy is read', async () => {
    const { store, edit, sent, stored } = await roomWrittenBy(older);
    const levels = { ...flat, schemaVersion: 3, levels: [{ id: 'new' }] };
    for (const roomDesign of [levels, { ...levels, sky: '#112233' }, flat]) {
      await edit({ roomDesign });
      expect(await sent()).toMatchObject({ content: { roomDesign } });
      expect(await sent()).not.toHaveProperty('roomSchema');
      expect((await stored()).provenance).toMatchObject({ roomSchema: 2 });
    }
    const row = await stored();
    await store.transact((tx) => tx.put({ ...row, version: row.version + 1, baseVersion: row.version, provenance: serverProvenance() }, row.version));
    await edit({ roomDesign: levels });
    expect(await sent()).toMatchObject({ roomSchema: 3 });
  });

  it('taking the levels out of a room that has them declares it, whoever wrote it', async () => {
    const { edit, sent } = await roomWrittenBy(older, { ...flat, schemaVersion: 3, levels: [{ id: 'up' }] });
    await edit({ roomDesign: flat });
    expect(await sent()).toMatchObject({ roomSchema: 3 });
  });

  it('changing the design of a room read in from the server declares it, and later edits carry that', async () => {
    const { edit, sent, stored } = await roomWrittenBy(serverProvenance());
    await edit({ roomDesign: { ...flat, sky: '#112233' } });
    expect(await sent()).toMatchObject({ roomSchema: 3 });
    await edit({ title: 'Renamed' });
    expect(await sent()).toMatchObject({ content: { title: 'Renamed' }, roomSchema: 3 });
    expect((await stored()).payload).not.toHaveProperty('roomSchema');
  });

  it('a room read in from the server is declared on its first edit', async () => {
    const { edit, sent } = await roomWrittenBy(serverProvenance());
    await edit({ title: 'Renamed' });
    expect(await sent()).toMatchObject({ roomSchema: 3 });
  });

  it('regression: sending a row again, or keeping mine in a conflict, does not declare an older app\'s room', async () => {
    const { store, ctx, boardId, stored, sent } = await roomWrittenBy(older);
    const row = await stored();
    await store.transact((tx) => appendRecordEvent(tx, row, { boardId, idempotencyKey: 'again' }));
    expect(await sent()).not.toHaveProperty('roomSchema');
    await store.transact((tx) => tx.putConflict({
      id: 'c', clientEntityId: row.id, entityType: CANVAS_OBJECT, local: row, remote: { ...row, version: 9, provenance: serverProvenance() },
      reason: 'same_object_edited', createdAt: row.updatedAt,
    }));
    await resolveBoardConflict({ ...ctx, store }, 'c', 'mine');
    expect((await stored()).version).toBe(row.version + 1);
    expect(await sent()).not.toHaveProperty('roomSchema');
  });

  it('regression: a rewritten media link carries the declaration of the row it rewrites', async () => {
    const { store, ctx, boardId, stored, sent } = await roomWrittenBy(older);
    const row = await stored();
    const payload = { ...row.payload, content: { ...row.payload.content, roomDesign: { ...flat, furniture: [{ id: 'a', kind: 'picture', imageUrl: 'https://files.example/p' }] } } };
    await store.transact((tx) => writeRecord(tx, ctx, row, { entityType: CANVAS_OBJECT, id: row.id, payload, designOf: row, destination: row.destination, boardId }));
    expect(await sent()).not.toHaveProperty('roomSchema');
  });

  it('regression: a proposal kept from another tab is declared only when the room it changed was the server\'s', async () => {
    const keepProposal = async (provenance: LocalRecord['provenance'], content: Record<string, unknown>) => {
      const { store, ctx, stored, sent } = await roomWrittenBy(provenance);
      const row = await stored();
      await store.transact((tx) => recordTabConflict(tx, ctx, row, { ...row.payload, content: { ...row.payload.content, ...content } }));
      await resolveBoardConflict({ ...ctx, store }, `tab:${CANVAS_OBJECT}:${row.id}`, 'mine');
      return sent();
    };
    const design = { roomDesign: { ...flat, sky: '#112233' } };
    for (const content of [{ title: 'Mine' }, design]) {
      const sent = await keepProposal(older, content);
      expect(sent).toMatchObject({ content });
      expect(sent).not.toHaveProperty('roomSchema');
    }
    expect(await keepProposal(serverProvenance(), design)).toMatchObject({ content: design, roomSchema: 3 });
  });

  it('regression: a declared event still equals the record it was sent from, so an own echo is no conflict', () => {
    const payload = { boardId: 'b', kind: 'room', canvasData: {}, content: { title: 'HQ' } };
    expect(sameServerValue(CANVAS_OBJECT, payload, { ...payload, roomSchema: 3 })).toBe(true);
  });
});
