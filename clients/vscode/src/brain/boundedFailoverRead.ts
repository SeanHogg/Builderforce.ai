import { DEFAULT_FAILOVER_SETTINGS, type FailoverSettings } from "@seanhogg/builderforce-brain-embedded";
import { hostLog } from "../host/hostLog";
import { messageOf } from "../shared/messageOf";

/** How long a run waits for the person's failover setting before it uses the last one it knew. */
export const FAILOVER_READ_BUDGET_MS = 3000;

/**
 * The failover setting for a run, read within a budget: a slow or hung read must not hold the run for
 * the transport's 60 s timeout. On a timeout (or a read that throws) the LAST value read is used, else
 * the default (off, empty list) - and the substitution is logged, never silent.
 */
export async function readFailoverBounded(
  read: (() => Promise<FailoverSettings>) | undefined,
  lastKnown: (() => FailoverSettings | undefined) | undefined,
  budgetMs: number = FAILOVER_READ_BUDGET_MS,
): Promise<FailoverSettings> {
  if (!read) return DEFAULT_FAILOVER_SETTINGS;
  const fallback = (why: string): FailoverSettings => {
    const last = lastKnown?.();
    hostLog(`[failover] ${why}; using ${last ? "the last known setting" : "the default (off, empty)"}`);
    return last ?? DEFAULT_FAILOVER_SETTINGS;
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timedOut = new Promise<"timeout">((resolve) => {
    timer = setTimeout(() => resolve("timeout"), budgetMs);
  });
  try {
    const outcome = await Promise.race([read(), timedOut]);
    return outcome === "timeout" ? fallback(`the setting took over ${budgetMs} ms to read`) : outcome;
  } catch (error) {
    return fallback(`the setting could not be read (${messageOf(error)})`);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
