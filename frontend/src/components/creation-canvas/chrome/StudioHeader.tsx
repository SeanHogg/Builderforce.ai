// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import type { ReactNode } from 'react';
import styles from '../styles/studioHeader.module.css';

export interface StudioHeaderProps {
  breadcrumb: ReactNode;
  /** The arc: the phase stepper and its next-step badge. */
  phase: ReactNode;
  /** What the session reports: the last notice and the app's health. */
  status: ReactNode;
  /** What you do from the header: people, Run, the save chip and the doors out. */
  actions?: ReactNode;
  /** The second row (the stage toolbar and the commands); absent: the header is one row. */
  tools?: ReactNode;
  persistence?: ReactNode;
}

/** Project navigation and primary actions stay visible while secondary tools are folded. */
export function StudioHeader({ breadcrumb, phase, status, actions, tools, persistence }: StudioHeaderProps) {
  return (
    <header data-testid="studio-header" data-menus="down">
      <div className={styles.header}>
        <div className={styles.project}>{breadcrumb}{persistence}</div>
        <div className={styles.phase}>{phase}</div>
        <div className={styles.status}>{status}</div>
        <div className={styles.actions}>
          {actions}
        </div>
      </div>
      {tools != null && <div className={styles.tools} data-testid="studio-header-tools">{tools}</div>}
    </header>
  );
}
