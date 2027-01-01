// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import { useRef, type RefObject } from 'react';
import { useTranslations } from 'next-intl';
import { IconBar } from '@builderforce/design-system/react';
import { AnchoredPopover } from '@/components/ui/AnchoredPopover';
import { useCanvasActionGroup } from '../canvasActionsContext';
import { useCanvasMenusSlice } from '../canvasBoardSlices';
import { useSessionActionItems } from '../chrome/useSessionActionItems';
import { useMenuFocus } from './useMenuFocus';
import styles from './worldToolsMenu.module.css';

/** What the bar's Tools button opens, each by name: recording the session, its standup and history, how it is doing, the ways out of it, and the board's own menu. */
export function WorldToolsMenu({ open, anchorRef, onClose }: { open: boolean; anchorRef: RefObject<HTMLButtonElement | null>; onClose: () => void }) {
  const t = useTranslations('creationCanvas');
  const sessionItems = useSessionActionItems();
  const files = useCanvasActionGroup('files');
  const { toggleMoreMenu } = useCanvasMenusSlice();
  const layer = useRef<HTMLDivElement | null>(null);
  useMenuFocus(open, layer, anchorRef, '[data-iconbar-item]');
  const close = () => {
    if (layer.current?.contains(document.activeElement)) anchorRef.current?.focus();
    onClose();
  };
  return <AnchoredPopover open={open} anchorRef={anchorRef} layerRef={layer} onDismiss={close} placement="above" align="end"
    role="dialog" aria-label={t('worldBar.toolsMenu')} className={styles.menu} data-testid="world-tools-menu">
    <IconBar
      label={t('worldBar.toolsMenu')} mode="actions" orientation="vertical" value={null} onPick={close}
      items={[
        ...sessionItems(['talktrack', 'standup']),
        { id: 'history', label: t('history'), icon: 'clock', run: () => files.openHistory() },
        ...sessionItems(['outcomes', 'walkthrough', 'call', 'prove', 'publish']),
        { id: 'board', label: t('moreActions'), icon: 'more-horizontal', run: toggleMoreMenu },
      ].map((item) => ({ ...item, shown: true }))}
    />
  </AnchoredPopover>;
}
