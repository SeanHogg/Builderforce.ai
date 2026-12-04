import { useTranslations } from 'next-intl';
import type { BriefItemDto } from '@builderforce/ai-brief-contract';
import { Badge } from '@/components/ui/Badge';
import { useFormat } from '@/i18n/useFormat';
import { EvidenceBadge } from './EvidenceBadge';
import { RadarCategoryBadge } from './RadarCategoryBadge';
import { BriefScoreMeter } from './BriefScoreMeter';
import styles from './aiBrief.module.css';

/** The anchor a recommendation links to, and the id this card carries. ONE spelling. */
export const briefItemAnchor = (itemId: string): string => `brief-item-${itemId}`;

/**
 * One assessed discovery. Brief CONTENT (title, summary, why-it-matters) is
 * English LLM output and rendered as given; every label around it is localized.
 */
export function BriefItemCard({ item }: { item: BriefItemDto }) {
  const t = useTranslations('aiBrief');
  const fmt = useFormat();
  const hasFacts = item.repoUrl || item.license || item.benchmark;

  return (
    <article id={briefItemAnchor(item.id)} className={styles.card}>
      <div className={styles.badges}>
        <RadarCategoryBadge category={item.category} />
        <EvidenceBadge evidence={item.evidence} />
        <Badge tone="neutral">{t('item.maturity', { level: t(`maturity.${item.maturity}` as never) })}</Badge>
      </div>

      <h3 className={styles.cardTitle}>
        <a
          href={item.url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={t('item.openSource', { title: item.title })}
        >
          {item.title}
        </a>
      </h3>

      <div className={styles.meta}>
        <span>{item.sourceLabel}</span>
        {item.publishedAt && <span>{t('item.publishedOn', { date: fmt.date(item.publishedAt) })}</span>}
      </div>

      <p className={styles.lede} style={{ fontSize: 'var(--font-size-small)' }}>{item.summary}</p>

      <p className={styles.why}>
        <span className={styles.whyLabel}>{t('item.whyItMatters')}</span>
        {item.whyItMatters}
      </p>

      <div className={styles.meters}>
        <BriefScoreMeter
          label={t('item.novelty')}
          value={item.novelty}
          valueText={t('item.scoreOf', { value: item.novelty })}
        />
        <BriefScoreMeter
          label={t('item.relevance')}
          value={item.relevance}
          valueText={t('item.scoreOf', { value: item.relevance })}
        />
      </div>

      {hasFacts && (
        <dl className={styles.facts}>
          {item.repoUrl && (
            <div>
              <dt>{t('item.repo')}</dt>
              <dd>
                <a href={item.repoUrl} target="_blank" rel="noopener noreferrer">{item.repoUrl}</a>
              </dd>
            </div>
          )}
          {item.license && (
            <div>
              <dt>{t('item.license')}</dt>
              <dd>{item.license}</dd>
            </div>
          )}
          {item.benchmark && (
            <div>
              <dt>{t('item.benchmark')}</dt>
              <dd>{item.benchmark}</dd>
            </div>
          )}
        </dl>
      )}
    </article>
  );
}
