import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { CANVAS_ROUTE } from '@/lib/canvas/canvasHost';
import { leftPage, useCurrentTown, type Town } from '@/lib/canvas/worldTown';
import { useNavPlaces } from '@/lib/destinations/useNavPlaces';
import { ARC_STAGES, type ArcStage } from '@/lib/navGroups';
import { railRows, type ActivePlace, type Place, type RailRow } from '@/lib/navPlaces';
import { isWorldRoute } from '@/lib/workbenchPolicy';
import { useWorldFlight } from './flyToArea';
import { usePlaceNeeds, type PlaceNeeds } from './placeNeeds';
import type { VisitDoor } from './TownRow';

export interface TownsView {
  onWorld: boolean;
  /** The page is the whole World, with no session entered. */
  wholeWorld: boolean;
  /** The town the person is in; null is the whole World, undefined neither. */
  current: Town | undefined;
  /** The World's own row: on the whole World it is the link to that page, and flies back to all of it. Null ⇒ the account has no World. */
  worldDoor: VisitDoor | null;
  /** A town's row. */
  door: VisitDoor;
  /** The towns this account has something in, Idea to Reach. A place it cannot open yet is there, dimmed. */
  towns: readonly { stage: ArcStage; rows: readonly RailRow[] }[];
  places: readonly Place[];
  needs: PlaceNeeds;
}

/** The World and its towns as a menu lists them: what there is, where the person is, and the way to each. The rail and the phone's bar both draw this. */
export function useTowns(active: ActivePlace): TownsView {
  const pathname = usePathname() || '';
  const { groups, places } = useNavPlaces();
  const needs = usePlaceNeeds(groups, places);
  const { onWorld, noWorld, href, ask } = useWorldFlight();
  /** Without a World, the town whose places the person asked for on this page. */
  const [picked, setPicked] = useState<{ town: Town; at: string } | null>(null);
  const pageStage = ARC_STAGES.find((stage) => stage === active.place?.stage);
  const visited = useCurrentTown(pathname, onWorld, pageStage);
  const current = !noWorld ? visited : picked?.at === pathname ? picked.town : pageStage;
  useEffect(() => () => leftPage(pathname), [pathname]);
  const wholeWorld = isWorldRoute(pathname);
  return {
    onWorld,
    wholeWorld,
    current,
    worldDoor: noWorld ? null : { href: wholeWorld ? CANVAS_ROUTE : href, choose: ask },
    door: noWorld ? { href: null, lists: true, choose: (town) => setPicked({ town, at: pathname }) } : { href, choose: ask },
    towns: ARC_STAGES.map((stage) => ({ stage, rows: railRows(places, stage) })).filter(({ rows }) => rows.length > 0),
    places,
    needs,
  };
}
