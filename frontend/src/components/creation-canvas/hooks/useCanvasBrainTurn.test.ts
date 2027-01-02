import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement, type ReactNode } from 'react';
import { renderHook, act } from '@testing-library/react';
import { getRunSnapshot, resetBrainRunStore } from '@seanhogg/builderforce-brain-embedded';

const mocks = vi.hoisted(() => ({ runCanvasGroupTurn: vi.fn() }));

vi.mock('../brainTurn/runCanvasGroupTurn', () => ({ runCanvasGroupTurn: mocks.runCanvasGroupTurn }));
vi.mock('@/lib/chunkErrorRecovery', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/chunkErrorRecovery')>()), recoverIfChunkLoadError: () => false }));
vi.mock('@/lib/activity/tracker',() => ({ trackActivity: vi.fn() }));
vi.mock('@/lib/canvasHost', () => ({ canvasSurface: () => 'web' }));
vi.mock('@/lib/builderforceApi', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/builderforceApi')>()), creationSessionsApi: { recordOutcome: vi.fn() } }));
vi.mock('@/lib/auth', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/auth')>()), getStoredTenantToken: () => 'token' }));

import { useCanvasBrainTurn } from './useCanvasBrainTurn';
import { canvasRunKey } from '../brainTurn/canvasRunKey';
import { CanvasTestValues } from '../testing/CanvasTestValues';

const flush = async () => { await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); }); };

/** The board, its history and the session are read from context: the same spies the old arguments carried are provided there. */
function deps(runtimeOverrides: Record<string, unknown> = {}, boardState: Record<string, unknown> = {}) {
  const record = vi.fn();
  const board = {
    nodes: [{ id: 'chat-1', data: { kind: 'chat' } }], edges: [], setEdges: vi.fn(), setNodes: vi.fn(), setNotice: vi.fn(), setSelectedId: vi.fn(), setSelectedIds: vi.fn(),
  };
  const requireAccount = vi.fn();
  const appendTimeline = vi.fn(() => 'row');
  const wrapper = ({ children }: { children: ReactNode }) => createElement(CanvasTestValues, {
    board: board as never,
    session: { sessionId: 'turn-test', persistence: 'local', requireAccount },
    history: { journalRef: { current: { begin: vi.fn(() => vi.fn()), record } } as never },
    // What the hook used to be handed is published where it now reads it: the runtime, the board's state and the session's state.
    runtime: {
      appendTimeline, currentUserId: 'u1', members: [], effectiveSelectedIds: [], evermindProjectId: null, memoryEnabled: false,
      runShapingControls: { runShaping: { effort: 'balanced', thinking: false } }, resolvedScopeMode: 'canvas', scopedNodeIds: new Set<string>(), scopedNodes: [],
      stage: { reset: vi.fn(), edges: () => [], drain: () => [] }, ...runtimeOverrides,
    } as never,
    boardState: {
      autoApplyRef: { current: true }, canvasNotices: {}, describeTurnError: (error: unknown) => `described: ${error instanceof Error ? error.message : String(error)}`,
      inFlightRequestRef: { current: '' }, turnScopeRef: { current: null }, inFlightUseCaseIdRef: { current: null }, initialPromptSubmittedRef: { current: false },
      modeGate: { request: (run: () => void) => run() }, modelSelection: { mode: 'auto' }, prompt: '', setActiveAgentIds: vi.fn(), setGuestLimit: vi.fn(), setModelRefusal: vi.fn(),
      setPrompt: vi.fn(), t: (key: string) => key, title: 'Board', turnToolCallsRef: { current: new Set<string>() },
      ...boardState,
    } as never,
    sessionState: {
      sessionMode: 'work', setAcceptedProposalIds: vi.fn(), setAutoApplyPending: vi.fn(), setProposedChanges: vi.fn(), timeline: [],
    } as never,
  }, children);
  return { deps: { canvasActions: [] }, wrapper, record, setNotice: board.setNotice, appendTimeline: appendTimeline as ReturnType<typeof vi.fn> };
}

