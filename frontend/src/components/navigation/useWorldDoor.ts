import { usePathname } from 'next/navigation';
import { useRefusal } from '@/lib/accountRoutes';
import { CANVAS_ROUTE } from '@/lib/canvas/canvasHost';
import { useWorldAddress } from '@/lib/canvas/worldAddress';
import { lensForRoute } from '@/lib/canvasLens';
import { isWorldRoute } from '@/lib/workbenchPolicy';

export interface WorldDoor {
  onWorld: boolean;
  href: string;
  /** The account may not open the World, and this is its own home; null ⇒ it may. */
  home: string | null;
}

/**
 * Whether the address is the World's (the whole of it, or with a session entered), and the way to it when it is not: the World the
 * page is open over, which closes the page, or the whole World.
 */
export function useWorldDoor(): WorldDoor {
  const pathname = usePathname() || '';
  const home = useRefusal()(CANVAS_ROUTE);
  const behind = useWorldAddress();
  return { onWorld: isWorldRoute(pathname) || lensForRoute(pathname) !== null, href: behind ?? CANVAS_ROUTE, home };
}
