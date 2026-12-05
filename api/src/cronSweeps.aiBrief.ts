/**
 * The Daily AI Brief's ONE registry entry (docs/specs/daily-ai-brief.md, docs/specs/zero-cost-platform.md).
 *
 * Mode 'lazy': the brief is advanced by READS of the public brief routes
 * (`createAiBriefRoutes` -> `application/aiBrief/lazyBriefTrigger.ts`), in budgeted multi-stage runs behind a
 * Postgres day lease, not by a cron. This entry is the MANUAL path only - the operator's "Run now"
 * (`POST /api/admin/cron/:target`, later the Operations page) - and runs the SAME budgeted runner behind the SAME
 * lease (`buildDailyBrief.ts`). The email is a stage of the same machine, so there is no separate email entry.
 *
 *   mode: 'lazy'
 *   triggeredBy: 'api/src/application/aiBrief/lazyBriefTrigger.ts'
 *
 * `cadence: 'manual'` is a cadence NO cron expression maps to (`CADENCE_BY_CRON` never lists it), so `scheduled()`
 * never dispatches this entry - the 09:00 UTC daily cron does not fire it - while the admin route can still force it
 * by key, by the `manual` group or with `all`. Spread into `CRON_SWEEPS` (cronSweeps.ts). The `run` returns the
 * summary string (never null).
 */
import type { CronSweepDef } from './application/runtime/cronSweepRunner';
import { runBriefManually } from './buildDailyBrief';

export const AI_BRIEF_SWEEPS: readonly CronSweepDef[] = [
  {
    key: 'ai-brief',
    cadence: 'manual',
    description: 'Daily AI Brief: run the budgeted stages (collect sources, assess, publish, email one batch of 10) of today\'s issue. Normally advanced by reads of the public brief; this is "Run now". Single-writer per UTC date (a Postgres lease), idempotent.',
    run: ({ env, db }) => runBriefManually(env, db),
  },
];
