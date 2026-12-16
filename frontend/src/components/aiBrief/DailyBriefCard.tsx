import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { BRIEF_PATHS, isTopicalCategory, type TopicalCategory } from '@builderforce/ai-brief-contract';
import { BriefEmailToggle } from './BriefEmailToggle';
import { RadarCategoryBadge } from './RadarCategoryBadge';
import { useBriefDate } from './useBriefDate';
import { useLatestBrief } from './useLatestBrief';
import styles from './aiBrief.module.css';

/** The categories the teaser shows: the issue's own topical categories ("Other" is not a topic), capped. */
const TEASER_CATEGORIES = 3;

/**
 * Self-fetching teaser for today's brief, mounted at the top of the blog list. It ALWAYS
 * renders, so the brief is reachable from /blog before the first issue exists: a
 * stable-height skeleton while loading, the issue teaser when there is one, and otherwise
 * (no issue, or the read failed and was reported) a compact card that links to the brief,
 * the library and the email opt-in.
 */
export function DailyBriefCard() {
  const t = useTranslations('aiBrief');
  const { issue, loading } = useLatestBrief();
  const formatDate = useBriefDate();

  if (loading) {
    return (
      <section
        className={`${styles.teaser} ${styles.teaserSkeleton}`}
        aria-label={t('card.label')}
        aria-busy="true"
      >
        <span className={styles.muted} role="status">{t('card.loading')}</span>
      </section>
    );
  }

  if (!issue) {
    return (
      <section className={styles.teaser} aria-label={t('card.label')}>
        <span className={styles.eyebrow}>{t('card.eyebrow')}</span>
        <h2 className={styles.cardTitle}>{t('card.emptyHeading')}</h2>
        <p className={styles.lede} style={{ fontSize: 'var(--font-size-small)' }}>{t('card.emptyDescription')}</p>
        <div className={styles.teaserActions}>
          <Link href={BRIEF_PATHS.latest} className={styles.primaryLink}>{t('card.openBrief')}</Link>
          <Link href={BRIEF_PATHS.library} className={styles.navLink}>{t('card.browseLibrary')}</Link>
        </div>
        <BriefEmailToggle />
      </section>
    );
  }

  const categories: TopicalCategory[] = issue.items
    .map((item) => item.category)
    .filter(isTopicalCategory)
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
