import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { BRIEF_PATHS, type RadarCategory } from '@builderforce/ai-brief-contract';
import { RadarCategoryBadge } from './RadarCategoryBadge';
import { useBriefDate } from './useBriefDate';
import { useLatestBrief } from './useLatestBrief';
import styles from './aiBrief.module.css';

/** The categories the teaser shows: the issue's own top categories, capped. */
const TEASER_CATEGORIES = 3;

/**
 * Self-fetching teaser for today's brief, mounted at the top of the blog list. It owns
 * its data and its visibility: nothing is rendered until an issue exists, and nothing
 * is rendered if the read fails.
 */
export function DailyBriefCard() {
  const t = useTranslations('aiBrief');
  const issue = useLatestBrief();
  const formatDate = useBriefDate();
  if (!issue) return null;

  const categories: RadarCategory[] = issue.items
    .map((item) => item.category)
    .filter((category, index, all) => all.indexOf(category) === index)
    .slice(0, TEASER_CATEGORIES);

  return (
    <section className={styles.teaser} aria-label={t('card.label')}>
      <span className={styles.eyebrow}>{t('card.eyebrow')} · {formatDate(issue.date)}</span>
      <h2 className={styles.cardTitle}>{issue.headline}</h2>
      <p className={styles.lede} style={{ fontSize: 'var(--font-size-small)' }}>{issue.summary}</p>
      {categories.length > 0 && (
        <div className={styles.badges}>
          {categories.map((category) => <RadarCategoryBadge key={category} category={category} />)}
        </div>
      )}
      <div className={styles.teaserActions}>
        <Link href={BRIEF_PATHS.latest} className={styles.primaryLink}>{t('card.readToday')}</Link>
        <Link href={BRIEF_PATHS.library} className={styles.navLink}>{t('card.browseLibrary')}</Link>
      </div>
    </section>
  );
}
