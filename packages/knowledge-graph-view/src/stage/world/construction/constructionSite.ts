/**
 * The site state the construction scenery reads (WP-J, fidelity inventory §14): the SAME folded `SiteSignState` the shell's
 * site sign and veil show (`AgentWorldSurface`'s `effectiveSite`). No second scan state exists.
 *
 * Two readings of it, best first:
 * - `ConstructionSiteContext`: the whole state (status, `filesDone` / `filesTotal`), when the shell provides it round the
 *   stage (`<ConstructionSiteContext.Provider value={effectiveSite}>`).
 * - otherwise the status the shell already publishes on its stage element (`.aw-stage[data-site-status]`), watched with a
 *   `MutationObserver`: the scenery follows the state; the read's progress is unknown, so the read front stays at the start.
 * Neither (a bare stage): null, drawn as the finished city.
 */

import { createContext, useContext, useEffect, useState } from 'react';
import { useThree } from '@react-three/fiber';
import { SITE_STATUSES, type SiteSignState, type SiteStatus } from '../../../viewSpec/agentWorldTypes';

export const ConstructionSiteContext = createContext<SiteSignState | null>(null);

/** The attribute the shell's stage element carries (`AgentWorldSurface`: `data-site-status={effectiveSite.status}`). */
export const SITE_STATUS_ATTRIBUTE = 'data-site-status';

/** A published status, or null for a missing or unknown one. */
export function siteStatusOf(value: string | null | undefined): SiteStatus | null {
    return value && (SITE_STATUSES as readonly string[]).includes(value) ? value as SiteStatus : null;
}

export function useSiteState(): SiteSignState | null {
    const provided = useContext(ConstructionSiteContext);
    const canvas = useThree((state) => state.gl.domElement);
    const [status, setStatus] = useState<SiteStatus | null>(null);
    useEffect(() => {
        if (provided) return undefined;
        const stage = canvas.closest(`[${SITE_STATUS_ATTRIBUTE}]`);
        if (!stage) { setStatus(null); return undefined; }
        const read = () => setStatus(siteStatusOf(stage.getAttribute(SITE_STATUS_ATTRIBUTE)));
        read();
        const watch = new MutationObserver(read);
        watch.observe(stage, { attributes: true, attributeFilter: [SITE_STATUS_ATTRIBUTE] });
        return () => watch.disconnect();
    }, [provided, canvas]);
    return provided ?? (status ? { status } : null);
}
