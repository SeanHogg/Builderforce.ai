// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';

const report = vi.hoisted(() => vi.fn());
vi.mock('@/lib/reportError', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/reportError')>()), reportBackgroundFailure: report }));

import { CanvasTestValues } from '../testing/CanvasTestValues';
import { useCanvasHistoryCheckpoint } from './useCanvasHistoryCheckpoint';

const NODE = { id: 'a', type: 'creation', position: { x: 0, y: 0 }, data: { kind: 'note', title: 'A note' } };

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); report.mockClear(); });

function mount(baseline: string | null) {
  const historyBaselineRef = { current: baseline };
  const undoStackRef = { current: [] as string[] };
  const redoStackRef = { current: ['stale'] as string[] };
  const record = vi.fn();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <CanvasTestValues
      board={{ nodes: [NODE] as never }}
      boardState={{ hydratedRef: { current: true } } as never}
      history={{ historyBaselineRef, undoStackRef, redoStackRef, journalRef: { current: { record, begin: () => () => undefined, entries: () => [] } } } as never}
    >{children}</CanvasTestValues>
  );
  renderHook(() => useCanvasHistoryCheckpoint(), { wrapper });
  act(() => { vi.advanceTimersByTime(500); });
  return { historyBaselineRef, undoStackRef, redoStackRef, record };
}

describe('useCanvasHistoryCheckpoint', () => {
  it('regression: a baseline the journal cannot read is REPORTED, and the change is still one undo step', () => {
    const { undoStackRef, redoStackRef, historyBaselineRef } = mount('{ this is not json');
    expect(report).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledWith(expect.objectContaining({ title: 'CanvasHistoryCheckpointJournalFailed', level: 'warning', message: expect.any(String) }));
    // The failure never breaks the history stack: the unreadable baseline is still the step, and redo is cleared.
    expect(undoStackRef.current).toEqual(['{ this is not json']);
    expect(redoStackRef.current).toEqual([]);
    expect(historyBaselineRef.current).toBe(JSON.stringify({ nodes: [NODE], edges: [] }));
  });

  it('regression: selecting objects is no undo step, so Undo reverts the last edit and Redo keeps what it had', () => {
    const { undoStackRef, redoStackRef, historyBaselineRef, record } = mount(JSON.stringify({ nodes: [{ ...NODE, selected: true }], edges: [] }));
    expect(undoStackRef.current).toEqual([]);
    expect(redoStackRef.current).toEqual(['stale']);
    expect(record).not.toHaveBeenCalled();
    expect(historyBaselineRef.current).toBe(JSON.stringify({ nodes: [NODE], edges: [] }));
  });

  it('a move made together with a selection is a step', () => {
    const before = JSON.stringify({ nodes: [{ ...NODE, selected: true, position: { x: 9, y: 0 } }], edges: [] });
    expect(mount(before).undoStackRef.current).toEqual([before]);
  });

  it('records the first settled graph as the baseline without reporting anything', () => {
    const { historyBaselineRef, undoStackRef } = mount(null);
    expect(report).not.toHaveBeenCalled();
    expect(undoStackRef.current).toEqual([]);
    expect(historyBaselineRef.current).toBe(JSON.stringify({ nodes: [NODE], edges: [] }));
  });
});
