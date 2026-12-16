/**
 * The site state the construction scenery reads (WP-J, fidelity inventory §14): the SAME folded `SiteSignState` the shell's
 * site sign and veil show (`AgentWorldSurface`'s `effectiveSite`), which the shell provides round the stage
 * (`<ConstructionSiteContext.Provider value={effectiveSite}>`), with its read progress (`filesDone` / `filesTotal`). No
 * second scan state exists. No provider (a bare stage): null, drawn as the finished city.
 */

import { createContext, useContext } from 'react';
import type { SiteSignState } from '../../../viewSpec/agentWorldTypes';

export const ConstructionSiteContext = createContext<SiteSignState | null>(null);

export function useSiteState(): SiteSignState | null {
    return useContext(ConstructionSiteContext);
}
