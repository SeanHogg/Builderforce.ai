/** The life of the board on screen, as a signal for work that must not outlive it. */
import { useCallback, useEffect, useRef } from 'react';

interface OpenBoard {
  boardId: string;
  closed: AbortController;
  closing?: ReturnType<typeof setTimeout>;
}

/**
 * Reads the signal that aborts when this component has unmounted, or shows another board. For handlers and
 * effects, not for render.
 *
 * It aborts a task after the unmount, not in it: React strict mode unmounts and mounts every component once at
 * the start, in one task, and that must not end anything.
 */
export function useBoardClosedSignal(boardId: string): () => AbortSignal {
  const openRef = useRef<OpenBoard | null>(null);
  useEffect(() => {
    if (openRef.current?.boardId !== boardId || openRef.current.closed.signal.aborted) openRef.current = { boardId, closed: new AbortController() };
    const open = openRef.current;
    clearTimeout(open.closing);
    return () => { open.closing = setTimeout(() => open.closed.abort(), 0); };
  }, [boardId]);
  return useCallback(() => openRef.current!.closed.signal, []);
}
