/**
 * A session's chat asked for from the World, which has none of its own: the session's board is gone to, and opens its conversation
 * where it keeps it (its dock on the web, the host's chat in the editor) as soon as it stands.
 */
import { useEffect, useSyncExternalStore } from 'react';

let asked: string | null = null;
const listeners = new Set<() => void>();
function set(next: string | null): void {
  if (next === asked) return;
  asked = next;
  for (const listener of listeners) listener();
}
const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

/** The session whose chat is asked for and not open yet. For a host that opens its board in another page, which cannot see it here. */
export const sessionChatAsked = (): string | null => asked;

export const askForSessionChat = (sessionId: string): void => set(sessionId);

/** The person goes somewhere without asking for a chat: one that was asked for before and never opened is not wanted any more. */
export const forgetSessionChat = (): void => set(null);

/** The board of this session opens its chat once for each time it was asked for. */
export function useSessionChatAsked(sessionId: string | undefined, open: (() => void) | undefined): void {
  const mine = useSyncExternalStore(subscribe, sessionChatAsked, () => null) === sessionId && sessionId !== undefined;
  useEffect(() => {
    if (!mine || !open) return;
    set(null);
    open();
  }, [mine, open]);
}
