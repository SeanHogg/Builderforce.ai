// No 'use client' directive: imported only from inside the `CreationCanvas` client boundary.

import { useTranslations } from 'next-intl';
import { useRunSnapshot } from '@seanhogg/builderforce-brain-embedded';
import statusStyles from '@/components/builder/workspaceChrome.module.css';
import { canvasRunKey } from '../brainTurn/canvasRunKey';
import { useCanvasSessionFacts } from './canvasSessionContext';

/**
 * The Brain's model line on a status bar: the model the last turn on this board was served by
 * (the run store's own `servedBy`, the same reading the transcript's live row names), or a
 * calm "model chosen per task" before any turn has run — never a guess at a model.
 *
 * One component for every bar that draws it: the workspace's bottom panel (the App views) and
 * the canvas's status bar (every other view).
 */
export function BrainModelStatus() {
  const t = useTranslations('creationCanvas.workspaceViews.status');
  const { sessionId } = useCanvasSessionFacts();
  const model = useRunSnapshot(canvasRunKey(sessionId)).servedBy?.model;
  return (
    <span className={statusStyles.statusItem} data-testid="brain-model-status" title={t('brainTitle')}>
      {model ? t('brainModel', { model }) : t('brainAuto')}
    </span>
  );
}
