import type { ReactNode } from 'react';
import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CanvasObject } from '@/domains/canvas/domain/canvasObject';

/* regression: a dropped file's result waited out the autosave debounce, which every further edit restarts; a reload meanwhile lost it. */

const inert = vi.hoisted(() => () => undefined);
vi.mock('../canvasRuntimeState', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useCanvasRuntimeState: () => ({
    clearPresence: inert, currentUserId: null, joinedCollaborator: null, loadingSession: false, presenceLive: false, presenceRelay: { dispose: inert },
    receivePresence: inert, sendPresence: inert, setCurrentUserId: inert, setJoinedCollaborator: inert, setMembers: inert, setRealtimeState: inert,
  }),
}));
vi.mock('@/hooks/usePolledResource', async (importOriginal) => ({ ...(await importOriginal<object>()), usePolledResource: inert }));

const openSocket = vi.hoisted(() => vi.fn());
const report = vi.hoisted(() => vi.fn());
vi.mock('@/lib/polling/reconnectPolicy', async (importOriginal) => ({ ...(await importOriginal<object>()), openSocket }));
vi.mock('@/lib/localFirst/reportLocalFirstFailure', () => ({ reportLocalFirstFailure: report }));

import { creationSessionsApi } from '@/lib/builderforceApi';
import { CanvasTestValues } from '../testing/CanvasTestValues';
import { setImportPhase } from '../importActivity';
import { useCanvasSessionSync } from './useCanvasSessionSync';

const card = (importPending: boolean, x = 0): CanvasObject => ({ id: 'dropped', type: 'creation', position: { x, y: 0 }, data: { kind: 'file', title: 'report.docx', importPending } });
const commit = vi.fn(async () => ({ written: 1, deleted: 0, conflicts: [], versions: {}, merged: {} }));
const ensureBoardSession = vi.fn(async () => ({ commit, appendMessages: async () => undefined }));
const props = { ensureBoardSession, refreshFromServer: async () => undefined, serverReady: false, openApp: inert } as never;
const refs = {
  activeMemberIdsRef: { current: new Set() }, activePresenceInitializedRef: { current: false }, currentGraphRef: { current: '' }, cursorRef: { current: null }, hydratedRef: { current: true },
  lastSavedGraphRef: { current: '' }, liveSocketRef: { current: null }, pendingFocusRef: { current: null }, revisionRef: { current: 0 }, viewportRef: { current: undefined },
};
const boardState = { ...refs, setSurface: inert, followingUserId: null, t: (key: string) => key, thinking: false, brainRunStartedAt: null } as never;
const sessionState = { timeline: [], setTimelineOnScreen: inert, isComposingPrompt: false } as never;

let nodes: CanvasObject[] = [];
let host: { initialFocusId?: string; focusRequest?: number } = {};
const setSelectedId = vi.fn();
const setSelectedIds = vi.fn();
const wrapper = ({ children }: { children: ReactNode }) => (
  <CanvasTestValues board={{ nodes, setSelectedId, setSelectedIds } as never} boardState={boardState} sessionState={sessionState} host={host}>{children}</CanvasTestValues>
);

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => {
  cleanup();
  setImportPhase('dropped', undefined);
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe('the object a canvas is opened at', () => {
  it('regression: opening the same object again selects it again, and a mere re-render does not', () => {
    nodes = [card(false)];
    host = { initialFocusId: 'dropped', focusRequest: 1 };
    const page = renderHook(() => useCanvasSessionSync(props), { wrapper });
    expect(setSelectedId).toHaveBeenCalledTimes(1);
    host = { ...host };
    page.rerender();
    expect(setSelectedId).toHaveBeenCalledTimes(1);
    host = { initialFocusId: 'dropped', focusRequest: 2 };
    page.rerender();
    expect(setSelectedId).toHaveBeenCalledTimes(2);
    // Objects chosen in between are let go: the World shows the several before the one.
    expect(setSelectedIds).toHaveBeenLastCalledWith(['dropped']);
    host = {};
  });
});

describe('the live channel of a canvas', () => {
  it('regression: a message that cannot be read is reported, and the channel stays open', () => {
    const socket: { onmessage?: (event: { data: string }) => void; close: () => void } = { close: vi.fn() };
    openSocket.mockReturnValue(socket);
    vi.spyOn(creationSessionsApi, 'liveUrl').mockReturnValue('wss://live.example/board');
    const live = { ...(props as object), serverReady: true } as never;
    const page = renderHook(() => useCanvasSessionSync(live), { wrapper: ({ children }: { children: ReactNode }) => (
      <CanvasTestValues board={{ nodes, setSelectedId, setSelectedIds } as never} boardState={boardState} session={{ persistence: 'server' } as never} sessionState={sessionState} host={host}>{children}</CanvasTestValues>
    ) });
    expect(openSocket).toHaveBeenCalledTimes(1);
    report.mockClear();
    socket.onmessage!({ data: '{not json' });
    expect(report).toHaveBeenCalledWith('canvasLiveFrame', expect.any(SyntaxError));
    expect(socket.close).not.toHaveBeenCalled();
    page.unmount();
  });
});

describe('the autosave of a dropped file', () => {
  it('regression: its card, and then its content, is saved without waiting out the debounce', async () => {
    nodes = [];
    const page = renderHook(() => useCanvasSessionSync(props), { wrapper });
    await vi.advanceTimersByTimeAsync(300);
    commit.mockClear();
    const put = async (next: CanvasObject) => { nodes = [next]; page.rerender(); await vi.advanceTimersByTimeAsync(1); };

    setImportPhase('dropped', 'reading');
    await put(card(true));
    expect(commit).toHaveBeenCalledTimes(1);
    await put(card(false));
    expect(commit).toHaveBeenCalledTimes(2);

    // Moving the finished card is an ordinary edit again.
    await put(card(false, 50));
    expect(commit).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(300);
    expect(commit).toHaveBeenCalledTimes(3);
  });
});
