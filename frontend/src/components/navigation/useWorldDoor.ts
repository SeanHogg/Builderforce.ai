import { usePathname } from 'next/navigation';
import { useRefusal } from '@/lib/accountRoutes';
import { CANVAS_ROUTE } from '@/lib/canvas/canvasHost';
import { lensForRoute } from '@/lib/canvasLens';
import { isWorldRoute } from '@/lib/workbenchPolicy';

export interface WorldDoor {
  onWorld: boolean;
  href: string;
  /** The account may not open the World, and this is its own home; null ⇒ it may. */
  home: string | null;
}

/**
 * Whether the World is on screen (the whole of it, or with a session entered), and the way to it when it is not: the whole World,
 * never the board last open.
 */
export function useWorldDoor(): WorldDoor {
  const pathname = usePathname() || '';
  const home = useRefusal()(CANVAS_ROUTE);
  return { onWorld: isWorldRoute(pathname) || lensForRoute(pathname) !== null, href: CANVAS_ROUTE, home };
}
