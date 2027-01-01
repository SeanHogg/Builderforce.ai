import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { Icon } from '@/components/ui/Icon';
import { CanvasActionsSheet } from '../CanvasActionsSheet';
import type { CanvasBarGroupSlots } from '../CanvasSessionActions';
import { useCanvasMenusSlice, useCanvasPanelsSlice, useCanvasSurfaceSlice, useCanvasViewSlice } from '../canvasBoardSlices';
import { useWorldBar, WORLD_BAR_ACTIONS } from '../worldBoard/useWorldBar';
import { useCanvasHandlers } from './useCanvasSessionActionHandlers';

/**
 * THE PHONE'S COMMAND SHEET, opened from the composer's "+", under the same arc captions the desktop bar uses. While the World's bar
 * is drawn it has adding an object and most of the actions, and this holds only the others; with no such bar (a surface drawn on its
 * own, a panel over the World) it holds every registry action.
 * Mounted only while open.
 */
export function CanvasPhoneActions() {
  const t = useTranslations('creationCanvas');
  const { surface, surfaceDef } = useCanvasSurfaceSlice();
  const { phoneViewport } = useCanvasViewSlice();
  const inBar = useWorldBar().drawn && phoneViewport;
  const adds = surfaceDef.worldReading !== undefined && !inBar;
  const { actionsOpen: open, closeActionsSheet: onClose } = useCanvasMenusSlice();
  const { setObjectPicker, setNodePanel } = useCanvasPanelsSlice();
  const all = useCanvasHandlers();
  const handlers = useMemo(() => (inBar
    ? { ...all, ...Object.fromEntries(WORLD_BAR_ACTIONS.map((id) => [id, { ...all[id], available: false }])) }
    : all), [all, inBar]);
  // The one door the registry does not own: the palette opens against the
  // pressed button's own screen rect, so the chrome that draws the button
  // contributes it — through the same `CanvasBarGroupSlots` seam the bar uses.
  const slots = useMemo<CanvasBarGroupSlots>(() => ({
    idea: {
      lead: adds ? <button
        type="button"
        data-testid="canvas-actions-quick-add"
        aria-label={t('quickAdd')}
        onClick={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          onClose();
          setNodePanel(null);
          setObjectPicker({ anchor: { x: Math.max(12, Math.min(rect.left, window.innerWidth - 412)), y: Math.max(12, rect.top - 330) } });
        }}
      ><span aria-hidden><Icon name="add-object" size={null} /></span>{t('quickAdd')}</button> : undefined,
    },
  }), [adds, onClose, setNodePanel, setObjectPicker, t]);
  if (!open) return null;
  return <CanvasActionsSheet
    surface={surface}
    handlers={handlers}
    slots={slots}
    onClose={onClose}
  />;
}
