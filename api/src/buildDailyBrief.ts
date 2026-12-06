/**
 * Composition-root factory for the Daily AI Brief (the pattern of `buildRuntimeService.ts`): the ONE place the
 * brief's real collaborators are constructed. The application layer (`application/aiBrief/*`) takes ports and
 * never imports an adapter; the two callers get their wiring here:
 *
 *   - `lazyBriefTriggerFor(db)`   the public read routes' trigger (mode 'lazy', `index.ts`);
 *   - `runBriefManually(env, db)` the operator's "Run now" (the Operations registry (application/operations/groups), cadence 'manual').
 *
 * Both run the SAME budgeted runner (`runLeasedBriefStages`) behind the SAME Postgres day lease, so they can never
 * run a stage at once and spend the same Free-tier subrequest budget.
 */
import type { Env } from './env';
import type { Db } from './infrastructure/database/connection';
import { AiBriefDbRepository } from './infrastructure/aiBrief/aiBriefRepository';
import { BriefDayLeaseDbRepository } from './infrastructure/aiBrief/briefDayLeaseRepository';
import { BriefStagingDbRepository } from './infrastructure/aiBrief/briefStagingRepository';
import { FETCHERS_BY_KIND } from './infrastructure/aiBrief/fetchers';
import { bumpCacheVersion } from './infrastructure/cache/readThroughCache';
import { AI_BRIEF_VERSION_KEY } from './application/aiBrief/aiBriefReads';
import type { AdvanceDeps } from './application/aiBrief/advanceDailyBrief';
import { maybeAdvanceBrief, type BriefAdvanceOutcome, type BriefTrigger } from './application/aiBrief/lazyBriefTrigger';
import { runLeasedBriefStages, type LeasedBriefDeps, type LeasedBriefResult } from './application/aiBrief/runBriefStages';
import { broadcastDailyBrief, describeBriefEmail } from './application/aiBrief/sendDailyBriefEmail';

export function briefDepsFor(env: Env, db: Db): AdvanceDeps {
  const repo = new AiBriefDbRepository(db);
  return {
    repo,
    staging: new BriefStagingDbRepository(db),
    fetchers: FETCHERS_BY_KIND,
    onPublished: () => bumpCacheVersion(env, AI_BRIEF_VERSION_KEY),
    emailBatch: async (now) => {
      const result = await broadcastDailyBrief(env, db, { repo, now });
      return {
        status: result.status,
        complete: result.complete,
        capReached: result.capReached === true,
        summary: describeBriefEmail(result),
        // THIS call's sends (its subrequest cost), not the run's cumulative `recipients`.
        recipients: result.attempted ?? 0,
      };
    },
  };
}

export function leasedBriefDepsFor(env: Env, db: Db): LeasedBriefDeps {
  return { advance: briefDepsFor(env, db), lease: new BriefDayLeaseDbRepository(db) };
}

/** What the lazy trigger needs to know of a leased run. */
export function toAdvanceOutcome(run: LeasedBriefResult): BriefAdvanceOutcome {
  if (!run.claimed) return { claimed: false, done: false, summary: `brief day ${run.date} is held by another run, done, or backing off` };
  return { claimed: true, done: run.done, summary: run.summary, retryAt: run.retryAt };
}

/** The trigger the public brief routes call on every read (the route runs it inside `waitUntil`). */
export function lazyBriefTriggerFor(db: Db): BriefTrigger {
  return (env) => maybeAdvanceBrief(env, async (now) => toAdvanceOutcome(await runLeasedBriefStages(leasedBriefDepsFor(env, db), now)));
}

/** The operator's "Run now": the same budgeted runner and lease; returns one summary line. */
export async function runBriefManually(env: Env, db: Db, now: Date = new Date()): Promise<string> {
  const outcome = toAdvanceOutcome(await runLeasedBriefStages(leasedBriefDepsFor(env, db), now));
  return outcome.summary;
}
