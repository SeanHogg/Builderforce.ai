import { useTranslations } from 'next-intl';
import type { BriefItemDto, BriefRecommendationDto } from '@builderforce/ai-brief-contract';
import { briefItemAnchor } from './BriefItemCard';
import styles from './aiBrief.module.css';

/**
 * What the issue suggests BuilderForce do about it. Each recommendation links to
 * the items it rests on by in-page anchor; an id with no item in this issue is
 * skipped rather than rendered as a dead link. Renders nothing when empty.
 */
export function BriefRecommendations({
  recommendations,
  items,
}: {
  recommendations: BriefRecommendationDto[];
  items: BriefItemDto[];
}) {
  const t = useTranslations('aiBrief');
  if (recommendations.length === 0) return null;

  const titles = new Map(items.map((item) => [item.id, item.title]));
  const ordered = [...recommendations].sort((a, b) => a.rank - b.rank);

  return (
    <section className={styles.section} aria-labelledby="brief-recommendations-heading">
      <h2 id="brief-recommendations-heading" className={styles.sectionTitle}>{t('recommendations.heading')}</h2>
      <p className={styles.muted}>{t('recommendations.intro')}</p>
      <ol className={styles.recList}>
        {ordered.map((rec) => {
          const refs = rec.itemIds.filter((id) => titles.has(id));
          return (
            <li key={rec.rank} className={styles.card}>
              <h3 className={styles.cardTitle}>{t('recommendations.rank', { rank: rec.rank })} {rec.title}</h3>
              <p className={styles.lede} style={{ fontSize: 'var(--font-size-small)' }}>{rec.rationale}</p>
              {refs.length > 0 && (
                <div className={styles.recRefs}>
                  <span className={styles.muted}>{t('recommendations.basedOn')}</span>
                  {refs.map((id) => (
                    <a key={id} className={styles.recRef} href={`#${briefItemAnchor(id)}`}>
                      {titles.get(id)}
                    </a>
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
