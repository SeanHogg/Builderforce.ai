import { useMemo } from 'react';
import { useNotificationFeed } from '@/components/account/NotificationFeedContext';
import type { NavGroup, Stage } from '@/lib/navGroups';
import { buildingOf, findActivePlace, type Place } from '@/lib/navPlaces';
import { notificationHref } from '@/lib/notificationHref';
import { recordedFailure } from '@/lib/reportError';

/** How many unread alerts wait at each row of the menu, by its id: a place, or a section where the place lists those. */
export type PlaceNeeds = ReadonlyMap<string, number>;

/** The links already reported as unreadable: the menu counts again with every change of the feed, and one report says it. */
const unreadable = new Set<string>();

/** Where an alert's link leads; null for one that is no address, which is reported and costs the menu only its count. */
function addressOf(href: string): URL | null {
  try {
    return new URL(href, 'https://app.invalid');
  } catch (error) {
    if (unreadable.has(href)) return null;
    unreadable.add(href);
    return recordedFailure(`Reading where the alert link "${href}" leads`, null)(error);
  }
}

/** An alert waits at the place whose page it opens; one that opens no place is counted by the account menu only. */
export function placeNeeds(hrefs: readonly string[], groups: readonly NavGroup[], places: readonly Place[]): PlaceNeeds {
  const needs = new Map<string, number>();
  for (const href of hrefs) {
    const address = addressOf(href);
    const row = address && buildingOf(findActivePlace(address.pathname, address.searchParams.get('tab') ?? '', groups, places));
    if (row) needs.set(row, (needs.get(row) ?? 0) + 1);
  }
  return needs;
}

/** A town's count is the sum of its rows'. */
export function townNeeds(needs: PlaceNeeds, places: readonly Place[], stage: Stage): number {
  return places.filter((place) => place.stage === stage)
    .flatMap((place) => [{ place }, ...(place.listSections ? place.sections.map((section) => ({ place, section })) : [])])
    .reduce((sum, row) => sum + (needs.get(buildingOf(row)!) ?? 0), 0);
}

export function usePlaceNeeds(groups: readonly NavGroup[], places: readonly Place[]): PlaceNeeds {
  const items = useNotificationFeed()?.items;
  return useMemo(
    () => placeNeeds((items ?? []).flatMap((item) => (item.read ? [] : notificationHref(item) ?? [])), groups, places),
    [items, groups, places],
  );
}
