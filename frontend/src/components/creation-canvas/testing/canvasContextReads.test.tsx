// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import type { ReactNode } from 'react';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));

import { canvasLensSessionPath } from '@/lib/canvasLens';
import { useMergedBoard, useMergedBoardState, useMergedSessionState } from './mergedCanvasReads';
import { useCanvasActionHistory } from '../canvasHistoryContext';
import { useCanvasEditing } from '../hooks/useCanvasEditing';
import { useCanvasBrainActionQueue } from '../hooks/useCanvasBrainActionQueue';
import { useBrainObjectMirror } from '../hooks/useBrainObjectMirror';
import { useCanvasRenderedBoard } from '../hooks/useCanvasRenderedBoard';
import { useCanvasSessionControls, useCanvasSessionFacts } from '../chrome/canvasSessionContext';
import { useCanvasDiagramConversion } from '../hooks/useCanvasDiagramConversion';
import { useCanvasStandup } from '../hooks/useCanvasStandup';
import { useCanvasBranching } from '../hooks/useCanvasBranching';
import { CanvasTestProviders } from './CanvasTestProviders';

const t = ((key: string) => key) as never;
const wrapper = ({ children }: { children: ReactNode }) => <CanvasTestProviders sessionId="s-ctx" persistence="local" lens="canvas">{children}</CanvasTestProviders>;
/** What the hooks that used to be handed these as arguments now read: the key-echo translator, the branch review, the panels' setters, the sync's editing flags. */
const keyBoardState = { t, branchParentId: null, mergeReview: null, setMergeReview: vi.fn(), title: 'Board', setFrameFocus: vi.fn(), setNodePanel: vi.fn(), setScopeMode: vi.fn() };
const keyRuntime = { cardsEditable: true, nodesRef: { current: [] } };
const keyWrapper = ({ children }: { children: ReactNode }) => (
  <CanvasTestProviders sessionId="s-ctx" persistence="local" lens="canvas" boardState={keyBoardState as never} runtime={keyRuntime as never}>{children}</CanvasTestProviders>
);

