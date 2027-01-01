import { useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import type { TownHue, TownId, WorldTown, WorldTownPlace } from '@builderforce/knowledge-graph-view';
import { townNeeds, usePlaceNeeds, type PlaceNeeds } from '@/components/navigation/placeNeeds';
import { useNewCanvas } from '@/components/navigation/useNewCanvas';
import { useOptionalAuth } from '@/lib/AuthContext';
import { hrefReachable, useNavPlaces } from '@/lib/destinations/useNavPlaces';
import type { Stage } from '@/lib/navGroups';
import { besideSessions, firstReachable, IDEA_ROWS, railRows, type Place, type PlaceView } from '@/lib/navPlaces';

interface TownDef { id: TownId; stage: Stage; hue: TownHue }

/** The five areas and My account, each in its own colour. */
const TOWNS: readonly TownDef[] = [
  { id: 'idea', stage: 'idea', hue: 'areaIdea' },
  { id: 'make', stage: 'make', hue: 'areaMake' },
  { id: 'run', stage: 'run', hue: 'areaRun' },
  { id: 'measure', stage: 'measure', hue: 'areaMeasure' },
  { id: 'reach', stage: 'reach', hue: 'areaReach' },
  { id: 'account', stage: 'admin', hue: 'account' },
];

interface TownInputs {
  places: readonly Place[];
  needs: PlaceNeeds;
  nameOf(key: string): string;
  reachable(href: string): boolean;
  go(href: string): void;
  /** Starts a new session. */
  create(): void;
}

interface Standing { id: string; labelKey: string; icon: string; needs: number; open(): void }

/** What stands in a town: the places the menu lists. My account lists its sections, those the menu leaves to the account menu too. */
function standingIn(stage: Stage, { places, needs, reachable, go, create }: TownInputs): Standing[] {
  const openOne = (views: readonly PlaceView[]) => () => { const view = firstReachable(views, reachable); if (view) go(view.href); };
  if (stage === 'admin') {
    return places.filter((place) => place.stage === stage).flatMap((place) => place.sections
      .map(({ id, labelKey, icon, views }) => ({ id: `${place.id}.${id}`, labelKey, icon, needs: 0, open: openOne(views) })));
  }
  const rows = railRows(places, stage);
  const others = besideSessions(rows);
  // As the menu: Idea's sessions are its own rows, where the account has them.
  const sessions = others.length < rows.length ? IDEA_ROWS.map(({ href, ...row }) => ({ ...row, needs: 0, open: href === null ? create : () => go(href) })) : [];
  return [...sessions, ...others.map(({ id, labelKey, icon, placeId, views }) => ({ id, labelKey, icon, needs: needs.get(placeId) ?? 0, open: openOne(views) }))];
}

/** The towns of the World from the menu's own registry (`navPlaces`): a place this account does not have is not there. */
export function townsOf(inputs: TownInputs): WorldTown[] {
  const { places, needs, nameOf } = inputs;
  return TOWNS.map(({ id, stage, hue }) => ({
    id, hue, name: nameOf(`stage.${stage}`), needs: townNeeds(needs, places, stage),
    places: standingIn(stage, inputs).map(({ labelKey, ...row }): WorldTownPlace => ({ ...row, name: nameOf(labelKey) })),
  })).filter((town) => town.places.length > 0);
}

export function useWorldTowns(): WorldTown[] {
  const t = useTranslations('nav');
  const router = useRouter();
  const isAuthenticated = useOptionalAuth()?.isAuthenticated === true;
  const { groups, places } = useNavPlaces();
  const needs = usePlaceNeeds(groups, places);
  const { newCanvas } = useNewCanvas();
  return useMemo(() => townsOf({
    places, needs, nameOf: (key) => t(key as never), reachable: (href) => hrefReachable(href, isAuthenticated), go: (href) => router.push(href),
    create: () => { void newCanvas(); },
  }), [places, needs, t, isAuthenticated, router, newCanvas]);
}
