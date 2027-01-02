// No 'use client' directive: imported only from client chrome (the global top bar).

import { Icon } from '@/components/ui/Icon';
import { useTranslations } from 'next-intl';
import { CanvasSyncIndicator } from './CanvasSyncStatus';
import { useOptionalActiveCanvas } from '@/lib/canvas/ActiveCanvasContext';
import { useBoardTopBarActions } from '@/lib/canvas/boardTopBarActions';
import type { BoardTopBarAction } from '@/lib/canvas/boardTopBarActions';
import styles from './CanvasTopBarActions.module.css';

/**
 * The board's two top-bar actions — Saved and Share — drawn in the global top bar.
 *
 * Self-gating: nothing unless a board is on stage. Saved is the sync indicator (it used to float
 * at a fixed spot over the board); Share presses the SAME handler the command bar does,
 * published by the board on screen (`lib/canvas/boardTopBarActions`).
 *
 * There is no Publish and no Play/Stop here: those belong to the object, in the object panel's own
 * header (the World's `ObjectPanel`), so the global bar never says which site they would act on.
 *
 * At 640px and below Share is hidden (the canvas header has it) and Saved is a dot
 * (`CanvasTopBarActions.module.css`), so the row fits beside the account menu at 360px.
 *
 * No phone Brain/App pane toggle: the canvas has no such pane concept — on a phone the Brain is a
 * sheet over the board (`BrainDock`), not a pane to flip between.
 */
export function CanvasTopBarActions() {
  const t = useTranslations('creationCanvas.workspaceViews.topBar');
  const active = useOptionalActiveCanvas()?.active ?? null;
  const actions = useBoardTopBarActions();
  if (!active) return null;
  const share = actions && actions.sessionId === active.sessionId ? actions.share : null;
  return (
    <div role="group" aria-label={t('label')} data-testid="canvas-top-bar-actions" className={styles.actions}>
      <CanvasSyncIndicator boardId={active.sessionId} />
      <BoardActionButtons share={share} />
    </div>
  );
}

export function BoardActionButtons({ share, run, title }: {
  run?: React.ReactNode;
  /** What is shared, where that is not the session. */
  title?: string;
  share: BoardTopBarAction | null;
}) {
  const t = useTranslations('creationCanvas.workspaceViews.topBar');
  return <>
      {share && share.available !== false && (
        <button type="button" className={`ui-text-small ${styles.share}`} disabled={share.disabled} aria-haspopup="dialog" aria-expanded={share.active ?? false} data-tour="creation-share" title={title ?? t('shareTitle')} onClick={share.run}>
          <Icon name="share-canvas" size={null} />{t('share')}
        </button>
      )}
      {run}
  </>;
}
