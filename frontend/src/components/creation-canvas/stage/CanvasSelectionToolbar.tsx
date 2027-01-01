import { useTranslations } from 'next-intl';
import { useCanvasGraph, useCanvasLiveSlice } from '../canvasBoardSlices';
import { useCanvasLensScope } from '../canvasRuntimeContext';
import { useCanvasActionGroup } from '../canvasActionsContext';
import { useCanvasSessionFacts } from '../chrome/canvasSessionContext';
import { useGroundOnStage } from './useGroundOnStage';
import { usePhoneGroundCovered } from './usePhoneGroundCovered';
import styles from '../styles/stage.module.css';

/**
 * What can be done to a selection of several objects, above the bottom bar. Only while the ground they stand on is on show: a
 * conversation would otherwise carry a toolbar for things the reader cannot see. One object has its own bar beside it.
 */
export function CanvasSelectionToolbar() {
  const t = useTranslations('creationCanvas');
  const { canEdit } = useCanvasSessionFacts();
  const { nodes } = useCanvasGraph();
  const { presentMode } = useCanvasLiveSlice();
  const { effectiveSelectedIds: selectedIds } = useCanvasLensScope();
  const { focusSelection: onFocus, duplicateSelection: onDuplicate, alignSelection: onAlign, frameSelection: onFrame, togglePlacementLock: onTogglePlacementLock, toggleHidden: onToggleHidden, deleteSelection: onDelete } = useCanvasActionGroup('editing');
  const onGround = useGroundOnStage();
  const covered = usePhoneGroundCovered();
  if (!onGround || presentMode || covered || selectedIds.length < 2) return null;
  return <div className={styles.selectionToolbar} aria-label={t('selectionActions')}>
          <span>{t('selectedCount', { count: selectedIds.length })}</span>
          <button onClick={onFocus}>{t('focus')}</button>
          <button onClick={onDuplicate} disabled={!canEdit}>{t('duplicate')}</button>
          <button onClick={onAlign} disabled={!canEdit}>{t('align')}</button>
          <button onClick={onFrame} disabled={!canEdit}>{t('frame')}</button>
          <button onClick={onTogglePlacementLock} disabled={!canEdit}>{selectedIds.some((id) => nodes.find((node) => node.id === id)?.data.placementLocked !== true) ? t('lock') : t('unlock')}</button>
          <button onClick={onToggleHidden} disabled={!canEdit}>{t('hide')}</button>
          {/* The one action a person reaches for that this bar did not offer. It has to
              be HERE and not only on the card, because the kinds with no header row of
              their own — a sticky, an annotation, a docked conversation — have nowhere
              to draw a trash, and a selection of twelve objects has no single card to
              press it on. Last in the row and styled apart: the destructive one should
              not be adjacent to Duplicate by accident. */}
          <button className={styles.selectionDelete} onClick={onDelete} disabled={!canEdit} data-testid="canvas-selection-delete">{t('delete')}</button>
        </div>;
}
