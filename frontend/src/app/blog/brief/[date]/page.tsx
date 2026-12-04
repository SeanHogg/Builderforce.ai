import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { BRIEF_PATHS, isBriefDate } from '@builderforce/ai-brief-contract';
import BriefIssueView from '@/components/aiBrief/BriefIssueView';
import { getBrief } from '@/lib/aiBriefApi';
import { recordedFailure } from '@/lib/reportError';
import { pageMetadata } from '@/lib/seo';

export const runtime = 'edge';

export async function generateMetadata({ params }: { params: Promise<{ date: string }> }): Promise<Metadata> {
  const { date } = await params;
  const t = await getTranslations('aiBrief.seo');
  const issue = isBriefDate(date) ? await getBrief(date).catch(recordedFailure('Reading a Daily AI Brief issue for metadata', null)) : null;
  if (!issue) return { title: t('notFoundTitle') };
  return pageMetadata({
    title: t('issueTitle', { date }),
    description: issue.summary || issue.headline,
    path: BRIEF_PATHS.issue(date),
    ogTitle: issue.headline,
  });
}

/** An archived issue. A malformed date or a date with no issue is a 404. */
export default async function BriefIssuePage({ params }: { params: Promise<{ date: string }> }) {
  const { date } = await params;
  if (!isBriefDate(date)) notFound();
  const issue = await getBrief(date);
  if (!issue) notFound();
  return <BriefIssueView issue={issue} section="issue" />;
}
