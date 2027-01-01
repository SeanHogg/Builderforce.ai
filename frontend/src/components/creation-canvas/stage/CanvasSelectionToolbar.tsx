import { useTranslations } from 'next-intl';
import { IconBar, IconBarDanger } from '@builderforce/design-system/react';
import { useCanvasGraph, useCanvasLiveSlice } from '../canvasBoardSlices';
import { useCanvasLensScope } from '../canvasRuntimeContext';
import { useCanvasActionGroup } from '../canvasActionsContext';
import { useCanvasSessionFacts } from '../chrome/canvasSessionContext';
import { useGroundOnStage } from './useGroundOnStage';
import { usePhoneGroundCovered } from './usePhoneGroundCovered';
import styles from '../worldBoard/worldToolsMenu.module.css';

/**
 * What can be done to a selection of several objects, at the top of the World bar's Tools. Only while the ground they stand on is on
 * show: a conversation would otherwise carry a toolbar for things the reader cannot see. One object has its own bar beside it.
 * `onDone`: one of them was used.
 */
export function CanvasSelectionToolbar({ onDone }: { onDone?: () => void }) {
  const t = useTranslations('creationCanvas');
  const tw = useTranslations('agentWorldShell');
  const { canEdit } = useCanvasSessionFacts();
  const { nodes } = useCanvasGraph();
  const { presentMode } = useCanvasLiveSlice();
  const { effectiveSelectedIds: selectedIds } = useCanvasLensScope();
  const { focusSelection: onFocus, duplicateSelection: onDuplicate, alignSelection: onAlign, frameSelection: onFrame, togglePlacementLock: onTogglePlacementLock, toggleHidden: onToggleHidden, clearSelection: onClear, deleteSelection: onDelete } = useCanvasActionGroup('editing');
  const onGround = useGroundOnStage();
  const covered = usePhoneGroundCovered();
  if (!onGround || presentMode || covered || selectedIds.length < 2) return null;
  const count = t('selectedCount', { count: selectedIds.length });
  const selected = selectedIds.map((id) => nodes.find((node) => node.id === id)?.data);
  const locks = selected.some((data) => data?.placementLocked !== true);
  const hides = selected.some((data) => data?.placementHidden !== true);
  return <div className={styles.selection} role="group" aria-label={t('selectionActions')}>
    <span className={styles.heading}>{count}</span>
    <IconBar mode="actions" label={count} value={null} onPick={onDone} items={[
      { id: 'focus', label: t('focus'), icon: 'target', run: onFocus },
      { id: 'duplicate', label: t('duplicate'), icon: 'density-expanded', disabled: !canEdit, run: onDuplicate },
      { id: 'align', label: t('align'), icon: 'align-left', disabled: !canEdit, run: onAlign },
      { id: 'frame', label: t('frame'), icon: 'rectangle', disabled: !canEdit, run: onFrame },
      { id: 'lock', label: t('lock'), onLabel: t('unlock'), icon: 'lock', pressed: !locks, disabled: !canEdit, run: onTogglePlacementLock },
      { id: 'hide', label: t('hide'), onLabel: t('outlineAct.show'), icon: 'eye', pressed: !hides, disabled: !canEdit, run: onToggleHidden },
      { id: 'clear', label: t('worldBar.clear'), icon: 'close', run: onClear },
    ].map((item) => ({ ...item, shown: true }))} />
    {/* Here and not only on the card: a sticky, an annotation or a docked conversation has no header to draw a trash on, and
        twelve selected objects have no single card to press it on. Apart from the rest, as on the object bar. */}
    <IconBarDanger label={tw('dangerZone')} items={[
      { id: 'delete', label: t('delete'), icon: 'trash', disabled: !canEdit, data: { 'data-testid': 'canvas-selection-delete' }, run: () => { onDelete(); onDone?.(); } },
    ]} />
  </div>;
}
