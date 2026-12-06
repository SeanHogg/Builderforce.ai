/**
 * The ONE fail-open daily-cap check: "has today's spend in this bucket reached the cap?"
 *
 * Two gates ask the same question of the tenant's cached daily totals — the funded
 * paid-overflow path (`isPaidOverflowExhausted`) and the premium-pin budget
 * (`isPremiumCapExhausted`). Each resolves its own cap; THIS module owns the read, the
 * comparison and the failure policy so the two can never drift.
 *
 * Failure policy: best-effort. A metering query that throws is REPORTED and the gate answers
 * "not exhausted" (fail OPEN) — refusing an entitled request because a cap query hiccuped is
 * the worse failure of the two, and these caps are circuit breakers, not accounting controls.
 */

import type { Env } from '../../env';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { getTenantUsageTotalsForEnv } from './tokenUsage';

/** The daily-total buckets a cap can bound. */
export type DailyCapBucket = 'paidOverflowMillicents' | 'premiumMillicents';

export interface DailyCapCheck {
  env: Env;
  tenantId: number;
  /** Resolved cap in millicents; negative = unlimited (never exhausted). */
  cap: number;
  bucket: DailyCapBucket;
  /** Error-report attribution. */
  source: string;
  operation: string;
}

/** True once today's spend in `bucket` has reached `cap`. Fails open (and reports) on a read error. */
export async function isDailyCapExhausted(check: DailyCapCheck): Promise<boolean> {
  if (check.cap < 0) return false; // unlimited
  try {
    // Shared per-tenant cached totals read the SAME database the rows are written to
    // (`resolveUsageDatabase`), so a split deployment never sums an empty primary copy.
    const totals = await getTenantUsageTotalsForEnv(check.env, check.tenantId);
    return Math.max(0, totals[check.bucket]) >= check.cap;
  } catch (error) {
    reportCaughtError(error, { source: check.source, operation: check.operation });
    return false; // fail open
  }
}
