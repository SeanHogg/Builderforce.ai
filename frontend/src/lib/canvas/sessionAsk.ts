/**
 * Something asked of a session's board from where that board is not drawn: the person is taken to the session, and its board does it
 * once, as soon as it stands. One thing waits at a time.
 */
import { useEffect, useSyncExternalStore } from 'react';

export interface SessionAsk<What> {
  /** What waits, and for which session. */
  waiting(): { sessionId: string; what: What } | null;
  ask(sessionId: string, what: What): void;
  /** The person goes somewhere else: what was asked before and never done is not wanted any more. */
  forget(): void;
  /** The board of this session does what was asked of it, once for each time. `act` undefined: it cannot yet, and the ask waits. */
  useAsked(sessionId: string | undefined, act: ((what: What) => void) | undefined): void;
}

export function createSessionAsk<What>(): SessionAsk<What> {
  let asked: ReturnType<SessionAsk<What>['waiting']> = null;
  const listeners = new Set<() => void>();
  const set = (next: typeof asked): void => {
    if (next === asked) return;
    asked = next;
    for (const listener of listeners) listener();
  };
  const subscribe = (listener: () => void): (() => void) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  };
  const waiting = () => asked;
  return {
    waiting,
    ask: (sessionId, what) => set({ sessionId, what }),
    forget: () => set(null),
    useAsked: function useAsked(sessionId, act) {
      const now = useSyncExternalStore(subscribe, waiting, () => null), mine = now?.sessionId === sessionId ? now : null;
      useEffect(() => {
        if (!mine || !act) return;
        set(null);
        act(mine.what);
      }, [mine, act]);
    },
  };
}
