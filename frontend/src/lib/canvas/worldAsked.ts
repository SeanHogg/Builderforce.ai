/*
 * No `'use client'`: module state and a hook, imported only from inside client boundaries.
 *
 * WHAT IS ASKED OF A WORLD THAT IS NOT ON SHOW YET. Its search, from the menu: the World on show opens it, or the next one does. And
 * a tool that works inside a session, from the bar over the whole World: the session's own bar takes it in hand as soon as it stands.
 * Module state, not React context: the menu and the two pages share no parent that draws them.
 */
import { useEffect, useSyncExternalStore } from 'react';

let openSearch: (() => void) | null = null;
let searchWanted = false;

/** The World on show hands over what opens its search, and null when it goes. */
export function offerWorldSearch(open: (() => void) | null): void {
  openSearch = open;
  if (!open || !searchWanted) return;
  searchWanted = false;
  open();
}

/** Opens the World's search. False ⇒ no World is on show: go to it, and it opens there. */
export function askForWorldSearch(): boolean {
  if (openSearch) { openSearch(); return true; }
  searchWanted = true;
  return false;
}

export type SessionTool = 'add' | 'connect';
/** `sessionId` null: the session that is being made, whichever it is. */
interface ToolAsked { sessionId: string | null; tool: SessionTool }

let asked: ToolAsked | null = null;
const listeners = new Set<() => void>();
function set(next: ToolAsked | null): void {
  asked = next;
  for (const listener of listeners) listener();
}
const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
const read = (): ToolAsked | null => asked;

export const askForSessionTool = (tool: SessionTool, sessionId: string | null): void => set({ sessionId, tool });
/** The person went on without it. */
export const forgetSessionTool = (): void => { if (asked) set(null); };

/** The bar of this session takes the tool in hand once for each time it was asked for. `take` null ⇒ it cannot yet. */
export function useSessionToolAsked(sessionId: string, take: ((tool: SessionTool) => void) | null): void {
  const now = useSyncExternalStore(subscribe, read, () => null);
  const tool = now && (now.sessionId === null || now.sessionId === sessionId) ? now.tool : null;
  useEffect(() => {
    if (!tool || !take) return;
    set(null);
    take(tool);
  }, [take, tool]);
}
