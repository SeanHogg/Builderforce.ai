// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import styles from '../styles/studioHeader.module.css';

export interface StudioBreadcrumbProps {
  title: string;
  /** The way out to the library, when the host has one. */
  onExit?: () => void;
  /** Drawn in place of the plain name; it marks the current page itself. */
  switcher?: ReactNode;
  workspaceSwitcher?: ReactNode;
}

/** Where you are: the way back, then the session's name. */
export function StudioBreadcrumb({ title, onExit, switcher, workspaceSwitcher }: StudioBreadcrumbProps) {
  const t = useTranslations('creationCanvas.studioHeader');
  return (
    <nav className={styles.breadcrumb} aria-label={t('breadcrumb')}>
      {workspaceSwitcher && <><div className={styles.workspaceSwitcher}>{workspaceSwitcher}</div><span aria-hidden="true" className={styles.separator}>›</span></>}
      {onExit && (!workspaceSwitcher || !switcher) && <><button type="button" className={styles.pill} onClick={onExit} aria-label={t('back')} title={t('back')}>
        {t('yourApps')}
      </button><span aria-hidden="true" className={styles.separator}>/</span></>}
      {switcher ?? <strong className={styles.title} aria-current="page">{title}</strong>}
    </nav>
  );
}
