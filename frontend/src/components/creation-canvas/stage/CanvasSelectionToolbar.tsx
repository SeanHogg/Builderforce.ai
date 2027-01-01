import { useTranslations } from 'next-intl';
import { IconBar, IconBarDanger } from '@builderforce/design-system/react';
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
  const tw = useTranslations('agentWorldShell');
  const { canEdit } = useCanvasSessionFacts();
  const { nodes } = useCanvasGraph();
  const { presentMode } = useCanvasLiveSlice();
  const { effectiveSelectedIds: selectedIds } = useCanvasLensScope();
  const { focusSelection: onFocus, duplicateSelection: onDuplicate, alignSelection: onAlign, frameSelection: onFrame, togglePlacementLock: onTogglePlacementLock, toggleHidden: onToggleHidden, deleteSelection: onDelete } = useCanvasActionGroup('editing');
  const onGround = useGroundOnStage();
  const covered = usePhoneGroundCovered();
  if (!onGround || presentMode || covered || selectedIds.length < 2) return null;
  const count = t('selectedCount', { count: selectedIds.length });
  const locks = selectedIds.some((id) => nodes.find((node) => node.id === id)?.data.placementLocked !== true);
  return <div className={styles.selectionToolbar} role="group" aria-label={t('selectionActions')}>
    <span>{count}</span>
    <IconBar mode="actions" label={count} value={null} items={[
      { id: 'focus', label: t('focus'), icon: 'target', run: onFocus },
      { id: 'duplicate', label: t('duplicate'), icon: 'density-expanded', disabled: !canEdit, run: onDuplicate },
      { id: 'align', label: t('align'), icon: 'align-left', disabled: !canEdit, run: onAlign },
      { id: 'frame', label: t('frame'), icon: 'rectangle', disabled: !canEdit, run: onFrame },
      { id: 'lock', label: t('lock'), onLabel: t('unlock'), icon: 'lock', pressed: !locks, disabled: !canEdit, run: onTogglePlacementLock },
      { id: 'hide', label: t('hide'), icon: 'eye', disabled: !canEdit, run: onToggleHidden },
    ]} />
    {/* Here and not only on the card: a sticky, an annotation or a docked conversation has no header to draw a trash on, and
        twelve selected objects have no single card to press it on. Apart from the rest, as on the object bar. */}
    <IconBarDanger label={tw('dangerZone')} items={[
      { id: 'delete', label: t('delete'), icon: 'trash', disabled: !canEdit, data: { 'data-testid': 'canvas-selection-delete' }, run: onDelete },
    ]} />
  </div>;
}
