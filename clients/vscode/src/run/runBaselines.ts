/**
 * The in-process change baseline of each RUNNING run (`recordChangeSetAroundRun` remembers it at capture, forgets it when the run
 * closes). The one narrow read for things that need the run's own starting point DURING the run: the fix turn's measurement
 * (`runDelta/codeHealthStopFor.ts`). Never persisted: the stored lifecycle record is the restart fallback.
 */

import { contains, normalizePath } from "../git/gitChangeModel";
import type { ChangeSetRepoBaseline, RunChangeBaseline } from "./runChangeBaseline";

const running = new Map<string, RunChangeBaseline>();

export function rememberRunBaseline(runId: string, baseline: RunChangeBaseline): void {
  running.set(runId, baseline);
}

export function forgetRunBaseline(runId: string): void {
  running.delete(runId);
}

/** The repository of the run's baseline that `root` is (or is inside), else undefined. The deepest match wins. */
export function runBaselineRepoOf(runId: string, root: string): ChangeSetRepoBaseline | undefined {
  let best: ChangeSetRepoBaseline | undefined;
  for (const repo of running.get(runId)?.repos ?? []) {
    if (!contains(repo.root, root)) continue;
    if (!best || normalizePath(best.root).length < normalizePath(repo.root).length) best = repo;
  }
  return best;
}
