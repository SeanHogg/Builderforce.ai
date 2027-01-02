/* regression: without the live channel a follower goes where the member they follow looks, and nowhere while that member has no view of their own. */
import type { ReactNode } from 'react';
import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

const inert = vi.hoisted(() => () => undefined);
const poll = vi.hoisted(() => ({ load: undefined as ((signal: AbortSignal) => Promise<void>) | undefined }));
vi.mock('../canvasRuntimeState', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useCanvasRuntimeState: () => ({
    clearPresence: inert, currentUserId: 'me', joinedCollaborator: null, loadingSession: false, presenceLive: false, presenceRelay: { dispose: inert },
    receivePresence: inert, sendPresence: inert, setCurrentUserId: inert, setJoinedCollaborator: inert, setMembers: inert, setRealtimeState: inert,
  }),
}));
vi.mock('@/hooks/usePolledResource', async (importOriginal) => ({
  ...(await importOriginal<object>()), // The hook polls twice: the members at once, and the beat of a running turn, which waits for its interval.
  usePolledResource: (load: (signal: AbortSignal) => Promise<void>, options: { immediate?: boolean }) => { if (options.immediate !== false) poll.load = load; },
}));
const report = vi.hoisted(() => vi.fn());
vi.mock('@/lib/localFirst/reportLocalFirstFailure', () => ({ reportLocalFirstFailure: report }));

import { creationSessionsApi } from '@/lib/builderforceApi';
import { DEFAULT_BOARD_CAMERA } from '@/domains/canvas/infrastructure/localFirst/boardCamera';
import { CanvasTestValues } from '../testing/CanvasTestValues';
import { useCanvasSessionSync } from './useCanvasSessionSync';

const show = vi.fn();
const refs = {
  activeMemberIdsRef: { current: new Set() }, activePresenceInitializedRef: { current: false }, currentGraphRef: { current: '' }, cursorRef: { current: null }, hydratedRef: { current: true },
  lastSavedGraphRef: { current: '' }, liveSocketRef: { current: null }, pendingFocusRef: { current: null }, revisionRef: { current: 0 }, viewportRef: { current: undefined },
};
const boardState = { ...refs, setSurface: inert, followingUserId: 'ada', t: (key: string) => key, thinking: false, brainRunStartedAt: null } as never;
const sessionState = { timeline: [], setTimelineOnScreen: inert, isComposingPrompt: false } as never;
const props = { ensureBoardSession: async () => ({ commit: async () => undefined, appendMessages: async () => undefined }), refreshFromServer: async () => undefined, serverReady: false, openApp: inert } as never;
const wrapper = ({ children }: { children: ReactNode }) => (
  <CanvasTestValues board={{ worldCameraRef: { current: { show } } } as never} boardState={boardState} sessionState={sessionState} host={{}}>{children}</CanvasTestValues>
);

afterEach(() => { cleanup(); vi.restoreAllMocks(); show.mockClear(); });

it('regression: a member who has no view of their own yet moves nobody, and their first one does', async () => {
  let viewport: object = DEFAULT_BOARD_CAMERA;
  vi.spyOn(creationSessionsApi, 'presence').mockImplementation(async () => ({ revision: 0, currentUserId: 'me', members: [{ userId: 'ada', viewport }] }) as never);
  renderHook(() => useCanvasSessionSync(props), { wrapper });
  const { signal } = new AbortController();
  await poll.load!(signal);
  expect(show).not.toHaveBeenCalled();
  viewport = { x: 40, y: -20, zoom: 2 };
  await poll.load!(signal);
  expect(show.mock.calls).toEqual([[{ x: 40, y: -20, zoom: 2 }]]);
  expect(report).not.toHaveBeenCalled();
});
