import type { RefObject } from 'react';
import { useChromeSpace } from '../useChromeSpace';

/**
 * The bands the canvas's floating chrome owns, each MEASURED and published as a CSS
 * variable — never declared as a literal, because none of the elements has a fixed
 * height (see `useChromeSpace`). Each returned ref goes on the element that owns the band.
 */
export function useCanvasChromeBands({ boardRef, shellRef }: {
  boardRef: RefObject<HTMLElement | null>;
  shellRef: RefObject<HTMLElement | null>;
}) {
  // The prompt's real height, published to the board as `--composer-space` — the band
  // every bottom-anchored panel and the phone command rail sit above.
  const composerDockRef = useChromeSpace(boardRef, '--composer-space');
  // The band the header (and the row of tools under it, where a surface has one) owns at the TOP of the shell. A FULL-BLEED
  // surface, the World first, starts exactly at its edge; a floating panel or notice adds its own 8px of air.
  const topChromeSpaceRef = useChromeSpace(shellRef, '--canvas-top-chrome-space', { edge: 'top' });
  return { composerDockRef, topChromeSpaceRef };
}
