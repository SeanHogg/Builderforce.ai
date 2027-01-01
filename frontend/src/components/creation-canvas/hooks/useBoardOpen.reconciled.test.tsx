/**
 * `boardReconciled` from the producer side: `useBoardOpen` (through `useBoardReadIn`, which owns the flag)
 * says the board on screen has been reconciled with the server only once a reconcile that reached the server
 * has been applied: the open's or any later read-in's. The frontier report waits on it
 * (`useReportBoardFrontier`), so a stale replica can never move the server's stage backward, and a
 * board opened offline still reports once a later read-in reconciles it. A board this device created is
 * reconciled when the server accepts it, and a board switch never inherits the last board's flag.
 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => {
  const session = { busy: vi.fn(() => false), rebase: vi.fn(), dispose: vi.fn(), changedExternally: vi.fn(() => false), exclusive: (work: () => unknown) => work() };
  const replica = { header: { payload: { title: 'T', mode: 'chat' } }, rejected: [], board: { nodes: [], edges: [] }, media: {} };
  const listeners: Array<() => void> = [];
  const runtime = { store: { subscribe: (listener: () => void) => { listeners.push(listener); return () => undefined; } }, blobs: {}, ctx: {}, transport: {} };
  const ref = <T,>(current: T) => ({ current });
  const fn = () => () => undefined;
  return {
    session, replica, runtime, listeners,
    accepted: vi.fn(async () => false),
    destination: { kind: 'none' } as { kind: string },
    readBoard: vi.fn(),
    reconcileBoard: vi.fn(),
    slices: {
      graph: { setNodesOnScreen: fn(), setEdgesOnScreen: fn() },
      selection: { setSelectedId: fn(), setSelectedIds: fn() },
      flow: { worldCameraRef: ref(null) },
      refs: {
        commitRevision: fn(), currentGraphRef: ref('{"nodes":[],"edges":[]}'), hydratedRef: ref(false), lastSavedGraphRef: ref('{"nodes":[],"edges":[]}'),
        pendingViewportRef: ref(null), sessionOpenCorrelationRef: ref('c'), viewportRef: ref(null),
      },
      view: { setTitle: fn() },
      branching: { setBranchParentId: fn() },
      i18n: { t: (key: string) => key },
      notice: { setNotice: fn(), noteSaveState: fn() },
      surface: { settleLoadedPhase: fn() },
      runtimeState: { setAllMembers: fn(), setCurrentUserId: fn(), setLoadingSession: fn(), setMembers: fn() },
      facts: { sessionId: 'b1', persistence: 'local', canEdit: false },
      controls: { setRole: fn() },
      timeline: { setTimelineOnScreen: fn() },
      proposals: { setSessionMode_: fn() },
      objects: { setPersistedObjectIds: fn() },
    },
  };
});

vi.mock('../canvasBoardSlices', () => ({
  useCanvasGraph: () => h.slices.graph,
  useCanvasSelection: () => h.slices.selection,
  useCanvasFlowRefs: () => h.slices.flow,
  useCanvasRefsSlice: () => h.slices.refs,
  useCanvasViewSlice: () => h.slices.view,
  useCanvasBranchingSlice: () => h.slices.branching,
  useCanvasI18nSlice: () => h.slices.i18n,
  useCanvasNoticeWriters: () => h.slices.notice,
  useCanvasSurfaceSlice: () => h.slices.surface,
}));
vi.mock('../canvasRuntimeState', () => ({ useCanvasRuntimeState: () => h.slices.runtimeState }));
vi.mock('../chrome/canvasSessionContext', () => ({ useCanvasSessionFacts: () => h.slices.facts, useCanvasSessionControls: () => h.slices.controls }));
vi.mock('../chrome/canvasSessionSlices', () => ({
  useSessionTimelineSlice: () => h.slices.timeline,
  useSessionProposalsSlice: () => h.slices.proposals,
  useSessionObjectsSlice: () => h.slices.objects,
}));
vi.mock('../sessionBoardWriters', () => ({ drainSessionBoardWrites: () => undefined }));
vi.mock('../canvasBoardLoad', () => ({ rejectedObjectKinds: () => '' }));
vi.mock('../localTimeline', () => ({ timelineFromLocal: () => [] }));
vi.mock('@/lib/canvas/BoardOnScreenContext', () => ({ useBoardOnScreen: () => false }));
vi.mock('@/lib/activity/tracker', () => ({ trackActivity: () => undefined }));
vi.mock('@/lib/canvasHost', () => ({ canvasSurface: () => 'web' }));
vi.mock('@/lib/builderforceApi', () => ({ creationSessionsApi: { recordOutcome: async () => undefined } }));
vi.mock('@/lib/apiClient', () => ({ faultText: () => 'fault' }));
vi.mock('@/lib/brain', () => ({ normalizeChatMode: (mode: string) => mode }));
vi.mock('@/lib/canvasBrainMirror', () => ({ withoutBrainMirror: (board: unknown) => board }));
vi.mock('@/lib/localFirst/reportLocalFirstFailure', () => ({ reportLocalFirstFailure: () => undefined }));
vi.mock('@/lib/localFirst/studioRuntime', () => ({ getStudioRuntime: async () => h.runtime, studioDestination: () => h.destination }));
vi.mock('@/lib/pendingWork', () => ({ awaitBoardCreated: async () => undefined, updateLocalCreationSession: async () => undefined, writeLocalCreationSession: async () => undefined }));
vi.mock('@/domains/canvas/infrastructure/localFirst/boardConflicts', () => ({ listBoardConflicts: async () => [], captureBoardConflicts: async () => undefined }));
vi.mock('@/domains/canvas/infrastructure/localFirst/boardOpen', () => ({ reconcileBoard: (...args: unknown[]) => h.reconcileBoard(...args) }));
vi.mock('@/domains/canvas/infrastructure/localFirst/boardReplica', () => ({ readBoard: (...args: unknown[]) => h.readBoard(...args) }));
vi.mock('@/domains/canvas/infrastructure/localFirst/boardSyncOutcome', () => ({ isBoardAccepted: () => h.accepted() }));
vi.mock('@/domains/canvas/infrastructure/localFirst/boardSession', () => ({
  openBoardSession: () => h.session, setOnScreenBoard: () => undefined, onScreenBoardId: () => null,
}));
vi.mock('@/domains/canvas/infrastructure/localFirst/boardMediaUrls', () => ({ hydrateBoardMedia: async (_blobs: unknown, board: unknown) => board }));
vi.mock('@/domains/canvas/infrastructure/localFirst/pullBoardSource', () => ({ BOARD_NOT_READABLE: 'not_readable', createPullBoardSource: () => ({}) }));
vi.mock('@/domains/canvas/infrastructure/localFirst/studioBoards', () => ({ storedTimelineOf: () => [] }));
vi.mock('@/domains/canvas/application/PersistCanvas', () => ({ boardSignature: (board: unknown) => JSON.stringify(board) }));

import { useBoardOpen } from './useBoardOpen';

const replaced = () => ({ kind: 'replaced', replica: h.replica, rejected: [] });

/** Open the board and wait until the open's reconcile has been asked. */
async function open() {
  const hook = renderHook(() => useBoardOpen());
  await waitFor(() => expect(h.reconcileBoard).toHaveBeenCalled());
  return hook;
}

