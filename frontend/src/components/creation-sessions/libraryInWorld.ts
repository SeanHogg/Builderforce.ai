import { createContext, useCallback, useContext, useEffect, useRef } from 'react';

/**
 * All sessions inside a World: what a person does to a session here is the World's own question, shown on its ground and taken back
 * there. The World gives this (`LibraryInWorldProvider`); a page without one has none, and loads nothing of the World for it.
 */
export interface LibraryInWorld {
  /** What of the sessions this list shows too; another value says that it is out of date. Null while the World has not read them. */
  shown: string | null;
  /** Another number: what is `shown` now answers `changed`, so this list is read again already. It moves in the same render as `shown`. */
  listReads?: number;
  /** A new session gets its name, its colour and then its place on the ground. */
  start(): void;
  /** The World has this session: an archived one, for instance, it does not. */
  has(sessionId: string): boolean;
  /** Opens the session's details in the World's panel. */
  details(sessionId: string): void;
  /** Asks which name and colour the two keep, over the outline of what they become. False when the World cannot have both. */
  mergeTwo(first: string, second: string): boolean;
  /** Something was done to a session in the list itself: the ground shows it too. Keep it between renders. */
  changed(): void;
}

export const LibraryInWorldContext = createContext<LibraryInWorld | null>(null);

/** `reload`: the list is read again when the World's sessions change, unless the change is what was done in the list itself (`useReloadWithWorld`). */
export function useLibraryInWorld(reload: () => void): LibraryInWorld | null {
  const world = useContext(LibraryInWorldContext), shown = world?.shown ?? null, listReads = world?.listReads ?? 0;
  const was = useRef({ shown, listReads });
  useEffect(() => {
    const before = was.current;
    was.current = { shown, listReads };
    // The World's first answer says nothing new.
    if (shown === before.shown || before.shown === null || shown === null) return;
    if (listReads === before.listReads) reload();
  }, [listReads, reload, shown]);
  return world;
}

/** What follows something done in the list, and its Undo: the list is read again, and so is the ground of the World it stands in. */
export function useReloadWithWorld(reload: () => void, world: LibraryInWorld | null): () => void {
  const changed = world?.changed;
  return useCallback(() => { reload(); changed?.(); }, [changed, reload]);
}
