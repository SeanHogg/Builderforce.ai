/**
 * Runs the move of main's partitioned rows into their partitions (`localFirstPartitionPromotion.ts`) WITHOUT letting
 * a failure fail the store, and tells the compaction when folding main would drop rows.
 *
 *   - a failed promotion leaves the store OPEN in a "promotion pending" state: the failure is reported through
 *     `report` (`onBackgroundError`), compaction stays blocked (`blocked()` holds while rows are pending) and the
 *     promotion is retried, with a growing delay, as an ordinary commit on the store's queue (whose refresh runs it);
 *   - `enabled` false (`PARTITION_PROMOTION_ENABLED` is ON since the 2026-12-13 CONTRACT; false is the rollback shape): nothing is moved and no declaration is
 *     persisted, but `blocked()` still guards the fold, because rows an older build wrote to main exist either way.
 *
 * No `vscode` import.
 */

import type { PartitionedStorage } from "./localFirstPartitionedStorage";

/** Delay before promotion retry number `failures`: 5 s, doubling, capped at 15 min. */
export const promotionRetryDelay = (failures: number): number => Math.min(5_000 * 2 ** Math.max(0, failures - 1), 15 * 60_000);

export interface PromotionGuardPorts {
  storage: Pick<PartitionedStorage, "hasPending" | "hasPendingRows" | "promote" | "promoteLocked">;
  /** Whether promotion (and persisting declarations) runs at all. */
  enabled: boolean;
  /** The open has resolved: a promotion that moved rows folds main now, else after the open. */
  isOpen(): boolean;
  compactNow(): void;
  compactAfterOpen(): void;
  /** Run a no-op commit on the store's queue, whose refresh retries the promotion. */
  retry(): Promise<unknown>;
  report(error: unknown): void;
  retryDelayMs?: (failures: number) => number;
}

export interface PromotionGuard {
  /** During the open (takes the open lock when something is pending). Never throws. */
  promoteOnOpen(): Promise<void>;
  /** Under the commit lock, right after a refresh. Never throws. */
  promoteAfterRefresh(): Promise<void>;
  /** Rows of a partitioned type are still in main: compaction must refuse. */
  blocked(): boolean;
  /** A compaction refused: reported once per pending spell. */
  onBlocked(): void;
}

export function createPromotionGuard(ports: PromotionGuardPorts): PromotionGuard {
  const delayOf = ports.retryDelayMs ?? promotionRetryDelay;
  let failures = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let reportedBlocked = false;

  const scheduleRetry = (): void => {
    if (timer) return;
    timer = setTimeout(() => {
      timer = undefined;
      ports.retry().catch(ports.report);
    }, delayOf(failures));
    timer.unref?.();
  };

  const run = async (work: () => Promise<number>): Promise<void> => {
    try {
      const moved = await work();
      failures = 0;
      if (moved > 0) {
        if (ports.isOpen()) ports.compactNow();
        else ports.compactAfterOpen();
      }
    } catch (error) {
      failures += 1;
      ports.report(error);
      scheduleRetry();
    }
  };

  return {
    promoteOnOpen: () => (ports.enabled ? run(() => ports.storage.promote()) : Promise.resolve()),
    async promoteAfterRefresh() {
      if (!ports.enabled || !ports.storage.hasPending()) return;
      await run(() => ports.storage.promoteLocked());
    },
    blocked() {
      const blocked = ports.storage.hasPendingRows();
      if (!blocked) reportedBlocked = false;
      return blocked;
    },
    onBlocked() {
      if (reportedBlocked) return;
      reportedBlocked = true;
      ports.report(new Error("local-first: compaction deferred, rows of a partitioned type are still in the main journal (promotion pending)"));
    },
  };
}
