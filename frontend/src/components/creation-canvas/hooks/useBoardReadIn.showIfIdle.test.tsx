import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useBoardReadIn, type UseBoardReadInDeps } from './useBoardReadIn';
import { REFRESH_REFUSED } from './refreshGate';
import type { BoardReplica } from '@/domains/canvas/infrastructure/localFirst/boardReplica';
import type { CanvasBoard } from '@/domains/canvas/domain/canvasBoard';

vi.mock('@/lib/localFirst/studioRuntime', () => ({ getStudioRuntime: async () => undefined, studioDestination: () => ({ kind: 'none' }) }));
vi.mock('@/lib/localFirst/reportLocalFirstFailure', () => ({ reportLocalFirstFailure: () => undefined }));
vi.mock('@/domains/canvas/infrastructure/localFirst/studioBoards', () => ({ storedTimelineOf: () => [] }));
vi.mock('../localTimeline', () => ({ timelineFromLocal: () => [] }));
vi.mock('@/lib/pendingWork', () => ({ updateLocalCreationSession: async () => undefined }));

const replica = { header: { payload: { title: 'T', mode: 'chat' } }, rejected: [], board: { nodes: [], edges: [] } } as unknown as BoardReplica;
const board = { nodes: [], edges: [] } as unknown as CanvasBoard;

function setup() {
  const session = { busy: vi.fn(() => false), rebase: vi.fn() };
  const setNodes = vi.fn();
  const deps = {
    canEdit: true,
    commitRevision: vi.fn(),
    currentGraphRef: { current: '{"nodes":[],"edges":[]}' },
    lastSavedGraphRef: { current: '{"nodes":[],"edges":[]}' },
    persistence: 'local',
    sessionId: 'b1',
    boardSessionRef: { current: session },
    pendingRevisionRef: { current: null },
    applyServerDetailRef: { current: vi.fn() },
    setServerReady: vi.fn(), setSessionRole: vi.fn(), setTitle: vi.fn(), setNodes, setEdges: vi.fn(), setTimeline: vi.fn(),
    setSessionMode_: vi.fn(), setBranchParentId: vi.fn(), setNotice: vi.fn(),
    t: ((key: string) => key) as unknown as UseBoardReadInDeps['t'],
  } as unknown as UseBoardReadInDeps;
  return { session, setNodes, ...renderHook(() => useBoardReadIn(deps)) };
}

describe('useBoardReadIn.showIfIdle', () => {
  it('regression: a follow that resolves during an edit does not replace the screen, and applies once idle', () => {
    const { result, session, setNodes } = setup();
    // The follow read the store and hydrated; meanwhile the person started a commit.
    session.busy.mockReturnValue(true);
    expect(result.current.showIfIdle(replica, board)).toBe(REFRESH_REFUSED);
    expect(session.rebase).not.toHaveBeenCalled();
    expect(setNodes).not.toHaveBeenCalled();
    // The tab goes idle: the retried follow applies the same board.
    session.busy.mockReturnValue(false);
    expect(result.current.showIfIdle(replica, board)).toBe(board);
    expect(session.rebase).toHaveBeenCalledWith(replica);
    expect(setNodes).toHaveBeenCalledWith(board.nodes);
  });
});
