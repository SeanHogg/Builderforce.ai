import type { RefObject } from 'react';
import { useChromeSpace } from '../useChromeSpace';

/** Only the header reserves a band. Brain and its composer share a side. */
export function useCanvasChromeBands({ shellRef }: { shellRef: RefObject<HTMLElement | null> }) {
  // The band the header (and the row of tools under it, where a surface has one) owns at the TOP of the shell. A FULL-BLEED
  // surface, the World first, starts exactly at its edge; a floating panel or notice adds its own 8px of air.
  const topChromeSpaceRef = useChromeSpace(shellRef, '--canvas-top-chrome-space', { edge: 'top' });
  return { topChromeSpaceRef };
}
