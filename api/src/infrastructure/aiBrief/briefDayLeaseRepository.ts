/**
 * The Daily AI Brief day lease (migration 1379, `ai_brief_days`): ONE atomic Postgres lease per brief day.
 * Implements `BriefDayLeasePort`.
 *
 * `claim` is a single conditional upsert, so of any number of concurrent callers exactly one gets a row back:
 *
 *   INSERT INTO ai_brief_days (run_date, leased_until, lease_owner)
 *   VALUES ($date, now() + interval '60 seconds', $owner)
 *   ON CONFLICT (run_date) DO UPDATE SET leased_until = ..., lease_owner = $owner
 *   WHERE (leased_until IS NULL OR leased_until < now())   -- nobody holds it (or the holder's 60 s ran out)
 *     AND done_at IS NULL                                  -- a done day is never claimed again
 *     AND (next_attempt_at IS NULL OR next_attempt_at <= now())  -- failure backoff / retry wait elapsed
 *   RETURNING run_date
 *
 * No row back means "skip". The KV done flag in front of it is only a cheap read gate; `done_at` is the truth.
 * `release` clears the lease for that owner only, and records the outcome: a failure advances `fail_count` and the
 * exponential backoff (`least(60 min, 2^fail_count min)`, computed from the OLD count), a success resets both.
 */
import { and, eq, sql } from 'drizzle-orm';
import type { BriefDayLeasePort, BriefLeaseRelease } from '../../application/aiBrief/briefPorts';
import type { Db } from '../database/connection';
import { aiBriefDays } from '../database/schema';
import { rowsOf } from './briefStagingRepository';

export class BriefDayLeaseDbRepository implements BriefDayLeasePort {
  constructor(private readonly db: Db) {}

  async claim(date: string, owner: string): Promise<boolean> {
    const result = await this.db.execute(sql`
      INSERT INTO ai_brief_days (run_date, leased_until, lease_owner)
      VALUES (${date}::date, now() + interval '60 seconds', ${owner})
      ON CONFLICT (run_date) DO UPDATE
        SET leased_until = now() + interval '60 seconds', lease_owner = ${owner}
        WHERE (ai_brief_days.leased_until IS NULL OR ai_brief_days.leased_until < now())
          AND ai_brief_days.done_at IS NULL
          AND (ai_brief_days.next_attempt_at IS NULL OR ai_brief_days.next_attempt_at <= now())
      RETURNING run_date
    `);
    return rowsOf(result).length > 0;
  }

  async release(date: string, owner: string, outcome: BriefLeaseRelease): Promise<void> {
    const cleared = { leasedUntil: null, leaseOwner: null };
    const set = outcome.failed
      ? {
          ...cleared,
          failCount: sql`${aiBriefDays.failCount} + 1`,
          nextAttemptAt: sql`now() + make_interval(mins => least(60, power(2, least(${aiBriefDays.failCount}, 6))::int))`,
        }
      : {
          ...cleared,
          failCount: 0,
          nextAttemptAt: outcome.retryAt ?? null,
          ...(outcome.done ? { doneAt: sql`now()` } : {}),
        };
    await this.db
      .update(aiBriefDays)
      .set(set)
      .where(and(eq(aiBriefDays.runDate, date), eq(aiBriefDays.leaseOwner, owner)));
  }
}
