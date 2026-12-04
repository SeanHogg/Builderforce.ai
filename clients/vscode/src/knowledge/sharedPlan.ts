/**
 * ONE background plan walk per root at a time. The indexer's reconcile and the startup workspace scan both plan the same root
 * (`reviewRoot(...).backgroundPlan`); each walk hashes the whole tree in this heap, so a second concurrent caller JOINS the walk in
 * flight and receives its detail instead of starting its own. Once the walk settles the next call walks again (the tree may have moved).
 */

import type { FsDirectorySource } from "@builderforce/agent-tools/knowledge";
import type { PlanDetail } from "@seanhogg/builderforce-memory/knowledge";

const inFlight = new Map<string, Promise<PlanDetail>>();

type SkippedFolders = ReturnType<FsDirectorySource["skippedFolders"]>;
/** The folders the latest walk of each root left out. A joiner's own source never walked, so it reads the walker's (`walkSkippedFolders`). */
const walkSkipped = new Map<string, SkippedFolders>();

/** Records what the walk that just finished skipped (called by whichever caller walked). */
export function recordWalkSkipped(rootId: string, skipped: SkippedFolders): void {
  walkSkipped.set(rootId, [...skipped]);
}

/** Drops the root's record (its indexer stopped): a later reader falls back to its own source's folders. */
export function forgetWalkSkipped(rootId: string): void {
  walkSkipped.delete(rootId);
}

/** The folders the root's latest walk skipped, whoever walked it; `own` (this source's) when none has been recorded yet. */
export function walkSkippedFolders(rootId: string, own: () => SkippedFolders): SkippedFolders {
  return walkSkipped.get(rootId) ?? own();
}

/** `walk` for `rootId`, unless one is already running for it: then that run's promise (the first caller's walk, with its state). */
export function singleFlightPlan(rootId: string, walk: () => Promise<PlanDetail>): Promise<PlanDetail> {
  const held = inFlight.get(rootId);
  if (held) return held;
  const run: Promise<PlanDetail> = (async () => walk())().finally(() => {
    if (inFlight.get(rootId) === run) inFlight.delete(rootId);
  });
  inFlight.set(rootId, run);
  return run;
}
