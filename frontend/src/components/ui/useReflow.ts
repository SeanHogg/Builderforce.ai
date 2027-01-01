import { useEffect, type RefObject } from 'react';

/**
 * Keeps a layer glued to what it stands beside: `place` runs again when any ancestor scrolls (capture phase), the window changes
 * size, or the layer's OWN content does. `place` must keep its identity between renders.
 */
export function useReflow(layer: RefObject<HTMLElement | null>, place: () => void, shown = true): void {
  useEffect(() => {
    if (!shown) return undefined;
    const reflow = () => place();
    window.addEventListener('resize', reflow);
    window.addEventListener('scroll', reflow, true);
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(reflow);
    if (observer && layer.current) observer.observe(layer.current);
    return () => {
      window.removeEventListener('resize', reflow);
      window.removeEventListener('scroll', reflow, true);
      observer?.disconnect();
    };
  }, [layer, place, shown]);
}
