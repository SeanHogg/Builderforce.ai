import { useCallback, useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import type { WorldPlaceView } from '@builderforce/knowledge-graph-view';
import { usePanelWidth } from '@/components/panelWidthControl';
import { appBuildingId } from '@/lib/canvas/appBuilding';
import { visitOpened } from '@/lib/canvas/worldTown';
import { capabilityAppAt } from '@/lib/marketplace/capabilityApps';
import { buildingOf, type ActivePlace } from '@/lib/navPlaces';
import { destTitleKey, publicDestinationFor } from '@/lib/publicDestinations';
import { useReferenceChrome } from '@/lib/referenceChrome';
import { opensFull } from '@/lib/workbenchPolicy';
import { usePanelStageSwitcher } from './usePanelStageSwitcher';

/** The reference page this address is, where it opens in a panel: a page of the site, named by its own registry row. */
export function referenceAt(pathname: string) {
  const row = publicDestinationFor(pathname);
  return row?.panel ? row : undefined;
}

/**
 * What the World's panel says and does for the page at this address: its name, its building, how wide it stands, and the way back.
 * `world` is the World it is open over; to close the page is to go there.
 */
export function usePlaceView(active: ActivePlace, world: string, pageSlot: WorldPlaceView['pageSlot']): WorldPlaceView {
  const t = useTranslations('nav');
  const tApps = useTranslations('apps');
  const tRoot = useTranslations();
  const tPanel = useTranslations('shellPanel');
  const tRef = useTranslations('referencePanel');
  const pathname = usePathname() ?? '';
  const router = useRouter();
  const published = useReferenceChrome();
  const reference = referenceAt(pathname);
  const app = capabilityAppAt(pathname);
  const { group, place, section } = active;
  const own = place?.listSections ? section ?? place : place ?? group;
  const building = app ? appBuildingId(app.id) : buildingOf(active);
  const stages = usePanelStageSwitcher(published, group);
  const width = usePanelWidth(group?.id ?? reference?.id ?? pathname, opensFull(pathname) ? 'full' : 'wide');
  const full = width.effectiveWidth === 'full';

  const title = published?.title
    || (reference && tRoot(destTitleKey(reference)))
    || (app && tApps(`${app.nameKey}.name` as never))
    || (own ? t(own.labelKey as never) : tPanel('title'));
  const icon = app?.nameKey ?? own?.icon;
  useEffect(() => { if (building !== undefined) visitOpened(building); }, [building]);

  return {
    // One place is one panel: its sections and views are pages of it.
    key: building ?? group?.id ?? reference?.id ?? pathname,
    place: building,
    title,
    ...(icon && { icon }),
    ...(reference && { note: tRef('crumb', { seat: reference.seat }) }),
    ...(stages && { actions: stages }),
    pageSlot,
    ...(width.showControl && { full: { on: full, toggle: () => width.chooseWidth(full ? 'wide' : 'full') } }),
    onClose: useCallback(() => router.push(world), [router, world]),
  };
}
