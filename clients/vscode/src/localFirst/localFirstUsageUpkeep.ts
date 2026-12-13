/**
 * The usage ledger's housekeeping on the VSIX store (AE-G077): fold the rows older than the retention window
 * into daily aggregates (`foldUsageBefore`, brain-embedded), then let go of the usage partitions the fold had to
 * load, so the heap it used is not kept. No `vscode` import.
 */

import { foldUsageBefore } from "@seanhogg/builderforce-brain-embedded";
import type { DurableLocalFirstStore } from "./durableLocalFirstStoreContract";
import { PARTITION_PROMOTION_ENABLED, usageRetentionCutoff } from "./localFirstPartitionRegistry";

/** How long after activation the fold runs: never in the way of the host's own start. */
export const USAGE_FOLD_DELAY_MS = 120_000;

/** Fold now. Returns the raw rows folded. */
export async function foldRetiredUsage(store: DurableLocalFirstStore, deviceId: string, now: Date = new Date()): Promise<number> {
  try {
    return await foldUsageBefore(store, deviceId, usageRetentionCutoff(now));
  } finally {
    store.releasePartitions?.("usage");
  }
}

/**
 * The host's entry: schedule the fold only when `PARTITION_PROMOTION_ENABLED` (ON since the 2026-12-13 CONTRACT, see
 * the registry). Were it off (a rollback) the fold would delete rows and write aggregates an older VSIX on the same
 * store cannot read, so nothing would be scheduled. `enabled` is injectable for tests. Returns the timer, or undefined when nothing is scheduled.
 */
export function scheduleUsageUpkeep(
  store: DurableLocalFirstStore,
  deviceId: string,
  report: (line: string) => void,
  options: { enabled?: boolean; delayMs?: number } = {},
): ReturnType<typeof setTimeout> | undefined {
  if (!(options.enabled ?? PARTITION_PROMOTION_ENABLED)) return undefined;
  return scheduleUsageFold(store, deviceId, report, options.delayMs);
}

/** Fold once, after {@link USAGE_FOLD_DELAY_MS}. A failure is REPORTED through `report`; the next activation tries again. */
export function scheduleUsageFold(store: DurableLocalFirstStore, deviceId: string, report: (line: string) => void, delayMs: number = USAGE_FOLD_DELAY_MS): ReturnType<typeof setTimeout> {
  const timer = setTimeout(() => {
    foldRetiredUsage(store, deviceId).then(
      (folded) => { if (folded > 0) report(`[local-first] folded ${folded} usage rows older than the retention window into daily aggregates`); },
      (error: unknown) => report(`[local-first] usage fold failed: ${error instanceof Error ? error.message : String(error)}`),
    );
  }, delayMs);
  timer.unref?.();
  return timer;
}
