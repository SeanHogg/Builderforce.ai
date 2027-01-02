/**
 * A session's chat asked for from the World, which has none of its own: the session's board is gone to, and opens its conversation
 * where it keeps it (its dock on the web, the host's chat in the editor) as soon as it stands.
 */
import { useEffect, useSyncExternalStore } from 'react';

let asked: string | null = null;
const listeners = new Set<() => void>();
function set(next: string | null): void {
  asked = next;
  for (const listener of listeners) listener();
}
const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
const read = (): string | null => asked;

export const askForSessionChat = (sessionId: string): void => set(sessionId);

/** The board of this session opens its chat once for each time it was asked for. */
export function useSessionChatAsked(sessionId: string | undefined, open: (() => void) | undefined): void {
  const mine = useSyncExternalStore(subscribe, read, () => null) === sessionId && sessionId !== undefined;
  useEffect(() => {
    if (!mine || !open) return;
    set(null);
    open();
  }, [mine, open]);
}
