/**
 * Stage 3 of the staged Daily AI Brief: rank the last 36 hours of the library, compose the issue
 * deterministically (`composeIssue`) and publish it in ONE transaction, then run `onPublished` (the cache
 * version bump) so no reader sees a half-written or a stale-cached issue.
 *
 * Fewer than `MIN_ISSUE_ITEMS` qualifying items is the only "no issue" outcome; it ends the day.
 */
import type { AiBriefRepository } from './briefPorts';
import { composeIssue } from './composeIssue';
import { ISSUE_WINDOW_HOURS, selectIssueItems } from './rankItems';

/** The library read for composition; far above `ISSUE_ITEM_LIMIT`, so ranking has real choice. */
const COMPOSE_POOL_LIMIT = 300;

export type PublishStageResult = { published: true; items: number; recommendations: number } | { published: false; items: number };

export async function publishStage(
  deps: { repo: AiBriefRepository; onPublished: () => Promise<void> },
  date: string,
  now: Date,
): Promise<PublishStageResult> {
  const pool = await deps.repo.itemsDiscoveredSince(new Date(now.getTime() - ISSUE_WINDOW_HOURS * 3_600_000), COMPOSE_POOL_LIMIT);
  const selected = selectIssueItems(pool, now);
  const composed = composeIssue(selected);
  if (!composed.ok) return { published: false, items: selected.length };

  await deps.repo.publishIssue(
    {
      date,
      headline: composed.issue.headline,
      summary: composed.issue.summary,
      items: selected.map((item, index) => ({ itemId: item.id, rank: index + 1 })),
      recommendations: composed.issue.recommendations,
    },
    now,
  );
  await deps.onPublished();
  return { published: true, items: selected.length, recommendations: composed.issue.recommendations.length };
}
