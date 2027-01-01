import type { ReactNode } from 'react';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

/* regression: "Try again" left the board half connected, and called it opened whatever came of it. */

const h = vi.hoisted(() => {
  const session = { busy: vi.fn(() => false), rebase: vi.fn(), dispose: vi.fn(), changedExternally: () => false, exclusive: (work: () => unknown) => work() };
  const subscribe = vi.fn(() => () => undefined);
  return {
    session, subscribe, openBoardSession: vi.fn((..._args: unknown[]) => session),
    runtime: { store: { subscribe }, blobs: {}, ctx: {}, transport: {} },
    storage: true,
    destination: { kind: 'unbound' } as { kind: string },
    replica: undefined as unknown,
    reconcile: vi.fn<() => Promise<{ kind: string; error?: string }>>(),
    accepted: vi.fn(async () => false),
    write: vi.fn<() => Promise<void>>(async () => undefined),
    report: vi.fn(),
    media: vi.fn(async (_blobs: unknown, board: unknown) => board),
  };
});

vi.mock('../canvasRuntimeState', () => ({ useCanvasRuntimeState: () => ({ setAllMembers: vi.fn(), setCurrentUserId: vi.fn(), setLoadingSession: vi.fn(), setMembers: vi.fn() }) }));
vi.mock('@/lib/localFirst/reportLocalFirstFailure', () => ({ reportLocalFirstFailure: h.report }));
vi.mock('@/lib/localFirst/studioRuntime', () => ({ getStudioRuntime: async () => (h.storage ? h.runtime : undefined), retryStudioRuntime: async () => undefined, studioDestination: () => h.destination }));
vi.mock('@/lib/pendingWork', () => ({ awaitBoardCreated: async () => undefined, updateLocalCreationSession: async () => undefined, writeLocalCreationSession: h.write }));
vi.mock('@/lib/builderforceApi', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/builderforceApi')>()), creationSessionsApi: { recordOutcome: async () => undefined } }));
vi.mock('@/domains/canvas/infrastructure/localFirst/boardReplica', () => ({ readBoard: async () => h.replica }));
vi.mock('@/domains/canvas/infrastructure/localFirst/boardMediaUrls', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/domains/canvas/infrastructure/localFirst/boardMediaUrls')>()), hydrateBoardMedia: h.media }));
vi.mock('@/domains/canvas/infrastructure/localFirst/boardOpen', () => ({ reconcileBoard: h.reconcile }));
vi.mock('@/domains/canvas/infrastructure/localFirst/boardConflicts', () => ({ listBoardConflicts: async () => [], captureBoardConflicts: async () => undefined }));
vi.mock('@/domains/canvas/infrastructure/localFirst/boardSyncOutcome', () => ({ isBoardAccepted: h.accepted }));
vi.mock('@/domains/canvas/infrastructure/localFirst/pullBoardSource', () => ({ BOARD_NOT_READABLE: 'board_not_readable', createPullBoardSource: () => ({}) }));
vi.mock('@/domains/canvas/infrastructure/localFirst/boardSession', () => ({
  openBoardSession: h.openBoardSession, setOnScreenBoard: () => undefined, onScreenBoardId: () => null, activeBoardSession: () => undefined,
}));

import { noteStudioBootedAgain } from '@/lib/localFirst/useStudioBoots';
import { CanvasTestValues } from '../testing/CanvasTestValues';
import { BoardProblemsProvider, useBoardProblems } from '../worldBoard/boardProblems';
import { useBoardOpen } from './useBoardOpen';

const REPLICA = { boardId: 'b1', header: { id: 'b1', version: 1, payload: { title: 'Board', mode: 'chat' } }, board: { nodes: [], edges: [] }, media: [], timeline: [], rejected: [], versions: {} };
const setNotice = vi.fn();
const ref = <T,>(current: T) => ({ current });

/** The board's page. `as` calls it a saved board, as it is once its draft was taken by a workspace. */
function openPage(first: 'local' | 'server' = 'server') {
  let session = { sessionId: 'b1', persistence: first, canEdit: true };
  const boardState = {
    t: (key: string) => key, setTitle: vi.fn(), setBranchParentId: vi.fn(), settleLoadedPhase: vi.fn(), commitRevision: vi.fn(),
    currentGraphRef: ref(''), hydratedRef: ref(false), lastSavedGraphRef: ref(''), pendingViewportRef: ref(null), sessionOpenCorrelationRef: ref('c'), viewportRef: ref(null),
  } as never;
  const sessionState = { setTimelineOnScreen: vi.fn(), setSessionMode_: vi.fn(), setPersistedObjectIds: vi.fn() } as never;
  const wrapper = ({ children }: { children: ReactNode }) => (
    <CanvasTestValues board={{ setNotice } as never} boardState={boardState} session={session} sessionState={sessionState}>
      <BoardProblemsProvider>{children}</BoardProblemsProvider>
    </CanvasTestValues>
  );
  const page = renderHook(() => ({ ...useBoardOpen(), problem: useBoardProblems().open }), { wrapper });
  return { ...page, as: (persistence: 'local' | 'server') => { session = { ...session, persistence }; page.rerender(); } };
}

beforeEach(() => {
  h.storage = true;
  h.destination = { kind: 'unbound' };
  h.replica = REPLICA;
  h.reconcile.mockResolvedValue({ kind: 'offline' });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); h.session.busy.mockReturnValue(false); h.accepted.mockResolvedValue(false); });

it('regression: a board whose storage came back is followed from then on', async () => {
  h.storage = false;
  const { result } = openPage();
  await waitFor(() => expect(result.current.problem?.text).toBe('noticeStorageUnavailable'));
  expect(h.subscribe).not.toHaveBeenCalled();
  h.storage = true;
  act(() => noteStudioBootedAgain());
  await waitFor(() => expect(h.subscribe).toHaveBeenCalledTimes(1));
});

const comeBack = () => act(async () => { document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('online')); await new Promise((done) => setTimeout(done, 20)); });

