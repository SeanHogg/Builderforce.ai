// @vitest-environment jsdom
/** A rename by request moves no canvas revision, so a replica read in just before it kept the old name for good. */
import { indexedDB } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { updateBoardHeader } from './boardCommit';
import { readBoardHeader } from './boardHeader';
import { reconcileBoard } from './boardOpen';
import { ingestServerTitle, readBoard, seedFromServer } from './boardReplica';
import type { ServerBoardSnapshot } from './boardRecords';
import { ACCOUNT, openTestStore, testContext, uuid } from './boardTestkit';

let store: ReturnType<typeof openTestStore>;
let boardId: string;

/** The board as the server has it: the revision never moves here, the header's own version does. */
const named = (title: string, version: number): ServerBoardSnapshot => ({
  id: boardId, title, revision: 5, graph: { objects: [], connections: [] }, timeline: [], versions: { [boardId]: version },
});
const readIn = async (snapshot: ServerBoardSnapshot) => (await reconcileBoard(
  { store, destination: ACCOUNT, source: { read: async () => snapshot }, report: () => undefined }, boardId, (await readBoard(store, boardId))!,
)).kind;
const title = async () => (await readBoardHeader(store, boardId))?.payload.title;

beforeEach(async () => {
  store = openTestStore(indexedDB, `open-title-${uuid()}`);
  boardId = uuid();
  await seedFromServer(store, named('Old', 2), ACCOUNT);
});
afterEach(() => store.close());

it('regression: a new name at the same revision is read in', async () => {
  expect(await readIn(named('Named', 3))).toBe('replaced');
  expect(await title()).toBe('Named');
  expect(await readIn(named('Named', 3))).toBe('current');
});

it('a rename not sent yet stays over the server\'s name', async () => {
  await updateBoardHeader(testContext(store), boardId, { title: 'Mine' });
  await readIn(named('Theirs', 3));
  expect(await title()).toBe('Mine');
});

it('a snapshot older than the name held does not bring the old one back', async () => {
  await readIn(named('Named', 3));
  await readIn(named('Old', 2));
  expect(await title()).toBe('Named');
});

it('regression: after a rename by request, the next change here is sent over the version the server moved to', async () => {
  await ingestServerTitle(store, boardId, 'Named', ACCOUNT, 'Old');
  expect(await title()).toBe('Named');
  // Same name, same revision: only the header's version is news.
  expect(await readIn(named('Named', 3))).toBe('replaced');
  expect(await readIn(named('Named', 3))).toBe('current');
  await updateBoardHeader(testContext(store), boardId, { title: 'Mine' });
  expect(await store.read((tx) => tx.pending())).toMatchObject([{ operation: 'update', baseVersion: 3 }]);
});
