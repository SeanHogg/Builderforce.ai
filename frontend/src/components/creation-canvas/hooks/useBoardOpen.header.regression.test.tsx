/**
 * regression: a header-only change (a rename from the rail, or from another tab) never reached the open board: the
 * follow compared objects and connections only, and waited for an idle screen. Over a real store.
 */
import type { ReactNode } from 'react';
import { indexedDB } from 'fake-indexeddb';
import { UNBOUND_DESTINATION } from '@builderforce/local-first';
import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createBoard, updateBoardHeader, type BoardWriteContext } from '@/domains/canvas/infrastructure/localFirst/boardCommit';
import { boardOf, openTestLocks, openTestStore, sticky, testContext, uuid } from '@/domains/canvas/infrastructure/localFirst/boardTestkit';
import { unlessKept } from '@/domains/canvas/infrastructure/localFirst/putAwayDrafts';

const h = vi.hoisted(() => ({ runtime: undefined as unknown, hydrated: vi.fn(), hydrating: Promise.resolve() }));

vi.mock('../canvasRuntimeState', () => ({ useCanvasRuntimeState: () => ({ setAllMembers: vi.fn(), setCurrentUserId: vi.fn(), setLoadingSession: vi.fn(), setMembers: vi.fn() }) }));
vi.mock('@/lib/localFirst/studioRuntime', () => ({ getStudioRuntime: async () => h.runtime, studioDestination: () => ({ kind: 'unbound' }) }));
vi.mock('@/lib/pendingWork', () => ({ awaitBoardCreated: async () => undefined, updateLocalCreationSession: async () => undefined, writeLocalCreationSession: async () => undefined }));
vi.mock('@/domains/canvas/infrastructure/localFirst/boardMediaUrls', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/domains/canvas/infrastructure/localFirst/boardMediaUrls')>()),
  hydrateBoardMedia: async (_blobs: unknown, board: unknown) => { h.hydrated(); await h.hydrating; return board; },
}));

import { CanvasTestValues } from '../testing/CanvasTestValues';
import { useBoardOpen } from './useBoardOpen';

const ref = <T,>(current: T) => ({ current });
const setTitle = vi.fn();
const setSessionMode = vi.fn();
const setNodesOnScreen = vi.fn();
const currentGraphRef = ref('');
const board = { setNodesOnScreen };
const boardState = {
  t: (key: string) => key, setTitle, setBranchParentId: vi.fn(), settleLoadedPhase: vi.fn(), commitRevision: vi.fn(),
  currentGraphRef, hydratedRef: ref(false), lastSavedGraphRef: ref(''), pendingViewportRef: ref(null), sessionOpenCorrelationRef: ref('c'), viewportRef: ref(null),
};
const sessionState = { setTimelineOnScreen: vi.fn(), setSessionMode_: setSessionMode, setPersistedObjectIds: vi.fn() };
const UNSAVED = '{"nodes":[{"id":"typed-just-now"}],"edges":[]}';

let store: ReturnType<typeof openTestStore>;
let ctx: BoardWriteContext;
let boardId: string;

function open() {
  const session = { sessionId: boardId, persistence: 'local' as const, canEdit: true };
  const wrapper = ({ children }: { children: ReactNode }) => (
    <CanvasTestValues board={board as never} boardState={boardState as never} session={session} sessionState={sessionState as never}>{children}</CanvasTestValues>
  );
  return renderHook(() => useBoardOpen(), { wrapper });
}

beforeEach(async () => {
  vi.clearAllMocks();
  h.hydrating = Promise.resolve();
  store = openTestStore(indexedDB, `header-${uuid()}`);
  ctx = testContext(store);
  h.runtime = { store, ctx, blobs: {}, transport: {} };
  boardId = uuid();
  await createBoard(ctx, { boardId, header: { title: 'Untitled session', mode: 'chat' }, board: boardOf([sticky('a', 0)]), destination: UNBOUND_DESTINATION });
});
afterEach(() => store.close());

it('regression: a rename is shown while the screen has unsaved edits, and no object is replaced', async () => {
  const { result } = open();
  await waitFor(() => expect(result.current.boardLoaded).toBe(true));
  expect(setTitle).toHaveBeenLastCalledWith('Untitled session');
  currentGraphRef.current = UNSAVED;

  await updateBoardHeader(ctx, boardId, { title: 'Named', mode: 'work' });
  await waitFor(() => expect(setTitle).toHaveBeenLastCalledWith('Named'));
  expect(setSessionMode).toHaveBeenLastCalledWith('work');
  expect(setNodesOnScreen).toHaveBeenCalledTimes(1);
  expect(currentGraphRef.current).toBe(UNSAVED);
});

it('regression: a header write that renames nothing leaves the name on screen alone', async () => {
  const { result } = open();
  await waitFor(() => expect(result.current.boardLoaded).toBe(true));
  const shown = setTitle.mock.calls.length;
  const read = vi.spyOn(store, 'read');
  await updateBoardHeader(ctx, boardId, { viewport: { x: 1, y: 2, zoom: 1 } });
  await waitFor(() => expect(read).toHaveBeenCalled());
  // The next rename is the only write of the name since the open.
  await updateBoardHeader(ctx, boardId, { title: 'Named' });
  await waitFor(() => expect(setTitle).toHaveBeenLastCalledWith('Named'));
  expect(setTitle).toHaveBeenCalledTimes(shown + 1);
});

it('regression: a draft that was put away is not deleted while it is open, and can be once it is left', async () => {
  Object.defineProperty(navigator, 'locks', { configurable: true, value: openTestLocks() });
  try {
    const { result, unmount } = open(), deleting = vi.fn(async () => undefined);
    await waitFor(() => expect(result.current.boardLoaded).toBe(true));
    await unlessKept(boardId, deleting);
    expect(deleting).not.toHaveBeenCalled();
    unmount();
    await waitFor(async () => { await unlessKept(boardId, deleting); expect(deleting).toHaveBeenCalled(); });
  } finally { Reflect.deleteProperty(navigator, 'locks'); }
});

it('regression: a rename made while the board is opening is not undone by the read begun before it', async () => {
  let finish: () => void = () => undefined;
  h.hydrating = new Promise<void>((resolve) => { finish = resolve; });
  const { result } = open();
  await waitFor(() => expect(h.hydrated).toHaveBeenCalled());
  await updateBoardHeader(ctx, boardId, { title: 'Named' });
  await waitFor(() => expect(setTitle).toHaveBeenLastCalledWith('Named'));
  finish();
  await waitFor(() => expect(result.current.boardLoaded).toBe(true));
  expect(setTitle).toHaveBeenLastCalledWith('Named');
  expect(setNodesOnScreen).toHaveBeenCalledTimes(1);
});