it('regression: without storage for sessions the session is not said to open by itself', async () => {
  h.storage = false;
  const { result } = openPage();
  await waitFor(() => expect(result.current.serverHold).toBe('unopened'));
});

it('regression: a board on this device whose open fails is told once and not opened over and over', async () => {
  h.media.mockRejectedValue(new Error('blob'));
  const { result } = openPage();
  await waitFor(() => expect(result.current.problem).not.toBeNull());
  expect(result.current.serverHold).toBe('unopened');
  await comeBack();
  expect(h.media).toHaveBeenCalledTimes(1);
  expect(h.report).toHaveBeenCalledTimes(1);

  // The person's "Try again" opens it.
  h.media.mockImplementation(async (_blobs, board) => board);
  act(() => result.current.problem!.retry());
  await waitFor(() => expect(result.current.boardLoaded).toBe(true));
  expect(result.current.serverHold).toBe('saving');
});

it.each([['a copy on this device', true], ['no copy on this device', false]])('regression: access that is given back is found when the person returns to the tab, with %s', async (_what, copy) => {
  h.destination = { kind: 'bound' };
  h.accepted.mockResolvedValue(true);
  if (!copy) h.replica = undefined;
  h.reconcile.mockResolvedValue({ kind: 'offline', error: 'board_not_readable' });
  const { result } = openPage();
  await waitFor(() => expect(result.current.serverHold).toBe('unreadable'));
  await comeBack();
  expect(result.current.serverHold).toBe('unreadable');

  h.reconcile.mockImplementation(async () => { h.replica = REPLICA; return { kind: 'current' }; });
  await comeBack();
  await waitFor(() => expect(result.current.serverHold).toBe('held'));
  expect(result.current.boardLoaded).toBe(true);
  const asked = h.reconcile.mock.calls.length;
  await comeBack();
  expect(h.reconcile).toHaveBeenCalledTimes(asked);
});

it('regression: an open that failed stays told until the server\'s board is in, whatever a retry comes to', async () => {
  h.reconcile.mockRejectedValueOnce(new Error('broken'));
  const { result } = openPage();
  await waitFor(() => expect(result.current.problem).not.toBeNull());
  const retry = async () => { setNotice.mockClear(); await act(async () => { result.current.problem!.retry(); await new Promise((done) => setTimeout(done, 20)); }); };

  await retry();
  expect(setNotice).toHaveBeenCalledWith('noticeLoadSessionFailed');
  expect(result.current.problem).not.toBeNull();

  h.session.busy.mockReturnValue(true);
  await retry();
  expect(setNotice).toHaveBeenCalledWith('noticeLoadSessionFailed');
  expect(result.current.problem).not.toBeNull();
  h.session.busy.mockReturnValue(false);

  const again = new Error('still broken');
  h.reconcile.mockRejectedValueOnce(again);
  await retry();
  expect(h.report).toHaveBeenCalledWith('useBoardOpen.retry', again);
  expect(result.current.problem).not.toBeNull();

  h.reconcile.mockResolvedValue({ kind: 'current' });
  await retry();
  expect(setNotice).not.toHaveBeenCalledWith('noticeLoadSessionFailed');
  expect(result.current.problem).toBeNull();
});

it('regression: a board that closes while it is being created leaves nothing open behind it', async () => {
  h.replica = undefined;
  const { result, unmount } = openPage();
  await waitFor(() => expect(result.current.problem).not.toBeNull());
  let written = (): void => undefined;
  h.write.mockImplementationOnce(() => new Promise<void>((done) => { written = done; }));
  const opening = result.current.ensureBoardSession({ board: { nodes: [], edges: [] }, timeline: [] });
  await vi.waitFor(() => expect(h.write).toHaveBeenCalled());
  unmount();
  h.replica = REPLICA;
  written();
  await opening;
  expect(h.openBoardSession.mock.calls).toEqual([[h.runtime.ctx, REPLICA, false]]);
});

it('regression: a second save while the board is being created, made by closing it, waits for that creation and is written', async () => {
  h.replica = undefined;
  const { result, unmount } = openPage();
  await waitFor(() => expect(result.current.problem).not.toBeNull());
  let written = (): void => undefined;
  h.write.mockImplementationOnce(() => new Promise<void>((done) => { written = done; }));
  const { ensureBoardSession } = result.current;
  const commit = vi.fn();
  const save = (name: string) => ensureBoardSession({ board: { nodes: [], edges: [] }, timeline: [] }).then((session) => { commit(name, session); });
  const first = save('first');
  await vi.waitFor(() => expect(h.write).toHaveBeenCalledTimes(1));
  const last = save('last');
  unmount();
  h.replica = REPLICA;
  written();
  await Promise.all([first, last]);
  expect(h.write).toHaveBeenCalledTimes(1);
  expect(commit.mock.calls).toEqual([['first', h.session], ['last', h.session]]);
  expect(h.openBoardSession).toHaveBeenCalledTimes(1);
});

it('regression: a draft a workspace took while it was open is a saved board at once', async () => {
  const { result, as } = openPage('local');
  await waitFor(() => expect(result.current.boardLoaded).toBe(true));
  expect(result.current.serverReady).toBe(false);
  h.destination = { kind: 'bound' };
  h.accepted.mockResolvedValue(true);
  as('server');
  await waitFor(() => expect(result.current.serverReady).toBe(true));
  expect(result.current.boardReconciled).toBe(true);
});
