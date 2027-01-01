// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import { useRef, type CSSProperties, type RefObject } from 'react';
import { AnchoredPopover } from '@/components/ui/AnchoredPopover';
import { useCanvasMenusSlice, useCanvasTemplatesSlice } from '../canvasBoardSlices';
import { CanvasBoardExtras } from '../chrome/CanvasBoardExtras';
import { CanvasBoardSheets } from '../chrome/CanvasBoardMenu';
import shell from '../CreationCanvas.module.css';
import { useMenuFocus } from '@/components/ui/useMenuFocus';
import styles from './worldToolsMenu.module.css';

/** Under the slide-out panels its rows open (the app's own, Twilio's). */
const UNDER_PANELS: CSSProperties = { zIndex: 9990 };

/** The board's own menu over the World, opened from the bar's Tools: the sheets a surface drawn on its own has behind its •••. */
export function WorldBoardMenu({ anchorRef }: { anchorRef: RefObject<HTMLButtonElement | null> }) {
  const { moreOpen, closeMoreMenu } = useCanvasMenusSlice();
  const { templateOpen, setTemplateOpen } = useCanvasTemplatesSlice();
  const layer = useRef<HTMLDivElement | null>(null);
  const open = Boolean(moreOpen || templateOpen);
  const close = () => { closeMoreMenu(); setTemplateOpen(false); };
  useMenuFocus(open, layer, anchorRef, 'button, input', close, templateOpen ? 'templates' : 'more');
  /**
   * A slide-out one of its rows opened stands elsewhere on the page and is still this menu's: it goes when the menu does. React
   * brings its presses here before the page hears them, so for the rest of that press "outside" is not outside.
   */
  const own = useRef(false);
  const claim = () => { own.current = true; setTimeout(() => { own.current = false; }, 0); };
  const dismiss = () => { if (!own.current) close(); };
  // Drawn at the end of the page, outside the canvas's box, so it carries the canvas's colours with it.
  return <AnchoredPopover open={open} anchorRef={anchorRef} layerRef={layer} placement="above" align="end" style={UNDER_PANELS}
    onDismiss={dismiss} onMouseDown={claim} onTouchStart={claim} className={`${shell.canvasPortal} ${styles.board}`}>
    <CanvasBoardSheets placement="popover" extras={<div className={styles.extras}><CanvasBoardExtras /></div>} />
  </AnchoredPopover>;
}
