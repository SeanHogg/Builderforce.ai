// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import { useId, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Icon } from '@/components/ui/Icon';
import styles from '../styles/studioHeader.module.css';

export interface StudioHeaderProps {
  breadcrumb: ReactNode;
  /** The arc: the phase stepper and its next-step badge. */
  phase: ReactNode;
  /** What the session reports: the last notice and the app's health. */
  status: ReactNode;
  /** What you do from the header: people, Run, the save chip and the doors out. */
  actions?: ReactNode;
  tools: ReactNode;
  initiallyExpanded: boolean;
}

/** Project navigation and primary actions stay visible while secondary tools are folded. */
export function StudioHeader({ breadcrumb, phase, status, actions, tools, initiallyExpanded }: StudioHeaderProps) {
  const t = useTranslations('creationCanvas');
  const [expanded, setExpanded] = useState(initiallyExpanded);
  const toolsId = useId();
  return (
    <header data-testid="studio-header" data-menus="down">
      <div className={styles.header}>
        {breadcrumb}
        <div className={styles.phase}>{phase}</div>
        <div className={styles.status}>{status}</div>
        <div className={styles.actions}>
          <button type="button" className={styles.pill} aria-controls={toolsId} aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}>
            {t('workspaceViews.toolsLabel')}<Icon name="chevron-down" size={12} />
          </button>
          {actions}
        </div>
      </div>
      <div id={toolsId} hidden={!expanded} className={styles.tools}>{tools}</div>
    </header>
  );
}
