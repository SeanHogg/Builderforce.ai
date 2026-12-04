/**
 * The cron entry for the Daily AI Brief: wire the real collaborators into `runDailyBrief` and return the
 * one-line sweep summary. Kept out of `cronSweeps.aiBrief.ts` so that file is only declarations, and out of
 * `runDailyBrief.ts` so the use case itself never imports a concrete adapter.
 */
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { AiBriefDbRepository } from '../../infrastructure/aiBrief/aiBriefRepository';
import { FETCHERS_BY_KIND } from '../../infrastructure/aiBrief/fetchers';
import { bumpCacheVersion } from '../../infrastructure/cache/readThroughCache';
import { AI_BRIEF_VERSION_KEY } from './aiBriefReads';
import { describeDailyBrief, runDailyBrief } from './runDailyBrief';

export async function runDailyBriefSweep(env: Env, db: Db): Promise<string> {
  const result = await runDailyBrief({
    repo: new AiBriefDbRepository(db),
    fetchers: FETCHERS_BY_KIND,
    // The operator pool: this is internal content generation and must never spend a tenant's quota.
    dispatch: { kind: 'ide', env },
    onPublished: () => bumpCacheVersion(env, AI_BRIEF_VERSION_KEY),
  });
  return describeDailyBrief(result);
}
