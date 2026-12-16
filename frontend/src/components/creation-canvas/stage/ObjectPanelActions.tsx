// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Icon } from '@/components/ui/Icon';
import type { CanvasSurfaceContribution } from '../canvasSurfaceActions';
import styles from './CanvasObjectPanel.module.css';

/**
 * The object's controls, in the panel's own header (and in the full-screen bar) and nowhere else: what the site is doing,
 * its ONE Play/Stop and its Publish. The panel closes with its own X at every width.
 *
 * Presentational: the open site contributed `status`, `runControl` and `publish` (`useCanvasSurfaceActions`); this only lays them out.
 */
export function ObjectPanelActions({ status, runControl, publish }: {
  status?: ReactNode;
  runControl?: ReactNode;
  publish?: CanvasSurfaceContribution['publish'];
}) {
  const t = useTranslations('creationCanvas.objectPanel');
  return (
    <div className={styles.actions} role="group" aria-label={t('controlsLabel')} data-testid="object-panel-actions">
      {status ? <span className={styles.status}>{status}</span> : null}
      {runControl}
      {publish && (
        <button type="button" className={styles.publish} aria-pressed={publish.active} title={t('publishTitle')} onClick={publish.run} data-testid="object-panel-publish">
          <Icon name="arrow-up-right" size={14} />
          <span>{t('publish')}</span>
        </button>
      )}
    </div>
  );
}

/**
 * The panel's view controls at the header's end: "Open in new tab" (only where the address row does not already carry it)
 * and "Full screen".
 */
export function ObjectPanelViewActions({ liveUrl, showOpenTab, fullscreen, onToggleFullscreen }: {
  liveUrl?: string | null;
  showOpenTab: boolean;
  fullscreen: boolean;
  onToggleFullscreen: () => void;
}) {
  const t = useTranslations('creationCanvas.objectPanel');
  const openLabel = t('openInNewTab');
  const fullLabel = fullscreen ? t('exitFullScreen') : t('fullScreen');
  return (
    <div className={styles.actions}>
      {showOpenTab && (
        <button
          type="button" className={styles.iconAction} aria-label={openLabel} title={liveUrl ? openLabel : t('openInNewTabUnavailable')}
          disabled={!liveUrl} onClick={() => { if (liveUrl) window.open(liveUrl, '_blank', 'noopener'); }} data-testid="object-panel-open-tab"
        >
          <Icon name="external-link" size={15} />
        </button>
      )}
      <button type="button" className={styles.iconAction} aria-label={fullLabel} aria-pressed={fullscreen} title={fullLabel} onClick={onToggleFullscreen} data-testid="object-panel-fullscreen">
        <Icon name={fullscreen ? 'close' : 'maximize'} size={15} />
      </button>
    </div>
  );
}
