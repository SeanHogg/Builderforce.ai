// No 'use client' directive: imported only from client chrome (the global top bar).

import { PublishCanvasIcon, ShareCanvasIcon } from '@/components/canvas/CanvasCommands';
import { useTranslations } from 'next-intl';
import { StudioSyncIndicator } from '@/components/studio/StudioSyncStatus';
import { useOptionalActiveCanvas } from '@/lib/canvas/ActiveCanvasContext';
import { useBoardTopBarActions } from '@/lib/canvas/boardTopBarActions';
import type { BoardTopBarAction } from '@/lib/canvas/boardTopBarActions';
import styles from './CanvasTopBarActions.module.css';

/**
 * The board's three top-bar actions — Saved, Share, Publish — drawn in the global top bar.
 *
 * Self-gating: nothing unless a board is on stage. Saved is the sync indicator (it used to float
 * at a fixed spot over the board); Share and Publish press the SAME handlers the command bar
 * does, published by the board on screen (`lib/canvas/boardTopBarActions`), so Publish still
 * defers to the open App surface's own site publish.
 *
 * At 640px and below Share and Publish are hidden (the phone app bar has them) and Saved is a dot
 * (`CanvasTopBarActions.module.css`), so the row fits beside the account menu at 360px.
 *
 * No phone Brain/App pane toggle: the canvas has no such pane concept — on a phone the Brain is a
 * sheet over the board (`CanvasPhoneAppBar`), not a pane to flip between.
 */
export function CanvasTopBarActions() {
  const t = useTranslations('creationCanvas.workspaceViews.topBar');
  const active = useOptionalActiveCanvas()?.active ?? null;
  const actions = useBoardTopBarActions();
  if (!active) return null;
  const share = actions && actions.sessionId === active.sessionId ? actions.share : null;
  const publish = actions && actions.sessionId === active.sessionId ? actions.publish : null;
  return (
    <div role="group" aria-label={t('label')} data-testid="canvas-top-bar-actions" className={styles.actions}>
      <StudioSyncIndicator />
      <BoardActionButtons share={share} publish={publish} />
    </div>
  );
}

export function BoardActionButtons({ share, run, publish }: {
  run?: React.ReactNode;
  share: BoardTopBarAction | null;
  publish: BoardTopBarAction | null;
}) {
  const t = useTranslations('creationCanvas.workspaceViews.topBar');
  return <>
      {share && share.available !== false && (
        <button type="button" className={`ui-text-small ${styles.share}`} disabled={share.disabled} aria-haspopup="dialog" aria-expanded={share.active ?? false} data-tour="creation-share" title={t('shareTitle')} onClick={share.run}>
          <ShareCanvasIcon />{t('share')}
        </button>
      )}
      {run}
      {publish && publish.available !== false && (
        <button type="button" className={`ui-text-small ${styles.publish}`} disabled={publish.disabled} aria-pressed={publish.active ?? false} title={t('publishTitle')} onClick={publish.run}>
          <PublishCanvasIcon />{t('publish')}
        </button>
      )}
  </>;
}
