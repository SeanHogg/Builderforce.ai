// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import { useRef, type RefObject } from 'react';
import { useTranslations } from 'next-intl';
import { IconBar, type IconBarItem } from '@builderforce/design-system/react';
import { AnchoredPopover } from '@/components/ui/AnchoredPopover';
import { useBoardCamera } from '../boardCamera';
import { useCanvasActionGroup } from '../canvasActionsContext';
import { useCanvasDrawingSlice, useCanvasMenusSlice } from '../canvasBoardSlices';
import { useCanvasLensScope, useCanvasSync } from '../canvasRuntimeContext';
import { useSessionActionItems } from '../chrome/useSessionActionItems';
import { readDrawingPreferences } from '../drawingPreferences';
import { CanvasSelectionToolbar } from '../stage/CanvasSelectionToolbar';
import { useMenuFocus } from '@/components/ui/useMenuFocus';
import styles from './worldToolsMenu.module.css';

interface WorldToolsMenuProps {
  open: boolean;
  /** The ground is what is being worked on: what acts on it is listed too. */
  ground: boolean;
  anchorRef: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
}

/**
 * What the bar's Tools button opens, each by name: what can be done to a selection of several, then the World (selecting, its
 * history, showing it), the session (running it, its app, the ways out of it, recording and talking about it, drawing on it) and the workspace's tools.
 */
export function WorldToolsMenu({ open, ground, anchorRef, onClose }: WorldToolsMenuProps) {
  const t = useTranslations('creationCanvas');
  const sessionItems = useSessionActionItems();
  const camera = useBoardCamera();
  const files = useCanvasActionGroup('files');
  const { cardsEditable } = useCanvasSync();
  const { showApp } = useCanvasLensScope();
  const { toggleMoreMenu } = useCanvasMenusSlice();
  const { setDrawing, canvasGesture, setCanvasGesture } = useCanvasDrawingSlice();
  const layer = useRef<HTMLDivElement | null>(null);
  useMenuFocus(open, layer, anchorRef, '[data-iconbar-item]', onClose);
  const close = () => {
    if (layer.current?.contains(document.activeElement)) anchorRef.current?.focus();
    onClose();
  };
  const under = (group: string, items: readonly IconBarItem[]) => items.map((item) => ({ ...item, group, shown: true }));
  return <AnchoredPopover open={open} anchorRef={anchorRef} layerRef={layer} onDismiss={close} placement="above" align="end"
    role="dialog" aria-label={t('worldBar.toolsMenu')} className={`${styles.menu} ${styles.tools}`} data-testid="world-tools-menu">
    <CanvasSelectionToolbar onDone={close} />
    <IconBar
      label={t('worldBar.toolsMenu')} mode="actions" orientation="vertical" value={null} onPick={close}
      items={[
        ...under(t('worldBar.groupWorld'), [
          ...(ground ? [{ id: 'select', label: t('worldBar.select'), icon: 'marquee-select', pressed: canvasGesture === 'select', run: () => setCanvasGesture((current) => (current === 'select' ? 'pan' : 'select')) }] : []),
          { id: 'history', label: t('history'), icon: 'clock', run: () => files.openHistory() },
          ...sessionItems(['present']),
        ]),
        ...under(t('worldBar.groupSession'), [
          ...sessionItems(['run']),
          // The session's app, or the choice of what to make while there is none.
          { id: 'app', label: t('surface.app.label'), icon: 'app-surface', run: showApp },
          ...sessionItems(['publish', 'outcomes', 'walkthrough', 'talktrack', 'call', 'standup', 'prove']),
          // Marks are drawn true from straight above.
          ...(ground && cardsEditable ? [{ id: 'draw', label: t('worldBar.draw'), icon: 'draw', run: () => { camera()?.fromAbove?.(); setDrawing(readDrawingPreferences()); } }] : []),
        ]),
        ...under(t('worldBar.groupWorkspace'), [{ id: 'board', label: t('moreActions'), icon: 'more-horizontal', run: toggleMoreMenu }]),
      ]}
    />
  </AnchoredPopover>;
}
