import { useTranslations } from 'next-intl';
import { useCanvasGraph, useCanvasLiveSlice } from '../canvasBoardSlices';
import { useCanvasLensScope } from '../canvasRuntimeContext';
import { useCanvasActionGroup } from '../canvasActionsContext';
import { useCanvasSessionFacts } from '../chrome/canvasSessionContext';
import { useGroundOnStage } from './useGroundOnStage';
import { useWorldOnStage } from './useWorldOnStage';
import styles from '../styles/stage.module.css';

/**
 * Chrome ABOUT the objects on this canvas — what is selected. It gates on whether the
 * objects are on screen at all, not on which surface is drawn: the 3D space shows them
 * and keeps it, the conversation shows none and would otherwise float a toolbar for
 * things the reader cannot see.
 *
 * In the World the objects are the Board's, laid over the side panel: the toolbar is drawn in that frame (`inBoardPanel`), under
 * the panel's own title and buttons, and goes with it when a card or a dock takes the panel. Over a flat board it is the stage's.
 * On the World's own ground one object has its bar beside it, so only a selection of several is the stage's, above the bottom bar.
 */
export function CanvasSelectionToolbar({ inBoardPanel = false }: { inBoardPanel?: boolean }) {
  const t = useTranslations('creationCanvas');
  const { canEdit } = useCanvasSessionFacts();
  const { nodes } = useCanvasGraph();
  const { presentMode } = useCanvasLiveSlice();
  const { effectiveSelectedIds: selectedIds } = useCanvasLensScope();
  const { objectsOnScreen } = useCanvasActionGroup('view');
  const { focusSelection: onFocus, duplicateSelection: onDuplicate, alignSelection: onAlign, frameSelection: onFrame, togglePlacementLock: onTogglePlacementLock, toggleHidden: onToggleHidden, deleteSelection: onDelete } = useCanvasActionGroup('editing');
  const worldOnStage = useWorldOnStage();
  const onGround = useGroundOnStage() && !inBoardPanel;
  if ((onGround ? selectedIds.length < 2 : worldOnStage !== inBoardPanel) || presentMode || !objectsOnScreen || selectedIds.length === 0) return null;
  return <div className={styles.selectionToolbar} data-on-ground={onGround || undefined} aria-label={t('selectionActions')}>
          <span>{t('selectedCount', { count: selectedIds.length })}</span>
          <button onClick={onFocus}>{t('focus')}</button>
          <button onClick={onDuplicate} disabled={!canEdit}>{t('duplicate')}</button>
          {selectedIds.length > 1 && <button onClick={onAlign} disabled={!canEdit}>{t('align')}</button>}
          {selectedIds.length > 1 && <button onClick={onFrame} disabled={!canEdit}>{t('frame')}</button>}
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
