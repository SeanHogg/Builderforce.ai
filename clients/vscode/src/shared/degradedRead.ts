/**
 * The ONE rule for a network read that sits on a run's start path: it gets a short, named
 * budget; when it is late or fails, the run goes on with `fallback` and the degradation is
 * REPORTED (never a silent catch, never a stalled turn, never a thrown "fetch failed").
 *
 * The deadline itself is the shared `withinMs` (`@builderforce/prefetch`); this adds the
 * report, with the failure classified by `readFailureKind` (`platform/policyReadFailure.ts`).
 */

import { withinMs } from "@builderforce/prefetch";
import { readFailureKind } from "../platform/policyReadFailure";
import { hostLog } from "../host/hostLog";
import { messageOf } from "./messageOf";

/** Budget for a read whose answer only ENRICHES the turn (context, catalog, entitlement): offline, the turn starts within a few seconds. */
export const START_READ_BUDGET_MS = 3_000;

const LATE = Symbol("late");

/**
 * `work()`, or `fallback` when it fails or is not done within `budgetMs`. `label` names the read and
 * `using` what the run does without it ("no platform tools", "the configured model"); both go in the log line.
 */
export async function readOrDegrade<T>(
  label: string,
  work: () => Promise<T>,
  budgetMs: number,
  fallback: T,
  using: string,
  log: (line: string) => void = hostLog,
): Promise<T> {
  const guarded = (async (): Promise<T> => {
    try {
      return await work();
    } catch (error) {
      log(`[offline] ${label} unavailable (${readFailureKind(error)}: ${messageOf(error)}); ${using}.`);
      return fallback;
    }
  })();
  const result = await withinMs<T | typeof LATE>(guarded, budgetMs, LATE);
  if (result !== LATE) return result;
  log(`[offline] ${label} did not answer within ${budgetMs} ms; ${using}.`);
  return fallback;
}
