// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import { useRef, type CSSProperties, type RefObject } from 'react';
import { AnchoredPopover } from '@/components/ui/AnchoredPopover';
import { useCanvasMenusSlice, useCanvasTemplatesSlice } from '../canvasBoardSlices';
import { CanvasBoardExtras } from '../chrome/CanvasBoardExtras';
import { CanvasBoardSheets } from '../chrome/CanvasBoardMenu';
import shell from '../CreationCanvas.module.css';
import { useMenuFocus } from './useMenuFocus';
import styles from './worldToolsMenu.module.css';

/** Under the slide-out panels its rows open (the app's own, Twilio's). */
const UNDER_PANELS: CSSProperties = { zIndex: 9990 };

/** The board's own menu over the World, opened from the bar's Tools: the sheets a surface drawn on its own has behind its •••. */
export function WorldBoardMenu({ anchorRef }: { anchorRef: RefObject<HTMLButtonElement | null> }) {
  const { moreOpen } = useCanvasMenusSlice();
  const { templateOpen } = useCanvasTemplatesSlice();
  const layer = useRef<HTMLDivElement | null>(null);
  const open = Boolean(moreOpen || templateOpen);
  useMenuFocus(open, layer, anchorRef, 'button, input');
  // Drawn at the end of the page, outside the canvas's box, so it carries the canvas's colours with it. The sheets have their own way out.
  return <AnchoredPopover open={open} anchorRef={anchorRef} layerRef={layer} placement="above" align="end" style={UNDER_PANELS}
    className={`${shell.canvasPortal} ${styles.board}`}>
    <CanvasBoardSheets placement="popover" extras={<div className={styles.extras}><CanvasBoardExtras /></div>} />
  </AnchoredPopover>;
}
