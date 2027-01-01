import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import type { AgentWorldSurfaceProps, WorldStage } from '@builderforce/knowledge-graph-view';
import { canvasSurface } from '@/lib/canvasHost';
import { useNavPlaces } from '@/lib/destinations/useNavPlaces';
import { METHOD_STAGES } from '@/lib/methodology';
import { findActivePlace, railRows, type Place } from '@/lib/navPlaces';
import { useFlyToArea } from '@/components/navigation/flyToArea';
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

function WebWorldAreas({ children }: { children: ReactNode }) {
  const t = useTranslations('nav');
  const pathname = usePathname() || '';
  const { groups, places } = useNavPlaces();
  const flyTo = useFlyToArea();
  const towns = useWorldTowns();
  const current = findActivePlace(pathname, '', groups, places).place?.stage;
  const value = useMemo<WorldAreas>(() => ({
    towns,
    stages: worldStages(places, current, (stage) => t(`stage.${stage}`)),
    // An area is a town on the ground: picking it flies there, and no page is opened.
    onStage: (id) => {
      const stage = METHOD_STAGES.find((candidate) => candidate === id);
      if (stage) flyTo(stage);
    },
  }), [towns, places, current, t, flyTo]);
  return <WorldAreasContext.Provider value={value}>{children}</WorldAreasContext.Provider>;
}

/**
 * Hands the World the SAME areas the rail lists, as its towns, and the way to each. In the editor there are no web pages
 * to go to, so nothing is provided there and the World keeps its own strip.
 */
export function WorldAreasProvider({ children }: { children: ReactNode }) {
  return canvasSurface() === 'vscode' ? <>{children}</> : <WebWorldAreas>{children}</WebWorldAreas>;
}

/** The areas the World's header shows; empty outside the provider. */
export function useWorldAreas(): WorldAreas {
  return useContext(WorldAreasContext);
}
