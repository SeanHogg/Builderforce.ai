/**
 * Step 4 of the Daily AI Brief: compose the issue from the selected items - deterministic, no model.
 *
 *   headline         "<top item's title>: N developments across K areas"
 *   summary          one template sentence naming the top categories and their counts, plus the lead item
 *   recommendations  for each of the top `MAX_RECOMMENDATIONS` items with relevance >= `MIN_RECOMMENDATION_RELEVANCE`,
 *                    the category's template from `RECOMMENDATION_TEMPLATES`, citing exactly that item
 *
 * Fewer than `MIN_ISSUE_ITEMS` items means NO issue that day - reported in the sweep summary, not an error.
 * Items arrive ranked (`selectIssueItems`), so the first one is the lead.
 */
import type { IssueRecommendationRecord, StoredItem } from './briefPorts';
import { describeBriefSource } from './briefSources';
import { RECOMMENDATION_TEMPLATES } from './radarKeywords';
import { MIN_ISSUE_ITEMS } from './rankItems';

export const MAX_RECOMMENDATIONS = 3;
export const MIN_RECOMMENDATION_RELEVANCE = 4;
const HEADLINE_TITLE_CHARS = 80;
const TOP_CATEGORIES = 3;

export interface ComposedIssue {
  headline: string;
  summary: string;
  recommendations: IssueRecommendationRecord[];
}

export type ComposeResult =
  | { ok: true; issue: ComposedIssue }
  | { ok: false; reason: 'too-few-items' };

const humanCategory = (category: string): string => category.replace(/-/g, ' ');

function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

/** Categories by item count (ties in first-seen = rank order). */
function categoryCounts(items: readonly StoredItem[]): Array<[string, number]> {
  const counts = new Map<string, number>();
  for (const item of items) counts.set(item.category, (counts.get(item.category) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1]);
}

export function composeHeadline(items: readonly StoredItem[]): string {
  const areas = categoryCounts(items).length;
  return clip(`${clip(items[0]!.title, HEADLINE_TITLE_CHARS)}: ${items.length} developments across ${areas} ${areas === 1 ? 'area' : 'areas'}`, 140);
}

export function composeSummary(items: readonly StoredItem[]): string {
  const top = categoryCounts(items).slice(0, TOP_CATEGORIES).map(([category, n]) => `${humanCategory(category)} (${n})`);
  const lead = items[0]!;
  return clip(
    `Today's brief tracks ${items.length} developments. Most active areas: ${top.join(', ')}. ` +
      `Lead item: ${clip(lead.title, 120)} from ${describeBriefSource(lead.sourceKey).label}.`,
    700,
  );
}

export function composeRecommendations(items: readonly StoredItem[]): IssueRecommendationRecord[] {
  const byRelevance = [...items].sort((a, b) => b.relevance - a.relevance || b.score - a.score);
  const strong = byRelevance.filter((item) => item.relevance >= MIN_RECOMMENDATION_RELEVANCE);
  // A day with nothing that relevant still gets its single best lead, so the page is never recommendation-free.
  const picked = (strong.length > 0 ? strong : byRelevance.slice(0, 1)).slice(0, MAX_RECOMMENDATIONS);
  return picked.map((item, index) => {
    const template = RECOMMENDATION_TEMPLATES[item.category];
    return {
      rank: index + 1,
      title: clip(`${template.prefix}: ${item.title}`, 160),
      rationale: clip(`${template.rationale} Why it matters: ${item.whyItMatters}`, 600),
      itemIds: [item.id],
    };
  });
}

export function composeIssue(items: readonly StoredItem[]): ComposeResult {
  if (items.length < MIN_ISSUE_ITEMS) return { ok: false, reason: 'too-few-items' };
  return {
    ok: true,
    issue: { headline: composeHeadline(items), summary: composeSummary(items), recommendations: composeRecommendations(items) },
  };
}
