/**
 * How fresh the projection is: seconds since the runtime last reported anything, and whether that has gone on so
 * long ("No update for Ns · reconnecting") that the view should say so plainly. Pure.
 */

/** Silence from the runtime past this is shown as stale. */
export const STALE_AFTER_MS = 30_000;

export interface Freshness {
  seconds: number;
  stale: boolean;
}

/** `canGoStale` false: the age is still counted but never flagged (an in-tab run only reports on state changes). */
export function freshnessOf(updatedAt: number, now: number, canGoStale = true): Freshness {
  const age = Math.max(0, now - updatedAt);
  return { seconds: Math.floor(age / 1000), stale: canGoStale && age > STALE_AFTER_MS };
}

/**
 * Only a REMOTE target streams runtime events, so only its silence means a lost connection. An in-tab run only
 * stamps `changedAt` on a state or error event: a healthy idle one is quiet by nature.
 */
export const canGoStale = (session: { targetId: string }): boolean => session.targetId !== 'browser';
