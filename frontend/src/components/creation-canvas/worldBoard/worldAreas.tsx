import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import type { AgentWorldSurfaceProps, WorldStage } from '@builderforce/knowledge-graph-view';
import { townOf, visitTown } from '@/lib/canvas/worldTown';
import { useNavPlaces } from '@/lib/destinations/useNavPlaces';
import { METHOD_STAGES } from '@/lib/methodology';
import { findActivePlace, railRows, type Place } from '@/lib/navPlaces';
import { useWorldTowns } from './useWorldTowns';

/** The World's areas, the towns they are on the ground, and where picking one leads; empty ⇒ the World's own defaults. */
export type WorldAreas = Pick<AgentWorldSurfaceProps, 'stages' | 'onStage' | 'towns'>;

const NO_AREAS: WorldAreas = {};
const WorldAreasContext = createContext<WorldAreas>(NO_AREAS);

/** The areas that hold a place this visitor is listed, in the method's order; the open one is marked. */
export function worldStages(places: readonly Place[], current: string | undefined, titleOf: (stage: (typeof METHOD_STAGES)[number]) => string): WorldStage[] {
  return METHOD_STAGES.filter((stage) => railRows(places, stage).length > 0)
    .map((stage) => ({ id: stage, title: titleOf(stage), ...(stage === current && { current: true }) }));
}

/**
 * Hands the World the SAME areas the rail lists, as its towns, and the way to each. Every host's World has them: where a host has no
 * pages of its own to open (the editor), its router opens the address as it opens every other.
 */
export function WorldAreasProvider({ children }: { children: ReactNode }) {
  const t = useTranslations('nav');
  const pathname = usePathname() || '';
  const { groups, places } = useNavPlaces();
  const towns = useWorldTowns();
  const current = findActivePlace(pathname, '', groups, places).place?.stage;
  const value = useMemo<WorldAreas>(() => ({
    towns,
    stages: worldStages(places, current, (stage) => t(`stage.${stage}`)),
    // An area is a town on the ground of the World this strip is in: picking it flies there, and no page is opened.
    onStage: (id) => {
      const stage = METHOD_STAGES.find((candidate) => candidate === id);
      if (stage) visitTown(townOf(stage), pathname, stage);
    },
  }), [towns, places, current, t, pathname]);
  return <WorldAreasContext.Provider value={value}>{children}</WorldAreasContext.Provider>;
}

/** The areas the World's header shows; empty outside the provider. */
export function useWorldAreas(): WorldAreas {
  return useContext(WorldAreasContext);
}
