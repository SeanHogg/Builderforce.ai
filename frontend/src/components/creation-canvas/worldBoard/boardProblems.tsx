import { useMemo, useState, type ReactNode } from 'react';
import { createOptionalContext } from '../canvasSliceContext';

/**
 * WHAT WENT WRONG WITH THE BOARD AND STILL STANDS: it could not be opened, or what was changed is not saved. The pill's line
 * (`setNotice`) goes by; this stays until it is put right, so the World can show it with the way on (`useBoardNotices`).
 */

export interface BoardProblem { text: string; retry: () => void }

export interface BoardProblems {
  open: BoardProblem | null;
  save: BoardProblem | null;
  /** Objects this version cannot show: the rest of the board is there. */
  rejected: string | null;
}

/** One set of functions for good, so a writer never re-renders for what it wrote. */
export interface BoardProblemWriters {
  /** The board is being opened, for the first time or again: nothing is wrong with it yet. */
  opening: () => void;
  /** Null once it is open after all. */
  openFailed: (problem: BoardProblem | null) => void;
  rejected: (text: string | null) => void;
  saveFailed: (problem: BoardProblem) => void;
  /** The board with these objects on it is saved. */
  saved: (objectIds: readonly string[]) => void;
  /** Calls `then` once, when a board that holds this object is saved. */
  whenSaved: (objectId: string, then: () => void) => void;
}

const nothing = () => undefined;
const NO_WRITERS: BoardProblemWriters = { opening: nothing, openFailed: nothing, rejected: nothing, saveFailed: nothing, saved: nothing, whenSaved: nothing };
const NO_PROBLEMS: BoardProblems = { open: null, save: null, rejected: null };

const [ProblemsProvider, useProblems] = createOptionalContext<BoardProblems>();
const [WritersProvider, useWriters] = createOptionalContext<BoardProblemWriters>();
export const useBoardProblems = (): BoardProblems => useProblems() ?? NO_PROBLEMS;
export const useBoardProblemWriters = (): BoardProblemWriters => useWriters() ?? NO_WRITERS;

export function BoardProblemsProvider({ children }: { children: ReactNode }) {
  const [problems, setProblems] = useState(NO_PROBLEMS);
  const writers = useMemo<BoardProblemWriters>(() => {
    const waiting = new Map<string, () => void>();
    const set = (next: Partial<BoardProblems>) => setProblems((now) =>
      ((Object.keys(next) as (keyof BoardProblems)[]).every((name) => now[name] === next[name]) ? now : { ...now, ...next }));
    return {
      opening: () => set(NO_PROBLEMS),
      openFailed: (open) => set({ open }),
      rejected: (rejected) => set({ rejected }),
      saveFailed: (save) => set({ save }),
      saved: (objectIds) => {
        set({ save: null });
        if (waiting.size === 0) return;
        for (const id of objectIds) {
          const then = waiting.get(id);
          waiting.delete(id);
          then?.();
        }
      },
      whenSaved: (objectId, then) => { waiting.set(objectId, then); },
    };
  }, []);
  return <WritersProvider value={writers}><ProblemsProvider value={problems}>{children}</ProblemsProvider></WritersProvider>;
}
