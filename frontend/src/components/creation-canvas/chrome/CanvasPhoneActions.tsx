import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { Icon } from '@/components/ui/Icon';
import { CanvasActionsSheet } from '../CanvasActionsSheet';
import type { CanvasBarGroupSlots } from '../CanvasSessionActions';
import { useCanvasMenusSlice, useCanvasPanelsSlice, useCanvasSurfaceSlice } from '../canvasBoardSlices';
import { useCanvasHandlers } from './useCanvasSessionActionHandlers';

/**
 * THE PHONE'S COMMAND BAR: one sheet, opened from the composer's "+", holding
 * every registry action under the same arc captions the desktop bar uses.
 * Mounted only while open.
 */
export function CanvasPhoneActions() {
  const t = useTranslations('creationCanvas');
  const { surface, surfaceDef } = useCanvasSurfaceSlice();
  const onGround = surfaceDef.worldReading !== undefined;
  const { actionsOpen: open, closeActionsSheet: onClose } = useCanvasMenusSlice();
  const { setObjectPicker, setNodePanel } = useCanvasPanelsSlice();
  const handlers = useCanvasHandlers();
  // The one door the registry does not own: the palette opens against the
  // pressed button's own screen rect, so the chrome that draws the button
  // contributes it — through the same `CanvasBarGroupSlots` seam the bar uses.
  const slots = useMemo<CanvasBarGroupSlots>(() => ({
    idea: {
      lead: onGround ? <button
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
  }), [onClose, setNodePanel, setObjectPicker, onGround, t]);
  if (!open) return null;
  return <CanvasActionsSheet
    surface={surface}
    handlers={handlers}
    slots={slots}
    onClose={onClose}
  />;
}
