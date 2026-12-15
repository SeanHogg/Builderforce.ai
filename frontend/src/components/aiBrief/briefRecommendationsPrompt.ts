import type { BriefItemDto, BriefRecommendationDto } from '@builderforce/ai-brief-contract';

/** A recommendation with the issue items it rests on, resolved. */
export interface ResolvedBriefRecommendation {
  rec: BriefRecommendationDto;
  /** The cited items that exist in this issue, in the order the recommendation cites them. */
  refs: BriefItemDto[];
}

/**
 * The recommendations in rank order, each with its cited items resolved. An id with no
 * item in this issue is skipped, so neither the page nor the copied prompt cites a
 * source the reader cannot see. The section and the prompt both read this.
 */
export function resolveBriefRecommendations(
  recommendations: BriefRecommendationDto[],
  items: BriefItemDto[],
): ResolvedBriefRecommendation[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  return [...recommendations]
    .sort((a, b) => a.rank - b.rank)
    .map((rec) => ({
      rec,
      refs: rec.itemIds.flatMap((id) => {
        const item = byId.get(id);
        return item ? [item] : [];
      }),
    }));
}

/** Every word the prompt contains, supplied by the caller's catalog. */
export interface BriefRecommendationsPromptLabels {
  intro: string;
  rank: (rank: number) => string;
  basedOn: string;
  whyItMatters: string;
}

const nonEmpty = (value: string | null | undefined): value is string => !!value && value.trim().length > 0;

/**
 * The section's recommendations as a markdown prompt, ready to paste into an agent
 * that improves BuilderForce. Pure: no React and no catalog. Every word comes from
 * `labels`, so the prompt is in the reader's language.
 */
export function buildBriefRecommendationsPrompt(
  input: { recommendations: BriefRecommendationDto[]; items: BriefItemDto[] },
  labels: BriefRecommendationsPromptLabels,
): string {
  const sections = [labels.intro.trim()];
  for (const { rec, refs } of resolveBriefRecommendations(input.recommendations, input.items)) {
    const lines = [`## ${labels.rank(rec.rank)} ${rec.title.trim()}`];
    if (nonEmpty(rec.rationale)) lines.push(rec.rationale.trim());
    sections.push(lines.join('\n'));
    if (refs.length === 0) continue;
    const refLines = [labels.basedOn.trim()];
    for (const item of refs) {
      refLines.push(`- ${item.title.trim()} (${item.url.trim()})`);
      if (nonEmpty(item.summary)) refLines.push(`  ${item.summary.trim()}`);
      if (nonEmpty(item.whyItMatters)) refLines.push(`  ${labels.whyItMatters.trim()} ${item.whyItMatters.trim()}`);
    }
    sections.push(refLines.join('\n'));
  }
  return sections.join('\n\n');
}
