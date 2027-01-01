import { useTranslations } from 'next-intl';
import { presentationStepAt } from '@/lib/canvasPresentation';
import { useCanvasLiveSlice } from '../canvasBoardSlices';
import { useCanvasActionGroup } from '../canvasActionsContext';
import { useSessionTimelineSlice } from '../chrome/canvasSessionSlices';
import styles from '../styles/stage.module.css';

/**
 * THE PRESENTATION CONTROL — the only chrome present mode ADDS rather than hides.
 * It is there for as long as the mode is: every other bar steps aside for a presentation, so this holds the way out of it.
 * A board with no frames has nothing to walk, so there it is that way out alone.
 * The presenter's camera is the transport (see `goToPresentationStep`), so
 * every follower moves with these buttons for free.
 */
export function CanvasPresentBar() {
  const t = useTranslations('creationCanvas');
  const { presentMode, setPresentMode } = useCanvasLiveSlice();
  const { presentationSteps: steps, movePresentation: onMove } = useCanvasActionGroup('editing');
  const { presentStep: step } = useSessionTimelineSlice();
  if (!presentMode) return null;
  const walks = steps.length > 0;
  return <div className={styles.presentBar} role="group" aria-label={t('presentSequence')} data-testid="canvas-present-bar">
          {walks && <><button
            type="button"
            onClick={() => onMove(-1)}
            disabled={step <= 0}
            aria-label={t('presentPrevious')}
          ><span aria-hidden>‹</span></button>
          <span className={styles.presentPosition}>
            <b>{t('presentPosition', { index: step + 1, total: steps.length })}</b>
            {presentationStepAt(steps, step)?.title
              ? <small>{presentationStepAt(steps, step)?.title}</small>
              : null}
          </span>
          <button
            type="button"
            onClick={() => onMove(1)}
            disabled={step >= steps.length - 1}
            aria-label={t('presentNext')}
          ><span aria-hidden>›</span></button></>}
          <button type="button" className={styles.presentExit} onClick={() => setPresentMode(false)}>{t('exitPresentation')}</button>
        </div>;
}
