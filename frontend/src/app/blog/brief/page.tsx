import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { BRIEF_PATHS, type BriefIssueDto } from '@builderforce/ai-brief-contract';
import BriefIssueView from '@/components/aiBrief/BriefIssueView';
import { getLatestBrief } from '@/lib/aiBriefApi';
import { pageMetadata } from '@/lib/seo';

// next-on-pages requires every non-static route to opt into the Edge Runtime.
export const runtime = 'edge';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('aiBrief.seo');
  return pageMetadata({
    title: t('title'),
    description: t('description'),
    path: BRIEF_PATHS.latest,
    ogTitle: t('ogTitle'),
  });
}

/** The latest issue, or the empty state when none is published or the read failed (reported). */
export default async function LatestBriefPage() {
  let issue: BriefIssueDto | null = null;
  try {
    issue = await getLatestBrief();
  } catch (caught) {
    console.error('Daily AI Brief: could not load the latest issue', caught);
  }
  return <BriefIssueView issue={issue} section="latest" />;
}
