/** The elapsed clock of the board's in-flight Brain turn. */
import { useState } from 'react';

/** The wall clock the turn's start is stamped from (one seam, so a test can pin it). */
export function turnClock(): number {
  return Date.now();
}

/**
 * The turn's start, as the board's elapsed clock reads it.
 *
 * A turn on the shared `startRun` has no narrated `turn` on its run cell (that is the engine host's), so the clock is the moment the
 * turn became live here: the instant its request was accepted (the pending bubble opens), or, on a board remounted mid-run, the
 * run's own first activity stamp (`fallback`). It holds for the whole turn and clears when the turn ends.
 */
export function nextRunStartedAt(previous: number | null, live: boolean, fallback: number | null, now: number): number | null {
  if (!live) return null;
  return previous ?? fallback ?? now;
}

export function useBrainRunStartedAt(live: boolean, fallback: number | null): number | null {
  const [startedAt, setStartedAt] = useState<number | null>(null);
  // Adjusted while rendering (React's "derive state from props" pattern): React re-renders at once, before anything commits.
  const next = nextRunStartedAt(startedAt, live, fallback, turnClock());
  if (next !== startedAt) setStartedAt(next);
  return next;
}
