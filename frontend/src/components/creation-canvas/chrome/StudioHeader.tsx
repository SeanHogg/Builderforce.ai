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
}

/** THE ONE HEADER. It only places its pieces and holds no state. */
export function StudioHeader({ breadcrumb, phase, status, actions }: StudioHeaderProps) {
  return (
    <header className={styles.header} data-testid="studio-header">
      {breadcrumb}
      <div className={styles.phase}>{phase}</div>
      <div className={styles.status}>{status}</div>
      {/* `data-menus` tells the sheets these open that they drop DOWN from here. */}
      {actions && <div className={styles.actions} data-menus="down">{actions}</div>}
    </header>
  );
}
