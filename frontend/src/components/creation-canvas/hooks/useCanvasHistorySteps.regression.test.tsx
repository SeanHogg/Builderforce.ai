// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));

import type { CreationFlowNode } from '../CreationNode';
import { useCanvasActionHistory } from '../canvasHistoryContext';
import { CanvasTestProviders } from '../testing/CanvasTestProviders';
import { useMergedBoard } from '../testing/mergedCanvasReads';
import { useCanvasEditing } from './useCanvasEditing';
import { useCanvasHistoryCheckpoint } from './useCanvasHistoryCheckpoint';

/*
 * regression: a change is stored as an undo step 500 ms after it settles. Undo pressed sooner took the step BEFORE it, so the edit
 * and the one before it went together.
 */
const note = (id: string) => ({ id, type: 'creation', position: { x: 0, y: 0 }, data: { kind: 'note', title: id } }) as unknown as CreationFlowNode;
const boardState = { hydratedRef: { current: true }, t: (key: string) => key, setFrameFocus: vi.fn(), setNodePanel: vi.fn(), setScopeMode: vi.fn() };
const runtime = { cardsEditable: true, nodesRef: { current: [] as CreationFlowNode[] } };

let boards = 0;
function open() {
  const sessionId = `s-history-steps-${boards += 1}`;
  const wrapper = ({ children }: { children: ReactNode }) => <CanvasTestProviders sessionId={sessionId} boardState={boardState} runtime={runtime}>{children}</CanvasTestProviders>;
  const { result } = renderHook(() => { useCanvasHistoryCheckpoint(); return { editing: useCanvasEditing(), board: useMergedBoard(), history: useCanvasActionHistory() }; }, { wrapper });
  const wait = () => act(() => { vi.advanceTimersByTime(1000); });
  act(() => { result.current.board.setNodes([note('start')]); result.current.board.setEdges([]); });
  wait();
  return {
    wait,
    history: () => result.current.history,
    notice: () => result.current.board.notice,
    ids: () => result.current.board.nodes.map((node) => node.id),
    add: (id: string) => act(() => result.current.board.setNodes((nodes) => [...nodes, note(id)])),
    selectAll: () => act(() => result.current.board.setNodes((nodes) => nodes.map((node) => ({ ...node, selected: true })))),
    undo: () => act(() => result.current.editing.undo()),
    redo: () => act(() => result.current.editing.redo()),
  };
}

beforeEach(() => { localStorage.clear(); vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('a step in the history stores the change that still waits first', () => {
  it('regression: Undo right after an edit takes back that edit alone, and Redo brings it back', () => {
    const canvas = open();
    canvas.add('a'); canvas.wait();
    canvas.add('b'); canvas.undo();
    expect(canvas.ids()).toEqual(['start', 'a']);
    canvas.redo();
    expect(canvas.ids()).toEqual(['start', 'a', 'b']);
  });

  it('regression: an undo made at once is not stored as a step of its own later, so Redo still works', () => {
    const canvas = open();
    canvas.add('a'); canvas.undo();
    expect(canvas.ids()).toEqual(['start']);
    const { undoStackRef, redoStackRef } = canvas.history();
    const depth = undoStackRef.current.length;
    canvas.wait();
    expect([undoStackRef.current.length, redoStackRef.current.length]).toEqual([depth, 1]);
    canvas.redo();
    expect(canvas.ids()).toEqual(['start', 'a']);
  });

  it('regression: Undo right after a selection takes back the last real edit', () => {
    const canvas = open();
    canvas.add('a'); canvas.wait();
    canvas.add('b'); canvas.wait();
    canvas.selectAll(); canvas.undo();
    expect(canvas.ids()).toEqual(['start', 'a']);
  });

  it('regression: a selection that still waits keeps Redo, and an edit that still waits ends it', () => {
    const canvas = open();
    canvas.add('a'); canvas.wait();
    canvas.undo(); canvas.wait();
    canvas.selectAll(); canvas.redo();
    expect(canvas.ids()).toEqual(['start', 'a']);
    canvas.wait(); canvas.undo(); canvas.wait();
    canvas.add('b'); canvas.redo();
    expect(canvas.ids()).toEqual(['start', 'b']);
    expect(canvas.notice()).toBe('noticeNothingToRedo');
  });

  it('the last step\'s number counts the change that still waits, and the steps the stack let go of', () => {
    const canvas = open();
    const { droppedStepsRef, lastStep } = canvas.history(), before = lastStep();
    canvas.add('a');
    expect(lastStep()).toBe(before + 1);
    droppedStepsRef.current += 5;
    expect(lastStep()).toBe(before + 6);
  });

  it('regression: a report read right after an edit holds that edit', () => {
    const canvas = open();
    const depth = canvas.history().readHistory().undoDepth;
    canvas.add('a');
    const read = canvas.history().readHistory();
    expect(read.undoDepth).toBe(depth + 1);
    expect(read.actions.at(-1)).toMatchObject({ label: 'object.add', detail: 'note "a"' });
    canvas.add('b');
    expect(canvas.history().recentJournalEvidence().at(-1)).toMatchObject({ label: 'object.add', detail: 'note "b"' });
  });
});
