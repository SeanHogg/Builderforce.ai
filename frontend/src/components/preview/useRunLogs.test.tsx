import { describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { RunLogLine, RunSession } from '@/lib/runTarget/runTarget';
import { LOG_CAP } from '@/lib/environments/logFilter';
import { LOG_TAIL, useRunLogs } from './useRunLogs';

function sessionWithLogs() {
  let controller!: ReadableStreamDefaultController<RunLogLine>;
  const cancel = vi.fn();
  const stream = new ReadableStream<RunLogLine>({ start(c) { controller = c; }, cancel });
  const session = { targetId: 'browser', logs: vi.fn(() => stream) } as unknown as RunSession;
  return { session, push: (line: RunLogLine) => controller.enqueue(line), cancel };
}

describe('useRunLogs', () => {
  it('reads the merged stream (no service) in one batch and keeps only the newest lines past the cap, counting the rest', async () => {
    const { session, push } = sessionWithLogs();
    const { result } = renderHook(() => useRunLogs(session, undefined, LOG_CAP));
    expect(session.logs).toHaveBeenCalledWith();
    act(() => { for (let at = 0; at < LOG_CAP + 5; at++) push({ serviceId: 'api', text: `line ${at}`, at }); });
    await waitFor(() => expect(result.current.lines).toHaveLength(LOG_CAP));
    expect(result.current.lines[0]!.text).toBe('line 5');
    expect(result.current.lines.at(-1)!.text).toBe(`line ${LOG_CAP + 4}`);
    expect(result.current.dropped).toBe(5);
  });

  it('regression: one service reads its own stream and keeps the preview tail', async () => {
    const { session, push } = sessionWithLogs();
    const { result } = renderHook(() => useRunLogs(session, 'api'));
    expect(session.logs).toHaveBeenCalledWith('api');
    act(() => { for (let at = 0; at < LOG_TAIL + 1; at++) push({ serviceId: 'api', text: `line ${at}`, at }); });
    await waitFor(() => expect(result.current.lines).toHaveLength(LOG_TAIL));
    expect(result.current.dropped).toBe(1);
  });

  it('reads nothing while no service is shown (null)', () => {
    const { session } = sessionWithLogs();
    const { result } = renderHook(() => useRunLogs(session, null));
    expect(session.logs).not.toHaveBeenCalled();
    expect(result.current.lines).toEqual([]);
  });

  it('regression: an empty service id reads nothing, like null', () => {
    const { session } = sessionWithLogs();
    const { result } = renderHook(() => useRunLogs(session, ''));
    expect(session.logs).not.toHaveBeenCalled();
    expect(result.current.lines).toEqual([]);
  });

  it('closes the reader when the view unmounts', async () => {
    const { session, cancel } = sessionWithLogs();
    const { unmount } = renderHook(() => useRunLogs(session, undefined));
    unmount();
    await waitFor(() => expect(cancel).toHaveBeenCalled());
  });

  it('has no lines without a session', () => {
    const { result } = renderHook(() => useRunLogs(null, undefined));
    expect(result.current).toEqual({ lines: [], dropped: 0 });
  });
});
