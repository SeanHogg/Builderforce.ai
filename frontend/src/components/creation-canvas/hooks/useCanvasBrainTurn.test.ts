import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { getRunSnapshot, resetBrainRunStore } from '@seanhogg/builderforce-brain-embedded';

const mocks = vi.hoisted(() => ({ runCanvasGroupTurn: vi.fn() }));

vi.mock('../brainTurn/runCanvasGroupTurn', () => ({ runCanvasGroupTurn: mocks.runCanvasGroupTurn }));
vi.mock('@/lib/activity/tracker', () => ({ trackActivity: vi.fn() }));
vi.mock('@/lib/canvasHost', () => ({ canvasSurface: () => 'web' }));
vi.mock('@/lib/builderforceApi', () => ({ creationSessionsApi: { recordOutcome: vi.fn() } }));
vi.mock('@/lib/auth', () => ({ getStoredTenantToken: () => 'token' }));

import { useCanvasBrainTurn, type UseCanvasBrainTurnDeps } from './useCanvasBrainTurn';
import { canvasRunKey } from '../brainTurn/canvasRunKey';

const flush = async () => { await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); }); };

function deps(overrides: Partial<UseCanvasBrainTurnDeps> = {}) {
  const record = vi.fn();
  const base = {
    appendTimeline: vi.fn(() => 'row'),
    autoApplyRef: { current: true },
    canvasActions: [],
    canvasNotices: {},
    currentUserId: 'u1',
    describeTurnError: (error: unknown) => `described: ${error instanceof Error ? error.message : String(error)}`,
    edges: [],
    effectiveSelectedIds: [],
    evermindProjectId: null,
    inFlightRequestRef: { current: '' },
    turnScopeRef: { current: null },
    inFlightUseCaseIdRef: { current: null },
    initialPromptSubmittedRef: { current: false },
    journalRef: { current: { begin: vi.fn(() => vi.fn()), record } },
    members: [],
    memoryEnabled: false,
    modeGate: { request: (run: () => void) => run() },
    modelSelection: { mode: 'auto' },
    runShaping: { effort: 'balanced', thinking: false },
    nodes: [{ id: 'chat-1', data: { kind: 'chat' } }],
    persistence: 'local',
    prompt: '',
    requireAccount: vi.fn(),
    resolvedScopeMode: 'canvas',
    scopedNodeIds: new Set<string>(),
    scopedNodes: [],
    sessionId: 'turn-test',
    sessionMode: 'work',
    setAcceptedProposalIds: vi.fn(),
    setActiveAgentIds: vi.fn(),
    setAutoApplyPending: vi.fn(),
    setEdges: vi.fn(),
    setGuestLimit: vi.fn(),
    setModelRefusal: vi.fn(),
    setNodes: vi.fn(),
    setNotice: vi.fn(),
    setPrompt: vi.fn(),
    setProposedChanges: vi.fn(),
    setSelectedId: vi.fn(),
    setSelectedIds: vi.fn(),
    stage: { reset: vi.fn(), edges: () => [], drain: () => [] },
    t: (key: string) => key,
    timeline: [],
    title: 'Board',
    turnToolCallsRef: { current: new Set<string>() },
    ...overrides,
  };
  return { deps: base as unknown as UseCanvasBrainTurnDeps, record, setNotice: base.setNotice as ReturnType<typeof vi.fn>, appendTimeline: base.appendTimeline as ReturnType<typeof vi.fn> };
}

describe('useCanvasBrainTurn', () => {
  beforeEach(() => { resetBrainRunStore(); mocks.runCanvasGroupTurn.mockReset().mockResolvedValue(undefined); });

  it('regression: a throw before the run starts clears the pending bubble and the in-flight guard, and is reported', async () => {
    const built = deps();
    built.appendTimeline.mockImplementationOnce(() => { throw new Error('transcript write failed'); });
    const { result } = renderHook(() => useCanvasBrainTurn(built.deps));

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
    const { result } = renderHook(() => useCanvasBrainTurn(built.deps));
    act(() => { result.current.evaluateCanvas('hello'); });
    await flush();
    expect(mocks.runCanvasGroupTurn).toHaveBeenCalledWith(expect.objectContaining({ windowSources, pickFallbackModel }));
  });
});
