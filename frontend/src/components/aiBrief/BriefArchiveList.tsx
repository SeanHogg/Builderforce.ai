import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { BRIEF_PATHS } from '@builderforce/ai-brief-contract';
import { RadarCategoryBadge } from './RadarCategoryBadge';
import { useBriefArchive } from './useBriefArchive';
import { useBriefDate } from './useBriefDate';
import styles from './aiBrief.module.css';

/**
 * Recent issues with "load more". Owns its read; renders nothing when there is no
 * archive and nothing failed (the empty case is the issue page's, not this list's).
 */
export function BriefArchiveList({ currentDate }: { currentDate?: string }) {
  const t = useTranslations('aiBrief');
  const formatDate = useBriefDate();
  const archive = useBriefArchive();

  if (archive.issues.length === 0 && !archive.failed) return null;

  return (
    <section className={styles.section} aria-labelledby="brief-archive-heading">
      <h2 id="brief-archive-heading" className={styles.sectionTitle}>{t('archive.heading')}</h2>
      {archive.issues.length > 0 && (
        <ul className={styles.archiveList}>
          {archive.issues.map((issue) => (
            <li key={issue.date}>
              <Link
                href={BRIEF_PATHS.issue(issue.date)}
                className={styles.archiveLink}
                aria-current={issue.date === currentDate ? 'page' : undefined}
              >
                <span className={styles.muted}>
                  {formatDate(issue.date)} · {t('archive.itemCount', { count: issue.itemCount })}
                </span>
                <span className={styles.archiveHeadline}>{issue.headline}</span>
                <span className={styles.badges}>
                  {issue.topCategories.map((category) => <RadarCategoryBadge key={category} category={category} />)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {archive.failed && <p role="alert" className={styles.error}>{t('archive.error')}</p>}
      {archive.hasMore && (
        <button type="button" className={styles.button} onClick={archive.loadMore} disabled={archive.loading}>
          {archive.loading ? t('archive.loading') : t('archive.loadMore')}
        </button>
      )}
    </section>
  );
}
