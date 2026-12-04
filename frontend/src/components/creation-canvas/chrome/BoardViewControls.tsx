// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import { useEffect, useRef } from 'react';
import { useTranslations } from 'next-intl';
import { AddObjectIcon, ClosePaletteIcon, FitViewIcon } from '@/components/canvas/CanvasCommands';
import { useCanvasSurfaceActions } from '../canvasSurfaceActions';
import type { useCanvasNodePanels } from '../hooks/useCanvasNodePanels';
import styles from '../styles/studioHeader.module.css';

type NodePanels = ReturnType<typeof useCanvasNodePanels>;

export interface BoardViewControlsProps {
  addOpen: boolean;
  canAdd: boolean;
  setObjectPicker: NodePanels['setObjectPicker'];
  setNodePanel: NodePanels['setNodePanel'];
  onFit: () => void;
}

/** The picker's width plus a margin, so a button near the right edge does not open it off screen. */
const PICKER_CLEARANCE = 412;
const PICKER_OFFSET_X = 170;
const EDGE = 12;
const GAP_BELOW = 8;

/**
 * THE BOARD VIEW'S TOOLS — Add and Fit, contributed to the stage toolbar the same way the
 * App and Insights views contribute theirs. Mounted only while the board is the view.
 * Renders nothing itself.
 */
export function BoardViewControls(props: BoardViewControlsProps) {
  const t = useTranslations('creationCanvas');
  const { addOpen, canAdd } = props;
  // Read at press time: publishing on a callback's identity would re-publish on every render.
  const latest = useRef(props);
  useEffect(() => { latest.current = props; });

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
      >{addOpen ? <ClosePaletteIcon /> : <AddObjectIcon />}</button>
      <button
        type="button"
        className={styles.pill}
        data-testid="canvas-view-fit"
        aria-label={t('fitCanvas')}
        title={t('fitCanvas')}
        onClick={() => latest.current.onFit()}
      ><FitViewIcon /></button>
    </>,
  }), [addOpen, canAdd, t]);

  return null;
}