describe('the board and session contexts', () => {
  it('regression: the session facts carry the lens-derived board path, the role and what it allows', () => {
    const { result } = renderHook(() => useCanvasSessionFacts(), { wrapper });
    expect(result.current.sessionId).toBe('s-ctx');
    expect(result.current.persistence).toBe('local');
    expect(result.current.canEdit).toBe(true);
    expect(result.current.boardPath).toBe(canvasLensSessionPath('canvas', 's-ctx'));
  });

  it('regression: a viewer role (set through the host\'s controls) turns editing off for every reader', () => {
    const { result } = renderHook(() => ({ facts: useCanvasSessionFacts(), controls: useCanvasSessionControls() }), {
      wrapper: ({ children }: { children: ReactNode }) => <CanvasTestProviders sessionId="s-ctx" persistence="server">{children}</CanvasTestProviders>,
    });
    expect(result.current.facts.canEdit).toBe(true);
    act(() => result.current.controls.setRole('viewer'));
    expect(result.current.facts.role).toBe('viewer');
    expect(result.current.facts.canEdit).toBe(false);
    expect(result.current.controls.canRun).toBe(false);
  });

  it('regression: board writers reach every reader of the board context — selection and selectedNode are derived once', () => {
    const { result } = renderHook(() => useMergedBoard(), { wrapper });
    const first = result.current.nodes[0];
    expect(first).toBeDefined();
    act(() => result.current.setSelectedId(first!.id));
    expect(result.current.selectedNode?.id).toBe(first!.id);
    act(() => result.current.setNodes([]));
    expect(result.current.selectedNode).toBeNull();
  });

  it('regression: useCanvasDiagramConversion reads the board and the session from context — its only argument is the translator', async () => {
    const { result } = renderHook(() => useCanvasDiagramConversion(), { wrapper: keyWrapper });
    const outcome = await result.current.convertObjectToDiagram('no-such-object');
    expect(outcome).toEqual({ ok: false, error: 'diagramSourceMissing' });
  });

  it('regression: useCanvasStandup reads the board from context — no nodes are passed in', () => {
    const { result } = renderHook(() => useCanvasStandup(), { wrapper: keyWrapper });
    expect(result.current.boardProjectId).toBeNull();
  });

  it('regression: the action history is ONE shared journal and one set of undo stacks for every reader', () => {
    const { result } = renderHook(() => ({ first: useCanvasActionHistory(), second: useCanvasActionHistory() }), { wrapper });
    expect(result.current.first.journalRef).toBe(result.current.second.journalRef);
    expect(result.current.first.undoStackRef).toBe(result.current.second.undoStackRef);
    expect(result.current.first.redoStackRef.current).toEqual([]);
  });

  it('regression: useCanvasEditing reads the board, its history and the session from context — an empty undo says so on the pill and in the journal', () => {
    const { result } = renderHook(() => ({
      editing: useCanvasEditing(),
      board: useMergedBoard(),
      history: useCanvasActionHistory(),
    }), { wrapper: keyWrapper });
    act(() => result.current.editing.undo());
    // Neither the pill's setter nor the journal was passed in: both are the providers' own.
    expect(result.current.board.notice).toBe('noticeNothingToUndo');
    expect(result.current.history.journalRef.current.entries().some((entry) => entry.label === 'undo' && entry.ok === false)).toBe(true);
  });

  it('regression: useCanvasBranching reads the session from context — a branch of a local board asks for an account through it', () => {
    const { result } = renderHook(() => ({
      branching: useCanvasBranching(),
      controls: useCanvasSessionControls(),
    }), { wrapper: keyWrapper });
    expect(result.current.controls.accountGate).toBeNull();
    act(() => result.current.branching.createBranch());
    // No `requireAccount` or `persistence` was passed in: the gate opened through the host's own state.
    expect(result.current.controls.accountGate).not.toBeNull();
  });

  it('regression: the board state comes from the board provider — two separate consumers see ONE instance, and a write through one reaches the other', () => {
    function Writer() { const { setPrompt } = useMergedBoardState(); return <button type="button" onClick={() => setPrompt('shared draft')}>write</button>; }
    function Reader({ id }: { id: string }) { const { prompt } = useMergedBoardState(); return <output data-testid={id}>{prompt}</output>; }
    render(<CanvasTestProviders sessionId="s-ctx" persistence="local"><Writer /><Reader id="a" /><Reader id="b" /></CanvasTestProviders>);
    expect(screen.getByTestId('a').textContent).toBe('');
    fireEvent.click(screen.getByText('write'));
    expect(screen.getByTestId('a').textContent).toBe('shared draft');
    expect(screen.getByTestId('b').textContent).toBe('shared draft');
  });

  it('regression: the board state\'s refs are the provider\'s own — one hydrated flag and one revision for every reader', () => {
    const { result } = renderHook(() => ({ first: useMergedBoardState(), second: useMergedBoardState(), firstBoard: useMergedBoard(), secondBoard: useMergedBoard() }), { wrapper });
    expect(result.current.first.hydratedRef).toBe(result.current.second.hydratedRef);
    expect(result.current.firstBoard.flowWrapRef).toBe(result.current.secondBoard.flowWrapRef);
    act(() => result.current.first.commitRevision(7));
    expect(result.current.second.revision).toBe(7);
    expect(result.current.second.revisionRef.current).toBe(7);
  });

  it('regression: the session state comes from the session host — two separate consumers see ONE instance, and a write through one reaches the other', () => {
    function Writer() { const { setPresentStep } = useMergedSessionState(); return <button type="button" onClick={() => setPresentStep(4)}>step</button>; }
    function Reader({ id }: { id: string }) { const { presentStep } = useMergedSessionState(); return <output data-testid={id}>{presentStep}</output>; }
    render(<CanvasTestProviders sessionId="s-ctx" persistence="local"><Writer /><Reader id="a" /><Reader id="b" /></CanvasTestProviders>);
    expect(screen.getByTestId('a').textContent).toBe('0');
    fireEvent.click(screen.getByText('step'));
    expect(screen.getByTestId('a').textContent).toBe('4');
    expect(screen.getByTestId('b').textContent).toBe('4');
  });

  it('regression: the session state is derived from the board state — typing a prompt flips isComposingPrompt for its readers', () => {
    const { result } = renderHook(() => ({ board: useMergedBoardState(), session: useMergedSessionState() }), { wrapper });
    expect(result.current.session.isComposingPrompt).toBe(false);
    act(() => result.current.board.setPrompt('  hello '));
    expect(result.current.session.isComposingPrompt).toBe(true);
    // The timeline and the dock are the host's: the session state is the one place they live.
    expect(result.current.session.timeline).toEqual([]);
    expect(result.current.session.autoApply).toBe(true);
  });

  it('regression: useBrainObjectMirror takes no arguments — the board, the run and the timeline are read from the providers', () => {
    const { result } = renderHook(() => { useBrainObjectMirror(); return useMergedBoard(); }, { wrapper });
    const settled = result.current.nodes;
    expect(settled.length).toBeGreaterThan(0);
    act(() => result.current.setSelectedId(settled[0]!.id));
    // A re-render with the same run and timeline leaves the objects untouched.
    expect(result.current.nodes).toBe(settled);
  });

  it('regression: the Brain action queue reads the queue and the board from their providers — it selects the object, then performs the action once', () => {
    const publishWebsite = vi.fn();
    const { result } = renderHook(() => {
      useCanvasBrainActionQueue({ handlers: { publishWebsite } as never });
      return { board: useMergedBoard(), session: useMergedSessionState() };
    }, { wrapper });
    const website = result.current.board.nodes.find((node) => node.data.kind === 'website')!;
    act(() => result.current.session.setPendingBrainActions([{ objectId: website.id, action: 'publish' }]));
    expect(result.current.board.selectedId).toBe(website.id);
    expect(publishWebsite).toHaveBeenCalledTimes(1);
    expect(publishWebsite).toHaveBeenCalledWith(website.id);
    expect(result.current.session.pendingBrainActions).toEqual([]);
  });

  it('regression: useCanvasRenderedBoard draws the board from the providers — its arguments are only the frame ref, the minimap colour and the 3D controls', () => {
    const framedBoardRef = { current: { memberIdsOf: () => [] as string[] } };
    const { result } = renderHook(() => ({
      rendered: useCanvasRenderedBoard(),
      board: useMergedBoard(),
    }), { wrapper: ({ children }: { children: ReactNode }) => (
      <CanvasTestProviders sessionId="s-ctx" persistence="local" lens="canvas" runtime={{ framedBoardRef } as never}>{children}</CanvasTestProviders>
    ) });
    const website = result.current.board.nodes.find((node) => node.data.kind === 'website')!;
    expect(result.current.rendered.framedBoard.nodes.some((node) => node.id === website.id)).toBe(true);
    // The ref the board's callbacks read is the one the hook was handed, filled with what it drew.
    expect(framedBoardRef.current).toBe(result.current.rendered.framedBoard);
  });

  it('regression: the Brain action queue drops an action whose object has gone, with no queue passed in', () => {
    const publishWebsite = vi.fn();
    const { result } = renderHook(() => {
      useCanvasBrainActionQueue({ handlers: { publishWebsite } as never });
      return useMergedSessionState();
    }, { wrapper });
    act(() => result.current.setPendingBrainActions([{ objectId: 'no-such-object', action: 'publish' }]));
    expect(result.current.pendingBrainActions).toEqual([]);
    expect(publishWebsite).not.toHaveBeenCalled();
  });
});
