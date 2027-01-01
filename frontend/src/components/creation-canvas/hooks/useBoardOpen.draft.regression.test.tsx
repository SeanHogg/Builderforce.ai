import type { ReactNode } from 'react';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

/* regression: a host's draft opened on the demo, and a panel with nothing on it never showed what another panel had saved there. */

const h = vi.hoisted(() => ({
  reconcile: vi.fn(),
  runtime: { store: { subscribe: () => () => undefined }, blobs: {}, ctx: {}, transport: {} },
  setLoadingSession: vi.fn(),
}));
vi.mock('../canvasRuntimeState', () => ({ useCanvasRuntimeState: () => ({ setAllMembers: vi.fn(), setCurrentUserId: vi.fn(), setLoadingSession: h.setLoadingSession, setMembers: vi.fn() }) }));
vi.mock('@/lib/localFirst/studioRuntime', () => ({ getStudioRuntime: async () => h.runtime, retryStudioRuntime: vi.fn(), studioDestination: () => ({ kind: 'none' }) }));
vi.mock('@/lib/pendingWork', () => ({ awaitBoardCreated: async () => undefined, updateLocalCreationSession: async () => undefined, writeLocalCreationSession: async () => undefined }));
vi.mock('@/lib/builderforceApi', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/builderforceApi')>()), creationSessionsApi: { recordOutcome: async () => undefined } }));
vi.mock('@/domains/canvas/infrastructure/localFirst/boardReplica', () => ({ readBoard: async () => undefined }));
vi.mock('@/domains/canvas/infrastructure/localFirst/boardOpen', () => ({ reconcileBoard: h.reconcile }));

import { UNNAMED_SESSION } from '@builderforce/creation-canvas-contract';
import { addHostDraft, draftTouched } from '@/domains/canvas/infrastructure/localFirst/hostDrafts';
import { CanvasTestValues } from '../testing/CanvasTestValues';
import { useBoardOpen } from './useBoardOpen';

const ref = <T,>(current: T) => ({ current });
const setNodesOnScreen = vi.fn(), setEdgesOnScreen = vi.fn(), setTitle = vi.fn();

function open(sessionId: string) {
  const session = { sessionId, persistence: 'local' as 'local' | 'server', canEdit: true };
  const boardState = {
    t: (key: string) => key, setTitle, setBranchParentId: vi.fn(), settleLoadedPhase: vi.fn(), commitRevision: vi.fn(),
    currentGraphRef: ref(''), hydratedRef: ref(false), lastSavedGraphRef: ref(''), pendingViewportRef: ref(null), sessionOpenCorrelationRef: ref('c'), viewportRef: ref(null),
  } as never;
  const sessionState = { setTimelineOnScreen: vi.fn(), setSessionMode_: vi.fn(), setPersistedObjectIds: vi.fn() } as never;
  const board = { setNodesOnScreen, setEdgesOnScreen } as never;
  let shown = session;
  const wrapper = ({ children }: { children: ReactNode }) => (
    <CanvasTestValues board={board} boardState={boardState} session={shown} sessionState={sessionState}>{children}</CanvasTestValues>
  );
  const page = renderHook(() => useBoardOpen(), { wrapper });
  return { ...page, saved: () => { shown = { ...session, persistence: 'server' }; page.rerender(); } };
}

beforeEach(() => { h.reconcile.mockReset().mockResolvedValue({ kind: 'offline' }); });
afterEach(() => { cleanup(); vi.clearAllMocks(); });

it('regression: a host\'s draft opens with nothing on it, under the name nobody gave it, and any other board as before', async () => {
  addHostDraft('d1');
  const draft = open('d1');
  expect(setNodesOnScreen).toHaveBeenCalledWith([]);
  expect(setEdgesOnScreen).toHaveBeenCalledWith([]);
  expect(setTitle).toHaveBeenCalledWith(UNNAMED_SESSION);
  await waitFor(() => expect(draft.result.current.boardLoaded).toBe(true));
  cleanup();
  setNodesOnScreen.mockClear();
  const other = open('guest');
  await waitFor(() => expect(other.result.current.boardLoaded).toBe(true));
  expect(setNodesOnScreen).not.toHaveBeenCalled();
});

it('regression: once the workspace has the board of a draft nothing was put on here, it is read there', async () => {
  addHostDraft('d2');
  const { result, saved } = open('d2');
  await waitFor(() => expect(result.current.boardLoaded).toBe(true));
  expect(h.reconcile).toHaveBeenCalledTimes(1);
  saved();
  await waitFor(() => expect(h.reconcile).toHaveBeenCalledTimes(2));
});

it('regression: a draft with something on it stays as it is on screen when it is saved', async () => {
  addHostDraft('d3');
  const { result, saved } = open('d3');
  await waitFor(() => expect(result.current.boardLoaded).toBe(true));
  draftTouched('d3');
  saved();
  await act(async () => { await new Promise((done) => setTimeout(done, 20)); });
  expect(h.reconcile).toHaveBeenCalledTimes(1);
});
