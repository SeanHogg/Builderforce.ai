import { useCallback } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useWorldDoor } from '@/components/navigation/useWorldDoor';
import { visitTown, type Town } from '@/lib/canvas/worldTown';
import { useNavPlaces } from '@/lib/destinations/useNavPlaces';
import { ARC_STAGES } from '@/lib/navGroups';

/** A town, `account` (My account), or the id of a place in one. Null ⇒ the whole World. */
export type FlyTarget = string | null;

/**
 * Flies the World's camera to a town or a place: at once where the World is on screen, else the World is opened and the flight
 * follows when its camera is up. The flight itself is `visitTown`'s; no page is opened.
 */
export function useFlyToArea(): (target: FlyTarget) => void {
  const router = useRouter();
  const pathname = usePathname() || '';
  const { places } = useNavPlaces();
  const { onWorld, href } = useWorldDoor();
  return useCallback((target: FlyTarget) => {
    // A place that is listed by its sections is named `place.section` (`railRows`).
    const stage = places.find((place) => place.id === target?.split('.')[0])?.stage ?? target;
    const town: Town = ARC_STAGES.find((candidate) => candidate === stage) ?? null;
    visitTown(town, onWorld ? pathname : href, target);
    if (!onWorld) router.push(href);
  }, [places, onWorld, href, pathname, router]);
}
