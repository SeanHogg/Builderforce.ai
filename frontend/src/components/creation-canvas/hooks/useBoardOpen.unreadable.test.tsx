import type { ReactNode } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * regression: opening the address of a board this person cannot read (deleted, never shared, access revoked) showed the reconcile's
 * own code, "board_not_readable", as the notice; a board out of reach with no reason showed the word "load".
 */

const h = vi.hoisted(() => ({
  outcome: { kind: 'offline' } as { kind: 'offline'; error?: string },
  runtime: { store: { subscribe: () => () => undefined }, blobs: {}, ctx: {}, transport: {} },
  setLoadingSession: vi.fn(),
  /** Whether this browser can hold boards. */
  storage: true,
  retryStudioRuntime: vi.fn<() => Promise<void>>(),
}));

vi.mock('../canvasRuntimeState', () => ({ useCanvasRuntimeState: () => ({ setAllMembers: vi.fn(), setCurrentUserId: vi.fn(), setLoadingSession: h.setLoadingSession, setMembers: vi.fn() }) }));
vi.mock('@/lib/localFirst/studioRuntime', () => ({ getStudioRuntime: async () => (h.storage ? h.runtime : undefined), retryStudioRuntime: h.retryStudioRuntime, studioDestination: () => ({ kind: 'none' }) }));
vi.mock('@/lib/pendingWork', () => ({ awaitBoardCreated: async () => undefined, updateLocalCreationSession: async () => undefined, writeLocalCreationSession: async () => undefined }));
// The real module otherwise: the board's modules build their API clients from it as they load.
vi.mock('@/lib/builderforceApi', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/builderforceApi')>()), creationSessionsApi: { recordOutcome: async () => undefined } }));
vi.mock('@/domains/canvas/infrastructure/localFirst/boardReplica', () => ({ readBoard: async () => undefined }));
vi.mock('@/domains/canvas/infrastructure/localFirst/boardOpen', () => ({ reconcileBoard: async () => h.outcome }));

import { CanvasTestValues } from '../testing/CanvasTestValues';
import { BoardProblemsProvider, useBoardProblems } from '../worldBoard/boardProblems';
import { useBoardOpen } from './useBoardOpen';

const setNotice = vi.fn();
const ref = <T,>(current: T) => ({ current });
const wrapper = ({ children }: { children: ReactNode }) => (
  <CanvasTestValues
    board={{ setNotice } as never}
    boardState={{
      t: (key: string) => key, setTitle: vi.fn(), setBranchParentId: vi.fn(), settleLoadedPhase: vi.fn(), commitRevision: vi.fn(),
      currentGraphRef: ref(''), hydratedRef: ref(false), lastSavedGraphRef: ref(''), pendingViewportRef: ref(null), sessionOpenCorrelationRef: ref('c'), viewportRef: ref(null),
    } as never}
    session={{ sessionId: 'b1', persistence: 'server', canEdit: true }}
    sessionState={{ setTimelineOnScreen: vi.fn(), setSessionMode_: vi.fn(), setPersistedObjectIds: vi.fn() } as never}
  >{children}</CanvasTestValues>
);

async function noticeFor(error?: string) {
  h.outcome = { kind: 'offline', ...(error ? { error } : {}) };
  renderHook(() => useBoardOpen(), { wrapper });
  await waitFor(() => expect(h.setLoadingSession).toHaveBeenCalledWith(false));
  return setNotice.mock.calls.at(-1)?.[0];
}

beforeEach(() => { setNotice.mockClear(); h.setLoadingSession.mockClear(); });

describe('useBoardOpen: a board this device never held and cannot read', () => {
  it.each([['board_not_readable'], [undefined]])('regression: %s ends the loading state and says it in words', async (error) => {
    expect(await noticeFor(error)).toBe('noticeLoadSessionFailed');
  });

  it('keeps a reason the server gave in words', async () => {
    expect(await noticeFor('Too many requests. Try again in a minute.')).toBe('Too many requests. Try again in a minute.');
  });

  it('regression: what stopped it stays told, and trying again asks for the storage, then for the board', async () => {
    h.storage = false;
    h.retryStudioRuntime.mockImplementation(async () => { h.storage = true; });
    h.outcome = { kind: 'offline' };
    const { result } = renderHook(() => { useBoardOpen(); return useBoardProblems(); }, {
      wrapper: ({ children }: { children: ReactNode }) => wrapper({ children: <BoardProblemsProvider>{children}</BoardProblemsProvider> }),
    });
    await waitFor(() => expect(result.current.open?.text).toBe('noticeStorageUnavailable'));
    act(() => result.current.open!.retry());
    await waitFor(() => expect(result.current.open?.text).toBe('noticeLoadSessionFailed'));
    expect(h.retryStudioRuntime).toHaveBeenCalledTimes(1);
    h.outcome = { kind: 'offline', error: 'The session is being moved.' };
    act(() => result.current.open!.retry());
    await waitFor(() => expect(result.current.open?.text).toBe('The session is being moved.'));
    expect(h.retryStudioRuntime).toHaveBeenCalledTimes(1);
  });
});
