/**
 * Following a manifest's budget from the FIRST moment a host can hear its file change, not from when its workforce has started:
 * the ONE place that logic lives (the browser run target and the VS Code launcher plugin both use it).
 *
 * - SUBSCRIBE FIRST: the host subscribes with `deliver` (or `read`) before the workforce exists. A manifest that arrives while
 *   the workforce is still starting (or waiting on a grant) is kept, newest only.
 * - APPLY AFTER START: `attach` hands the started workforce over; the kept manifest is applied then, through
 *   {@link followManifestBudget} (compared with the budget the workforce was built with, so an unchanged one does nothing).
 * - DROP STALE READS: a read that takes time (a file read and parse) is begun with `read()`; its result is dropped when a LATER
 *   read already SUCCEEDED, so two quick saves that resolve out of order leave the newest save's budget applied, never the older.
 *   Only a read that succeeds supersedes an earlier one: a newer save that cannot be parsed reports its error (the host's catch)
 *   and never drops a valid older read still in flight.
 */
import { followManifestBudget, type WorkforceBudget } from "./followBudget.js";

export interface ManifestFollower {
  /** A manifest read is starting: returns the function that delivers its result, which does nothing when a later read has begun. */
  read(): (manifest: unknown) => void;
  /** A manifest already in hand (no read to race): same as `read()` delivering at once. */
  deliver(manifest: unknown): void;
  /** The workforce is started and was built with `initial`: follow from now, applying the newest manifest delivered before. */
  attach(workforce: { setBudget(budget: WorkforceBudget): void }, initial: WorkforceBudget): void;
}

export function createManifestFollower(onError: (error: unknown) => void): ManifestFollower {
  /** How many reads have begun: each read's place in the order of the saves. */
  let begun = 0;
  /** The place of the newest read that SUCCEEDED and was accepted: only a read that succeeds supersedes an earlier one. */
  let accepted = 0;
  let follow: ((manifest: unknown) => void) | undefined;
  let kept: { manifest: unknown } | undefined;
  const accept = (manifest: unknown): void => {
    if (follow) follow(manifest);
    else kept = { manifest };
  };
  return {
    read() {
      const mine = ++begun;
      // A read that fails never calls this, so a newer FAILED read leaves an older read still in flight free to land; a read that
      // succeeds after a newer one already did is stale and dropped.
      return (manifest) => {
        if (mine < accepted) return;
        accepted = mine;
        accept(manifest);
      };
    },
    deliver(manifest) {
      accepted = ++begun;
      accept(manifest);
    },
    attach(workforce, initial) {
      follow = followManifestBudget(workforce, initial, onError);
      if (kept) {
        const pending = kept;
        kept = undefined;
        follow(pending.manifest);
      }
    },
  };
}
