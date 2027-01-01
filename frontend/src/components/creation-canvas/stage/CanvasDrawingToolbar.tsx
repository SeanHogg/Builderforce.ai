import { useTranslations } from 'next-intl';
import { IconBar } from '@builderforce/design-system/react';
import { DrawingPenTray } from '@/components/drawing/DrawingPenTray';
import { useCanvasDrawingSlice } from '../canvasBoardSlices';
import { useCanvasSessionFacts } from '../chrome/canvasSessionContext';
import { useSessionActionItems } from '../chrome/useSessionActionItems';
import { DEFAULT_DRAWING_PREFERENCES, writeDrawingPreferences, type DrawingPreferences } from '../drawingPreferences';
import styles from '../styles/stage.module.css';

/**
 * The pen tray. It exists only while drawing is on, and every choice on
 * it is made BEFORE the stroke — which is the difference between a
 * drawing tool and a colour picker you find afterwards in a side panel.
 */
export function CanvasDrawingToolbar() {
  const t = useTranslations('creationCanvas');
  /** The pen in hand, or null while the pointer pans and selects. */
  const { drawing, setDrawing } = useCanvasDrawingSlice();
  const { canEdit } = useCanvasSessionFacts();
  const sessionItems = useSessionActionItems();
  if (!drawing) return null;
  /** Every choice persists, because marking up a board is twenty strokes in a row. */
  const choose = (patch: Partial<DrawingPreferences>) => setDrawing((current) => { const next = { ...(current ?? DEFAULT_DRAWING_PREFERENCES), ...patch }; writeDrawingPreferences(next); return next; });
  return <DrawingPenTray className={styles.drawingToolbar} pen={drawing} onChoose={choose}>
    {/* The World's bar steps aside for the pen, so taking a stroke back stands here meanwhile. */}
    <IconBar mode="actions" className={styles.drawingDone} label={null} value={null} items={[
      ...(canEdit ? sessionItems(['undo', 'redo']) : []),
      { id: 'stop', label: t('stopDrawing'), icon: 'close', run: () => setDrawing(null) },
    ]} />
  </DrawingPenTray>;
}
