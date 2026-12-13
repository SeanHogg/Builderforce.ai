// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import { useTranslations } from 'next-intl';
import { Icon } from '@/components/ui/Icon';
import type { SiteRun } from './hooks/useSiteRun';
import styles from './styles/surfaces.module.css';

/**
 * A site's ONE Play/Stop. Play while it is not running, a disabled "Starting…" while it comes
 * up, Stop once it is live. A site has no second Restart control — the preview's own toolbar
 * reloads the page, and Stop then Play restarts the run.
 */
export function SiteRunControl({ run }: { run: SiteRun }) {
  const t = useTranslations('creationCanvas.objectPanel');
  const starting = run.phase === 'starting';
  const label = starting ? t('starting') : run.active ? t('stop') : t('play');
  return (
    <button
      type="button"
      className={styles.appRunButton}
      data-running={run.phase === 'live'}
      data-testid="site-run-control"
      disabled={starting}
      onClick={run.toggle}
    >
      <Icon name={run.active ? 'stop' : 'play'} size={13} />
      {label}
    </button>
  );
}
