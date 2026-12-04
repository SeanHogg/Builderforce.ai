/**
 * The Daily AI Brief sweeps of CRON_SWEEPS (docs/specs/daily-ai-brief.md) - one concern, declared here.
 *
 * Spread into `CRON_SWEEPS` (cronSweeps.ts), which stays the one registry both the `scheduled()` handler and
 * the superadmin force-run read. `ai-brief-email` runs `after: 'ai-brief'`, both daily, so the cron handler
 * chains them in one `waitUntil`; a forced run of the email alone mails the latest published issue.
 * Each `run` is one line into its use case, and each returns the summary string (never null: a quiet day
 * is still worth saying).
 */
import type { CronSweepDef } from './application/runtime/cronSweepRunner';
import { runDailyBriefSweep } from './application/aiBrief/runDailyBriefSweep';
import { broadcastDailyBrief, describeBriefEmail } from './application/aiBrief/sendDailyBriefEmail';

export const AI_BRIEF_SWEEPS: readonly CronSweepDef[] = [
  {
    key: 'ai-brief',
    cadence: 'daily',
    description: 'Daily AI Brief: collect new AI research, models and repos, assess them, and publish the day\'s issue to the blog (idempotent per UTC date).',
    run: ({ env, db }) => runDailyBriefSweep(env, db),
  },
  {
    key: 'ai-brief-email',
    cadence: 'daily',
    after: 'ai-brief',
    description: 'Email the latest Daily AI Brief to every verified user who has not opted out (the digests preference); resumes a part-sent run.',
    run: async ({ env, db }) => describeBriefEmail(await broadcastDailyBrief(env, db)),
  },
];