describe('useCanvasBrainTurn', () => {
  beforeEach(() => { resetBrainRunStore(); mocks.runCanvasGroupTurn.mockReset().mockResolvedValue(undefined); });

  it('regression: a throw before the run starts clears the pending bubble and the in-flight guard, and is reported', async () => {
    const built = deps();
    built.appendTimeline.mockImplementationOnce(() => { throw new Error('transcript write failed'); });
    const { result } = renderHook(() => useCanvasBrainTurn(built.deps), { wrapper: built.wrapper });

    act(() => { result.current.evaluateCanvas('hello'); });
    await flush();

    // The bubble opened by the accepted turn is gone, and nothing reached the run.
    expect(getRunSnapshot(canvasRunKey('turn-test')).pendingTurn ?? null).toBeNull();
    expect(mocks.runCanvasGroupTurn).not.toHaveBeenCalled();
    // The failure is narrated (notice) and journalled - never swallowed.
    expect(built.setNotice).toHaveBeenLastCalledWith('described: transcript write failed');
    expect(built.record).toHaveBeenCalledWith(expect.objectContaining({ label: 'brain.turn', ok: false, detail: 'described: transcript write failed' }));

    // `turnInFlightRef` was released: the next turn is accepted rather than silently dropped.
    act(() => { result.current.evaluateCanvas('again'); });
    await flush();
    expect(built.appendTimeline).toHaveBeenCalledTimes(2);
    expect(mocks.runCanvasGroupTurn).toHaveBeenCalledTimes(1);
  });

  it('hands the run the window sources and fallback selector it was given (it computes neither itself)', async () => {
    const windowSources = { sentinel: 'windows' };
    const pickFallbackModel = () => 'fallback';
    const built = deps({ windowSources: windowSources as never, pickFallbackModel });
    const { result } = renderHook(() => useCanvasBrainTurn(built.deps), { wrapper: built.wrapper });
    act(() => { result.current.evaluateCanvas('hello'); });
    await flush();
    expect(mocks.runCanvasGroupTurn).toHaveBeenCalledWith(expect.objectContaining({ windowSources, pickFallbackModel }));
  });

  describe('a typed message whose turn fails', () => {
    afterEach(() => { vi.restoreAllMocks(); });

    /** Sends what is in the box, lets the person type `meanwhile`, fails the turn, and answers what the box holds then. */
    async function boxAfterFailure(online: boolean, meanwhile = '', replay?: string): Promise<string> {
      vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(online);
      let box = 'hello';
      const setPrompt = vi.fn((next: string | ((current: string) => string)) => { box = typeof next === 'function' ? next(box) : next; });
      mocks.runCanvasGroupTurn.mockImplementation(async () => { box = meanwhile; throw Object.assign(new Error('Loading chunk 46633 failed.'), { name: 'ChunkLoadError' }); });
      const built = deps({}, { prompt: box, setPrompt });
      const { result } = renderHook(() => useCanvasBrainTurn(built.deps), { wrapper: built.wrapper });
      act(() => { result.current.evaluateCanvas(replay); });
      await flush();
      expect(mocks.runCanvasGroupTurn).toHaveBeenCalledTimes(1);
      return box;
    }

    it('regression: is back in the box when there is no connection', async () => {
      expect(await boxAfterFailure(false)).toBe('hello');
    });

    it('never replaces what was typed since', async () => {
      expect(await boxAfterFailure(false, 'something new')).toBe('something new');
    });

    it('is not put back for a turn that was not typed, nor for another failure', async () => {
      expect(await boxAfterFailure(false, '', 'a replay')).toBe('');
      mocks.runCanvasGroupTurn.mockClear();
      expect(await boxAfterFailure(true)).toBe('');
    });
  });
});