beforeEach(() => {
  vi.clearAllMocks();
  h.session.busy.mockReturnValue(false);
  h.readBoard.mockResolvedValue(h.replica);
  h.accepted.mockResolvedValue(false);
  h.listeners.length = 0;
  h.destination = { kind: 'none' };
  h.slices.facts.sessionId = 'b1';
  h.slices.facts.persistence = 'local';
});

/** A store change: the follow effect re-checks (after its 150 ms debounce) whether the server has accepted the board. */
function storeChanged() {
  for (const listener of h.listeners) listener();
}

describe('useBoardOpen: boardReconciled', () => {
  it('regression: the replica path is reconciled once the open\'s reconcile is applied', async () => {
    h.reconcileBoard.mockResolvedValue({ kind: 'current' });
    const { result } = await open();
    await waitFor(() => expect(result.current.boardReconciled).toBe(true));
  });

  it('regression: the seeded path (a board the device did not hold) is reconciled', async () => {
    h.readBoard.mockResolvedValueOnce(undefined).mockResolvedValue(h.replica);
    h.reconcileBoard.mockResolvedValue({ kind: 'seeded', replica: h.replica, rejected: [] });
    const { result } = await open();
    await waitFor(() => expect(result.current.boardLoaded).toBe(true));
    expect(result.current.boardReconciled).toBe(true);
  });

  it('regression: an offline open is not reconciled', async () => {
    h.reconcileBoard.mockResolvedValue({ kind: 'offline' });
    const { result } = await open();
    await waitFor(() => expect(result.current.boardLoaded).toBe(true));
    expect(result.current.boardReconciled).toBe(false);
  });

  it('regression: an offline open becomes reconciled after a later read-in from the server', async () => {
    h.reconcileBoard.mockResolvedValueOnce({ kind: 'offline' });
    const { result } = await open();
    await waitFor(() => expect(result.current.boardLoaded).toBe(true));
    expect(result.current.boardReconciled).toBe(false);
    // Back online: the presence poll (or the live room) asks for the server's board.
    h.reconcileBoard.mockResolvedValue({ kind: 'current' });
    await act(async () => { await result.current.refreshFromServer('updated'); });
    expect(result.current.boardReconciled).toBe(true);
  });

  it('regression: a read-in refused for a write in flight does not reconcile; the deferred apply then does', async () => {
    h.reconcileBoard.mockResolvedValueOnce({ kind: 'offline' });
    const { result } = await open();
    await waitFor(() => expect(result.current.boardLoaded).toBe(true));
    // The gate lets it through while idle; a commit starts while the server is being read.
    h.reconcileBoard.mockImplementationOnce(async () => { h.session.busy.mockReturnValue(true); return replaced(); });
    await act(async () => { await result.current.refreshFromServer('updated'); });
    expect(result.current.boardReconciled).toBe(false);
    // The tab goes idle and the deferred refresh is applied.
    h.session.busy.mockReturnValue(false);
    h.reconcileBoard.mockResolvedValue(replaced());
    await act(async () => { await result.current.refreshFromServer('updated'); });
    expect(result.current.boardReconciled).toBe(true);
  });

  it('regression: a new server board this device created is not reconciled until the server accepts it, and is once it does', async () => {
    h.slices.facts.persistence = 'server';
    h.destination = { kind: 'bound' };
    // Created here, its create not yet accepted: the open has no server to reconcile with.
    h.reconcileBoard.mockResolvedValue({ kind: 'offline' });
    const { result } = await open();
    await waitFor(() => expect(result.current.boardLoaded).toBe(true));
    await waitFor(() => expect(h.listeners.length).toBeGreaterThan(0));
    storeChanged();
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(result.current.boardReconciled).toBe(false);
    // The push is acknowledged: the board the server holds is the one this device made.
    h.accepted.mockResolvedValue(true);
    storeChanged();
    await waitFor(() => expect(result.current.boardReconciled).toBe(true));
  });

  it('regression: an accepted board opened offline is NOT reconciled by a store change that finds it accepted', async () => {
    h.slices.facts.persistence = 'server';
    h.destination = { kind: 'bound' };
    h.accepted.mockResolvedValue(true);
    h.reconcileBoard.mockResolvedValue({ kind: 'offline' });
    const { result } = await open();
    await waitFor(() => expect(result.current.boardLoaded).toBe(true));
    await waitFor(() => expect(h.listeners.length).toBeGreaterThan(0));
    storeChanged();
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(result.current.boardReconciled).toBe(false);
  });

  it('regression: switching to another board in the same mounted instance starts unreconciled', async () => {
    h.reconcileBoard.mockResolvedValue({ kind: 'current' });
    const { result, rerender } = await open();
    await waitFor(() => expect(result.current.boardReconciled).toBe(true));
    // The next board opens offline: nothing of the first board's reconcile carries over.
    h.reconcileBoard.mockResolvedValue({ kind: 'offline' });
    h.slices.facts.sessionId = 'b2';
    rerender();
    expect(result.current.boardReconciled).toBe(false);
    await waitFor(() => expect(h.reconcileBoard).toHaveBeenCalledWith(expect.anything(), 'b2', expect.anything()));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(result.current.boardReconciled).toBe(false);
  });
});
