// No 'use client' directive: imported only from inside the `CreationCanvas` client boundary,
// like every other piece of canvas chrome.

import { useTranslations } from 'next-intl';
import { Icon } from '@/components/ui/Icon';
import { canvasChromeShows } from '@/lib/canvasChrome';
import { useContributedSurfaceActions } from '../canvasSurfaceActions';
import styles from '../styles/surfaceTools.module.css';

export interface SurfaceToolsProps {
  /** Back to the World: the one place every other surface is an object in. */
  onWorld: () => void;
  /** The chrome is folded away: the view's status survives, its controls do not (`canvasChromeShows`). */
  collapsed: boolean;
}

/**
 * The row over a surface drawn on its own: the way back to the World, then the surface's contributed tools
 * (`useCanvasSurfaceActions`).
 *
 * There is no tab strip of surfaces. There is ONLY the World: Board, Preview, Code, Data, Runs, Insights, Chat, Ideas and
 * Knowledge are objects in it, each opened in its ONE object panel by clicking it (`canvasWorldReading`). Only an object
 * opened with no origin (a lens's entry object, `canvasWorldReading` null) is drawn on its own, so this is where it hands the
 * World back.
 */
export function SurfaceTools({ onWorld, collapsed }: SurfaceToolsProps) {
  const t = useTranslations('creationCanvas.workspaceViews');
  const { controls, status } = useContributedSurfaceActions();
  const label = t('backToWorld');
  return (
    <div className={styles.bar} data-testid="surface-tools">
      <button type="button" className={styles.world} data-testid="surface-tools-world" aria-label={label} title={label} onClick={onWorld}>
        <Icon name="room-surface" size={15} />
        <span className={styles.worldLabel}>{label}</span>
      </button>
      {(controls || status) && (
        <div className={styles.tools} aria-label={t('toolsLabel')} role="group">
          {canvasChromeShows('surfaceStatus', collapsed) && status}
          {canvasChromeShows('surfaceControls', collapsed) && controls}
        </div>
      )}
    </div>
  );
}
