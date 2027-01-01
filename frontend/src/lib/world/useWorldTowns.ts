import { useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import type { TownHue, TownId, WorldTown, WorldTownPlace } from '@builderforce/knowledge-graph-view';
import { townNeeds, usePlaceNeeds, type PlaceNeeds } from '@/components/navigation/placeNeeds';
import { useOptionalAuth } from '@/lib/AuthContext';
import { hrefReachable, useNavPlaces } from '@/lib/destinations/useNavPlaces';
import type { Stage } from '@/lib/navGroups';
import { firstReachable, railRows, type Place, type PlaceView } from '@/lib/navPlaces';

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

interface Standing { id: string; labelKey: string; icon: string; views: readonly PlaceView[]; needs: number }

/** What stands in a town: the places the menu lists. My account lists its sections, those the menu leaves to the account menu too. */
function standingIn(stage: Stage, places: readonly Place[], needs: PlaceNeeds): Standing[] {
  if (stage !== 'admin') return railRows(places, stage).map((row) => ({ ...row, needs: needs.get(row.placeId) ?? 0 }));
  return places.filter((place) => place.stage === stage)
    .flatMap((place) => place.sections.map((section) => ({ ...section, id: `${place.id}.${section.id}`, needs: 0 })));
}

interface TownInputs { places: readonly Place[]; needs: PlaceNeeds; nameOf(key: string): string; reachable(href: string): boolean; go(href: string): void }

/** The towns of the World from the menu's own registry (`navPlaces`): a place this account does not have is not there. */
export function townsOf({ places, needs, nameOf, reachable, go }: TownInputs): WorldTown[] {
  return TOWNS.map(({ id, stage, hue }) => ({
    id, hue, name: nameOf(`stage.${stage}`), needs: townNeeds(needs, places, stage),
    places: standingIn(stage, places, needs).map((row): WorldTownPlace => ({
      id: row.id, name: nameOf(row.labelKey), icon: row.icon, needs: row.needs,
      open: () => { const view = firstReachable(row.views, reachable); if (view) go(view.href); },
    })),
  })).filter((town) => town.places.length > 0);
}

export function useWorldTowns(): WorldTown[] {
  const t = useTranslations('nav');
  const router = useRouter();
  const isAuthenticated = useOptionalAuth()?.isAuthenticated === true;
  const { groups, places } = useNavPlaces();
  const needs = usePlaceNeeds(groups, places);
  return useMemo(() => townsOf({
    places, needs, nameOf: (key) => t(key as never), reachable: (href) => hrefReachable(href, isAuthenticated), go: (href) => router.push(href),
  }), [places, needs, t, isAuthenticated, router]);
}
