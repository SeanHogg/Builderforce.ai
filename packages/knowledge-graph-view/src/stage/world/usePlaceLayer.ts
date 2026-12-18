/**
 * The ONE context adapter the HQ room, board, kiosk and website-lot layers read through: the shell's places
 * (`WorkspaceSiteContext`), split by what they are drawn as (`classifyPlaces`), the crowd's agents and the copy
 * (`WorldActivityContext`). A layer passes what it needs on as narrow props; its visual reads no context. Null outside a
 * workspace site (the layer draws nothing).
 */

import { useContext, useMemo } from 'react';
import type { LayerAgent } from '@builderforce/agent-world/stage';
import { AGENT_WORLD_COPY_EN } from '../../viewSpec/agentWorldCopy';
import type { AgentWorldCopy } from '../../viewSpec/agentWorldTypes';
import { WorldActivityContext } from '../../viewSpec/worldActivity';
import { WorkspaceSiteContext, type WorkspaceSiteValue } from './hq/siteContext';
import { classifyPlaces, type HqPlaces } from './placeRegistry';

export interface PlaceLayerInput {
    site: WorkspaceSiteValue;
    /** The HQ's neighbours by what they are drawn as, in the host's order. */
    places: HqPlaces;
    /** The crowd's agents (a kiosk's screen reads them); none without a crowd. */
    agents: readonly LayerAgent[];
    copy: AgentWorldCopy;
}

const NO_AGENTS: readonly LayerAgent[] = [];

export function usePlaceLayer(): PlaceLayerInput | null {
    const site = useContext(WorkspaceSiteContext);
    const activity = useContext(WorldActivityContext);
    const places = useMemo(() => classifyPlaces(site?.places ?? []), [site?.places]);
    if (!site) return null;
    return { site, places, agents: activity?.agents ?? NO_AGENTS, copy: activity?.copy ?? AGENT_WORLD_COPY_EN };
}
