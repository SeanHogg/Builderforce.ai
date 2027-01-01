import { useCallback, useEffect, useRef } from 'react';
import { defaultLeaseLockManager, tryWebLock } from '@builderforce/local-first/indexed-db';
import { reportLocalFirstFailure } from '@/lib/localFirst/reportLocalFirstFailure';

/**
 * A prompt that waits on a board (the one it was started with) is sent by itself when the board opens. The board can open in several
 * windows or panels of this browser at once, and every one of them finds the prompt unanswered: the first to take its lock sends it.
 * The lock is held for as long as that board is open, by when its answer is on the board, and the browser frees it with the window.
 * Where there are no Web Locks there is no way to ask, and the prompt is sent.
 */
export function useOneWindowPrompt(sessionId: string): (promptId: string, send: () => void) => void {
  const held = useRef<(() => void)[]>([]);
  const open = useRef(false);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
      for (const release of held.current.splice(0)) release();
    };
  }, [sessionId]);
  return useCallback((promptId, send) => {
    const locks = defaultLeaseLockManager();
    if (!locks) { send(); return; }
    tryWebLock(locks, `builderforce:first-prompt:${sessionId}:${promptId}`).then((release) => {
      if (!release) return;
      if (!open.current) { release(); return; }
      held.current.push(release);
      send();
    }, (error: unknown) => {
      reportLocalFirstFailure('useOneWindowPrompt', error);
      if (open.current) send();
    });
  }, [sessionId]);
}
