import { useCallback } from 'react';
import { useTranslations } from 'next-intl';
import type { BriefItemDto, BriefRecommendationDto } from '@builderforce/ai-brief-contract';
import { CopyButton } from '@/components/CopyButton';
import { briefItemAnchor } from './BriefItemCard';
import { buildBriefRecommendationsPrompt, resolveBriefRecommendations } from './briefRecommendationsPrompt';
import { useBriefDate } from './useBriefDate';
import styles from './aiBrief.module.css';

/**
 * What the issue suggests BuilderForce do about it. Each recommendation links to
 * the items it rests on by in-page anchor; an id with no item in this issue is
 * skipped rather than rendered as a dead link. Renders nothing when empty.
 *
 * The Copy button puts the same recommendations on the clipboard as a prompt for
 * improving BuilderForce, built on click from the same resolved list the page shows.
 */
export function BriefRecommendations({
  recommendations,
  items,
  date,
}: {
  recommendations: BriefRecommendationDto[];
  items: BriefItemDto[];
  /** The issue date (`YYYY-MM-DD`), named in the copied prompt. */
  date: string;
}) {
  const t = useTranslations('aiBrief');
  const formatDate = useBriefDate();

  const getPrompt = useCallback(
    () => buildBriefRecommendationsPrompt(
      { recommendations, items },
      {
        intro: t('recommendations.promptIntro', { date: formatDate(date) }),
        rank: (rank) => t('recommendations.rank', { rank }),
        basedOn: t('recommendations.basedOn'),
        whyItMatters: t('recommendations.promptWhyItMatters'),
      },
    ),
    [recommendations, items, date, t, formatDate],
  );

  if (recommendations.length === 0) return null;

  const resolved = resolveBriefRecommendations(recommendations, items);

  return (
    <section className={styles.section} aria-labelledby="brief-recommendations-heading">
      <div className={styles.sectionHeader}>
        <h2 id="brief-recommendations-heading" className={styles.sectionTitle}>{t('recommendations.heading')}</h2>
        <CopyButton getText={getPrompt} ariaLabel={t('recommendations.copyAria')} />
      </div>
      <p className={styles.muted}>{t('recommendations.intro')}</p>
      <ol className={styles.recList}>
        {resolved.map(({ rec, refs }) => (
          <li key={rec.rank} className={styles.card}>
            <h3 className={styles.cardTitle}>{t('recommendations.rank', { rank: rec.rank })} {rec.title}</h3>
            <p className={styles.lede} style={{ fontSize: 'var(--font-size-small)' }}>{rec.rationale}</p>
            {refs.length > 0 && (
              <div className={styles.recRefs}>
                <span className={styles.muted}>{t('recommendations.basedOn')}</span>
                {refs.map((item) => (
                  <a key={item.id} className={styles.recRef} href={`#${briefItemAnchor(item.id)}`}>
                    {item.title}
                  </a>
                ))}
              </div>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
