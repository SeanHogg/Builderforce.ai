import { useCallback, useMemo } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useWorldDoor } from '@/components/navigation/useWorldDoor';
import { townOf, visitTown } from '@/lib/canvas/worldTown';

/** A town, `account` (My account), or the id of a place in one. Null ⇒ the whole World. */
export type FlyTarget = string | null;

export interface WorldFlight {
  onWorld: boolean;
  /** The account has no World: there is nothing to fly to, and nothing to open for it. */
  noWorld: boolean;
  /** The page to open for the flight; null ⇒ the World is on screen already. */
  href: string | null;
  /** Asks for the flight and opens nothing: for a link that goes to `href` itself. */
  ask(target: FlyTarget): void;
}

/** The ONE choice between flying at once and going to the World first. */
export function useWorldFlight(): WorldFlight {
  const pathname = usePathname() || '';
  const { onWorld, href, home } = useWorldDoor();
  const noWorld = home !== null;
  return useMemo(() => ({
    onWorld,
    noWorld,
    href: onWorld || noWorld ? null : href,
    ask: (target) => { if (!noWorld) visitTown(townOf(target), onWorld ? pathname : href, target); },
  }), [onWorld, noWorld, href, pathname]);
}

/**
 * Flies the World's camera to a town or a place: at once where the World is on screen, else the World is opened and the flight
 * follows when its camera is up. The flight itself is `visitTown`'s; no other page is opened.
 */
export function useFlyToArea(): (target: FlyTarget) => void {
  const router = useRouter();
  const { href, ask } = useWorldFlight();
  return useCallback((target: FlyTarget) => {
    ask(target);
    if (href !== null) router.push(href);
  }, [ask, href, router]);
}
