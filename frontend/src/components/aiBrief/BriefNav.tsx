import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { BRIEF_PATHS } from '@builderforce/ai-brief-contract';
import styles from './aiBrief.module.css';

/** Where the reader is, so its own link is marked as the current page. */
export type BriefSection = 'latest' | 'issue' | 'library';

/** Back link to the blog plus the brief's own sections. */
export function BriefNav({ current }: { current: BriefSection }) {
  const t = useTranslations('aiBrief');
  const link = (section: BriefSection, href: string, label: string) => (
    <Link
      href={href}
      className={`${styles.navLink}${current === section ? ` ${styles.navLinkActive}` : ''}`}
      aria-current={current === section ? 'page' : undefined}
    >
      {label}
    </Link>
  );
  return (
    <nav aria-label={t('nav.label')} className={styles.nav}>
      <Link href="/blog" className={styles.backLink}>
        <span aria-hidden="true">←</span> {t('nav.backToBlog')}
      </Link>
      {link('latest', BRIEF_PATHS.latest, t('nav.latest'))}
      {link('library', BRIEF_PATHS.library, t('nav.library'))}
    </nav>
  );
}
