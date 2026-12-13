// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import { useTranslations } from 'next-intl';
import { useSiteRunPhase } from '@/lib/workspace/siteRunRegistry';
import styles from './stage/CanvasObjectPanel.module.css';

/** The kinds that can be a running site: a Builder object (app, game) or an authored Website. */
const SITE_KINDS: ReadonlySet<string> = new Set(['build', 'website']);

/**
 * The small badge a running site wears on its place in the world, so that closing the object
 * panel (the site keeps running) is visible. Drawn nothing for a collapsed site or any other
 * kind of object. Reads its OWN site's phase by node id — two sites never share a badge.
 */
export function SiteRunBadge({ nodeId, kind }: { nodeId: string; kind: string }) {
  const t = useTranslations('creationCanvas.objectPanel');
  const phase = useSiteRunPhase(nodeId);
  if (!SITE_KINDS.has(kind) || phase !== 'live') return null;
  return (
    <span className={styles.runBadge} role="status" data-testid={`site-run-badge-${nodeId}`}>
      <span className={styles.runBadgeDot} aria-hidden />
      {t('running')}
    </span>
  );
}
