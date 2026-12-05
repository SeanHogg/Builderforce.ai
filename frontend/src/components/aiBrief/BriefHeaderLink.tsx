import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { BRIEF_PATHS } from '@builderforce/ai-brief-contract';
import styles from './aiBrief.module.css';

/**
 * A persistent entry to the Daily AI Brief for the blog header. Always rendered, so the
 * brief is reachable before its first issue is published.
 */
export function BriefHeaderLink() {
  const t = useTranslations('aiBrief');
  return (
    <Link href={BRIEF_PATHS.latest} className={styles.headerLink}>
      {t('title')} <span aria-hidden="true">→</span>
    </Link>
  );
}
