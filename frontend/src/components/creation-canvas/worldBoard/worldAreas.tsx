import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import type { AgentWorldSurfaceProps, WorldStage } from '@builderforce/knowledge-graph-view';
import { canvasSurface } from '@/lib/canvasHost';
import { useNavPlaces } from '@/lib/destinations/useNavPlaces';
import { METHOD_STAGES } from '@/lib/methodology';
import { findActivePlace, railRows, type Place } from '@/lib/navPlaces';
import { useStageNavigate } from '@/lib/useStageNavigate';

/** The World header's areas and where picking one leads; empty ⇒ the World's own default strip. */
export type WorldAreas = Pick<AgentWorldSurfaceProps, 'stages' | 'onStage'>;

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
  const navigate = useStageNavigate();
  const current = findActivePlace(pathname, '', groups, places).place?.stage;
  const value = useMemo<WorldAreas>(() => ({
    stages: worldStages(places, current, (stage) => t(`stage.${stage}`)),
    onStage: (id) => {
      const stage = METHOD_STAGES.find((candidate) => candidate === id);
      if (stage) navigate(stage);
    },
  }), [places, current, t, navigate]);
  return <WorldAreasContext.Provider value={value}>{children}</WorldAreasContext.Provider>;
}

/**
 * Hands the World the SAME areas the rail and the top bar list, and the same way into them. In the editor there are no web pages
 * to go to, so nothing is provided there and the World keeps its own strip.
 */
export function WorldAreasProvider({ children }: { children: ReactNode }) {
  return canvasSurface() === 'vscode' ? <>{children}</> : <WebWorldAreas>{children}</WebWorldAreas>;
}

/** The areas the World's header shows; empty outside the provider. */
export function useWorldAreas(): WorldAreas {
  return useContext(WorldAreasContext);
}
