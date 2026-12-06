import type { RefObject } from 'react';
import { useChromeSpace } from '../useChromeSpace';

const TOP_CHROME_CLEARANCE = 8;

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
  // The band the floating chrome owns at the TOP of the shell, measured off the fused
  // phase/surface card — the taller of the two cards sharing that line. Every FULL-BLEED
  // surface draws from the shell's top edge and reads it, and so does a panel anchored to
  // that edge; the widget grows by a row when a surface is added and changes with phase.
  const topChromeSpaceRef = useChromeSpace(shellRef, '--canvas-top-chrome-space', { edge: 'top', gap: TOP_CHROME_CLEARANCE });
  return { composerDockRef, topChromeSpaceRef };
}
