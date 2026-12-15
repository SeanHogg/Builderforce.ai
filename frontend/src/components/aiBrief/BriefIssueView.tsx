'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { BRIEF_PATHS, type BriefIssueDto } from '@builderforce/ai-brief-contract';
import { EmptyState } from '@/components/ui/EmptyState';
import { BriefArchiveList } from './BriefArchiveList';
import { BriefEmailToggle } from './BriefEmailToggle';
import { BriefItemCard } from './BriefItemCard';
import { BriefNav, type BriefSection } from './BriefNav';
import { BriefRecommendations } from './BriefRecommendations';
import { useBriefDate } from './useBriefDate';
import styles from './aiBrief.module.css';

/**
 * One issue of the Daily AI Brief — its headline, the ranked items, the
 * recommendations and the archive. `issue === null` is the "nothing published yet"
 * state of `/blog/brief`, so the page needs no second component for it.
 */
export default function BriefIssueView({ issue, section }: { issue: BriefIssueDto | null; section: BriefSection }) {
  const t = useTranslations('aiBrief');
  const formatDate = useBriefDate();

  return (
    <main className={styles.page}>
      <BriefNav current={section} />
      {issue ? (
        <>
          <header className={styles.section}>
            <span className={styles.eyebrow}>{t('issue.eyebrow')} · {formatDate(issue.date)}</span>
            <h1 className={styles.title}>{issue.headline}</h1>
            <p className={styles.lede}>{issue.summary}</p>
          </header>

          <BriefEmailToggle />

          <section className={styles.section} aria-labelledby="brief-items-heading">
            <h2 id="brief-items-heading" className={styles.sectionTitle}>
              {t('issue.itemsHeading', { count: issue.items.length })}
            </h2>
            <div className={styles.grid}>
              {issue.items.map((item) => <BriefItemCard key={item.id} item={item} />)}
            </div>
          </section>

          <BriefRecommendations recommendations={issue.recommendations} items={issue.items} date={issue.date} />
        </>
      ) : (
        <>
          <header className={styles.section}>
            <span className={styles.eyebrow}>{t('issue.eyebrow')}</span>
            <h1 className={styles.title}>{t('title')}</h1>
          </header>
          <EmptyState
            title={t('issue.emptyTitle')}
            description={t('issue.emptyDescription')}
            actions={<Link href={BRIEF_PATHS.library} className={styles.primaryLink}>{t('card.browseLibrary')}</Link>}
          />
          <BriefEmailToggle />
        </>
      )}
      <BriefArchiveList currentDate={issue?.date} />
    </main>
  );
}
