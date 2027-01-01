// @vitest-environment jsdom
import { indexedDB } from 'fake-indexeddb';
import { expect, it } from 'vitest';
import type { JournalEvent } from '@builderforce/local-first';
import type { CanvasObject } from '../../domain/canvasObject';
import { createBoard } from './boardCommit';
import { CANVAS_OBJECT } from './boardRecords';
import { ACCOUNT, boardOf, openTestStore, sticky, testContext, uuid } from './boardTestkit';

it('regression: a room edit says which room version this client reads, in its event and not in the record', async () => {
  const store = openTestStore(indexedDB, `room-declared-${uuid()}`);
  const [boardId, roomId, noteId] = [uuid(), uuid(), uuid()];
  const room: CanvasObject = { ...sticky(roomId, 0), data: { kind: 'room', title: 'HQ' } };
  await createBoard(testContext(store), { boardId, destination: ACCOUNT, header: { title: 'B' }, board: boardOf([room, sticky(noteId, 10)]) });
  const sent = new Map<string, unknown>();
  await store.read(async (tx) => {
    await tx.scanPending((event) => { sent.set(event.clientEntityId, (event as JournalEvent).payload); });
    expect((await tx.get(CANVAS_OBJECT, roomId))!.payload).not.toHaveProperty('roomSchema');
  });
  expect(sent.get(roomId)).toMatchObject({ kind: 'room', roomSchema: 3 });
  expect(sent.get(noteId)).not.toHaveProperty('roomSchema');
  store.close();
});
