import { useMemo } from 'react';
import { getStoredTenant } from '@/lib/auth';
import type { NavGroup } from '@/lib/navGroups';
import { resolvePlaces, type Place } from '@/lib/navPlaces';
import { destinationReachable } from '@/lib/shellRouting';
import { useNavGroups } from './useDestinations';

/** The registry rows of the visitor who is here, and the places they fill. */
export function useNavPlaces(): { groups: NavGroup[]; places: Place[] } {
  const groups = useNavGroups();
  const isOwner = getStoredTenant()?.role === 'owner';
  const places = useMemo(() => resolvePlaces(groups, isOwner), [groups, isOwner]);
  return { groups, places };
}

/** Whether this visitor may open an address. The routing that renders the page decides, and it knows paths, not queries. */
export function hrefReachable(href: string, isAuthenticated: boolean): boolean {
  return destinationReachable(href.split('?')[0] ?? href, isAuthenticated);
}
