// No `'use client'`: imported only by client components, so it is already on the client side of the boundary.

import { useTranslations } from 'next-intl';
import { Icon } from '@/components/ui/Icon';
import styles from './workspaceChrome.module.css';

/**
 * The problems count on a status bar — one button, whichever bar draws it: the workspace's own
 * bottom panel (`WorkspaceBottomPanel`) and the canvas's status bar for the views that have no
 * workspace mounted (`CanvasStatusBar`). `count` is the recorded build and runtime failures;
 * pressing it opens the Problems tab, which is the host's to open.
 */
export function ProblemsStatusItem({ count, onOpen }: { count: number; onOpen: () => void }) {
  const t = useTranslations('builderPanels');
  return (
    <button type="button" className={styles.statusItem} data-tone={count ? 'error' : 'ok'} onClick={onOpen}>
      <Icon name={count ? 'warning' : 'check'} size={14} />
      {count ? t('problemsCount', { count }) : t('noProblemsShort')}
    </button>
  );
}
