// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import { useEffect, useRef } from 'react';
import { useTranslations } from 'next-intl';
import { Icon } from '@/components/ui/Icon';
import { useCanvasSurfaceActions } from '../canvasSurfaceActions';
import { useCanvasPanelsSlice } from '../canvasBoardSlices';
import { useCanvasSync } from '../canvasRuntimeContext';
import { useCanvasActionGroup } from '../canvasActionsContext';
import styles from '../styles/studioHeader.module.css';

/** The picker's width plus a margin, so a button near the right edge does not open it off screen. */
const PICKER_CLEARANCE = 412;
const PICKER_OFFSET_X = 170;
const EDGE = 12;
const GAP_BELOW = 8;

/**
 * THE BOARD VIEW'S TOOLS — Add and Fit, contributed the same way the App and Insights views
 * contribute theirs: in the World they ride the Board's object panel bar (`useSurfacePanelView`).
 * Mounted only while the board is the view.
 * Renders nothing itself.
 */
export function BoardViewControls() {
  const t = useTranslations('creationCanvas');
  const { objectPickerOpen: addOpen, setObjectPicker, setNodePanel } = useCanvasPanelsSlice();
  const { cardsEditable: canAdd } = useCanvasSync();
  const { fitViewAction: onFit } = useCanvasActionGroup('view');
  // Read at press time: publishing on a callback's identity would re-publish on every render.
  const latest = useRef({ addOpen, setObjectPicker, setNodePanel, onFit });
  useEffect(() => { latest.current = { addOpen, setObjectPicker, setNodePanel, onFit }; });

  const toggleAdd = (rect: DOMRect) => {
    const { setObjectPicker, setNodePanel } = latest.current;
    // A second press on the open picker closes it — the button reads as a toggle.
    if (latest.current.addOpen) { setObjectPicker(null); return; }
    setNodePanel(null);
    setObjectPicker({ anchor: { x: Math.min(Math.max(EDGE, rect.left - PICKER_OFFSET_X), Math.max(EDGE, window.innerWidth - PICKER_CLEARANCE)), y: rect.bottom + GAP_BELOW } });
  };

  useCanvasSurfaceActions(() => ({
    controls: <>
      <button
        type="button"
        className={styles.pill}
        data-tour="creation-object-palette"
        data-testid="canvas-quick-add"
        disabled={!canAdd}
        aria-pressed={addOpen}
        aria-label={t('quickAdd')}
        title={t('quickAdd')}
        onClick={(event) => toggleAdd(event.currentTarget.getBoundingClientRect())}
      ><Icon name={addOpen ? 'chevron-left' : 'add-object'} size={null} /></button>
      <button
        type="button"
        className={styles.pill}
        data-testid="canvas-view-fit"
        aria-label={t('fitCanvas')}
        title={t('fitCanvas')}
        onClick={() => latest.current.onFit()}
      ><Icon name="fit-view" size={null} /></button>
    </>,
  }), [addOpen, canAdd, t]);

  return null;
}
