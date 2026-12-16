import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReadinessNode } from '@/lib/canvasPhaseReadiness';
import { createBoardFrontierReporter, type BoardFrontierReporter } from '@/lib/canvas/boardFrontierReport';
import { useReportBoardFrontier, type ReportBoardFrontierInput } from './useReportBoardFrontier';

const idea: ReadinessNode = { id: 'idea-1', data: { kind: 'idea', title: 'Dog walking', stage: 'captured' } };

function fakeReporter() {
  const sent: Array<{ boardId: string; canEdit: boolean; nodes: readonly ReadinessNode[] }> = [];
  const reporter: BoardFrontierReporter = {
    forget: vi.fn(),
    report: (boardId, nodes, canEdit) => { sent.push({ boardId, canEdit: canEdit(), nodes }); },
  };
  return { reporter, sent };
}

const input = (over: Partial<ReportBoardFrontierInput>): ReportBoardFrontierInput =>
  ({ sessionId: 'b1', nodes: [idea], enabled: true, reconciled: true, canEdit: true, ...over });

let online = true;
beforeEach(() => {
  vi.useFakeTimers();
  online = true;
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online);
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe('useReportBoardFrontier', () => {
  it('regression: nothing is sent until the board is loaded and the role here is known', () => {
    const { reporter, sent } = fakeReporter();
    renderHook(() => useReportBoardFrontier(input({ enabled: false, reporter })));
    vi.advanceTimersByTime(1_000);
    expect(sent).toEqual([]);
  });

  it('regression: the role is read when the send happens, not when the effect was scheduled (a viewer never posts)', () => {
    const { reporter, sent } = fakeReporter();
    const { rerender } = renderHook((props: { canEdit: boolean }) => useReportBoardFrontier(input({ canEdit: props.canEdit, reporter })), { initialProps: { canEdit: true } });
    // The server says this person is a viewer before the debounce fires.
    rerender({ canEdit: false });
    vi.advanceTimersByTime(300);
    expect(sent).toEqual([expect.objectContaining({ boardId: 'b1', canEdit: false })]);
  });

  it('regression: opening a board forgets what was sent for it, so the open heals it', () => {
    const { reporter } = fakeReporter();
    renderHook(() => useReportBoardFrontier(input({ reporter })));
    expect(reporter.forget).toHaveBeenCalledWith('b1');
  });

  it('regression: unmounting clears the pending timer, so nothing is sent after the board closes', () => {
    const { reporter, sent } = fakeReporter();
    const { unmount } = renderHook(() => useReportBoardFrontier(input({ reporter })));
    vi.advanceTimersByTime(100);
    unmount();
    vi.advanceTimersByTime(1_000);
    expect(sent).toEqual([]);
  });

  it('regression: rapid moves are coalesced by the debounce into one send of the latest nodes', () => {
    const { reporter, sent } = fakeReporter();
    const { rerender } = renderHook((props: { nodes: readonly ReadinessNode[] }) => useReportBoardFrontier(input({ nodes: props.nodes, reporter })), { initialProps: { nodes: [idea] as readonly ReadinessNode[] } });
    const last: readonly ReadinessNode[] = [idea, { id: 'idea-2', data: { kind: 'idea', title: 'Cat sitting', stage: 'captured' } }];
    vi.advanceTimersByTime(100);
    rerender({ nodes: [{ ...idea }] });
    vi.advanceTimersByTime(100);
    rerender({ nodes: last });
    vi.advanceTimersByTime(300);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.nodes).toBe(last);
  });

  it('regression: nothing is sent before the open has reconciled with the server (a stale replica cannot move the stage backward)', () => {
    const { reporter, sent } = fakeReporter();
    const { rerender } = renderHook((props: { reconciled: boolean }) => useReportBoardFrontier(input({ reconciled: props.reconciled, reporter })), { initialProps: { reconciled: false } });
    vi.advanceTimersByTime(1_000);
    expect(sent).toEqual([]);
    rerender({ reconciled: true });
    vi.advanceTimersByTime(300);
    expect(sent).toHaveLength(1);
  });

  it('regression: a send skipped offline is re-armed when the browser comes back online', () => {
    const post = vi.fn(async () => undefined);
    const reporter = createBoardFrontierReporter({ post, isOnline: () => online, report: vi.fn() });
    online = false;
    renderHook(() => useReportBoardFrontier(input({ reporter })));
    vi.advanceTimersByTime(1_000);
    expect(post).not.toHaveBeenCalled();
    act(() => {
      online = true;
      window.dispatchEvent(new Event('online'));
    });
    vi.advanceTimersByTime(300);
    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledWith('b1', expect.any(String));
  });
});
