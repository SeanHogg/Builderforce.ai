/**
 * The lazy trigger of the Daily AI Brief (docs/specs/zero-cost-platform.md, mode 'lazy'): a READ of the public
 * brief routes advances the day, so the brief needs no cron.
 *
 *   maybeAdvanceBrief(env, advance, now)
 *     a. before 09:00 UTC                       -> nothing (the issue date is today's UTC date)
 *     b. an in-isolate memo says the day is done, or not due until later -> nothing
 *     c. another run in THIS isolate is in flight (`inFlightSince`, expires after 60 s) -> nothing
 *     d. done flag `ai-brief:done:<date>` in KV (a cheap read gate; eventual consistency is fine) -> nothing
 *     e. otherwise `advance(now)`: the budgeted multi-stage runner behind the Postgres day lease. Whoever does not
 *        win the lease (a read in another isolate, "Run now") gets `claimed: false`, does nothing, and this isolate
 *        does not ask again for a minute.
 *     f. when the day is complete -> the done flag is written (24 h TTL); a failed source's retry that is not due
 *        yet is remembered in the isolate so reads before it cost no database call.
 *
 * The WHOLE function is meant to run inside `waitUntil` (the route hands it to `background`), including the KV read of
 * the done flag, so a read response never waits on any of it. KV is touched once per check (one read) and once on
 * the day's last call (one write): the day costs about one KV write however many readers there are, and the lease
 * lives in Postgres, not here. Every failure is reported through `reportCaughtError`; nothing throws to the reader.
 * Without a KV binding the trigger still runs: the lease is the guard, a stage is idempotent anyway.
 */
import type { Env } from '../../env';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { hasWindowRan, markWindowRan } from '../operations/workIndicators';

const SOURCE = 'application/aiBrief/lazyBriefTrigger.ts';

/** Stages begin at this UTC hour. */
export const BRIEF_START_HOUR_UTC = 9;
export const DONE_TTL_SECONDS = 24 * 3_600;
/** A run in this isolate that has not finished after this long is presumed stuck (its lease has expired too). */
export const IN_FLIGHT_EXPIRY_MS = 60_000;

/** After a refused claim this isolate does not ask the database again for this long. */
export const UNCLAIMED_RECHECK_MS = 60_000;

export const doneKey =(date: string): string => `ai-brief:done:${date}`;

/** What one budgeted, leased run reports. */
export interface BriefAdvanceOutcome {
  /** False when another run held the lease (or the day is done / backing off): nothing ran. */
  claimed: boolean;
  /** The day needs no further call. */
  done: boolean;
  summary: string;
  /** Nothing is worth doing before this instant. */
  retryAt?: Date | null;
}

export type BriefAdvance = (now: Date) => Promise<BriefAdvanceOutcome>;

/** What the routes receive: never throws; the route hands the returned promise to `waitUntil`. */
export type BriefTrigger = (env: Env) => Promise<void>;

// In-isolate memo: a boolean and a timestamp, not cached data.
const memo: { date: string | null; done: boolean; notBefore: number } = { date: null, done: false, notBefore: 0 };
let inFlightSince: number | null = null;

/** Test seam: forget the isolate state. */
export function resetLazyBriefTriggerForTests(): void {
  memo.date = null;
  memo.done = false;
  memo.notBefore = 0;
  inFlightSince = null;
}

export async function maybeAdvanceBrief(
  env: Pick<Env, 'AUTH_CACHE_KV'>,
  advance: BriefAdvance,
  now: Date = new Date(),
): Promise<void> {
  const date = now.toISOString().slice(0, 10);
  let started = false;
  try {
    if (now.getUTCHours() < BRIEF_START_HOUR_UTC) return;
    if (memo.date === date && memo.done) return;
    if (memo.date === date && now.getTime() < memo.notBefore) return;
    if (inFlightSince !== null && now.getTime() - inFlightSince < IN_FLIGHT_EXPIRY_MS) return;
    // Set before the first await, so two reads in this isolate cannot both pass the gate.
    inFlightSince = now.getTime();
    started = true;

    if (await hasWindowRan(env, doneKey(date))) {
      memo.date = date;
      memo.done = true;
      return;
    }

    const outcome = await advance(now);
    memo.date = date;
    if (!outcome.claimed) {
      // Held by another run, done in the database (KV flag not visible yet) or backing off: ask again in a minute.
      memo.notBefore = now.getTime() + UNCLAIMED_RECHECK_MS;
      return;
    }
    memo.notBefore = outcome.retryAt ? outcome.retryAt.getTime() : 0;
    if (outcome.done) {
      memo.done = true;
      await markWindowRan(env, doneKey(date), DONE_TTL_SECONDS);
    }
  } catch (error) {
    reportCaughtError(error, { source: SOURCE, operation: 'advanceBrief', level: 'warning', context: { date } });
  } finally {
    // Only the call that set the marker clears it (an early return must not release another call's).
    if (started) inFlightSince = null;
  }
}
