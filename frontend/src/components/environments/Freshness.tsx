import { useTranslations } from 'next-intl';
import { STALE_AFTER_MS, freshnessOf } from '@/lib/environments/freshness';
import { useClock } from '@/lib/useClock';
import styles from './environments.module.css';

/**
 * "Updated Ns ago", ticking; on a remote target, after 30s with no runtime event it says so plainly
 * ("No update for Ns · reconnecting") in the warning tone. An in-tab run (`canGoStale` false) only ever reads
 * "Updated …": it reports on state changes, so quiet is normal. Only the stale flip is announced to a screen
 * reader — a count that changed every second would not be. No motion, so nothing to turn off under reduced motion.
 */
export function Freshness({ updatedAt, canGoStale }: { updatedAt: number; canGoStale: boolean }) {
  const t = useTranslations('environments');
  const { seconds, stale } = freshnessOf(updatedAt, useClock(1000), canGoStale);
  const text = stale ? t('fresh.stale', { seconds }) : t('fresh.updated', { seconds });
  return (
    <span className={`${styles.fresh} ${stale ? styles.freshStale : ''}`.trim()} data-stale={stale}>
      <span>{text}</span>
      <span className={styles.srOnly} role="status" aria-live="polite">
        {stale ? t('fresh.staleAnnounce', { seconds: STALE_AFTER_MS / 1000 }) : ''}
      </span>
    </span>
  );
}
