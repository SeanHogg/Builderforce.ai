/* regression: a draft deleted right after an edit came back by itself, with the save that still waited. Over a real store. */
import type { ReactNode } from 'react';
import { indexedDB } from 'fake-indexeddb';
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { openTestBlobs, openTestStore, sticky, testContext, uuid } from '@/domains/canvas/infrastructure/localFirst/boardTestkit';
import type { CanvasObject } from '@/domains/canvas/domain/canvasObject';

const world = vi.hoisted(() => ({ runtime: undefined as unknown }));
vi.mock('@/lib/localFirst/studioRuntime', () => ({ getStudioRuntime: async () => world.runtime }));
vi.mock('@/lib/localFirst/reportLocalFirstFailure', () => ({ reportLocalFirstFailure: vi.fn() }));
vi.mock('@/lib/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/auth')>()),
  getStoredTenant: () => null, getStoredTenantToken: () => null, getStoredUser: () => null,
}));

import { openBoardSession, type BoardSession } from '@/domains/canvas/infrastructure/localFirst/boardSession';
import { readBoard } from '@/domains/canvas/infrastructure/localFirst/boardReplica';
import { awaitBoardCreated, createLocalCreationSession, listPendingDrafts, readLocalCreationSession, updateLocalCreationSession } from '@/lib/pendingWork';
import { CanvasTestValues } from '../testing/CanvasTestValues';
import { useBoardAutosave } from './useBoardAutosave';

const NO_EDGES: never[] = [], NO_MESSAGES: never[] = [];
let store: ReturnType<typeof openTestStore>;
let blobs: ReturnType<typeof openTestBlobs>;

beforeEach(() => {
  const db = `put-away-${uuid()}`;
  store = openTestStore(indexedDB, db);
  blobs = openTestBlobs(indexedDB, `${db}-blobs`);
  world.runtime = { store, ctx: testContext(store), blobs, deviceId: 'device-a', driver: { trigger: vi.fn() } };
});
afterEach(() => { cleanup(); store.close(); blobs.close(); });

/** A draft open on this page; `put` is an edit of it. */
async function openDraft(ensure?: () => Promise<BoardSession>) {
  const id = createLocalCreationSession('draft');
  await awaitBoardCreated(id);
  const replica = (await readBoard(store, id))!, session = openBoardSession(testContext(store), replica);
  const ensureBoardSession = ensure ?? (async () => session);
  const boardState = { hydratedRef: { current: true }, lastSavedGraphRef: { current: '' }, viewportRef: { current: undefined }, t: (key: string) => key } as never;
  let nodes: CanvasObject[] = replica.board.nodes;
  const facts = { sessionId: id, canEdit: true };
  const wrapper = ({ children }: { children: ReactNode }) => (
    <CanvasTestValues board={{ nodes, edges: NO_EDGES } as never} boardState={boardState} session={facts} sessionState={{ timeline: NO_MESSAGES } as never}>{children}</CanvasTestValues>
  );
  const page = renderHook(() => useBoardAutosave({ ensureBoardSession } as never), { wrapper });
  return {
    id,
    put: (object: CanvasObject) => { nodes = [...nodes, object]; page.rerender(); },
    close: () => { page.unmount(); session.dispose(); },
  };
}
/** Longer than an edit waits to be saved. */
const wait = () => act(async () => { await new Promise((done) => { setTimeout(done, 400); }); });

it('regression: edited and deleted at once it stays away, and Undo brings it back with that edit', async () => {
  const { id, put, close } = await openDraft(), note = uuid();
  put(sticky(note, 40));
  await act(async () => { await updateLocalCreationSession(id, { putAway: true }); });
  await wait();
  expect(await listPendingDrafts()).toEqual([]);
  close();
  await wait();
  expect(await listPendingDrafts()).toEqual([]);

  await updateLocalCreationSession(id, { putAway: false });
  expect(await listPendingDrafts()).toMatchObject([{ sessionId: id }]);
  expect((await readLocalCreationSession(id))!.nodes.map((node) => node.id)).toContain(note);
});

it('regression: where that edit cannot be saved the draft is not deleted', async () => {
  const { id, put } = await openDraft(() => Promise.reject(new Error('full')));
  put(sticky(uuid(), 40));
  await act(async () => { await expect(updateLocalCreationSession(id, { putAway: true })).rejects.toThrow('board_not_saved'); });
  expect(await listPendingDrafts()).toMatchObject([{ sessionId: id }]);
});
